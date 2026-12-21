using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using UIAutomationClient;

internal static partial class CocoGeminiBridge
{
    private const uint LSFW_LOCK = 1;
    private const uint LSFW_UNLOCK = 2;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool LockSetForegroundWindow(uint uLockCode);

    private sealed class InteractiveCardActionInfo
    {
        public string Name;
        public string Label;
        public string Kind;
        public int Index;
        public bool Selected;
        public IUIAutomationElement Element;
    }

    private sealed class InteractiveCardInfo
    {
        public string Fingerprint;
        public string Kind;
        public string Title;
        public string Body;
        public string FullBodyForFingerprint;
        public List<string> Steps = new List<string>();
        public List<InteractiveCardActionInfo> Actions = new List<InteractiveCardActionInfo>();
        public bool AllowsCustomInput;
        public string CustomInputPlaceholder;
        public IUIAutomationElement CustomInputElement;
        public bool HighRisk;
    }

    private sealed class ModelOptionInfo
    {
        public string Id;
        public string Label;
        public string Description;
        public bool Selected;
        public string Tier;
        public IUIAutomationElement Element;
    }

    private sealed class ThinkingOptionInfo
    {
        public string Id;
        public string Label;
        public bool Selected;
        public IUIAutomationElement Element;
    }

    private sealed class ControlsSnapshot
    {
        public string UiMode = "unknown";
        public string PageView = "unknown";
        public string CurrentModel = "";
        public List<ModelOptionInfo> Models = new List<ModelOptionInfo>();
        public string ThinkingLevel = "";
        public List<ThinkingOptionInfo> ThinkingLevels = new List<ThinkingOptionInfo>();
        public bool DeepResearchEnabled;
        public bool DeepResearchAvailable;
    }

    private static readonly string[] NonChatPageMarkers = {
        "Customize", "Library", "Settings", "Gems", "Gem manager", "Activity",
        "自定义", "内容库", "设置", "活动记录", "Gems 管理器"
    };

    private static readonly string[] ForbiddenAutoApproveMarkers = {
        "always allow", "always permit", "always approve", "allow always",
        "remember my choice", "remember choice", "remember decision", "don't ask again", "don’t ask again",
        "始终允许", "总是允许", "永久允许", "一律允许", "记住选择", "记住此选择", "不再询问"
    };

    private static readonly string[] DeepResearchNames = {
        "Deep research", "Deep Research", "深度研究"
    };

    private static readonly string[] ToolsMenuButtonNames = {
        "Upload & tools", "Upload and tools", "Tools", "工具", "上传和工具", "上传与工具"
    };

    private static readonly string[] MoreToolsButtonNames = {
        "More tools", "更多工具"
    };

    private static readonly string[] ResearchPlanStartNames = {
        "Start research", "开始研究"
    };

    private static readonly string[] ResearchPlanEditNames = {
        "Edit plan", "Modify plan", "修改计划", "编辑计划"
    };

    private static readonly string[] DismissibleNoticeButtonNames = {
        "Got it", "Dismiss", "Close", "Not now", "Maybe later", "Skip", "OK",
        "知道了", "关闭", "暂不", "稍后再说", "跳过", "好的", "了解"
    };

    private static readonly string[] HighRiskMarkers = {
        "permission", "allow", "approve", "grant", "delete", "remove", "execute", "run",
        "access", "authorize", "confirm", "terminal", "command", "file",
        "权限", "授权", "允许", "删除", "执行", "访问", "确认", "命令", "文件"
    };

    private static readonly string[] StructuredQuestionMarkers = {
        "Waiting for your answer", "等待你的回答", "等待您回答"
    };

    private static readonly string[] CustomInputPlaceholderHints = {
        "Add something else", "其他", "自定义", "输入其他", "Something else"
    };

    private static readonly string[] ThinkingLevelMarkers = {
        "Thinking level", "Thinking", "思考等级", "思考深度", "推理深度"
    };

    private static readonly string[] ThinkingChoiceNames = {
        "Low", "Medium", "High", "Minimal", "Off", "低", "中", "高", "自动"
    };

    // Pure dual-lock helper (fail-closed): combines CUIAutomation8 (AutoSetFocus=0) with LockSetForegroundWindow(LSFW_LOCK)
    // without modifying any official Gemini window style or placement. Never executes action if lock acquisition fails.
    private static bool TryWithForegroundLock(Action action)
    {
        if (!LockSetForegroundWindow(LSFW_LOCK))
        {
            return false;
        }
        try
        {
            action();
            return true;
        }
        finally
        {
            try { LockSetForegroundWindow(LSFW_UNLOCK); } catch { }
        }
    }

    private static bool IsForbiddenCardActionName(string name)
    {
        if (string.IsNullOrWhiteSpace(name)) return true;
        return ContainsAnySubstringIgnoreCase(name.Trim(), ForbiddenAutoApproveMarkers);
    }

    private static bool IsDeepResearchActiveButton(string name, string toggleState)
    {
        if (string.IsNullOrWhiteSpace(name)) return false;
        if (!ContainsAnySubstringIgnoreCase(name, DeepResearchNames)) return false;
        if (string.Equals(toggleState, "on", StringComparison.OrdinalIgnoreCase)) return true;
        if (name.IndexOf("Remove", StringComparison.OrdinalIgnoreCase) >= 0
            || name.IndexOf("Cancel", StringComparison.OrdinalIgnoreCase) >= 0
            || name.IndexOf("Deselect", StringComparison.OrdinalIgnoreCase) >= 0
            || name.IndexOf("Close", StringComparison.OrdinalIgnoreCase) >= 0
            || name.IndexOf("取消", StringComparison.Ordinal) >= 0
            || name.IndexOf("移除", StringComparison.Ordinal) >= 0
            || name.IndexOf("关闭", StringComparison.Ordinal) >= 0
            || name.IndexOf("已开启", StringComparison.Ordinal) >= 0)
        {
            return true;
        }
        return false;
    }

    private static void PopulatePageViewAndCards(
        IUIAutomation2 uia,
        IUIAutomationElement root,
        UiSnapshot snap,
        List<IUIAutomationElement> allButtons,
        List<IUIAutomationElement> allEdits,
        List<IUIAutomationElement> textNodes,
        string visibleText,
        string nonChatSafetyText)
    {
        snap.PageView = "unknown";
        snap.NonChatPageName = "";
        snap.DeepResearchEnabled = false;
        snap.InteractiveCards = new List<InteractiveCardInfo>();

        if (snap.InChatMode)
        {
            snap.PageView = "chat";
        }
        else if (snap.IsTaskMode)
        {
            snap.PageView = "task";
        }
        else if (!snap.EditorFound && string.Equals(snap.SafetyState, "ok", StringComparison.Ordinal))
        {
            string matchedPage = DetectNonChatPageName(textNodes, allButtons);
            if (!string.IsNullOrEmpty(matchedPage))
            {
                snap.PageView = "non_chat_page";
                snap.NonChatPageName = matchedPage;
            }
        }

        if (allButtons != null)
        {
            for (int i = 0; i < allButtons.Count; i++)
            {
                IUIAutomationElement btn = allButtons[i];
                string nm = SafeCachedName(btn).Trim();
                if (IsDeepResearchActiveButton(nm, GetToggleStateCached(btn)))
                {
                    snap.DeepResearchEnabled = true;
                    break;
                }
            }
        }

        // Only return clickable cards when verified to be inside Chat or Task Mode (never Settings/Library).
        if (!snap.InChatMode && !snap.IsTaskMode)
        {
            return;
        }

        // Class 4 hard block: never expose clickable card actions for captcha, auth wall, or rate limit.
        if (string.Equals(snap.SafetyState, "captcha", StringComparison.Ordinal)
            || string.Equals(snap.SafetyState, "auth_wall", StringComparison.Ordinal)
            || string.Equals(snap.SafetyState, "rate_limited", StringComparison.Ordinal))
        {
            return;
        }

        InteractiveCardInfo researchCard = TryDetectResearchPlanCard(allButtons, visibleText);
        if (researchCard != null)
        {
            snap.InteractiveCards.Add(researchCard);
        }

        InteractiveCardInfo questionCard = TryDetectStructuredQuestionCard(allButtons, allEdits, visibleText);
        if (questionCard != null)
        {
            snap.InteractiveCards.Add(questionCard);
        }

        InteractiveCardInfo dialogCard = TryDetectOverlayDialogCard(uia, root, allButtons, textNodes, nonChatSafetyText, snap.HasConfirmCard);
        if (dialogCard != null)
        {
            snap.InteractiveCards.Add(dialogCard);
        }
    }

    private static string DetectNonChatPageName(List<IUIAutomationElement> textNodes, List<IUIAutomationElement> allButtons)
    {
        if (textNodes != null)
        {
            int limit = Math.Min(textNodes.Count, 80);
            for (int i = 0; i < limit; i++)
            {
                string t = SafeCachedName(textNodes[i]).Trim();
                if (t.Length == 0 || t.Length > 48) continue;
                for (int m = 0; m < NonChatPageMarkers.Length; m++)
                {
                    if (string.Equals(t, NonChatPageMarkers[m], StringComparison.OrdinalIgnoreCase))
                    {
                        return t;
                    }
                }
            }
        }
        if (allButtons != null)
        {
            for (int i = 0; i < allButtons.Count; i++)
            {
                string nm = SafeCachedName(allButtons[i]).Trim();
                if (nm.Length == 0 || nm.Length > 48) continue;
                if (string.Equals(GetToggleStateCached(allButtons[i]), "on", StringComparison.OrdinalIgnoreCase))
                {
                    for (int m = 0; m < NonChatPageMarkers.Length; m++)
                    {
                        if (string.Equals(nm, NonChatPageMarkers[m], StringComparison.OrdinalIgnoreCase))
                        {
                            return nm;
                        }
                    }
                }
            }
        }
        return "";
    }

    private static InteractiveCardInfo TryDetectResearchPlanCard(List<IUIAutomationElement> allButtons, string visibleText)
    {
        if (allButtons == null) return null;
        IUIAutomationElement startBtn = null;
        string startName = "";
        IUIAutomationElement editBtn = null;
        string editName = "";

        for (int i = 0; i < allButtons.Count; i++)
        {
            IUIAutomationElement btn = allButtons[i];
            if (!SafeCachedIsEnabled(btn)) continue;
            string nm = SafeCachedName(btn).Trim();
            if (string.IsNullOrEmpty(nm) || IsForbiddenCardActionName(nm)) continue;

            if (startBtn == null && ArrayContainsIgnoreCase(ResearchPlanStartNames, nm))
            {
                startBtn = btn;
                startName = nm;
            }
            else if (editBtn == null && ArrayContainsIgnoreCase(ResearchPlanEditNames, nm))
            {
                editBtn = btn;
                editName = nm;
            }
        }

        if (startBtn == null) return null;

        InteractiveCardInfo card = new InteractiveCardInfo();
        card.Kind = "research_plan";
        card.Title = "Deep research 研究计划";
        card.HighRisk = false;

        string tail = string.IsNullOrEmpty(visibleText)
            ? ""
            : (visibleText.Length > 1800 ? visibleText.Substring(visibleText.Length - 1800) : visibleText);
        string[] lines = tail.Replace("\r\n", "\n").Split('\n');
        List<string> steps = new List<string>();
        List<string> summaryLines = new List<string>();
        for (int i = 0; i < lines.Length; i++)
        {
            string line = lines[i].Trim();
            if (line.Length < 4 || line.Length > 240) continue;
            if (StartsWithStepNumber(line) || line.StartsWith("•", StringComparison.Ordinal) || line.StartsWith("- ", StringComparison.Ordinal))
            {
                steps.Add(line);
            }
            summaryLines.Add(line);
        }
        if (steps.Count > 12)
        {
            steps = steps.GetRange(steps.Count - 12, 12);
        }
        card.Steps = steps;
        if (summaryLines.Count > 10)
        {
            summaryLines = summaryLines.GetRange(summaryLines.Count - 10, 10);
        }
        card.Body = Truncate(string.Join("\n", summaryLines.ToArray()), 1000);

        if (editBtn != null)
        {
            InteractiveCardActionInfo editAction = new InteractiveCardActionInfo();
            editAction.Name = editName;
            editAction.Label = editName;
            editAction.Kind = "secondary";
            editAction.Element = editBtn;
            card.Actions.Add(editAction);
        }
        InteractiveCardActionInfo startAction = new InteractiveCardActionInfo();
        startAction.Name = startName;
        startAction.Label = startName;
        startAction.Kind = "primary";
        startAction.Element = startBtn;
        card.Actions.Add(startAction);

        card.Fingerprint = ComputeCardFingerprint(card);
        return card;
    }

    private static bool StartsWithStepNumber(string line)
    {
        if (string.IsNullOrEmpty(line) || line.Length < 3) return false;
        int idx = 0;
        while (idx < line.Length && idx < 3 && char.IsDigit(line[idx])) idx++;
        if (idx == 0 || idx >= line.Length) return false;
        char sep = line[idx];
        return sep == '.' || sep == ')' || sep == '、' || sep == ':';
    }

    private static InteractiveCardInfo TryDetectStructuredQuestionCard(
        List<IUIAutomationElement> allButtons,
        List<IUIAutomationElement> allEdits,
        string visibleText)
    {
        if (allButtons == null || string.IsNullOrEmpty(visibleText)) return null;
        string tail = visibleText.Length > 2000 ? visibleText.Substring(visibleText.Length - 2000) : visibleText;
        if (!ContainsAnySubstringIgnoreCase(tail, StructuredQuestionMarkers)) return null;

        List<InteractiveCardActionInfo> optionActions = new List<InteractiveCardActionInfo>();
        InteractiveCardActionInfo submitAction = null;

        for (int i = 0; i < allButtons.Count; i++)
        {
            IUIAutomationElement btn = allButtons[i];
            if (!SafeCachedIsEnabled(btn)) continue;
            string nm = SafeCachedName(btn).Trim();
            if (string.IsNullOrEmpty(nm) || IsForbiddenCardActionName(nm)) continue;

            if (string.Equals(nm, "Submit", StringComparison.OrdinalIgnoreCase)
                || string.Equals(nm, "提交", StringComparison.Ordinal))
            {
                submitAction = new InteractiveCardActionInfo();
                submitAction.Name = nm;
                submitAction.Label = nm;
                submitAction.Kind = "submit";
                submitAction.Element = btn;
                continue;
            }

            if (StartsWithStepNumber(nm) && nm.Length <= 200)
            {
                InteractiveCardActionInfo opt = new InteractiveCardActionInfo();
                opt.Name = nm;
                opt.Label = nm;
                opt.Kind = "option";
                opt.Index = optionActions.Count + 1;
                opt.Selected = IsElementSelected(btn);
                opt.Element = btn;
                optionActions.Add(opt);
            }
        }

        if (optionActions.Count == 0 && submitAction == null) return null;

        InteractiveCardInfo card = new InteractiveCardInfo();
        card.Kind = "structured_question";
        card.Title = "等待你的回答";
        card.HighRisk = false;

        int markerPos = -1;
        for (int m = 0; m < StructuredQuestionMarkers.Length; m++)
        {
            int pos = tail.LastIndexOf(StructuredQuestionMarkers[m], StringComparison.OrdinalIgnoreCase);
            if (pos > markerPos) markerPos = pos;
        }
        string fullQuestionBody = markerPos >= 0 ? tail.Substring(markerPos).Trim() : tail.Trim();
        card.FullBodyForFingerprint = fullQuestionBody;
        card.Body = Truncate(fullQuestionBody, 1000);

        for (int i = 0; i < optionActions.Count; i++) card.Actions.Add(optionActions[i]);
        if (submitAction != null) card.Actions.Add(submitAction);

        if (allEdits != null)
        {
            for (int i = 0; i < allEdits.Count; i++)
            {
                IUIAutomationElement ed = allEdits[i];
                string edName = SafeCachedName(ed).Trim();
                string edVal = ReadEditorValueCached(ed).Trim();
                if (ContainsAnySubstringIgnoreCase(edName, CustomInputPlaceholderHints)
                    || ContainsAnySubstringIgnoreCase(edVal, CustomInputPlaceholderHints))
                {
                    card.AllowsCustomInput = true;
                    card.CustomInputPlaceholder = !string.IsNullOrEmpty(edName) ? edName : "Add something else";
                    card.CustomInputElement = ed;
                    break;
                }
            }
        }

        card.Fingerprint = ComputeCardFingerprint(card);
        return card;
    }

    // Resolves the unique runtime-id key of the nearest non-chat safety overlay/dialog container ancestor.
    // Fails closed (returns false) if the node lies inside chat body or has no uniquely identifiable overlay container.
    private static bool TryFindSafetyOverlayContainerKey(
        IUIAutomation2 uia,
        IUIAutomationElement root,
        IUIAutomationElement node,
        out string containerKey)
    {
        containerKey = "";
        if (uia == null || node == null) return false;
        int[] rootRid = SafeCurrentRuntimeId(root);
        IUIAutomationTreeWalker walker = uia.ControlViewWalker;
        IUIAutomationElement cur = node;
        IUIAutomationElement matchedOverlayEl = null;

        for (int depth = 0; depth < 14 && cur != null; depth++)
        {
            if (depth > 0 && rootRid != null)
            {
                int[] curRid = SafeCurrentRuntimeId(cur);
                if (curRid != null && SafeCompareRuntimeIds(uia, curRid, rootRid))
                {
                    break;
                }
            }
            string cls = depth == 0 ? SafeCachedClass(cur) : SafeCurrentClass(cur);
            string role = depth == 0 ? SafeCachedAriaRole(cur) : SafeCurrentAriaRole(cur);
            int ctrlType = depth == 0 ? SafeCachedControlType(cur) : SafeCurrentControlType(cur);
            int live = depth == 0 ? SafeCachedLiveSetting(cur) : SafeCurrentLiveSetting(cur);
            string nm = depth == 0 ? SafeCachedName(cur) : SafeCurrentName(cur);

            if (IsChatBodyControl(cls, role))
            {
                return false;
            }
            if (matchedOverlayEl == null && IsSafetyOverlayControl(cls, role, ctrlType, live, depth, nm))
            {
                matchedOverlayEl = cur;
            }

            if (walker == null) break;
            try { cur = walker.GetParentElement(cur); } catch { break; }
        }

        if (matchedOverlayEl == null) return false;
        int[] containerRid = SafeCurrentRuntimeId(matchedOverlayEl);
        if (containerRid == null || containerRid.Length == 0) return false;
        StringBuilder keySb = new StringBuilder();
        for (int i = 0; i < containerRid.Length; i++)
        {
            if (i > 0) keySb.Append('.');
            keySb.Append(containerRid[i].ToString(CultureInfo.InvariantCulture));
        }
        containerKey = keySb.ToString();
        return containerKey.Length > 0;
    }

    private static InteractiveCardInfo TryDetectOverlayDialogCard(
        IUIAutomation2 uia,
        IUIAutomationElement root,
        List<IUIAutomationElement> allButtons,
        List<IUIAutomationElement> textNodes,
        string nonChatSafetyText,
        bool hasConfirmCard)
    {
        if (allButtons == null) return null;
        Dictionary<string, List<InteractiveCardActionInfo>> buttonsByContainer =
            new Dictionary<string, List<InteractiveCardActionInfo>>(StringComparer.Ordinal);
        Dictionary<string, HashSet<string>> seenByContainer =
            new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);

        for (int i = 0; i < allButtons.Count; i++)
        {
            IUIAutomationElement btn = allButtons[i];
            if (!SafeCachedIsEnabled(btn)) continue;
            string nm = SafeCachedName(btn).Trim();
            if (string.IsNullOrEmpty(nm) || IsForbiddenCardActionName(nm)) continue;
            if (ArrayContainsIgnoreCase(SendBtnNames, nm)
                || ArrayContainsIgnoreCase(TaskBtnNames, nm)
                || ArrayContainsIgnoreCase(ChatBtnNames, nm))
            {
                continue;
            }
            string containerKey;
            if (!TryFindSafetyOverlayContainerKey(uia, root, btn, out containerKey)) continue;

            HashSet<string> seen;
            if (!seenByContainer.TryGetValue(containerKey, out seen))
            {
                seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                seenByContainer[containerKey] = seen;
                buttonsByContainer[containerKey] = new List<InteractiveCardActionInfo>();
            }
            if (!seen.Add(nm)) continue;

            InteractiveCardActionInfo act = new InteractiveCardActionInfo();
            act.Name = nm;
            act.Label = nm;
            act.Element = btn;
            if (ArrayContainsIgnoreCase(DismissibleNoticeButtonNames, nm))
            {
                act.Kind = "dismiss";
            }
            else if (ArrayContainsIgnoreCase(ConfirmPositiveButtons, nm))
            {
                act.Kind = "primary";
            }
            else
            {
                act.Kind = "secondary";
            }
            buttonsByContainer[containerKey].Add(act);
        }

        // Fail closed if zero or multiple ambiguous overlay containers have actionable buttons.
        if (buttonsByContainer.Count != 1) return null;

        string targetContainerKey = "";
        List<InteractiveCardActionInfo> overlayActions = null;
        foreach (KeyValuePair<string, List<InteractiveCardActionInfo>> kv in buttonsByContainer)
        {
            targetContainerKey = kv.Key;
            overlayActions = kv.Value;
        }
        if (overlayActions == null || overlayActions.Count == 0) return null;

        // Collect ALL text nodes belonging to this exact overlay container (including commands/paths without safety keywords).
        List<string> containerLines = new List<string>();
        if (textNodes != null)
        {
            for (int i = 0; i < textNodes.Count; i++)
            {
                IUIAutomationElement tn = textNodes[i];
                string t = SafeCachedName(tn).Trim();
                if (t.Length == 0) continue;
                string tnContainerKey;
                if (TryFindSafetyOverlayContainerKey(uia, root, tn, out tnContainerKey)
                    && string.Equals(tnContainerKey, targetContainerKey, StringComparison.Ordinal))
                {
                    if (containerLines.Count == 0 || !string.Equals(containerLines[containerLines.Count - 1], t, StringComparison.Ordinal))
                    {
                        containerLines.Add(t);
                    }
                }
            }
        }

        // Fail closed when the unique overlay container yields no readable body text; never fall back to global safety text.
        if (containerLines.Count == 0) return null;

        string fullDialogBody = string.Join("\n", containerLines.ToArray());

        bool allDismissible = true;
        for (int i = 0; i < overlayActions.Count; i++)
        {
            if (!string.Equals(overlayActions[i].Kind, "dismiss", StringComparison.Ordinal))
            {
                allDismissible = false;
                break;
            }
        }
        bool isHighRiskText = hasConfirmCard || ContainsAnySubstringIgnoreCase(fullDialogBody, HighRiskMarkers);

        InteractiveCardInfo card = new InteractiveCardInfo();
        if (allDismissible && !isHighRiskText)
        {
            card.Kind = "dismissible_notice";
            card.Title = "Gemini 桌面端提示";
            card.HighRisk = false;
        }
        else if (isHighRiskText)
        {
            card.Kind = "sensitive_confirm";
            card.Title = "高敏感权限确认";
            card.HighRisk = true;
        }
        else
        {
            card.Kind = "unknown_dialog";
            card.Title = "检测到桌面端弹窗";
            card.HighRisk = true;
        }

        card.FullBodyForFingerprint = fullDialogBody;
        card.Body = Truncate(fullDialogBody, 1000);
        card.Actions = overlayActions;
        card.Fingerprint = ComputeCardFingerprint(card);
        return card;
    }

    private static string ComputeCardFingerprint(InteractiveCardInfo card)
    {
        StringBuilder sb = new StringBuilder();
        sb.Append(card.Kind ?? "").Append('\n');
        sb.Append(card.Title ?? "").Append('\n');
        string fingerprintBody = !string.IsNullOrEmpty(card.FullBodyForFingerprint)
            ? card.FullBodyForFingerprint
            : (card.Body ?? "");
        sb.Append(NormalizeLineEndings(fingerprintBody)).Append('\n');
        for (int s = 0; s < card.Steps.Count; s++)
        {
            sb.Append(NormalizeLineEndings(card.Steps[s] ?? "")).Append('\n');
        }
        for (int i = 0; i < card.Actions.Count; i++)
        {
            sb.Append(card.Actions[i].Name ?? "")
              .Append(card.Actions[i].Selected ? ":1" : ":0")
              .Append('|');
        }
        return ComputeSha256Hex(sb.ToString()).Substring(0, 24);
    }

    private static string BuildInteractiveCardsJson(List<InteractiveCardInfo> cards)
    {
        if (cards == null || cards.Count == 0) return "[]";
        StringBuilder sb = new StringBuilder();
        sb.Append("[");
        for (int i = 0; i < cards.Count; i++)
        {
            InteractiveCardInfo c = cards[i];
            if (i > 0) sb.Append(",");
            sb.Append("{");
            sb.Append("\"fingerprint\":").Append(JsonStr(c.Fingerprint)).Append(",");
            sb.Append("\"kind\":").Append(JsonStr(c.Kind)).Append(",");
            sb.Append("\"title\":").Append(JsonStr(c.Title)).Append(",");
            sb.Append("\"body\":").Append(JsonStr(c.Body)).Append(",");
            sb.Append("\"high_risk\":").Append(JsonBool(c.HighRisk)).Append(",");
            sb.Append("\"allows_custom_input\":").Append(JsonBool(c.AllowsCustomInput)).Append(",");
            sb.Append("\"custom_input_placeholder\":").Append(JsonStr(c.CustomInputPlaceholder ?? "")).Append(",");
            sb.Append("\"steps\":[");
            for (int s = 0; s < c.Steps.Count; s++)
            {
                if (s > 0) sb.Append(",");
                sb.Append(JsonStr(c.Steps[s]));
            }
            sb.Append("],\"actions\":[");
            for (int a = 0; a < c.Actions.Count; a++)
            {
                InteractiveCardActionInfo act = c.Actions[a];
                if (a > 0) sb.Append(",");
                sb.Append("{");
                sb.Append("\"name\":").Append(JsonStr(act.Name)).Append(",");
                sb.Append("\"label\":").Append(JsonStr(act.Label)).Append(",");
                sb.Append("\"kind\":").Append(JsonStr(act.Kind));
                if (act.Index > 0)
                {
                    sb.Append(",\"index\":").Append(act.Index.ToString(CultureInfo.InvariantCulture));
                }
                if (act.Selected)
                {
                    sb.Append(",\"selected\":true");
                }
                sb.Append("}");
            }
            sb.Append("]}");
        }
        sb.Append("]");
        return sb.ToString();
    }

    private static string InferModelTier(string label)
    {
        if (string.IsNullOrEmpty(label)) return "";
        string lower = label.ToLowerInvariant();
        if (lower.Contains("helium") || lower.Contains("everyday") || lower.Contains("fast") || lower.Contains("日常")) return "helium";
        if (lower.Contains("neon") || lower.Contains("deeper") || lower.Contains("thinking") || lower.Contains("深入")) return "neon";
        if (lower.Contains("carbon") || lower.Contains("code") || lower.Contains("complex") || lower.Contains("pro") || lower.Contains("代码")) return "carbon";
        if (lower.Contains("auto") || lower.Contains("自动")) return "auto";
        return "";
    }

    private static IUIAutomationElement FindModelPickerButton(IUIAutomation2 uia, IUIAutomationElement root)
    {
        IUIAutomationCondition condBtn = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_ButtonControlTypeId);
        IUIAutomationElementArray btns = root.FindAll(TreeScope.TreeScope_Descendants, condBtn);
        if (btns == null) return null;
        for (int i = 0; i < btns.Length; i++)
        {
            IUIAutomationElement el = btns.GetElement(i);
            string nm = SafeName(el).Trim();
            if (string.IsNullOrEmpty(nm)) continue;
            if (ContainsAnySubstringIgnoreCase(nm, ModelPickerContextHints)
                || !string.IsNullOrEmpty(TryExtractDetectedModelFromButtonName(nm)))
            {
                return el;
            }
        }
        for (int i = 0; i < btns.Length; i++)
        {
            IUIAutomationElement el = btns.GetElement(i);
            string nm = SafeName(el).Trim();
            if (string.IsNullOrEmpty(nm) || nm.Length > 48) continue;
            if (!string.IsNullOrEmpty(InferModelTier(nm)))
            {
                return el;
            }
        }
        return null;
    }

    private static IUIAutomationElement FindToolsMenuButton(IUIAutomation2 uia, IUIAutomationElement root)
    {
        bool ignored;
        IUIAutomationElement btn = FindButtonByNamesCached(uia, root, ToolsMenuButtonNames, true, out ignored);
        return btn;
    }

    private static bool TryInvokeOrToggleNoFocus(IUIAutomationElement el)
    {
        if (el == null) return false;
        try
        {
            IUIAutomationExpandCollapsePattern ec = el.GetCurrentPattern(UIA_PatternIds.UIA_ExpandCollapsePatternId) as IUIAutomationExpandCollapsePattern;
            if (ec != null)
            {
                if (ec.CurrentExpandCollapseState == ExpandCollapseState.ExpandCollapseState_Collapsed)
                {
                    ec.Expand();
                    return true;
                }
            }
        }
        catch { }
        try
        {
            IUIAutomationInvokePattern inv = el.GetCurrentPattern(UIA_PatternIds.UIA_InvokePatternId) as IUIAutomationInvokePattern;
            if (inv != null)
            {
                inv.Invoke();
                return true;
            }
        }
        catch { }
        try
        {
            IUIAutomationTogglePattern tog = el.GetCurrentPattern(UIA_PatternIds.UIA_TogglePatternId) as IUIAutomationTogglePattern;
            if (tog != null)
            {
                tog.Toggle();
                return true;
            }
        }
        catch { }
        try
        {
            IUIAutomationSelectionItemPattern sel = el.GetCurrentPattern(UIA_PatternIds.UIA_SelectionItemPatternId) as IUIAutomationSelectionItemPattern;
            if (sel != null)
            {
                sel.Select();
                return true;
            }
        }
        catch { }
        return false;
    }

    private static void TryCollapseTriggerNoFocus(IUIAutomationElement triggerBtn, IntPtr hwnd)
    {
        if (triggerBtn == null) return;
        try
        {
            IUIAutomationExpandCollapsePattern ec = triggerBtn.GetCurrentPattern(UIA_PatternIds.UIA_ExpandCollapsePatternId) as IUIAutomationExpandCollapsePattern;
            if (ec != null)
            {
                ExpandCollapseState st = ec.CurrentExpandCollapseState;
                // Already collapsed: immediately return so we never re-open a menu that auto-closed on selection.
                if (st == ExpandCollapseState.ExpandCollapseState_Collapsed
                    || st == ExpandCollapseState.ExpandCollapseState_LeafNode)
                {
                    return;
                }
                ec.Collapse();
                try { PostMessage(hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }
                return;
            }
        }
        catch { }
        try
        {
            IUIAutomationTogglePattern tog = triggerBtn.GetCurrentPattern(UIA_PatternIds.UIA_TogglePatternId) as IUIAutomationTogglePattern;
            if (tog != null)
            {
                if (tog.CurrentToggleState == ToggleState.ToggleState_On)
                {
                    tog.Toggle();
                    try { PostMessage(hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }
                }
                return;
            }
        }
        catch { }
    }

    private static bool IsElementSelected(IUIAutomationElement el)
    {
        if (el == null) return false;
        try
        {
            IUIAutomationSelectionItemPattern sel = el.GetCurrentPattern(UIA_PatternIds.UIA_SelectionItemPatternId) as IUIAutomationSelectionItemPattern;
            if (sel != null && sel.CurrentIsSelected != 0) return true;
        }
        catch { }
        try
        {
            IUIAutomationTogglePattern tog = el.GetCurrentPattern(UIA_PatternIds.UIA_TogglePatternId) as IUIAutomationTogglePattern;
            if (tog != null && tog.CurrentToggleState == ToggleState.ToggleState_On) return true;
        }
        catch { }
        string nm = SafeName(el);
        return nm.IndexOf("Selected", StringComparison.OrdinalIgnoreCase) >= 0
            || nm.IndexOf("已选择", StringComparison.Ordinal) >= 0;
    }

    private static void CollectMenuOptions(
        IUIAutomation2 uia,
        IUIAutomationElement root,
        ControlsSnapshot controls)
    {
        IUIAutomationCondition condMenuItem = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_MenuItemControlTypeId);
        IUIAutomationCondition condListItem = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_ListItemControlTypeId);
        IUIAutomationCondition condRadio = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_RadioButtonControlTypeId);
        IUIAutomationCondition condBtn = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_ButtonControlTypeId);
        IUIAutomationCondition condAll = uia.CreateOrCondition(
            uia.CreateOrCondition(condMenuItem, condListItem),
            uia.CreateOrCondition(condRadio, condBtn));

        IUIAutomationElementArray items = root.FindAll(TreeScope.TreeScope_Descendants, condAll);
        if (items == null) return;

        HashSet<string> seenModels = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        HashSet<string> seenThinking = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        for (int i = 0; i < items.Length; i++)
        {
            IUIAutomationElement el = items.GetElement(i);
            string nm = SafeName(el).Trim();
            if (string.IsNullOrEmpty(nm) || nm.Length > 120) continue;

            string tier = InferModelTier(nm);
            int ctrlType = 0;
            try { ctrlType = el.CurrentControlType; } catch { }
            bool isMenuLike = ctrlType == UIA_ControlTypeIds.UIA_MenuItemControlTypeId
                || ctrlType == UIA_ControlTypeIds.UIA_ListItemControlTypeId
                || ctrlType == UIA_ControlTypeIds.UIA_RadioButtonControlTypeId;

            if (isMenuLike && !string.IsNullOrEmpty(tier) && seenModels.Add(nm))
            {
                ModelOptionInfo opt = new ModelOptionInfo();
                opt.Id = tier;
                opt.Label = nm;
                opt.Tier = tier;
                opt.Selected = IsElementSelected(el);
                opt.Element = el;
                controls.Models.Add(opt);
                if (opt.Selected && string.IsNullOrEmpty(controls.CurrentModel))
                {
                    controls.CurrentModel = nm;
                }
                continue;
            }

            if (isMenuLike && ArrayContainsIgnoreCase(ThinkingChoiceNames, nm) && seenThinking.Add(nm))
            {
                ThinkingOptionInfo th = new ThinkingOptionInfo();
                th.Id = nm.ToLowerInvariant();
                th.Label = nm;
                th.Selected = IsElementSelected(el);
                th.Element = el;
                controls.ThinkingLevels.Add(th);
                if (th.Selected)
                {
                    controls.ThinkingLevel = nm;
                }
            }
        }
    }

    private static string ResolveUiModeString(UiSnapshot snap)
    {
        if (snap == null) return "unknown";
        if (snap.IsTaskMode) return "task";
        if (snap.InChatMode) return "chat";
        return "unknown";
    }

    private static ControlsSnapshot ReadControlsUnderLock(IUIAutomation2 uia, IUIAutomationElement root, IntPtr hwnd, UiSnapshot baseSnap)
    {
        ControlsSnapshot controls = new ControlsSnapshot();
        controls.UiMode = ResolveUiModeString(baseSnap);
        controls.PageView = baseSnap != null ? (baseSnap.PageView ?? "unknown") : "unknown";
        controls.CurrentModel = baseSnap != null ? (baseSnap.DetectedModel ?? "") : "";
        controls.DeepResearchEnabled = baseSnap != null && baseSnap.DeepResearchEnabled;

        IUIAutomationElement modelBtn = FindModelPickerButton(uia, root);
        if (modelBtn != null)
        {
            string btnName = SafeName(modelBtn).Trim();
            if (string.IsNullOrEmpty(controls.CurrentModel))
            {
                controls.CurrentModel = !string.IsNullOrEmpty(TryExtractDetectedModelFromButtonName(btnName))
                    ? TryExtractDetectedModelFromButtonName(btnName)
                    : btnName;
            }
            bool expanded = TryInvokeOrToggleNoFocus(modelBtn);
            try
            {
                if (expanded)
                {
                    Thread.Sleep(160);
                    try { PostMessage(hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }
                    CollectMenuOptions(uia, root, controls);
                }
            }
            finally
            {
                if (expanded)
                {
                    TryCollapseTriggerNoFocus(modelBtn, hwnd);
                    Thread.Sleep(80);
                }
            }
        }

        IUIAutomationElement toolsBtn = FindToolsMenuButton(uia, root);
        controls.DeepResearchAvailable = controls.DeepResearchEnabled || toolsBtn != null;
        return controls;
    }

    private static string BuildControlsJson(string processInstanceId, ControlsSnapshot c, bool fgUnchanged)
    {
        StringBuilder sb = new StringBuilder();
        sb.Append("{");
        sb.Append("\"ok\":true,");
        sb.Append("\"process_instance_id\":").Append(JsonStr(processInstanceId)).Append(",");
        sb.Append("\"ui_mode\":").Append(JsonStr(c.UiMode ?? "unknown")).Append(",");
        sb.Append("\"page_view\":").Append(JsonStr(c.PageView ?? "unknown")).Append(",");
        sb.Append("\"current_model\":").Append(JsonStr(c.CurrentModel ?? "")).Append(",");
        sb.Append("\"thinking_level\":").Append(JsonStr(c.ThinkingLevel ?? "")).Append(",");
        sb.Append("\"deep_research_enabled\":").Append(JsonBool(c.DeepResearchEnabled)).Append(",");
        sb.Append("\"deep_research_available\":").Append(JsonBool(c.DeepResearchAvailable)).Append(",");
        sb.Append("\"foreground_unchanged\":").Append(JsonBool(fgUnchanged)).Append(",");
        sb.Append("\"models\":[");
        for (int i = 0; i < c.Models.Count; i++)
        {
            ModelOptionInfo m = c.Models[i];
            if (i > 0) sb.Append(",");
            sb.Append("{");
            sb.Append("\"id\":").Append(JsonStr(m.Id)).Append(",");
            sb.Append("\"label\":").Append(JsonStr(m.Label)).Append(",");
            sb.Append("\"tier\":").Append(JsonStr(m.Tier ?? "")).Append(",");
            sb.Append("\"selected\":").Append(JsonBool(m.Selected));
            sb.Append("}");
        }
        sb.Append("],\"thinking_levels\":[");
        for (int i = 0; i < c.ThinkingLevels.Count; i++)
        {
            ThinkingOptionInfo t = c.ThinkingLevels[i];
            if (i > 0) sb.Append(",");
            sb.Append("{");
            sb.Append("\"id\":").Append(JsonStr(t.Id)).Append(",");
            sb.Append("\"label\":").Append(JsonStr(t.Label)).Append(",");
            sb.Append("\"selected\":").Append(JsonBool(t.Selected));
            sb.Append("}");
        }
        sb.Append("]}");
        return sb.ToString();
    }

    private static string HandleListControls(string expectedInstanceId)
    {
        IntPtr fgBefore = GetForegroundWindow();
        GeminiWindowInfo win = InspectGeminiWindow();
        string gateCode;
        string gateMsg;
        if (!TryValidateWindowPreconditions(win, expectedInstanceId, out gateCode, out gateMsg))
        {
            return BuildSimpleErrorJson(gateCode, gateMsg);
        }
        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildSimpleErrorJson("uia_root_unavailable", "Unable to bind UIA root element.");
        }
        UiSnapshot snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
        if (!snap.InChatMode && !snap.IsTaskMode)
        {
            return BuildSimpleErrorJson("not_in_chat_mode", "Gemini desktop window is not in Chat or Task Mode.");
        }
        if (!string.Equals(snap.SafetyState, "ok", StringComparison.Ordinal) || snap.HasConfirmCard)
        {
            return BuildSimpleErrorJson("safety_blocked", "Gemini desktop window has an active safety wall or confirm dialog.");
        }
        ControlsSnapshot controls = null;
        if (!TryWithForegroundLock(delegate
        {
            controls = ReadControlsUnderLock(uia, root, win.Hwnd, snap);
        }))
        {
            return BuildSimpleErrorJson("foreground_lock_failed", "Unable to acquire foreground window lock; aborted controls read to prevent focus stealing.");
        }
        return BuildControlsJson(win.ProcessInstanceId, controls ?? new ControlsSnapshot(), GetForegroundWindow() == fgBefore);
    }

    private static string HandleSelectModel(string expectedInstanceId, string modelLabel, string modelTier, string thinkingLevel)
    {
        IntPtr fgBefore = GetForegroundWindow();
        if (string.IsNullOrWhiteSpace(modelLabel) && string.IsNullOrWhiteSpace(modelTier) && string.IsNullOrWhiteSpace(thinkingLevel))
        {
            return BuildSimpleErrorJson("invalid_model_request", "select_model requires model_label, model_tier, or thinking_level.");
        }
        GeminiWindowInfo win = InspectGeminiWindow();
        string gateCode;
        string gateMsg;
        if (!TryValidateWindowPreconditions(win, expectedInstanceId, out gateCode, out gateMsg))
        {
            return BuildSimpleErrorJson(gateCode, gateMsg);
        }
        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildSimpleErrorJson("uia_root_unavailable", "Unable to bind UIA root element.");
        }
        UiSnapshot snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
        if (!snap.InChatMode && !snap.IsTaskMode)
        {
            return BuildSimpleErrorJson("not_in_chat_mode", "Gemini desktop window is not in Chat or Task Mode.");
        }
        if (!string.Equals(snap.SafetyState, "ok", StringComparison.Ordinal) || snap.HasConfirmCard)
        {
            return BuildSimpleErrorJson("safety_blocked", "Gemini desktop window has an active safety wall or confirm dialog.");
        }

        string errCode = "";
        string errMsg = "";
        ControlsSnapshot finalControls = null;

        bool lockAcquired = TryWithForegroundLock(delegate
        {
            IUIAutomationElement modelBtn = FindModelPickerButton(uia, root);
            if (modelBtn == null)
            {
                errCode = "model_picker_not_found";
                errMsg = "Model picker button not found in Gemini desktop window.";
                return;
            }
            bool expanded = TryInvokeOrToggleNoFocus(modelBtn);
            try
            {
                if (!expanded)
                {
                    errCode = "model_picker_expand_failed";
                    errMsg = "Failed to expand model picker menu without focus.";
                    return;
                }
                Thread.Sleep(180);
                try { PostMessage(win.Hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }
                ControlsSnapshot scanned = new ControlsSnapshot();
                CollectMenuOptions(uia, root, scanned);

                if (!string.IsNullOrWhiteSpace(modelLabel) || !string.IsNullOrWhiteSpace(modelTier))
                {
                    ModelOptionInfo target = null;
                    if (!string.IsNullOrWhiteSpace(modelLabel))
                    {
                        // Match strictly by modelLabel (exact first, then substring); never fall back to modelTier.
                        for (int i = 0; i < scanned.Models.Count; i++)
                        {
                            ModelOptionInfo m = scanned.Models[i];
                            if (string.Equals(m.Label, modelLabel, StringComparison.OrdinalIgnoreCase))
                            {
                                target = m;
                                break;
                            }
                        }
                        if (target == null)
                        {
                            for (int i = 0; i < scanned.Models.Count; i++)
                            {
                                ModelOptionInfo m = scanned.Models[i];
                                if (!string.IsNullOrEmpty(m.Label)
                                    && m.Label.IndexOf(modelLabel, StringComparison.OrdinalIgnoreCase) >= 0)
                                {
                                    target = m;
                                    break;
                                }
                            }
                        }
                    }
                    else
                    {
                        for (int i = 0; i < scanned.Models.Count; i++)
                        {
                            ModelOptionInfo m = scanned.Models[i];
                            if (string.Equals(m.Tier, modelTier, StringComparison.OrdinalIgnoreCase))
                            {
                                target = m;
                                break;
                            }
                        }
                    }
                    if (target == null || target.Element == null)
                    {
                        errCode = "model_option_not_found";
                        errMsg = "Requested model option was not found in Gemini desktop menu.";
                        return;
                    }
                    if (!TryInvokeOrToggleNoFocus(target.Element))
                    {
                        errCode = "model_select_failed";
                        errMsg = "Unable to invoke model option without focus.";
                        return;
                    }
                    Thread.Sleep(140);
                }

                if (!string.IsNullOrWhiteSpace(thinkingLevel))
                {
                    ThinkingOptionInfo targetThinking = null;
                    for (int i = 0; i < scanned.ThinkingLevels.Count; i++)
                    {
                        if (string.Equals(scanned.ThinkingLevels[i].Label, thinkingLevel, StringComparison.OrdinalIgnoreCase)
                            || string.Equals(scanned.ThinkingLevels[i].Id, thinkingLevel, StringComparison.OrdinalIgnoreCase))
                        {
                            targetThinking = scanned.ThinkingLevels[i];
                            break;
                        }
                    }
                    if (targetThinking == null || targetThinking.Element == null)
                    {
                        errCode = "thinking_level_not_found";
                        errMsg = "Requested thinking level was not found in Gemini desktop menu.";
                        return;
                    }
                    if (!TryInvokeOrToggleNoFocus(targetThinking.Element))
                    {
                        errCode = "thinking_level_select_failed";
                        errMsg = "Unable to invoke thinking level option without focus.";
                        return;
                    }
                    Thread.Sleep(120);
                }
            }
            finally
            {
                if (expanded)
                {
                    TryCollapseTriggerNoFocus(modelBtn, win.Hwnd);
                    Thread.Sleep(80);
                }
            }

            UiSnapshot afterSnap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
            finalControls = ReadControlsUnderLock(uia, root, win.Hwnd, afterSnap);

            // Verify requested thinking level actually took effect.
            if (!string.IsNullOrWhiteSpace(thinkingLevel) && finalControls != null)
            {
                bool thinkingMatched = !string.IsNullOrEmpty(finalControls.ThinkingLevel)
                    && string.Equals(finalControls.ThinkingLevel, thinkingLevel, StringComparison.OrdinalIgnoreCase);
                if (!thinkingMatched)
                {
                    errCode = "thinking_level_verify_failed";
                    errMsg = "Thinking level did not change to the requested option.";
                    return;
                }
            }

            // Verify requested model actually took effect.
            if ((!string.IsNullOrWhiteSpace(modelLabel) || !string.IsNullOrWhiteSpace(modelTier)) && finalControls != null)
            {
                bool modelMatched = false;
                bool hasModelLabel = !string.IsNullOrWhiteSpace(modelLabel);
                if (!string.IsNullOrEmpty(finalControls.CurrentModel))
                {
                    if (hasModelLabel)
                    {
                        if (string.Equals(finalControls.CurrentModel, modelLabel, StringComparison.OrdinalIgnoreCase)
                            || finalControls.CurrentModel.IndexOf(modelLabel, StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            modelMatched = true;
                        }
                    }
                    else if (string.Equals(InferModelTier(finalControls.CurrentModel), modelTier, StringComparison.OrdinalIgnoreCase))
                    {
                        modelMatched = true;
                    }
                }
                for (int i = 0; !modelMatched && i < finalControls.Models.Count; i++)
                {
                    ModelOptionInfo m = finalControls.Models[i];
                    if (!m.Selected) continue;
                    if (hasModelLabel)
                    {
                        if (!string.IsNullOrEmpty(m.Label)
                            && (string.Equals(m.Label, modelLabel, StringComparison.OrdinalIgnoreCase)
                                || m.Label.IndexOf(modelLabel, StringComparison.OrdinalIgnoreCase) >= 0))
                        {
                            modelMatched = true;
                        }
                    }
                    else if (string.Equals(m.Tier, modelTier, StringComparison.OrdinalIgnoreCase))
                    {
                        modelMatched = true;
                    }
                }
                if (!modelMatched)
                {
                    errCode = "model_verify_failed";
                    errMsg = "Model selection did not change to the requested option.";
                    return;
                }
            }
        });

        if (!lockAcquired)
        {
            return BuildSimpleErrorJson("foreground_lock_failed", "Unable to acquire foreground window lock; aborted model switch to prevent focus stealing.");
        }
        if (!string.IsNullOrEmpty(errCode))
        {
            return BuildSimpleErrorJson(errCode, errMsg);
        }
        return BuildControlsJson(win.ProcessInstanceId, finalControls ?? new ControlsSnapshot(), GetForegroundWindow() == fgBefore);
    }

    private static string HandleToggleDeepResearch(string expectedInstanceId, bool hasDesired, bool desiredEnabled)
    {
        IntPtr fgBefore = GetForegroundWindow();
        GeminiWindowInfo win = InspectGeminiWindow();
        string gateCode;
        string gateMsg;
        if (!TryValidateWindowPreconditions(win, expectedInstanceId, out gateCode, out gateMsg))
        {
            return BuildSimpleErrorJson(gateCode, gateMsg);
        }
        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildSimpleErrorJson("uia_root_unavailable", "Unable to bind UIA root element.");
        }
        UiSnapshot snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
        if (!snap.InChatMode && !snap.IsTaskMode)
        {
            return BuildSimpleErrorJson("not_in_chat_mode", "Gemini desktop window is not in Chat or Task Mode.");
        }
        if (!string.Equals(snap.SafetyState, "ok", StringComparison.Ordinal) || snap.HasConfirmCard)
        {
            return BuildSimpleErrorJson("safety_blocked", "Gemini desktop window has an active safety wall or confirm dialog.");
        }
        bool targetEnabled = hasDesired ? desiredEnabled : !snap.DeepResearchEnabled;
        if (snap.DeepResearchEnabled == targetEnabled)
        {
            ControlsSnapshot already = new ControlsSnapshot();
            already.UiMode = ResolveUiModeString(snap);
            already.PageView = snap.PageView ?? "unknown";
            already.CurrentModel = snap.DetectedModel ?? "";
            already.DeepResearchEnabled = snap.DeepResearchEnabled;
            already.DeepResearchAvailable = true;
            return BuildControlsJson(win.ProcessInstanceId, already, GetForegroundWindow() == fgBefore);
        }

        string errCode = "";
        string errMsg = "";
        bool nowEnabled = snap.DeepResearchEnabled;

        bool lockAcquired = TryWithForegroundLock(delegate
        {
            bool ignored;
            IUIAutomationElement directBtn = FindButtonByNamesCached(uia, root, DeepResearchNames, true, out ignored);
            if (directBtn != null)
            {
                if (TryInvokeOrToggleNoFocus(directBtn))
                {
                    Thread.Sleep(160);
                    UiSnapshot afterDirect = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
                    nowEnabled = afterDirect.DeepResearchEnabled;
                    if (nowEnabled != targetEnabled)
                    {
                        errCode = "deep_research_verify_failed";
                        errMsg = "Deep research state did not change to the requested state.";
                    }
                    return;
                }
            }

            IUIAutomationElement toolsBtn = FindToolsMenuButton(uia, root);
            if (toolsBtn == null)
            {
                errCode = "tools_menu_not_found";
                errMsg = "Upload & tools menu button not found in Gemini desktop window.";
                return;
            }
            bool expanded = TryInvokeOrToggleNoFocus(toolsBtn);
            try
            {
                if (!expanded)
                {
                    errCode = "tools_menu_expand_failed";
                    errMsg = "Failed to expand Upload & tools menu without focus.";
                    return;
                }
                Thread.Sleep(180);
                try { PostMessage(win.Hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }

                IUIAutomationElement drItem = FindMenuOrButtonByNames(uia, root, DeepResearchNames);
                if (drItem == null)
                {
                    IUIAutomationElement moreBtn = FindMenuOrButtonByNames(uia, root, MoreToolsButtonNames);
                    if (moreBtn != null)
                    {
                        TryInvokeOrToggleNoFocus(moreBtn);
                        Thread.Sleep(180);
                        drItem = FindMenuOrButtonByNames(uia, root, DeepResearchNames);
                    }
                }
                if (drItem == null)
                {
                    errCode = "deep_research_not_found";
                    errMsg = "Deep research option was not found under Upload & tools.";
                    return;
                }
                if (!TryInvokeOrToggleNoFocus(drItem))
                {
                    errCode = "deep_research_toggle_failed";
                    errMsg = "Unable to invoke Deep research option without focus.";
                    return;
                }
                Thread.Sleep(160);
            }
            finally
            {
                if (expanded)
                {
                    TryCollapseTriggerNoFocus(toolsBtn, win.Hwnd);
                    Thread.Sleep(80);
                }
            }

            UiSnapshot afterSnap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
            nowEnabled = afterSnap.DeepResearchEnabled;
            if (nowEnabled != targetEnabled)
            {
                errCode = "deep_research_verify_failed";
                errMsg = "Deep research state did not change to the requested state.";
            }
        });

        if (!lockAcquired)
        {
            return BuildSimpleErrorJson("foreground_lock_failed", "Unable to acquire foreground window lock; aborted Deep research toggle to prevent focus stealing.");
        }
        if (!string.IsNullOrEmpty(errCode))
        {
            return BuildSimpleErrorJson(errCode, errMsg);
        }
        ControlsSnapshot updated = new ControlsSnapshot();
        updated.UiMode = ResolveUiModeString(snap);
        updated.PageView = snap.PageView ?? "unknown";
        updated.CurrentModel = snap.DetectedModel ?? "";
        updated.DeepResearchEnabled = nowEnabled;
        updated.DeepResearchAvailable = true;
        return BuildControlsJson(win.ProcessInstanceId, updated, GetForegroundWindow() == fgBefore);
    }

    private static string HandleSetMode(string expectedInstanceId, string targetMode)
    {
        IntPtr fgBefore = GetForegroundWindow();
        string normalized = (targetMode ?? "").Trim().ToLowerInvariant();
        if (normalized != "chat" && normalized != "task")
        {
            return BuildSimpleErrorJson("invalid_mode_request", "set_mode requires mode to be 'chat' or 'task'.");
        }
        GeminiWindowInfo win = InspectGeminiWindow();
        string gateCode;
        string gateMsg;
        if (!TryValidateWindowPreconditions(win, expectedInstanceId, out gateCode, out gateMsg))
        {
            return BuildSimpleErrorJson(gateCode, gateMsg);
        }
        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildSimpleErrorJson("uia_root_unavailable", "Unable to bind UIA root element.");
        }
        UiSnapshot snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
        if (!string.Equals(snap.SafetyState, "ok", StringComparison.Ordinal) || snap.HasConfirmCard)
        {
            return BuildSimpleErrorJson("safety_blocked", "Gemini desktop window has an active safety wall or confirm dialog.");
        }
        if (snap.Busy)
        {
            return BuildSimpleErrorJson("window_busy", "Cannot switch mode while Gemini desktop app is generating.");
        }
        bool alreadyTarget = (normalized == "chat" && snap.InChatMode && !snap.IsTaskMode)
            || (normalized == "task" && snap.IsTaskMode);
        if (alreadyTarget)
        {
            ControlsSnapshot currentControls = null;
            if (!TryWithForegroundLock(delegate
            {
                currentControls = ReadControlsUnderLock(uia, root, win.Hwnd, snap);
            }))
            {
                return BuildSimpleErrorJson("foreground_lock_failed", "Unable to acquire foreground window lock; aborted mode read to prevent focus stealing.");
            }
            return BuildControlsJson(win.ProcessInstanceId, currentControls ?? new ControlsSnapshot(), GetForegroundWindow() == fgBefore);
        }

        string errCode = "";
        string errMsg = "";
        ControlsSnapshot finalControls = null;
        bool lockAcquired = TryWithForegroundLock(delegate
        {
            IUIAutomationElement modeBtn = normalized == "task" ? snap.TaskBtn : snap.ChatBtn;
            if (modeBtn == null)
            {
                bool ignoredEnabled;
                modeBtn = FindButtonByNamesCached(uia, root, normalized == "task" ? TaskBtnNames : ChatBtnNames, false, out ignoredEnabled);
            }
            if (modeBtn == null)
            {
                errCode = "mode_button_not_found";
                errMsg = "Target mode button not found in Gemini desktop window.";
                return;
            }
            if (!TryInvokeOrToggleNoFocus(modeBtn))
            {
                errCode = "mode_switch_failed";
                errMsg = "Failed to invoke target mode button without focus.";
                return;
            }
            UiSnapshot afterSnap = snap;
            bool switched = false;
            for (int i = 0; i < 15; i++)
            {
                Thread.Sleep(100);
                afterSnap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
                if ((normalized == "chat" && afterSnap.InChatMode && !afterSnap.IsTaskMode)
                    || (normalized == "task" && afterSnap.IsTaskMode))
                {
                    switched = true;
                    break;
                }
            }
            if (!switched)
            {
                errCode = "mode_switch_verify_failed";
                errMsg = "Gemini desktop app did not switch to the requested mode.";
                return;
            }
            finalControls = ReadControlsUnderLock(uia, root, win.Hwnd, afterSnap);
        });

        if (!lockAcquired)
        {
            return BuildSimpleErrorJson("foreground_lock_failed", "Unable to acquire foreground window lock; aborted mode switch to prevent focus stealing.");
        }
        if (!string.IsNullOrEmpty(errCode))
        {
            return BuildSimpleErrorJson(errCode, errMsg);
        }
        return BuildControlsJson(win.ProcessInstanceId, finalControls ?? new ControlsSnapshot(), GetForegroundWindow() == fgBefore);
    }

    private static IUIAutomationElement FindMenuOrButtonByNames(IUIAutomation2 uia, IUIAutomationElement root, string[] names)
    {
        IUIAutomationCondition condMenuItem = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_MenuItemControlTypeId);
        IUIAutomationCondition condBtn = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_ButtonControlTypeId);
        IUIAutomationCondition condListItem = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_ListItemControlTypeId);
        IUIAutomationCondition cond = uia.CreateOrCondition(uia.CreateOrCondition(condMenuItem, condBtn), condListItem);

        IUIAutomationElementArray els = root.FindAll(TreeScope.TreeScope_Descendants, cond);
        if (els == null) return null;
        for (int i = 0; i < els.Length; i++)
        {
            IUIAutomationElement el = els.GetElement(i);
            string nm = SafeName(el).Trim();
            if (string.IsNullOrEmpty(nm)) continue;
            if (ContainsAnySubstringIgnoreCase(nm, names))
            {
                return el;
            }
        }
        return null;
    }

    private static string HandleClickCardAction(
        string expectedInstanceId,
        string expectedCardFingerprint,
        string buttonName,
        string customInputText,
        string expectedTranscriptFingerprint,
        string expectedPrompt,
        string baselineTail)
    {
        IntPtr fgBefore = GetForegroundWindow();
        if (string.IsNullOrWhiteSpace(expectedInstanceId)
            || string.IsNullOrWhiteSpace(expectedCardFingerprint)
            || string.IsNullOrWhiteSpace(buttonName))
        {
            return BuildSimpleErrorJson("missing_card_binding", "click_card_action requires expected_process_instance_id, expected_card_fingerprint, and button_name.");
        }
        if (IsForbiddenCardActionName(buttonName))
        {
            return BuildSimpleErrorJson("forbidden_action", "Persistent auto-approval buttons are strictly blocked.");
        }

        GeminiWindowInfo win = InspectGeminiWindow();
        string gateCode;
        string gateMsg;
        if (!TryValidateWindowPreconditions(win, expectedInstanceId, out gateCode, out gateMsg))
        {
            return BuildSimpleErrorJson(gateCode, gateMsg);
        }

        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildSimpleErrorJson("uia_root_unavailable", "Unable to bind UIA root element.");
        }

        UiSnapshot snap = InspectUiWithRetry(
            win.Hwnd,
            ref uia,
            ref root,
            true,
            expectedPrompt ?? "",
            expectedTranscriptFingerprint ?? "",
            baselineTail ?? "");
        if (!snap.InChatMode && !snap.IsTaskMode)
        {
            return BuildSimpleErrorJson("not_in_chat_mode", "Interactive card actions require Chat or Task Mode.");
        }
        if (string.Equals(snap.SafetyState, "captcha", StringComparison.Ordinal)
            || string.Equals(snap.SafetyState, "auth_wall", StringComparison.Ordinal)
            || string.Equals(snap.SafetyState, "rate_limited", StringComparison.Ordinal))
        {
            return BuildSimpleErrorJson("blocked_safety_wall", "Captcha, login wall, and rate limit dialogs must be handled directly in the official Gemini app.");
        }

        // Verify conversation ownership before locating or clicking any interactive card button.
        bool sessionOwnershipFailed = snap.SessionSwitched
            || (!string.IsNullOrEmpty(expectedPrompt) && !snap.PromptObserved)
            || (string.IsNullOrEmpty(expectedPrompt)
                && !string.IsNullOrEmpty(expectedTranscriptFingerprint)
                && !string.Equals(snap.TranscriptFingerprint, expectedTranscriptFingerprint, StringComparison.Ordinal));
        if (sessionOwnershipFailed)
        {
            return BuildSimpleErrorJson("session_switched", "Gemini desktop switched to another conversation; card action aborted.");
        }

        InteractiveCardInfo matchedCard = null;
        if (snap.InteractiveCards != null)
        {
            for (int i = 0; i < snap.InteractiveCards.Count; i++)
            {
                if (string.Equals(snap.InteractiveCards[i].Fingerprint, expectedCardFingerprint, StringComparison.OrdinalIgnoreCase))
                {
                    matchedCard = snap.InteractiveCards[i];
                    break;
                }
            }
        }
        if (matchedCard == null)
        {
            return BuildSimpleErrorJson("card_fingerprint_mismatch", "Target card changed or disappeared before click.");
        }

        InteractiveCardActionInfo matchedAction = null;
        for (int i = 0; i < matchedCard.Actions.Count; i++)
        {
            if (string.Equals(matchedCard.Actions[i].Name, buttonName.Trim(), StringComparison.Ordinal))
            {
                matchedAction = matchedCard.Actions[i];
                break;
            }
        }
        if (matchedAction == null || matchedAction.Element == null)
        {
            return BuildSimpleErrorJson("card_button_not_found", "Exact button_name was not found on the verified card.");
        }

        IUIAutomationInvokePattern inv = matchedAction.Element.GetCurrentPattern(UIA_PatternIds.UIA_InvokePatternId) as IUIAutomationInvokePattern;
        if (inv == null)
        {
            return BuildSimpleErrorJson("invoke_pattern_missing", "Card button does not support focusless InvokePattern.");
        }

        string customErr = "";
        bool lockAcquired = TryWithForegroundLock(delegate
        {
            if (!string.IsNullOrEmpty(customInputText))
            {
                if (!matchedCard.AllowsCustomInput || matchedCard.CustomInputElement == null)
                {
                    customErr = "Custom input is not supported on this card.";
                    return;
                }
                IUIAutomationValuePattern valPat = matchedCard.CustomInputElement.GetCurrentPattern(UIA_PatternIds.UIA_ValuePatternId) as IUIAutomationValuePattern;
                if (valPat == null)
                {
                    customErr = "Card custom input does not support focusless ValuePattern.";
                    return;
                }
                valPat.SetValue(customInputText.Length > 2000 ? customInputText.Substring(0, 2000) : customInputText);
                Thread.Sleep(60);
            }
            // Single focusless InvokePattern trigger, strictly zero retry loops.
            inv.Invoke();
            try { PostMessage(win.Hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }
        });

        if (!lockAcquired)
        {
            return BuildSimpleErrorJson("foreground_lock_failed", "Unable to acquire foreground window lock; aborted card action to prevent focus stealing.");
        }
        if (!string.IsNullOrEmpty(customErr))
        {
            return BuildSimpleErrorJson("custom_input_failed", customErr);
        }

        Thread.Sleep(120);
        UiSnapshot afterClickSnap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
        return "{"
            + "\"ok\":true,"
            + "\"foreground_unchanged\":" + JsonBool(GetForegroundWindow() == fgBefore) + ","
            + "\"transcript_fingerprint\":" + JsonStr(afterClickSnap.TranscriptFingerprint ?? snap.TranscriptFingerprint ?? "") + ","
            + "\"interactive_cards\":" + BuildInteractiveCardsJson(afterClickSnap.InteractiveCards)
            + "}";
    }

    private static bool GetDictBool(Dictionary<string, object> dict, string key, out bool hasValue)
    {
        hasValue = false;
        object val;
        if (dict == null || !dict.TryGetValue(key, out val) || val == null) return false;
        if (val is bool)
        {
            hasValue = true;
            return (bool)val;
        }
        bool parsed;
        if (bool.TryParse(Convert.ToString(val, CultureInfo.InvariantCulture), out parsed))
        {
            hasValue = true;
            return parsed;
        }
        return false;
    }
}
