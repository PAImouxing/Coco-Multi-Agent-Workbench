using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using UIAutomationClient;

/// <summary>
/// Coco Wave 2B native Windows UI Automation helper for low-frequency human-initiated Chat Mode
/// bridging with the official Gemini desktop app.
///
/// Security & ToS invariants:
///   - Zero network imports, zero disk logging of message bodies, zero clipboard/keyboard/mouse simulation.
///   - Rejects CLI prompt arguments; only accepts `--stdio-json-frame --parent-pid <pid>`.
///   - Verifies real parent PID via Win32 Toolhelp snapshot and exits on stdin EOF.
///   - Chat Mode only: never switches modes, never clicks confirmation cards, never picks models.
///   - Single InvokePattern.Invoke() send with zero retry loops.
///   - Dual virtual desktop check: IVirtualDesktopManager.IsWindowOnCurrentVirtualDesktop == false AND DWMWA_CLOAKED != 0.
///   - Real process executable verification + WinVerifyTrust Authenticode check for Google LLC.
/// </summary>
internal static partial class CocoGeminiBridge
{
    private const int ProtocolVersion = 1;
    private const int MaxRequestBytes = 65536;
    private const int MaxResponseBytes = 524288;
    private const int MaxPromptChars = 8000;

    private const int DWMWA_CLOAKED = 14;
    private const int GWL_STYLE = -16;
    private const int GWL_EXSTYLE = -20;
    private const uint GW_OWNER = 4;
    private const uint WS_CAPTION = 0x00C00000;
    private const uint WS_THICKFRAME = 0x00040000;
    private const uint WS_MINIMIZEBOX = 0x00020000;
    private const uint WS_MAXIMIZEBOX = 0x00010000;
    private const uint WS_EX_TOPMOST = 0x00000008;
    private const uint WS_EX_TOOLWINDOW = 0x00000080;
    private const uint WS_EX_NOACTIVATE = 0x08000000;
    private const int MaxDetectedModelChars = 64;
    private const uint WM_NULL = 0x0000;
    private const uint TH32CS_SNAPPROCESS = 0x00000002;
    private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    private const int UIA_LandmarkTypePropertyId = 30157;
    private const int UIA_MainLandmarkTypeId = 80002;
    private const int UIA_AriaRolePropertyId = 30101;
    private const int UIA_LiveSettingPropertyId = 30135;
    private const int UIA_StatusBarControlTypeId = 50019;
    private const int UIA_ToolTipControlTypeId = 50022;
    private const int UIA_DocumentControlTypeId = 50030;
    private const int UIA_WindowControlTypeId = 50032;
    private const int UIA_PaneControlTypeId = 50033;
    private const long SignatureCacheTtlTicks = 5L * 60L * TimeSpan.TicksPerSecond;

    private const uint WTD_UI_NONE = 2;
    private const uint WTD_REVOKE_NONE = 0;
    private const uint WTD_CHOICE_FILE = 1;
    private const uint WTD_STATEACTION_VERIFY = 1;
    private const uint WTD_STATEACTION_CLOSE = 2;

    private static readonly Guid WINTRUST_ACTION_GENERIC_VERIFY_V2 =
        new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE");

    private static readonly string[] TaskBtnNames = { "任务", "Task", "Tasks" };
    private static readonly string[] ChatBtnNames = { "对话", "Chat" };
    private static readonly string[] SendBtnNames = { "发送", "发送消息", "Send", "Send message", "Send prompt", "Submit", "提交" };
    private static readonly string[] StopBtnNames = { "停止", "停止回答", "停止生成", "停止任务", "取消任务", "Stop", "Stop response", "Stop generating", "Stop task", "Cancel task" };
    private static readonly string[] NonStopButtonClassHints = { "card-button", "suggestion", "prompt-chip", "starter", "zero-state", "chip" };
    private static readonly string[] TaskCancelledMarkers = { "任务已取消", "已取消任务", "Task cancelled", "Task canceled", "Cancelled by user" };
    private static readonly string[] TaskFailedMarkers = { "任务失败", "任务未能完成", "执行失败", "Task failed", "Could not complete task", "Unable to complete task" };
    private static readonly string[] TaskCompletedMarkers = { "任务已完成", "已完成任务", "Task completed", "Task complete" };
    private static readonly string[] TaskRunningMarkers = { "正在执行", "正在运行", "执行步骤", "Running task", "Working on", "Executing step" };
    private static readonly string[] TaskPlaceholders = { "描述任务", "Describe a task", "Describe your task" };
    private static readonly string[] ChatBlankPlaceholders = { "问问 Gemini", "Ask Gemini", "接着提问", "Ask a follow-up" };
    private static readonly string[] AllBlankPlaceholders = { "描述任务", "Describe a task", "Describe your task", "问问 Gemini", "Ask Gemini", "接着提问", "Ask a follow-up" };
    private static readonly string[] ReplyMarkers = { "Gemini 说", "Gemini said" };

    private static readonly string[] ConfirmCardMarkers = {
        "要运行吗", "是否允许", "允许一次", "始终允许", "需要你的批准", "需要您的批准",
        "Do you want to run", "Allow once", "Always allow", "wants to run", "requires your approval", "Approve or deny"
    };
    private static readonly string[] ConfirmPositiveButtons = {
        "允许", "允许一次", "始终允许", "同意", "批准", "继续",
        "Allow", "Allow once", "Always allow", "Approve", "Run", "Continue"
    };
    private static readonly string[] ConfirmNegativeButtons = {
        "拒绝", "不允许", "取消",
        "Deny", "Decline", "Reject", "Cancel"
    };
    private static readonly string[] CaptchaMarkers = {
        "reCAPTCHA", "人机身份验证", "证明您不是机器人", "verify you are human", "I'm not a robot", "unusual traffic"
    };
    private static readonly string[] AuthWallMarkers = {
        "登录 Google 账号", "使用 Google 账号登录", "选择账号", "Sign in to Gemini", "Sign in with Google", "Choose an account"
    };
    private static readonly string[] RateLimitMarkers = {
        "已达到上限", "达到使用限制", "请求过多", "请稍后再试", "已超出配额",
        "You've reached your limit", "reached your usage limit", "Too many requests", "Try again later", "rate limit", "quota exceeded"
    };
    private static readonly string[] ChatBodyClassHints = {
        "user-query", "query-text", "query-content", "model-response", "response-container",
        "response-content", "message-content", "markdown", "code-block", "chat-message",
        "chat-history", "conversation-turn", "conversation-container", "turn-content",
        "message-bubble", "user-message", "assistant-message", "prose", "ql-editor"
    };
    private static readonly string[] SafetyOverlayClassHints = {
        "dialog", "modal", "overlay", "cdk-overlay", "snackbar", "toast", "alert",
        "banner", "captcha", "recaptcha", "auth-wall", "signin", "sign-in",
        "rate-limit", "quota", "warning-bar", "error-bar", "notification",
        "permission", "confirm-card"
    };
    private static readonly string[] SafetyOverlayRoles = {
        "alert", "alertdialog", "dialog", "status", "banner"
    };
    // Why: never match bare "Mini" as a substring because the main window title "Gemini" contains "mini".
    private static readonly string[] AuxiliaryWindowTitleHints = {
        "mini chat", "gemini mini", "mini-chat", "quick chat", "quick ask"
    };
    private static readonly string[] ModelPickerContextHints = {
        "mode", "model", "picker", "模式", "模型"
    };

    [ComImport]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    [Guid("A5CD92FF-29BE-454C-8D04-D82879FB3F1B")]
    private interface IVirtualDesktopManager
    {
        int IsWindowOnCurrentVirtualDesktop(IntPtr topLevelWindow, out bool onCurrentDesktop);
        int GetWindowDesktopId(IntPtr topLevelWindow, out Guid desktopId);
        int MoveWindowToDesktop(IntPtr topLevelWindow, ref Guid desktopId);
    }

    [ComImport]
    [Guid("AA509086-5CA9-4C25-8F95-589D3C07B48A")]
    private class VirtualDesktopManagerCom
    {
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct PROCESSENTRY32
    {
        public uint dwSize;
        public uint cntUsage;
        public uint th32ProcessID;
        public IntPtr th32DefaultHeapID;
        public uint th32ModuleID;
        public uint cntThreads;
        public uint th32ParentProcessID;
        public int pcPriClassBase;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szExeFile;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct FILETIME
    {
        public uint dwLowDateTime;
        public uint dwHighDateTime;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WINTRUST_FILE_INFO
    {
        public uint cbStruct;
        public IntPtr pcwszFilePath;
        public IntPtr hFile;
        public IntPtr pgKnownSubject;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WINTRUST_DATA
    {
        public uint cbStruct;
        public IntPtr pPolicyCallbackData;
        public IntPtr pSIPClientData;
        public uint dwUIChoice;
        public uint fdwRevocationChecks;
        public uint dwUnionChoice;
        public IntPtr pFile;
        public uint dwStateAction;
        public IntPtr hWVTStateData;
        public IntPtr pwszURLReference;
        public uint dwProvFlags;
        public uint dwUIContext;
        public IntPtr pSignatureSettings;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool Process32First(IntPtr hSnapshot, ref PROCESSENTRY32 lppe);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool Process32Next(IntPtr hSnapshot, ref PROCESSENTRY32 lppe);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool QueryFullProcessImageName(IntPtr hProcess, uint dwFlags, StringBuilder lpExeName, ref uint lpdwSize);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetProcessTimes(IntPtr hProcess, out FILETIME lpCreationTime, out FILETIME lpExitTime, out FILETIME lpKernelTime, out FILETIME lpUserTime);

    [StructLayout(LayoutKind.Sequential)]
    private struct WIN32_RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out WIN32_RECT lpRect);

    [DllImport("user32.dll", EntryPoint = "GetWindowLong")]
    private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")]
    private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    [DllImport("wintrust.dll", ExactSpelling = true, SetLastError = false, CharSet = CharSet.Unicode)]
    private static extern int WinVerifyTrust(IntPtr hwnd, [MarshalAs(UnmanagedType.LPStruct)] Guid pgActionID, ref WINTRUST_DATA pWVTData);

    private sealed class WindowCandidate
    {
        public IntPtr Hwnd;
        public int Pid;
        public bool IsVisible;
        public bool IsMinimized;
        public bool HasOwner;
        public string Title = "";
        public string ClassName = "";
        public long Style;
        public long ExStyle;
        public int Width;
        public int Height;
    }

    private sealed class GeminiWindowInfo
    {
        public bool WindowFound;
        public bool MultipleWindows;
        public IntPtr Hwnd;
        public int Pid;
        public string ProcessInstanceId;
        public string ExecutablePath;
        public bool IsAppExecutable;
        public bool SignatureValid;
        public string SignatureSubject;
        public string SignatureError;
        public bool Minimized;
        public int Cloaked;
        public bool VirtualDesktopChecked;
        public bool OnCurrentVirtualDesktop;
        public bool IsolatedOtherDesktop;
        public double TotalMemoryMb;
        public int ProcessCount;
    }

    private sealed class UiSnapshot
    {
        public IUIAutomationElement Editor;
        public IUIAutomationElement ChatBtn;
        public IUIAutomationElement TaskBtn;
        public IUIAutomationElement SendBtn;
        public IUIAutomationElement StopBtn;
        public string BusySignalReason = "none";
        public bool EditorFound;
        public bool EditorEmpty;
        public string EditorPlaceholder;
        public string ChatButtonState;
        public string TaskButtonState;
        public bool IsTaskMode;
        public bool InChatMode;
        public bool Busy;
        public bool SendButtonReady;
        public bool HasConfirmCard;
        public string SafetyState;
        public string SafetyReason;
        public string TranscriptFingerprint;
        public string DetectedModel = "";
        public string BaselineTail;
        public string ReplyText;
        public int TextLength;
        public bool PromptObserved;
        public bool SessionSwitched;
        public string PageView = "unknown";
        public string NonChatPageName = "";
        public bool DeepResearchEnabled;
        public string TaskStatus = "none";
        public string TaskProgress = "";
        public List<InteractiveCardInfo> InteractiveCards = new List<InteractiveCardInfo>();
    }

    private sealed class SignatureCacheEntry
    {
        public int Pid;
        public long CreationTicks;
        public string ExePath;
        public long FileLength;
        public long LastWriteUtcTicks;
        public bool Valid;
        public string Subject;
        public string Error;
        public long CachedAtUtcTicks;
    }

    private sealed class ReplyChangeEventHandler : IUIAutomationStructureChangedEventHandler, IUIAutomationPropertyChangedEventHandler
    {
        private readonly ManualResetEventSlim _signal;

        public ReplyChangeEventHandler(ManualResetEventSlim signal)
        {
            _signal = signal;
        }

        public void HandleStructureChangedEvent(IUIAutomationElement sender, StructureChangeType changeType, int[] runtimeId)
        {
            try
            {
                if (_signal != null && !_signal.IsSet)
                {
                    _signal.Set();
                }
            }
            catch
            {
            }
        }

        public void HandlePropertyChangedEvent(IUIAutomationElement sender, int propertyId, object newValue)
        {
            try
            {
                if (_signal != null && !_signal.IsSet)
                {
                    _signal.Set();
                }
            }
            catch
            {
            }
        }
    }

    // Lazily reused in-process UIA singleton (AutoSetFocus=0) and process-bound Authenticode cache.
    private static IUIAutomation2 _cachedUia;
    private static SignatureCacheEntry _signatureCache;

    [STAThread]
    private static int Main(string[] args)
    {
        int expectedParentPid;
        if (!TryParseStrictArgs(args, out expectedParentPid))
        {
            return 2;
        }

        int actualParentPid;
        if (!TryGetRealParentPid(Process.GetCurrentProcess().Id, out actualParentPid) || actualParentPid != expectedParentPid)
        {
            return 3;
        }

        Stream input = Console.OpenStandardInput();
        Stream output = Console.OpenStandardOutput();
        JavaScriptSerializer serializer = new JavaScriptSerializer();
        serializer.MaxJsonLength = MaxResponseBytes;

        while (true)
        {
            string requestJson;
            int readStatus = ReadLengthPrefixedFrame(input, out requestJson);
            if (readStatus == 0)
            {
                return 0;
            }
            if (readStatus < 0)
            {
                WriteLengthPrefixedFrame(output, BuildSimpleErrorJson("invalid_frame", "Invalid or oversized JSON frame."));
                return 4;
            }

            string responseJson;
            try
            {
                Dictionary<string, object> req = serializer.Deserialize<Dictionary<string, object>>(requestJson);
                if (req == null)
                {
                    responseJson = BuildSimpleErrorJson("invalid_json", "Empty JSON object.");
                }
                else
                {
                    responseJson = HandleRequest(req, actualParentPid);
                }
            }
            catch (Exception ex)
            {
                responseJson = BuildSimpleErrorJson("internal_error", ex.GetType().Name + ": " + ex.Message);
            }

            if (!WriteLengthPrefixedFrame(output, responseJson))
            {
                return 0;
            }
        }
    }

    private static bool TryParseStrictArgs(string[] args, out int parentPid)
    {
        parentPid = 0;
        if (args == null || args.Length != 3)
        {
            return false;
        }
        if (!string.Equals(args[0], "--stdio-json-frame", StringComparison.Ordinal))
        {
            return false;
        }
        if (!string.Equals(args[1], "--parent-pid", StringComparison.Ordinal))
        {
            return false;
        }
        int parsed;
        if (!int.TryParse(args[2], NumberStyles.None, CultureInfo.InvariantCulture, out parsed) || parsed <= 0)
        {
            return false;
        }
        parentPid = parsed;
        return true;
    }

    private static bool TryGetRealParentPid(int selfPid, out int parentPid)
    {
        parentPid = 0;
        IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if (snap == IntPtr.Zero || snap == new IntPtr(-1))
        {
            return false;
        }
        try
        {
            PROCESSENTRY32 pe = new PROCESSENTRY32();
            pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
            if (!Process32First(snap, ref pe))
            {
                return false;
            }
            do
            {
                if ((int)pe.th32ProcessID == selfPid)
                {
                    parentPid = (int)pe.th32ParentProcessID;
                    return parentPid > 0;
                }
            }
            while (Process32Next(snap, ref pe));
            return false;
        }
        finally
        {
            CloseHandle(snap);
        }
    }

    private static int ReadLengthPrefixedFrame(Stream stream, out string payload)
    {
        payload = null;
        byte[] header = new byte[4];
        int headerRead = ReadExact(stream, header, 0, 4);
        if (headerRead == 0)
        {
            return 0;
        }
        if (headerRead < 4)
        {
            return -1;
        }
        uint len = ((uint)header[0] << 24) | ((uint)header[1] << 16) | ((uint)header[2] << 8) | header[3];
        if (len == 0 || len > MaxRequestBytes)
        {
            return -1;
        }
        byte[] body = new byte[len];
        int bodyRead = ReadExact(stream, body, 0, (int)len);
        if (bodyRead < (int)len)
        {
            return -1;
        }
        payload = Encoding.UTF8.GetString(body);
        return 1;
    }

    private static int ReadExact(Stream stream, byte[] buffer, int offset, int count)
    {
        int total = 0;
        while (total < count)
        {
            int n = stream.Read(buffer, offset + total, count - total);
            if (n <= 0)
            {
                break;
            }
            total += n;
        }
        return total;
    }

    private static bool WriteLengthPrefixedFrame(Stream stream, string json)
    {
        try
        {
            byte[] body = Encoding.UTF8.GetBytes(json ?? "{}");
            if (body.Length > MaxResponseBytes)
            {
                body = Encoding.UTF8.GetBytes(BuildSimpleErrorJson("response_too_large", "Response exceeded maximum frame length."));
            }
            uint len = (uint)body.Length;
            byte[] header = new byte[4];
            header[0] = (byte)((len >> 24) & 0xFF);
            header[1] = (byte)((len >> 16) & 0xFF);
            header[2] = (byte)((len >> 8) & 0xFF);
            header[3] = (byte)(len & 0xFF);
            stream.Write(header, 0, 4);
            stream.Write(body, 0, body.Length);
            stream.Flush();
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static string HandleRequest(Dictionary<string, object> req, int verifiedParentPid)
    {
        string action = GetDictString(req, "action").ToLowerInvariant();
        if (action == "ping")
        {
            return "{"
                + "\"ok\":true,"
                + "\"action\":\"ping\","
                + "\"protocol_version\":" + ProtocolVersion.ToString(CultureInfo.InvariantCulture) + ","
                + "\"pid\":" + Process.GetCurrentProcess().Id.ToString(CultureInfo.InvariantCulture) + ","
                + "\"parent_pid\":" + verifiedParentPid.ToString(CultureInfo.InvariantCulture)
                + "}";
        }
        if (action == "probe")
        {
            return HandleProbe();
        }
        if (action == "prepare_and_write")
        {
            string text = GetDictString(req, "text");
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            string expectedFingerprint = GetDictString(req, "expected_transcript_fingerprint");
            string expectedUiMode = GetDictString(req, "expected_ui_mode");
            return HandlePrepareAndWrite(text, expectedInstance, expectedFingerprint, expectedUiMode);
        }
        if (action == "invoke_send_once")
        {
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            string expectedFingerprint = GetDictString(req, "expected_transcript_fingerprint");
            string expectedTextDigest = GetDictString(req, "expected_text_digest");
            string expectedUiMode = GetDictString(req, "expected_ui_mode");
            return HandleInvokeSendOnce(expectedInstance, expectedFingerprint, expectedTextDigest, expectedUiMode);
        }
        if (action == "clear_editor")
        {
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            string expectedFingerprint = GetDictString(req, "expected_transcript_fingerprint");
            string expectedTextDigest = GetDictString(req, "expected_text_digest");
            return HandleClearEditor(expectedInstance, expectedFingerprint, expectedTextDigest);
        }
        if (action == "poll_reply")
        {
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            string baselineFingerprint = GetDictString(req, "baseline_fingerprint");
            string expectedPrompt = GetDictString(req, "expected_prompt");
            string baselineTail = GetDictString(req, "baseline_tail");
            int waitMs = GetDictInt(req, "wait_ms", 0);
            if (waitMs < 0) waitMs = 0;
            if (waitMs > 2000) waitMs = 2000;
            int lastReplyLen = GetDictInt(req, "last_reply_len", -1);
            return HandlePollReply(expectedInstance, baselineFingerprint, expectedPrompt, baselineTail, waitMs, lastReplyLen);
        }
        if (action == "stop_generation")
        {
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            string baselineFingerprint = GetDictString(req, "baseline_fingerprint");
            string expectedPrompt = GetDictString(req, "expected_prompt");
            string baselineTail = GetDictString(req, "baseline_tail");
            return HandleStopGeneration(expectedInstance, baselineFingerprint, expectedPrompt, baselineTail);
        }
        if (action == "list_controls")
        {
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            return HandleListControls(expectedInstance);
        }
        if (action == "select_model")
        {
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            string modelLabel = GetDictString(req, "model_label");
            string modelTier = GetDictString(req, "model_tier");
            string thinkingLevel = GetDictString(req, "thinking_level");
            return HandleSelectModel(expectedInstance, modelLabel, modelTier, thinkingLevel);
        }
        if (action == "toggle_deep_research")
        {
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            bool hasDesired;
            bool desired = GetDictBool(req, "desired_enabled", out hasDesired);
            return HandleToggleDeepResearch(expectedInstance, hasDesired, desired);
        }
        if (action == "set_mode")
        {
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            string targetMode = GetDictString(req, "mode");
            return HandleSetMode(expectedInstance, targetMode);
        }
        if (action == "click_card_action")
        {
            string expectedInstance = GetDictString(req, "expected_process_instance_id");
            string expectedCardFingerprint = GetDictString(req, "expected_card_fingerprint");
            string buttonName = GetDictString(req, "button_name");
            string customInputText = GetDictString(req, "custom_input_text");
            string expectedTranscriptFingerprint = GetDictString(req, "expected_transcript_fingerprint");
            string expectedPrompt = GetDictString(req, "expected_prompt");
            string baselineTail = GetDictString(req, "baseline_tail");
            return HandleClickCardAction(
                expectedInstance,
                expectedCardFingerprint,
                buttonName,
                customInputText,
                expectedTranscriptFingerprint,
                expectedPrompt,
                baselineTail);
        }
        return BuildSimpleErrorJson("unknown_action", "Unsupported action: " + action);
    }

    private static void ResetUiaSingleton()
    {
        IUIAutomation2 old = _cachedUia;
        _cachedUia = null;
        if (old != null)
        {
            try { Marshal.ReleaseComObject(old); } catch { }
        }
    }

    private static IUIAutomation2 CreateUiaNoFocus()
    {
        if (_cachedUia != null)
        {
            return _cachedUia;
        }
        IUIAutomation2 uia = new CUIAutomation8();
        // Keep Gemini desktop app silently in background virtual desktop without stealing focus.
        uia.AutoSetFocus = 0;
        _cachedUia = uia;
        return uia;
    }

    private static bool TryAcquireUiaAndRoot(IntPtr hwnd, out IUIAutomation2 uia, out IUIAutomationElement root)
    {
        uia = null;
        root = null;
        for (int attempt = 0; attempt < 2; attempt++)
        {
            try
            {
                uia = CreateUiaNoFocus();
                root = GetRoot(uia, hwnd);
                return root != null;
            }
            catch (COMException)
            {
                ResetUiaSingleton();
                uia = null;
                root = null;
            }
        }
        return false;
    }

    private static UiSnapshot InspectUiWithRetry(IntPtr hwnd, ref IUIAutomation2 uia, ref IUIAutomationElement root, bool extractReply, string expectedPrompt, string baselineFingerprint, string baselineTail)
    {
        try
        {
            return InspectUi(uia, root, extractReply, expectedPrompt, baselineFingerprint, baselineTail);
        }
        catch (COMException)
        {
            ResetUiaSingleton();
            uia = CreateUiaNoFocus();
            root = GetRoot(uia, hwnd);
            if (root == null)
            {
                throw;
            }
            return InspectUi(uia, root, extractReply, expectedPrompt, baselineFingerprint, baselineTail);
        }
    }

    private static GeminiWindowInfo InspectGeminiWindow()
    {
        GeminiWindowInfo info = new GeminiWindowInfo();
        info.ProcessInstanceId = "";
        info.ExecutablePath = "";
        info.SignatureSubject = "";
        info.SignatureError = "";

        long totalBytes = 0;
        Process[] procs = Process.GetProcessesByName("Gemini");
        info.ProcessCount = procs.Length;
        HashSet<int> geminiPids = new HashSet<int>();

        for (int i = 0; i < procs.Length; i++)
        {
            Process p = procs[i];
            try
            {
                geminiPids.Add(p.Id);
                totalBytes += p.WorkingSet64;
            }
            catch
            {
            }
            finally
            {
                try { p.Dispose(); } catch { }
            }
        }

        info.TotalMemoryMb = Math.Round(totalBytes / (1024.0 * 1024.0), 1);
        if (geminiPids.Count == 0)
        {
            return info;
        }

        // Why: enumerate all top-level windows across every Gemini PID instead of relying on Process.MainWindowHandle,
        // so same-PID secondary main windows still trip MultipleWindows and same-PID Mini Chat overlays never mask the main window.
        List<WindowCandidate> candidates = new List<WindowCandidate>();
        EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
        {
            uint pid = 0;
            GetWindowThreadProcessId(hwnd, out pid);
            if (!geminiPids.Contains((int)pid))
            {
                return true;
            }
            bool visible = IsWindowVisible(hwnd);
            if (!visible)
            {
                return true;
            }
            WindowCandidate c = new WindowCandidate();
            c.Hwnd = hwnd;
            c.Pid = (int)pid;
            c.IsVisible = true;
            c.IsMinimized = IsIconic(hwnd);
            c.HasOwner = GetWindow(hwnd, GW_OWNER) != IntPtr.Zero;
            c.Title = GetWindowTitle(hwnd);
            c.ClassName = GetWindowClassName(hwnd);
            c.Style = GetWindowStyleLong(hwnd, GWL_STYLE);
            c.ExStyle = GetWindowStyleLong(hwnd, GWL_EXSTYLE);
            if (!c.IsMinimized)
            {
                WIN32_RECT rect;
                if (GetWindowRect(hwnd, out rect))
                {
                    c.Width = rect.Right - rect.Left;
                    c.Height = rect.Bottom - rect.Top;
                }
            }
            candidates.Add(c);
            return true;
        }, IntPtr.Zero);

        IntPtr targetHwnd;
        int targetPid;
        bool windowFound;
        bool multipleWindows;
        SelectPrimaryGeminiWindow(candidates.ToArray(), out targetHwnd, out targetPid, out windowFound, out multipleWindows);

        info.WindowFound = windowFound;
        info.MultipleWindows = multipleWindows;
        if (!windowFound || multipleWindows)
        {
            return info;
        }

        info.Hwnd = targetHwnd;
        info.Pid = targetPid;
        info.Minimized = IsIconic(info.Hwnd);

        int cloaked = 0;
        DwmGetWindowAttribute(info.Hwnd, DWMWA_CLOAKED, out cloaked, 4);
        info.Cloaked = cloaked;

        bool vdChecked;
        bool onCurrent;
        TryCheckVirtualDesktop(info.Hwnd, out vdChecked, out onCurrent);
        info.VirtualDesktopChecked = vdChecked;
        info.OnCurrentVirtualDesktop = onCurrent;
        // Dual verification: must be explicitly NOT on current virtual desktop AND DWM cloaked.
        info.IsolatedOtherDesktop = vdChecked && !onCurrent && cloaked != 0;

        string exePath;
        long creationTicks;
        ReadProcessIdentity(info.Pid, out exePath, out creationTicks);
        info.ExecutablePath = exePath ?? "";
        info.IsAppExecutable = IsRealGeminiAppExecutable(info.ExecutablePath);
        info.ProcessInstanceId = info.Pid.ToString(CultureInfo.InvariantCulture) + ":" + creationTicks.ToString(CultureInfo.InvariantCulture);

        bool sigValid;
        string sigSubject;
        string sigError;
        VerifyGoogleAuthenticodeCached(info.Pid, creationTicks, info.ExecutablePath, out sigValid, out sigSubject, out sigError);
        info.SignatureValid = sigValid;
        info.SignatureSubject = sigSubject ?? "";
        info.SignatureError = sigError ?? "";
        return info;
    }

    private static string GetWindowTitle(IntPtr hwnd)
    {
        try
        {
            StringBuilder sb = new StringBuilder(256);
            int len = GetWindowText(hwnd, sb, sb.Capacity);
            if (len > 0)
            {
                return sb.ToString(0, len).Trim();
            }
        }
        catch
        {
        }
        return "";
    }

    private static string GetWindowClassName(IntPtr hwnd)
    {
        try
        {
            StringBuilder sb = new StringBuilder(128);
            int len = GetClassName(hwnd, sb, sb.Capacity);
            if (len > 0)
            {
                return sb.ToString(0, len).Trim();
            }
        }
        catch
        {
        }
        return "";
    }

    private static long GetWindowStyleLong(IntPtr hwnd, int index)
    {
        try
        {
            if (IntPtr.Size == 8)
            {
                return GetWindowLongPtr64(hwnd, index).ToInt64();
            }
            return (long)GetWindowLong32(hwnd, index);
        }
        catch
        {
            return 0L;
        }
    }

    // Filter only windows with explicit auxiliary/overlay markers; never drop standard app windows by size alone.
    private static bool IsAuxiliaryWindowCandidate(WindowCandidate c)
    {
        if (c == null || !c.IsVisible)
        {
            return true;
        }

        string title = c.Title ?? "";
        if (!string.IsNullOrEmpty(title) && ContainsAnySubstringIgnoreCase(title, AuxiliaryWindowTitleHints))
        {
            return true;
        }

        bool isToolWindow = (c.ExStyle & (long)WS_EX_TOOLWINDOW) != 0;
        bool isNoActivate = (c.ExStyle & (long)WS_EX_NOACTIVATE) != 0;
        if (isToolWindow || isNoActivate || c.HasOwner)
        {
            return true;
        }

        bool hasStandardChrome = (c.Style & (long)(WS_CAPTION | WS_THICKFRAME | WS_MAXIMIZEBOX | WS_MINIMIZEBOX)) != 0;
        bool isTopMost = (c.ExStyle & (long)WS_EX_TOPMOST) != 0;
        // Why: Gemini's official Mini Chat overlay is a frameless WS_EX_TOPMOST window (no caption/thickframe/min/max chrome),
        // whereas real Gemini main windows carry standard desktop window chrome regardless of resized dimensions.
        if (isTopMost && !hasStandardChrome)
        {
            return true;
        }

        // Ignore invisible/1px untitled Chromium helper windows without standard chrome.
        if (string.IsNullOrEmpty(title) && !hasStandardChrome && !c.IsMinimized && (c.Width <= 1 || c.Height <= 1))
        {
            return true;
        }

        return false;
    }

    private static void SelectPrimaryGeminiWindow(
        WindowCandidate[] candidates,
        out IntPtr targetHwnd,
        out int targetPid,
        out bool windowFound,
        out bool multipleWindows)
    {
        targetHwnd = IntPtr.Zero;
        targetPid = 0;
        windowFound = false;
        multipleWindows = false;

        if (candidates == null || candidates.Length == 0)
        {
            return;
        }

        List<WindowCandidate> primary = new List<WindowCandidate>();
        for (int i = 0; i < candidates.Length; i++)
        {
            WindowCandidate c = candidates[i];
            if (c == null || c.Hwnd == IntPtr.Zero || !c.IsVisible)
            {
                continue;
            }
            if (!IsAuxiliaryWindowCandidate(c))
            {
                primary.Add(c);
            }
        }

        if (primary.Count == 0)
        {
            return;
        }
        if (primary.Count > 1)
        {
            windowFound = true;
            multipleWindows = true;
            return;
        }

        windowFound = true;
        targetHwnd = primary[0].Hwnd;
        targetPid = primary[0].Pid;
    }

    private static bool IsRealGeminiAppExecutable(string exePath)
    {
        if (string.IsNullOrEmpty(exePath))
        {
            return false;
        }
        string lower = exePath.Replace('/', '\\').ToLowerInvariant();
        if (!lower.EndsWith("\\gemini.exe", StringComparison.Ordinal))
        {
            return false;
        }
        return lower.IndexOf("\\app-", StringComparison.Ordinal) >= 0 || File.Exists(exePath);
    }

    private static void ReadProcessIdentity(int pid, out string exePath, out long creationTicks)
    {
        exePath = "";
        creationTicks = 0;
        IntPtr handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
        if (handle == IntPtr.Zero)
        {
            return;
        }
        try
        {
            StringBuilder sb = new StringBuilder(1024);
            uint cap = (uint)sb.Capacity;
            if (QueryFullProcessImageName(handle, 0, sb, ref cap))
            {
                exePath = sb.ToString();
            }
            FILETIME createTime, exitTime, kernelTime, userTime;
            if (GetProcessTimes(handle, out createTime, out exitTime, out kernelTime, out userTime))
            {
                creationTicks = (((long)createTime.dwHighDateTime) << 32) | createTime.dwLowDateTime;
            }
        }
        finally
        {
            CloseHandle(handle);
        }
    }

    private static void TryCheckVirtualDesktop(IntPtr hwnd, out bool checkedOk, out bool onCurrent)
    {
        checkedOk = false;
        onCurrent = true;
        IVirtualDesktopManager manager = null;
        try
        {
            manager = (IVirtualDesktopManager)(new VirtualDesktopManagerCom());
            bool flag;
            int hr = manager.IsWindowOnCurrentVirtualDesktop(hwnd, out flag);
            if (hr == 0)
            {
                checkedOk = true;
                onCurrent = flag;
            }
        }
        catch
        {
            checkedOk = false;
            onCurrent = true;
        }
        finally
        {
            if (manager != null)
            {
                try { Marshal.ReleaseComObject(manager); } catch { }
            }
        }
    }

    private static void VerifyGoogleAuthenticode(string filePath, out bool valid, out string subject, out string error)
    {
        valid = false;
        subject = "";
        error = "";
        if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath))
        {
            error = "executable_not_found";
            return;
        }

        IntPtr filePathPtr = IntPtr.Zero;
        IntPtr fileInfoPtr = IntPtr.Zero;
        try
        {
            filePathPtr = Marshal.StringToCoTaskMemUni(filePath);
            WINTRUST_FILE_INFO fileInfo = new WINTRUST_FILE_INFO();
            fileInfo.cbStruct = (uint)Marshal.SizeOf(typeof(WINTRUST_FILE_INFO));
            fileInfo.pcwszFilePath = filePathPtr;
            fileInfo.hFile = IntPtr.Zero;
            fileInfo.pgKnownSubject = IntPtr.Zero;

            fileInfoPtr = Marshal.AllocCoTaskMem(Marshal.SizeOf(typeof(WINTRUST_FILE_INFO)));
            Marshal.StructureToPtr(fileInfo, fileInfoPtr, false);

            WINTRUST_DATA data = new WINTRUST_DATA();
            data.cbStruct = (uint)Marshal.SizeOf(typeof(WINTRUST_DATA));
            data.dwUIChoice = WTD_UI_NONE;
            data.fdwRevocationChecks = WTD_REVOKE_NONE;
            data.dwUnionChoice = WTD_CHOICE_FILE;
            data.pFile = fileInfoPtr;
            data.dwStateAction = WTD_STATEACTION_VERIFY;

            int trustResult = WinVerifyTrust(IntPtr.Zero, WINTRUST_ACTION_GENERIC_VERIFY_V2, ref data);
            data.dwStateAction = WTD_STATEACTION_CLOSE;
            WinVerifyTrust(IntPtr.Zero, WINTRUST_ACTION_GENERIC_VERIFY_V2, ref data);

            if (trustResult != 0)
            {
                error = "wintrust_failed_0x" + trustResult.ToString("X8", CultureInfo.InvariantCulture);
                return;
            }

            X509Certificate cert = X509Certificate.CreateFromSignedFile(filePath);
            subject = cert != null ? (cert.Subject ?? "") : "";
            if (subject.IndexOf("Google LLC", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                valid = true;
            }
            else
            {
                error = "unexpected_signer";
            }
        }
        catch (Exception ex)
        {
            error = ex.GetType().Name;
        }
        finally
        {
            if (fileInfoPtr != IntPtr.Zero)
            {
                Marshal.FreeCoTaskMem(fileInfoPtr);
            }
            if (filePathPtr != IntPtr.Zero)
            {
                Marshal.FreeCoTaskMem(filePathPtr);
            }
        }
    }

    private static void VerifyGoogleAuthenticodeCached(int pid, long creationTicks, string filePath, out bool valid, out string subject, out string error)
    {
        bool metaOk = false;
        long fileLength = 0;
        long lastWriteUtcTicks = 0;
        if (!string.IsNullOrEmpty(filePath))
        {
            try
            {
                FileInfo fi = new FileInfo(filePath);
                if (fi.Exists)
                {
                    fileLength = fi.Length;
                    lastWriteUtcTicks = fi.LastWriteTimeUtc.Ticks;
                    metaOk = true;
                }
            }
            catch
            {
                metaOk = false;
            }
        }

        if (metaOk && _signatureCache != null)
        {
            long nowUtcTicks = DateTime.UtcNow.Ticks;
            if (_signatureCache.Pid == pid
                && _signatureCache.CreationTicks == creationTicks
                && string.Equals(_signatureCache.ExePath, filePath, StringComparison.OrdinalIgnoreCase)
                && _signatureCache.FileLength == fileLength
                && _signatureCache.LastWriteUtcTicks == lastWriteUtcTicks
                && nowUtcTicks >= _signatureCache.CachedAtUtcTicks
                && (nowUtcTicks - _signatureCache.CachedAtUtcTicks) < SignatureCacheTtlTicks)
            {
                valid = _signatureCache.Valid;
                subject = _signatureCache.Subject ?? "";
                error = _signatureCache.Error ?? "";
                return;
            }
        }

        VerifyGoogleAuthenticode(filePath, out valid, out subject, out error);
        if (metaOk)
        {
            SignatureCacheEntry entry = new SignatureCacheEntry();
            entry.Pid = pid;
            entry.CreationTicks = creationTicks;
            entry.ExePath = filePath;
            entry.FileLength = fileLength;
            entry.LastWriteUtcTicks = lastWriteUtcTicks;
            entry.Valid = valid;
            entry.Subject = subject ?? "";
            entry.Error = error ?? "";
            entry.CachedAtUtcTicks = DateTime.UtcNow.Ticks;
            _signatureCache = entry;
        }
        else
        {
            _signatureCache = null;
        }
    }

    private static IUIAutomationElement GetRoot(IUIAutomation2 uia, IntPtr hwnd)
    {
        if (uia == null || hwnd == IntPtr.Zero)
        {
            return null;
        }
        return uia.ElementFromHandle(hwnd);
    }

    private static UiSnapshot InspectUi(IUIAutomation2 uia, IUIAutomationElement root, bool extractReply, string expectedPrompt, string baselineFingerprint, string baselineTail)
    {
        UiSnapshot snap = new UiSnapshot();
        snap.EditorPlaceholder = "";
        snap.ChatButtonState = "missing";
        snap.TaskButtonState = "missing";
        snap.SafetyState = "ok";
        snap.SafetyReason = "";
        snap.TranscriptFingerprint = "";
        snap.DetectedModel = "";
        snap.BaselineTail = "";
        snap.ReplyText = "";

        IUIAutomationCacheRequest cacheReq = uia.CreateCacheRequest();
        cacheReq.TreeScope = TreeScope.TreeScope_Element;
        cacheReq.AddProperty(UIA_PropertyIds.UIA_ControlTypePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_NamePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_ClassNamePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_IsEnabledPropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_ToggleToggleStatePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_ValueValuePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_BoundingRectanglePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_RuntimeIdPropertyId);
        cacheReq.AddProperty(UIA_AriaRolePropertyId);
        cacheReq.AddProperty(UIA_LiveSettingPropertyId);

        IUIAutomationCondition condEdit = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_EditControlTypeId);
        IUIAutomationCondition condBtn = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_ButtonControlTypeId);
        IUIAutomationCondition condText = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_TextControlTypeId);
        IUIAutomationCondition condAll = uia.CreateOrCondition(uia.CreateOrCondition(condEdit, condBtn), condText);

        // Single batched UIA scan for Edit/Button/Text nodes to minimize cross-process COM roundtrips.
        IUIAutomationElementArray nodes = root.FindAllBuildCache(TreeScope.TreeScope_Descendants, condAll, cacheReq);

        IUIAutomationElement edit = null;
        IUIAutomationElement taskBtn = null;
        IUIAutomationElement chatBtn = null;
        bool sendBtnEnabled = false;
        List<string> confirmButtons = new List<string>();
        HashSet<string> seenConfirm = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        List<IUIAutomationElement> allButtons = new List<IUIAutomationElement>();
        List<IUIAutomationElement> allEdits = new List<IUIAutomationElement>();
        List<IUIAutomationElement> textNodes = new List<IUIAutomationElement>();

        if (nodes != null)
        {
            int count = nodes.Length;
            for (int i = 0; i < count; i++)
            {
                IUIAutomationElement el = nodes.GetElement(i);
                int ctrlType = SafeCachedControlType(el);
                if (ctrlType == UIA_ControlTypeIds.UIA_EditControlTypeId)
                {
                    allEdits.Add(el);
                    if (edit == null && IsGeminiEditorElement(SafeCachedClass(el), SafeCachedName(el)))
                    {
                        edit = el;
                    }
                }
                else if (ctrlType == UIA_ControlTypeIds.UIA_ButtonControlTypeId)
                {
                    allButtons.Add(el);
                    string nm = SafeCachedName(el).Trim();
                    if (string.IsNullOrEmpty(nm)) continue;

                    if (taskBtn == null && ArrayContainsIgnoreCase(TaskBtnNames, nm)) taskBtn = el;
                    if (chatBtn == null && ArrayContainsIgnoreCase(ChatBtnNames, nm)) chatBtn = el;
                    if (snap.SendBtn == null && ArrayContainsIgnoreCase(SendBtnNames, nm))
                    {
                        snap.SendBtn = el;
                        sendBtnEnabled = SafeCachedIsEnabled(el);
                    }
                    if (ArrayContainsIgnoreCase(ConfirmPositiveButtons, nm) || ArrayContainsIgnoreCase(ConfirmNegativeButtons, nm))
                    {
                        if (SafeCachedIsEnabled(el) && seenConfirm.Add(nm))
                        {
                            confirmButtons.Add(nm);
                        }
                    }
                    if (string.IsNullOrEmpty(snap.DetectedModel))
                    {
                        string detectedModel = TryExtractDetectedModelFromButtonName(nm);
                        if (!string.IsNullOrEmpty(detectedModel))
                        {
                            snap.DetectedModel = detectedModel;
                        }
                    }
                }
                else if (ctrlType == UIA_ControlTypeIds.UIA_TextControlTypeId)
                {
                    textNodes.Add(el);
                }
            }
        }

        snap.Editor = edit;
        snap.ChatBtn = chatBtn;
        snap.TaskBtn = taskBtn;
        snap.EditorFound = (edit != null);
        string editorVal = ReadEditorValueCached(edit);
        snap.EditorPlaceholder = Truncate(editorVal, 80);
        snap.EditorEmpty = snap.EditorFound && IsBlankPlaceholder(editorVal);

        snap.TaskButtonState = GetToggleStateCached(taskBtn);
        snap.ChatButtonState = GetToggleStateCached(chatBtn);
        string editorName = SafeCachedName(edit);
        bool isTaskMode = (snap.TaskButtonState == "on") || IsTaskPlaceholder(editorVal) || IsTaskPlaceholder(editorName);
        bool isChatIndicator = (snap.ChatButtonState == "on") || IsChatBlankPlaceholder(editorVal) || IsChatBlankPlaceholder(editorName) || (snap.TaskButtonState == "off");
        snap.IsTaskMode = isTaskMode;
        // Require explicit Chat or Task Mode evidence; missing controls must fail closed on UI redesigns.
        snap.InChatMode = snap.EditorFound && !isTaskMode && isChatIndicator;
        string busyReason;
        snap.StopBtn = SelectTrustedStopButtonFromList(uia, root, allButtons, edit, out busyReason);
        snap.BusySignalReason = busyReason;
        snap.Busy = (snap.StopBtn != null);
        snap.SendButtonReady = (snap.SendBtn != null && sendBtnEnabled);

        string visibleText = ExtractTailVisibleTextExcludingEditor(uia, textNodes, edit, editorVal, 32000);
        snap.TextLength = visibleText.Length;
        snap.TranscriptFingerprint = ComputeTranscriptFingerprint(visibleText);
        snap.BaselineTail = ComputeBaselineTail(visibleText);
        if (extractReply)
        {
            bool unchangedFromBaseline = !string.IsNullOrEmpty(baselineFingerprint)
                && string.Equals(snap.TranscriptFingerprint, baselineFingerprint, StringComparison.Ordinal);
            if (unchangedFromBaseline)
            {
                snap.ReplyText = "";
                snap.PromptObserved = false;
                snap.SessionSwitched = false;
            }
            else
            {
                bool observed;
                bool switched;
                snap.ReplyText = ExtractLatestAssistantReply(visibleText, expectedPrompt, baselineTail, out observed, out switched);
                snap.PromptObserved = observed;
                snap.SessionSwitched = switched || (!snap.Busy
                    && !string.IsNullOrEmpty(expectedPrompt)
                    && !observed
                    && !string.IsNullOrEmpty(baselineFingerprint)
                    && !string.Equals(snap.TranscriptFingerprint, baselineFingerprint, StringComparison.Ordinal));
            }
        }

        string nonChatSafetyText = ExtractNonChatSafetyText(uia, root, textNodes, edit, editorVal);
        bool hasConfirm = DetectConfirmCard(nonChatSafetyText, confirmButtons);
        snap.HasConfirmCard = hasConfirm;

        string safetyState;
        string safetyReason;
        DetectSafetyState(visibleText, nonChatSafetyText, snap.EditorFound, hasConfirm, out safetyState, out safetyReason);
        snap.SafetyState = safetyState;
        snap.SafetyReason = safetyReason;

        PopulatePageViewAndCards(uia, root, snap, allButtons, allEdits, textNodes, visibleText, nonChatSafetyText);
        DetectTaskStatus(snap, visibleText, nonChatSafetyText);

        return snap;
    }

    // Read-only parse of cached mode/model picker button Name; never expands or focuses controls.
    private static string TryExtractDetectedModelFromButtonName(string buttonName)
    {
        if (string.IsNullOrEmpty(buttonName))
        {
            return "";
        }
        if (!ContainsAnySubstringIgnoreCase(buttonName, ModelPickerContextHints))
        {
            return "";
        }

        string candidate = "";
        int idx = buttonName.IndexOf("currently ", StringComparison.OrdinalIgnoreCase);
        if (idx >= 0)
        {
            candidate = buttonName.Substring(idx + "currently ".Length);
        }
        else
        {
            idx = buttonName.IndexOf("currently:", StringComparison.OrdinalIgnoreCase);
            if (idx >= 0)
            {
                candidate = buttonName.Substring(idx + "currently:".Length);
            }
            else
            {
                idx = buttonName.IndexOf("当前", StringComparison.Ordinal);
                if (idx >= 0)
                {
                    candidate = buttonName.Substring(idx + "当前".Length).TrimStart();
                    if (candidate.StartsWith("为", StringComparison.Ordinal) || candidate.StartsWith("是", StringComparison.Ordinal))
                    {
                        candidate = candidate.Substring(1);
                    }
                }
            }
        }

        if (string.IsNullOrEmpty(candidate))
        {
            return "";
        }

        int nl = candidate.IndexOfAny(new char[] { '\r', '\n' });
        if (nl >= 0)
        {
            candidate = candidate.Substring(0, nl);
        }

        candidate = candidate.Trim(
            ' ', '\t', '\r', '\n',
            '.', ',', ';', ':', '!', '?',
            ')', ']', '}', '(', '[', '{', '"', '\'',
            '。', '，', '；', '：', '！', '？',
            '）', '】', '」', '”', '’', '（', '【', '「', '“', '‘'
        );

        if (string.IsNullOrEmpty(candidate))
        {
            return "";
        }
        if (candidate.Length > MaxDetectedModelChars)
        {
            candidate = candidate.Substring(0, MaxDetectedModelChars).Trim();
        }
        return candidate;
    }

    private static string HandleProbe()
    {
        GeminiWindowInfo win = InspectGeminiWindow();
        if (!win.WindowFound || win.MultipleWindows || win.Minimized)
        {
            return BuildProbeJson(win, null);
        }
        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildProbeJson(win, null);
        }
        UiSnapshot snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
        return BuildProbeJson(win, snap);
    }

    private static string HandlePrepareAndWrite(string text, string expectedInstanceId, string expectedFingerprint, string expectedUiMode)
    {
        if (string.IsNullOrEmpty(text) || string.IsNullOrWhiteSpace(text))
        {
            return BuildSimpleErrorJson("empty_text", "Message text cannot be empty.");
        }
        if (text.Length > MaxPromptChars)
        {
            return BuildSimpleErrorJson("text_too_long", "Message exceeds 8000 character limit.");
        }

        IntPtr fgBefore = GetForegroundWindow();
        GeminiWindowInfo win = InspectGeminiWindow();
        string gateErr = ValidateWindowPreconditions(win, expectedInstanceId);
        if (gateErr != null)
        {
            return gateErr;
        }

        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildSimpleErrorJson("uia_root_unavailable", "Unable to bind UIA root element.");
        }
        UiSnapshot snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
        string uiErr = ValidateUiPreconditions(snap, true, expectedFingerprint, expectedUiMode);
        if (uiErr != null)
        {
            return uiErr;
        }

        string baselineFingerprint = snap.TranscriptFingerprint;
        string baselineTail = snap.BaselineTail;
        IUIAutomationValuePattern vp = (IUIAutomationValuePattern)snap.Editor.GetCurrentPattern(UIA_PatternIds.UIA_ValuePatternId);
        if (vp == null)
        {
            return BuildSimpleErrorJson("value_pattern_missing", "Input editor does not expose ValuePattern.");
        }

        vp.SetValue(text);
        // Immediately wake background Chromium message queue on the isolated virtual desktop.
        try { PostMessage(win.Hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }

        IUIAutomationElement sendBtn = null;
        bool sendBtnEnabled = false;
        for (int i = 0; i < 120; i++)
        {
            Thread.Sleep(15);
            if (i % 6 == 5)
            {
                try { PostMessage(win.Hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }
            }
            sendBtn = FindButtonByNamesCached(uia, root, SendBtnNames, false, out sendBtnEnabled);
            if (sendBtn != null && sendBtnEnabled)
            {
                break;
            }
        }

        IUIAutomationElement freshEdit = FindEditor(uia, root) ?? snap.Editor;
        string readback = ReadEditorValue(freshEdit);
        string expectedNorm = NormalizeLineEndings(text);
        string actualNorm = NormalizeLineEndings(readback);

        bool matched = string.Equals(expectedNorm, actualNorm, StringComparison.Ordinal);
        bool sendReady = (sendBtn != null && sendBtnEnabled);
        bool fgUnchanged = (GetForegroundWindow() == fgBefore);

        if (!matched || !sendReady)
        {
            if (matched)
            {
                TryClearEditorElement(freshEdit);
            }
            return "{"
                + "\"ok\":false,"
                + "\"code\":\"write_verify_failed\","
                + "\"error\":" + JsonStr(matched ? "Send button did not enable after write." : "Editor readback mismatch after SetValue.") + ","
                + "\"foreground_unchanged\":" + JsonBool(fgUnchanged)
                + "}";
        }

        return "{"
            + "\"ok\":true,"
            + "\"baseline_fingerprint\":" + JsonStr(baselineFingerprint) + ","
            + "\"baseline_tail\":" + JsonStr(baselineTail) + ","
            + "\"process_instance_id\":" + JsonStr(win.ProcessInstanceId) + ","
            + "\"editor_readback_len\":" + actualNorm.Length.ToString(CultureInfo.InvariantCulture) + ","
            + "\"send_button_ready\":true,"
            + "\"foreground_unchanged\":" + JsonBool(fgUnchanged)
            + "}";
    }

    private static string HandleInvokeSendOnce(string expectedInstanceId, string expectedFingerprint, string expectedTextDigest, string expectedUiMode)
    {
        IntPtr fgBefore = GetForegroundWindow();
        if (string.IsNullOrEmpty(expectedInstanceId) || string.IsNullOrEmpty(expectedFingerprint) || string.IsNullOrEmpty(expectedTextDigest))
        {
            return BuildInvokeFailureJson("missing_binding", "not_invoked", "Send invocation requires bound instance, session fingerprint, and text digest.", GetForegroundWindow() == fgBefore);
        }

        GeminiWindowInfo win = InspectGeminiWindow();
        string gateCode;
        string gateMsg;
        if (!TryValidateWindowPreconditions(win, expectedInstanceId, out gateCode, out gateMsg))
        {
            return BuildInvokeFailureJson(gateCode, "not_invoked", gateMsg, GetForegroundWindow() == fgBefore);
        }

        // Nudge background Chromium message loop once without sleeping before verification.
        try { PostMessage(win.Hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }

        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildInvokeFailureJson("uia_root_unavailable", "not_invoked", "Unable to bind UIA root element.", GetForegroundWindow() == fgBefore);
        }
        UiSnapshot snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
        string uiCode;
        string uiMsg;
        if (!TryValidateUiPreconditions(snap, false, expectedFingerprint, expectedUiMode, out uiCode, out uiMsg))
        {
            return BuildInvokeFailureJson(uiCode, "not_invoked", uiMsg, GetForegroundWindow() == fgBefore);
        }

        string currentEditorVal = ReadEditorValue(snap.Editor);
        string currentDigest = ComputeSha256Hex(NormalizeLineEndings(currentEditorVal));
        bool authorizedStagedMatch = snap.EditorFound
            && !IsBlankPlaceholder(currentEditorVal)
            && string.Equals(currentDigest, expectedTextDigest, StringComparison.OrdinalIgnoreCase);
        if (!authorizedStagedMatch)
        {
            return BuildInvokeFailureJson("editor_content_mismatch", "not_invoked", "Editor content no longer matches the authorized message digest.", GetForegroundWindow() == fgBefore);
        }

        bool sendBtnEnabled = snap.SendButtonReady;
        IUIAutomationElement sendBtn = snap.SendBtn;
        if (sendBtn == null)
        {
            sendBtn = FindButtonByNamesCached(uia, root, SendBtnNames, false, out sendBtnEnabled);
        }
        if (sendBtn == null || !sendBtnEnabled)
        {
            return BuildInvokeFailureJson("send_button_unavailable", "not_invoked", "Send button is missing or disabled.", GetForegroundWindow() == fgBefore);
        }

        IUIAutomationInvokePattern inv = (IUIAutomationInvokePattern)sendBtn.GetCurrentPattern(UIA_PatternIds.UIA_InvokePatternId);
        if (inv == null)
        {
            return BuildInvokeFailureJson("invoke_pattern_missing", "not_invoked", "Send button does not expose InvokePattern.", GetForegroundWindow() == fgBefore);
        }

        // Final synchronous check immediately before Invoke() to prevent TOCTOU text/mode/window swap.
        string finalEditorVal = ReadEditorValue(snap.Editor);
        string finalDigest = ComputeSha256Hex(NormalizeLineEndings(finalEditorVal));
        if (!string.Equals(finalDigest, expectedTextDigest, StringComparison.OrdinalIgnoreCase))
        {
            return BuildInvokeFailureJson("editor_content_mismatch", "not_invoked", "Editor content changed immediately before click.", GetForegroundWindow() == fgBefore);
        }
        if (!string.IsNullOrEmpty(expectedUiMode) && !MatchesExpectedUiModeLive(snap, expectedUiMode))
        {
            return BuildInvokeFailureJson("ui_mode_mismatch", "not_invoked", "Gemini desktop UI mode changed immediately before click.", GetForegroundWindow() == fgBefore);
        }

        // Strict single-click send under pure foreground lock (fail-closed): zero automatic retries.
        bool sendLockAcquired = TryWithForegroundLock(delegate
        {
            inv.Invoke();
            try { PostMessage(win.Hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }
        });
        if (!sendLockAcquired)
        {
            return BuildInvokeFailureJson("foreground_lock_failed", "not_invoked", "Unable to acquire foreground window lock; aborted send to prevent focus stealing.", GetForegroundWindow() == fgBefore);
        }

        bool confirmed = false;
        IUIAutomationElement trackedEditor = snap.Editor;
        for (int i = 0; i < 60; i++)
        {
            Thread.Sleep(15);
            if (i % 5 == 4)
            {
                try { PostMessage(win.Hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }
            }
            string curText;
            if (TryReadEditorValueDirect(trackedEditor, out curText))
            {
                if (IsBlankPlaceholder(curText))
                {
                    confirmed = true;
                    break;
                }
            }
            else
            {
                IUIAutomationElement freshEdit = FindEditor(uia, root);
                if (freshEdit != null)
                {
                    trackedEditor = freshEdit;
                    if (IsBlankPlaceholder(ReadEditorValue(freshEdit)))
                    {
                        confirmed = true;
                        break;
                    }
                }
            }
            bool stopEnabled;
            string stopReason;
            IUIAutomationElement stopNow = FindTrustedStopButton(uia, root, trackedEditor, out stopEnabled, out stopReason);
            if (stopNow != null && stopEnabled)
            {
                confirmed = true;
                break;
            }
        }

        bool fgUnchanged = (GetForegroundWindow() == fgBefore);
        if (!confirmed)
        {
            return "{"
                + "\"ok\":false,"
                + "\"code\":\"invoke_unconfirmed\","
                + "\"invoke_state\":\"invoked_unconfirmed\","
                + "\"error\":\"Single send click executed but submission could not be confirmed.\","
                + "\"foreground_unchanged\":" + JsonBool(fgUnchanged)
                + "}";
        }

        return "{"
            + "\"ok\":true,"
            + "\"invoke_state\":\"confirmed\","
            + "\"process_instance_id\":" + JsonStr(win.ProcessInstanceId) + ","
            + "\"foreground_unchanged\":" + JsonBool(fgUnchanged)
            + "}";
    }

    private static string HandleClearEditor(string expectedInstanceId, string expectedFingerprint, string expectedTextDigest)
    {
        IntPtr fgBefore = GetForegroundWindow();
        if (string.IsNullOrEmpty(expectedInstanceId) || string.IsNullOrEmpty(expectedFingerprint) || string.IsNullOrEmpty(expectedTextDigest))
        {
            return BuildSimpleErrorJson("clear_unverified", "Clearing editor requires verified instance, session fingerprint, and text digest.");
        }
        GeminiWindowInfo win = InspectGeminiWindow();
        string gateErr = ValidateWindowPreconditions(win, expectedInstanceId);
        if (gateErr != null)
        {
            return gateErr;
        }
        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildSimpleErrorJson("uia_root_unavailable", "Unable to bind UIA root element.");
        }
        UiSnapshot snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, false, "", "", "");
        if (snap.Busy || snap.Editor == null)
        {
            return BuildSimpleErrorJson("editor_busy_or_missing", "Editor is busy or missing.");
        }
        if (!string.Equals(snap.TranscriptFingerprint, expectedFingerprint, StringComparison.Ordinal))
        {
            return BuildSimpleErrorJson("session_anchor_mismatch", "Refusing to clear editor because session fingerprint changed.");
        }
        string currentVal = ReadEditorValue(snap.Editor);
        string currentDigest = ComputeSha256Hex(NormalizeLineEndings(currentVal));
        if (!string.Equals(currentDigest, expectedTextDigest, StringComparison.OrdinalIgnoreCase))
        {
            return BuildSimpleErrorJson("editor_content_mismatch", "Refusing to clear editor because its text does not match our staged message.");
        }
        bool cleared = TryClearEditorElement(snap.Editor);
        return "{"
            + "\"ok\":" + JsonBool(cleared) + ","
            + "\"cleared\":" + JsonBool(cleared) + ","
            + "\"foreground_unchanged\":" + JsonBool(GetForegroundWindow() == fgBefore)
            + "}";
    }

    private static string HandlePollReply(string expectedInstanceId, string baselineFingerprint, string expectedPrompt, string baselineTail, int waitMs, int lastReplyLen)
    {
        GeminiWindowInfo win = InspectGeminiWindow();
        if (!win.WindowFound || win.MultipleWindows || win.Minimized)
        {
            return "{"
                + "\"ok\":false,"
                + "\"code\":\"window_unavailable\","
                + "\"window_found\":" + JsonBool(win.WindowFound) + ","
                + "\"multiple_windows\":" + JsonBool(win.MultipleWindows) + ","
                + "\"minimized\":" + JsonBool(win.Minimized) + ","
                + "\"isolated_other_desktop\":" + JsonBool(win.IsolatedOtherDesktop) + ","
                + "\"process_instance_id\":" + JsonStr(win.ProcessInstanceId)
                + "}";
        }
        if (!string.IsNullOrEmpty(expectedInstanceId) && !string.Equals(expectedInstanceId, win.ProcessInstanceId, StringComparison.Ordinal))
        {
            return "{"
                + "\"ok\":true,"
                + "\"window_found\":true,"
                + "\"multiple_windows\":false,"
                + "\"minimized\":false,"
                + "\"isolated_other_desktop\":" + JsonBool(win.IsolatedOtherDesktop) + ","
                + "\"process_instance_id\":" + JsonStr(win.ProcessInstanceId) + ","
                + "\"busy\":false,"
                + "\"has_confirm_card\":false,"
                + "\"safety_state\":\"ok\","
                + "\"safety_reason\":\"\","
                + "\"transcript_fingerprint\":\"\","
                + "\"reply_text\":\"\","
                + "\"prompt_observed\":false,"
                + "\"session_switched\":true,"
                + "\"text_length\":0"
                + "}";
        }
        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildSimpleErrorJson("uia_root_unavailable", "Unable to bind UIA root element.");
        }
        UiSnapshot snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, true, expectedPrompt, baselineFingerprint, baselineTail);

        bool replyLengthUnchanged = (lastReplyLen >= 0)
            ? (snap.ReplyText.Length == lastReplyLen)
            : string.IsNullOrEmpty(snap.ReplyText);
        bool shouldWait = waitMs > 0
            && string.Equals(snap.SafetyState, "ok", StringComparison.Ordinal)
            && !snap.HasConfirmCard
            && !snap.SessionSwitched
            && (snap.Busy || string.IsNullOrEmpty(snap.ReplyText))
            && replyLengthUnchanged;

        if (shouldWait)
        {
            IUIAutomationElement container = FindMessageContainer(uia, root);
            ManualResetEventSlim signal = new ManualResetEventSlim(false);
            ReplyChangeEventHandler handler = new ReplyChangeEventHandler(signal);
            bool structureAdded = false;
            bool propertyAdded = false;
            try
            {
                try
                {
                    uia.AddStructureChangedEventHandler(container, TreeScope.TreeScope_Subtree, null, handler);
                    structureAdded = true;
                }
                catch
                {
                }

                try
                {
                    int[] propIds = new int[] { UIA_PropertyIds.UIA_NamePropertyId };
                    uia.AddPropertyChangedEventHandler(container, TreeScope.TreeScope_Subtree, null, handler, propIds);
                    propertyAdded = true;
                }
                catch
                {
                }

                try { PostMessage(win.Hwnd, WM_NULL, IntPtr.Zero, IntPtr.Zero); } catch { }

                if (structureAdded || propertyAdded)
                {
                    bool signaled = signal.Wait(waitMs);
                    if (signaled)
                    {
                        // Coalesce micro-bursts of streaming DOM updates before scanning.
                        Thread.Sleep(40);
                    }
                }
                else
                {
                    Thread.Sleep(Math.Min(waitMs, 100));
                }
            }
            finally
            {
                if (structureAdded)
                {
                    try { uia.RemoveStructureChangedEventHandler(container, handler); } catch { }
                }
                if (propertyAdded)
                {
                    try { uia.RemovePropertyChangedEventHandler(container, handler); } catch { }
                }
                try { signal.Dispose(); } catch { }
            }

            snap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, true, expectedPrompt, baselineFingerprint, baselineTail);
        }

        return "{"
            + "\"ok\":true,"
            + "\"window_found\":true,"
            + "\"multiple_windows\":false,"
            + "\"minimized\":false,"
            + "\"isolated_other_desktop\":" + JsonBool(win.IsolatedOtherDesktop) + ","
            + "\"process_instance_id\":" + JsonStr(win.ProcessInstanceId) + ","
            + "\"busy\":" + JsonBool(snap.Busy) + ","
            + "\"has_confirm_card\":" + JsonBool(snap.HasConfirmCard) + ","
            + "\"safety_state\":" + JsonStr(snap.SafetyState) + ","
            + "\"safety_reason\":" + JsonStr(snap.SafetyReason) + ","
            + "\"transcript_fingerprint\":" + JsonStr(snap.TranscriptFingerprint) + ","
            + "\"reply_text\":" + JsonStr(snap.ReplyText) + ","
            + "\"prompt_observed\":" + JsonBool(snap.PromptObserved) + ","
            + "\"session_switched\":" + JsonBool(snap.SessionSwitched) + ","
            + "\"page_view\":" + JsonStr(snap.PageView ?? "unknown") + ","
            + "\"ui_mode\":" + JsonStr(snap.IsTaskMode ? "task" : (snap.InChatMode ? "chat" : "")) + ","
            + "\"non_chat_page_name\":" + JsonStr(snap.NonChatPageName ?? "") + ","
            + "\"deep_research_enabled\":" + JsonBool(snap.DeepResearchEnabled) + ","
            + "\"task_status\":" + JsonStr(snap.TaskStatus ?? "none") + ","
            + "\"task_progress\":" + JsonStr(snap.TaskProgress ?? "") + ","
            + "\"interactive_cards\":" + BuildInteractiveCardsJson(snap.InteractiveCards) + ","
            + "\"text_length\":" + snap.TextLength.ToString(CultureInfo.InvariantCulture)
            + "}";
    }

    private static string HandleStopGeneration(string expectedInstanceId, string baselineFingerprint, string expectedPrompt, string baselineTail)
    {
        // Why: never touch or click Desktop Stop unless caller supplies full conversation ownership credentials.
        if (string.IsNullOrWhiteSpace(expectedInstanceId)
            || string.IsNullOrWhiteSpace(baselineFingerprint)
            || string.IsNullOrWhiteSpace(expectedPrompt))
        {
            return BuildSimpleErrorJson(
                "missing_stop_credentials",
                "stop_generation requires expected_process_instance_id, baseline_fingerprint, and expected_prompt.");
        }
        IntPtr fgBefore = GetForegroundWindow();
        GeminiWindowInfo win = InspectGeminiWindow();
        string gateErr = ValidateWindowPreconditions(win, expectedInstanceId);
        if (gateErr != null)
        {
            return gateErr;
        }
        IUIAutomation2 uia;
        IUIAutomationElement root;
        if (!TryAcquireUiaAndRoot(win.Hwnd, out uia, out root))
        {
            return BuildSimpleErrorJson("uia_root_unavailable", "Unable to bind UIA root element.");
        }
        // Verify conversation ownership BEFORE clicking Stop so another active chat in the same Gemini process is never interrupted.
        UiSnapshot beforeSnap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, true, expectedPrompt, baselineFingerprint, baselineTail);
        bool hasAnchorRequirement = !string.IsNullOrEmpty(expectedPrompt) || !string.IsNullOrEmpty(baselineTail);
        bool cannotProveOwnership = beforeSnap.SessionSwitched
            || (!string.IsNullOrEmpty(expectedPrompt) && !beforeSnap.PromptObserved)
            || (hasAnchorRequirement && !beforeSnap.PromptObserved && !string.IsNullOrEmpty(baselineFingerprint)
                && !string.Equals(beforeSnap.TranscriptFingerprint, baselineFingerprint, StringComparison.Ordinal));
        if (cannotProveOwnership)
        {
            return "{"
                + "\"ok\":true,"
                + "\"had_stop_button\":" + JsonBool(beforeSnap.StopBtn != null) + ","
                + "\"stopped\":false,"
                + "\"session_switched\":true,"
                + "\"process_instance_id\":" + JsonStr(win.ProcessInstanceId) + ","
                + "\"transcript_fingerprint\":" + JsonStr(beforeSnap.TranscriptFingerprint) + ","
                + "\"reply_text\":\"\","
                + "\"prompt_observed\":false,"
                + "\"foreground_unchanged\":" + JsonBool(GetForegroundWindow() == fgBefore)
                + "}";
        }

        bool stopEnabled = false;
        string stopReason;
        IUIAutomationElement stopBtn = beforeSnap.StopBtn ?? FindTrustedStopButton(uia, root, beforeSnap.Editor, out stopEnabled, out stopReason);
        bool hadStopBtn = (stopBtn != null);
        bool stopped = !hadStopBtn;
        if (stopBtn != null)
        {
            IUIAutomationInvokePattern inv = (IUIAutomationInvokePattern)stopBtn.GetCurrentPattern(UIA_PatternIds.UIA_InvokePatternId);
            if (inv != null)
            {
                if (!TryWithForegroundLock(delegate { inv.Invoke(); }))
                {
                    return BuildSimpleErrorJson("foreground_lock_failed", "Unable to acquire foreground window lock; aborted stop action to prevent focus stealing.");
                }
            }
            for (int i = 0; i < 30; i++)
            {
                Thread.Sleep(100);
                bool stillEnabled;
                string stillReason;
                if (FindTrustedStopButton(uia, root, beforeSnap.Editor, out stillEnabled, out stillReason) == null)
                {
                    stopped = true;
                    break;
                }
            }
        }
        UiSnapshot afterSnap = InspectUiWithRetry(win.Hwnd, ref uia, ref root, true, expectedPrompt, baselineFingerprint, baselineTail);
        return "{"
            + "\"ok\":true,"
            + "\"had_stop_button\":" + JsonBool(hadStopBtn) + ","
            + "\"stopped\":" + JsonBool(stopped) + ","
            + "\"session_switched\":" + JsonBool(afterSnap.SessionSwitched) + ","
            + "\"process_instance_id\":" + JsonStr(win.ProcessInstanceId) + ","
            + "\"transcript_fingerprint\":" + JsonStr(afterSnap.TranscriptFingerprint) + ","
            + "\"reply_text\":" + JsonStr(afterSnap.ReplyText) + ","
            + "\"prompt_observed\":" + JsonBool(afterSnap.PromptObserved) + ","
            + "\"foreground_unchanged\":" + JsonBool(GetForegroundWindow() == fgBefore)
            + "}";
    }

    private static bool TryValidateWindowPreconditions(GeminiWindowInfo win, string expectedInstanceId, out string code, out string error)
    {
        code = "";
        error = "";
        if (!win.WindowFound) { code = "window_not_found"; error = "Official Gemini desktop window not found."; return false; }
        if (win.MultipleWindows) { code = "multiple_windows"; error = "Multiple Gemini windows detected."; return false; }
        if (win.Minimized) { code = "window_minimized"; error = "Gemini window is minimized."; return false; }
        if (!win.IsolatedOtherDesktop) { code = "not_isolated_virtual_desktop"; error = "Gemini window is not isolated on another virtual desktop."; return false; }
        if (!win.SignatureValid) { code = "invalid_signature"; error = "Official Google LLC Authenticode signature check failed."; return false; }
        if (!string.IsNullOrEmpty(expectedInstanceId) && !string.Equals(expectedInstanceId, win.ProcessInstanceId, StringComparison.Ordinal))
        {
            code = "session_anchor_mismatch";
            error = "Gemini process instance changed.";
            return false;
        }
        return true;
    }

    private static string ValidateWindowPreconditions(GeminiWindowInfo win, string expectedInstanceId)
    {
        string code;
        string error;
        return TryValidateWindowPreconditions(win, expectedInstanceId, out code, out error)
            ? null
            : BuildSimpleErrorJson(code, error);
    }

    private static bool MatchesExpectedUiModeLive(UiSnapshot snap, string expectedUiMode)
    {
        if (snap == null || string.IsNullOrEmpty(expectedUiMode)) return true;
        string want = expectedUiMode.Trim().ToLowerInvariant();
        string liveTaskState = snap.TaskBtn != null ? GetToggleState(snap.TaskBtn) : snap.TaskButtonState;
        string liveChatState = snap.ChatBtn != null ? GetToggleState(snap.ChatBtn) : snap.ChatButtonState;
        string liveEditorName = snap.Editor != null ? SafeName(snap.Editor) : "";
        bool liveIsTask = (liveTaskState == "on") || IsTaskPlaceholder(liveEditorName) || (snap.TaskBtn == null && snap.IsTaskMode);
        bool liveInChat = snap.EditorFound && !liveIsTask && ((liveChatState == "on") || (liveTaskState == "off") || IsChatBlankPlaceholder(liveEditorName) || snap.InChatMode);
        if (want == "chat")
        {
            return liveInChat && !liveIsTask;
        }
        if (want == "task")
        {
            return liveIsTask;
        }
        return false;
    }

    private static bool TryValidateUiPreconditions(UiSnapshot snap, bool requireEmptyEditor, string expectedFingerprint, string expectedUiMode, out string code, out string error)
    {
        code = "";
        error = "";
        if (snap.HasConfirmCard || snap.SafetyState == "confirm_card")
        {
            code = "confirm_card_blocked";
            error = "Permission confirmation card detected; Coco never auto-clicks confirmations.";
            return false;
        }
        if (snap.SafetyState != "ok")
        {
            code = "safety_" + snap.SafetyState;
            error = snap.SafetyReason;
            return false;
        }
        if (!snap.EditorFound) { code = "editor_not_found"; error = "Gemini chat input editor not found."; return false; }
        if (!snap.InChatMode && !snap.IsTaskMode) { code = "not_in_chat_mode"; error = "Gemini desktop app must be in Chat or Task Mode."; return false; }
        if (!string.IsNullOrEmpty(expectedUiMode))
        {
            string want = expectedUiMode.Trim().ToLowerInvariant();
            if (want == "chat")
            {
                if (!snap.InChatMode || snap.IsTaskMode)
                {
                    code = "ui_mode_mismatch";
                    error = "Gemini desktop app is not in expected Chat Mode.";
                    return false;
                }
            }
            else if (want == "task")
            {
                if (!snap.IsTaskMode)
                {
                    code = "ui_mode_mismatch";
                    error = "Gemini desktop app is not in expected Task Mode.";
                    return false;
                }
            }
            else
            {
                code = "ui_mode_mismatch";
                error = "Invalid expected_ui_mode value.";
                return false;
            }
        }
        if (snap.Busy) { code = "window_busy"; error = "Gemini desktop app is currently generating."; return false; }
        if (requireEmptyEditor && !snap.EditorEmpty) { code = "editor_not_empty"; error = "Gemini input box is not empty."; return false; }
        if (!string.IsNullOrEmpty(expectedFingerprint) && !string.Equals(expectedFingerprint, snap.TranscriptFingerprint, StringComparison.Ordinal))
        {
            code = "session_anchor_mismatch";
            error = "Gemini conversation transcript fingerprint changed.";
            return false;
        }
        return true;
    }

    private static string ValidateUiPreconditions(UiSnapshot snap, bool requireEmptyEditor, string expectedFingerprint, string expectedUiMode)
    {
        string code;
        string error;
        return TryValidateUiPreconditions(snap, requireEmptyEditor, expectedFingerprint, expectedUiMode, out code, out error)
            ? null
            : BuildSimpleErrorJson(code, error);
    }

    private static string BuildProbeJson(GeminiWindowInfo win, UiSnapshot snap)
    {
        StringBuilder sb = new StringBuilder();
        sb.Append("{");
        sb.Append("\"ok\":true,");
        sb.Append("\"window_found\":").Append(JsonBool(win.WindowFound)).Append(",");
        sb.Append("\"multiple_windows\":").Append(JsonBool(win.MultipleWindows)).Append(",");
        sb.Append("\"pid\":").Append(win.Pid.ToString(CultureInfo.InvariantCulture)).Append(",");
        sb.Append("\"process_instance_id\":").Append(JsonStr(win.ProcessInstanceId)).Append(",");
        sb.Append("\"executable_path\":").Append(JsonStr(win.ExecutablePath)).Append(",");
        sb.Append("\"is_app_executable\":").Append(JsonBool(win.IsAppExecutable)).Append(",");
        sb.Append("\"signature_valid\":").Append(JsonBool(win.SignatureValid)).Append(",");
        sb.Append("\"signature_subject\":").Append(JsonStr(win.SignatureSubject)).Append(",");
        sb.Append("\"signature_error\":").Append(JsonStr(win.SignatureError)).Append(",");
        sb.Append("\"minimized\":").Append(JsonBool(win.Minimized)).Append(",");
        sb.Append("\"cloaked\":").Append(win.Cloaked.ToString(CultureInfo.InvariantCulture)).Append(",");
        sb.Append("\"virtual_desktop_checked\":").Append(JsonBool(win.VirtualDesktopChecked)).Append(",");
        sb.Append("\"on_current_virtual_desktop\":").Append(JsonBool(win.OnCurrentVirtualDesktop)).Append(",");
        sb.Append("\"isolated_other_desktop\":").Append(JsonBool(win.IsolatedOtherDesktop)).Append(",");
        sb.Append("\"editor_found\":").Append(JsonBool(snap != null && snap.EditorFound)).Append(",");
        sb.Append("\"editor_empty\":").Append(JsonBool(snap != null && snap.EditorEmpty)).Append(",");
        sb.Append("\"editor_placeholder\":").Append(JsonStr(snap != null ? snap.EditorPlaceholder : "")).Append(",");
        sb.Append("\"chat_button_state\":").Append(JsonStr(snap != null ? snap.ChatButtonState : "missing")).Append(",");
        sb.Append("\"task_button_state\":").Append(JsonStr(snap != null ? snap.TaskButtonState : "missing")).Append(",");
        sb.Append("\"in_chat_mode\":").Append(JsonBool(snap != null && snap.InChatMode)).Append(",");
        sb.Append("\"is_task_mode\":").Append(JsonBool(snap != null && snap.IsTaskMode)).Append(",");
        sb.Append("\"busy\":").Append(JsonBool(snap != null && snap.Busy)).Append(",");
        sb.Append("\"busy_signal_reason\":").Append(JsonStr(snap != null ? (snap.BusySignalReason ?? "none") : "none")).Append(",");
        sb.Append("\"send_button_ready\":").Append(JsonBool(snap != null && snap.SendButtonReady)).Append(",");
        sb.Append("\"has_confirm_card\":").Append(JsonBool(snap != null && snap.HasConfirmCard)).Append(",");
        sb.Append("\"safety_state\":").Append(JsonStr(snap != null ? snap.SafetyState : "ok")).Append(",");
        sb.Append("\"safety_reason\":").Append(JsonStr(snap != null ? snap.SafetyReason : "")).Append(",");
        sb.Append("\"transcript_fingerprint\":").Append(JsonStr(snap != null ? snap.TranscriptFingerprint : "")).Append(",");
        sb.Append("\"detected_model\":").Append(JsonStr(snap != null ? snap.DetectedModel : "")).Append(",");
        sb.Append("\"page_view\":").Append(JsonStr(snap != null ? (snap.PageView ?? "unknown") : "unknown")).Append(",");
        sb.Append("\"ui_mode\":").Append(JsonStr(snap != null ? (snap.IsTaskMode ? "task" : (snap.InChatMode ? "chat" : "")) : "")).Append(",");
        sb.Append("\"non_chat_page_name\":").Append(JsonStr(snap != null ? (snap.NonChatPageName ?? "") : "")).Append(",");
        sb.Append("\"deep_research_enabled\":").Append(JsonBool(snap != null && snap.DeepResearchEnabled)).Append(",");
        sb.Append("\"task_status\":").Append(JsonStr(snap != null ? (snap.TaskStatus ?? "none") : "none")).Append(",");
        sb.Append("\"task_progress\":").Append(JsonStr(snap != null ? (snap.TaskProgress ?? "") : "")).Append(",");
        sb.Append("\"interactive_cards\":").Append(BuildInteractiveCardsJson(snap != null ? snap.InteractiveCards : null)).Append(",");
        sb.AppendFormat(CultureInfo.InvariantCulture, "\"gemini_memory_mb\":{0:0.0},", win.TotalMemoryMb);
        sb.Append("\"process_count\":").Append(win.ProcessCount.ToString(CultureInfo.InvariantCulture));
        sb.Append("}");
        return sb.ToString();
    }

    private static string BuildInvokeFailureJson(string code, string invokeState, string detail, bool fgUnchanged)
    {
        return "{"
            + "\"ok\":false,"
            + "\"code\":" + JsonStr(code) + ","
            + "\"invoke_state\":" + JsonStr(invokeState) + ","
            + "\"error\":" + JsonStr(detail) + ","
            + "\"foreground_unchanged\":" + JsonBool(fgUnchanged)
            + "}";
    }

    private static bool IsGeminiEditorElement(string cls, string name)
    {
        return cls.IndexOf("ql-editor", StringComparison.OrdinalIgnoreCase) >= 0
            || name.IndexOf("Gemini", StringComparison.OrdinalIgnoreCase) >= 0
            || name.IndexOf("提示", StringComparison.OrdinalIgnoreCase) >= 0
            || name.IndexOf("prompt", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    private static IUIAutomationElement FindEditor(IUIAutomation2 uia, IUIAutomationElement root)
    {
        IUIAutomationCacheRequest cacheReq = uia.CreateCacheRequest();
        cacheReq.TreeScope = TreeScope.TreeScope_Element;
        cacheReq.AddProperty(UIA_PropertyIds.UIA_ClassNamePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_NamePropertyId);

        IUIAutomationCondition cond = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_EditControlTypeId);
        IUIAutomationElementArray edits = root.FindAllBuildCache(TreeScope.TreeScope_Descendants, cond, cacheReq);
        if (edits == null) return null;
        for (int i = 0; i < edits.Length; i++)
        {
            IUIAutomationElement el = edits.GetElement(i);
            if (IsGeminiEditorElement(SafeCachedClass(el), SafeCachedName(el)))
            {
                return el;
            }
        }
        return null;
    }

    private static bool IsTrustedStopGenerationButtonMetadata(
        string name,
        string className,
        bool isEnabled,
        bool hasEditorRect,
        int btnLeft,
        int btnTop,
        int btnRight,
        int btnBottom,
        int editorLeft,
        int editorTop,
        int editorRight,
        int editorBottom,
        bool sharesComposerAncestor,
        out string matchReason)
    {
        matchReason = "none";
        if (!isEnabled)
        {
            return false;
        }
        string trimmed = (name ?? "").Trim();
        if (string.IsNullOrEmpty(trimmed) || !ArrayContainsIgnoreCase(StopBtnNames, trimmed))
        {
            return false;
        }
        string cls = (className ?? "").Trim();
        if (!string.IsNullOrEmpty(cls))
        {
            for (int i = 0; i < NonStopButtonClassHints.Length; i++)
            {
                if (cls.IndexOf(NonStopButtonClassHints[i], StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    return false;
                }
            }
        }
        bool hasBtnRect = btnRight > btnLeft && btnBottom > btnTop;
        bool validEditorRect = hasEditorRect && editorRight > editorLeft && editorBottom > editorTop;
        if (validEditorRect && hasBtnRect)
        {
            int verticalMin = editorTop - 160;
            int verticalMax = editorBottom + 140;
            bool overlapsComposerBand = btnBottom >= verticalMin && btnTop <= verticalMax;
            int horizontalMin = editorLeft - 180;
            int horizontalMax = editorRight + 240;
            bool nearComposerHorizontally = btnRight >= horizontalMin && btnLeft <= horizontalMax;
            if (!overlapsComposerBand || !nearComposerHorizontally)
            {
                return false;
            }
            matchReason = "composer_stop_button";
            return true;
        }
        // Fail closed when bounding rectangles are unavailable: require verified composer ancestor evidence.
        if (sharesComposerAncestor)
        {
            matchReason = "composer_stop_button_hierarchy";
            return true;
        }
        return false;
    }

    private static bool HasNonComposerAncestorHint(string cls)
    {
        if (string.IsNullOrEmpty(cls)) return false;
        if (ContainsAnySubstringIgnoreCase(cls, ChatBodyClassHints)) return true;
        if (ContainsAnySubstringIgnoreCase(cls, NonStopButtonClassHints)) return true;
        return false;
    }

    private static bool SharesComposerContainerHierarchyWithWalker(
        IUIAutomation2 uia,
        IUIAutomationTreeWalker walker,
        IUIAutomationElement root,
        IUIAutomationElement btn,
        IUIAutomationElement editor)
    {
        if (uia == null || walker == null || btn == null || editor == null) return false;
        int[] rootRid = SafeCurrentRuntimeId(root);
        List<int[]> editorAncestors = new List<int[]>();
        try
        {
            IUIAutomationElement cur = editor;
            for (int depth = 0; depth < 4; depth++)
            {
                IUIAutomationElement parent = walker.GetParentElement(cur);
                if (parent == null) break;
                int[] pRid = SafeCurrentRuntimeId(parent);
                if (pRid != null && rootRid != null && SafeCompareRuntimeIds(uia, pRid, rootRid))
                {
                    break;
                }
                int pType = SafeCurrentControlType(parent);
                if (pType == UIA_ControlTypeIds.UIA_WindowControlTypeId || pType == UIA_ControlTypeIds.UIA_DocumentControlTypeId)
                {
                    break;
                }
                string pCls = SafeCurrentClass(parent);
                if (HasNonComposerAncestorHint(pCls))
                {
                    break;
                }
                if (pRid != null)
                {
                    editorAncestors.Add(pRid);
                }
                cur = parent;
            }
        }
        catch
        {
        }
        if (editorAncestors.Count == 0) return false;

        try
        {
            IUIAutomationElement cur = btn;
            for (int depth = 0; depth < 4; depth++)
            {
                IUIAutomationElement parent = walker.GetParentElement(cur);
                if (parent == null) break;
                int[] pRid = SafeCurrentRuntimeId(parent);
                if (pRid != null && rootRid != null && SafeCompareRuntimeIds(uia, pRid, rootRid))
                {
                    return false;
                }
                int pType = SafeCurrentControlType(parent);
                if (pType == UIA_ControlTypeIds.UIA_WindowControlTypeId || pType == UIA_ControlTypeIds.UIA_DocumentControlTypeId)
                {
                    return false;
                }
                string pCls = SafeCurrentClass(parent);
                if (HasNonComposerAncestorHint(pCls))
                {
                    return false;
                }
                if (pRid != null)
                {
                    for (int a = 0; a < editorAncestors.Count; a++)
                    {
                        if (SafeCompareRuntimeIds(uia, pRid, editorAncestors[a]))
                        {
                            return true;
                        }
                    }
                }
                cur = parent;
            }
        }
        catch
        {
        }
        return false;
    }

    private static bool SharesComposerContainerHierarchy(
        IUIAutomation2 uia,
        IUIAutomationElement root,
        IUIAutomationElement btn,
        IUIAutomationElement editor)
    {
        if (uia == null || root == null || btn == null || editor == null) return false;
        if (SharesComposerContainerHierarchyWithWalker(uia, uia.ControlViewWalker, root, btn, editor))
        {
            return true;
        }
        return SharesComposerContainerHierarchyWithWalker(uia, uia.RawViewWalker, root, btn, editor);
    }

    private static bool TryGetCurrentBoundingRect(IUIAutomationElement el, out tagRECT rect)
    {
        rect = default(tagRECT);
        if (el == null) return false;
        try
        {
            rect = el.CurrentBoundingRectangle;
            return rect.right > rect.left && rect.bottom > rect.top;
        }
        catch
        {
            return false;
        }
    }

    private static bool IsCandidateStopButton(
        IUIAutomation2 uia,
        IUIAutomationElement root,
        IUIAutomationElement btn,
        IUIAutomationElement editor,
        ref bool hasEditorRect,
        ref tagRECT editorRect,
        out bool enabled,
        out string matchReason)
    {
        enabled = false;
        matchReason = "none";
        if (btn == null) return false;
        string nm = SafeCachedName(btn).Trim();
        if (string.IsNullOrEmpty(nm) || !ArrayContainsIgnoreCase(StopBtnNames, nm)) return false;
        enabled = SafeCachedIsEnabled(btn);
        if (!enabled) return false;
        string cls = SafeCachedClass(btn);
        if (!string.IsNullOrEmpty(cls))
        {
            for (int i = 0; i < NonStopButtonClassHints.Length; i++)
            {
                if (cls.IndexOf(NonStopButtonClassHints[i], StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    return false;
                }
            }
        }
        tagRECT btnRect;
        bool hasBtnRect = TryGetValidBoundingRect(btn, out btnRect);
        if ((!hasEditorRect || !hasBtnRect) && editor != null)
        {
            // Short re-sample for virtual desktop UIA rects before falling back to strict hierarchy proof.
            Thread.Sleep(25);
            if (!hasEditorRect)
            {
                hasEditorRect = TryGetCurrentBoundingRect(editor, out editorRect);
            }
            if (!hasBtnRect)
            {
                hasBtnRect = TryGetCurrentBoundingRect(btn, out btnRect);
            }
        }
        bool sharesComposerAncestor = false;
        if (!hasEditorRect || !hasBtnRect)
        {
            sharesComposerAncestor = SharesComposerContainerHierarchy(uia, root, btn, editor);
        }
        return IsTrustedStopGenerationButtonMetadata(
            nm,
            cls,
            enabled,
            hasEditorRect,
            hasBtnRect ? btnRect.left : 0,
            hasBtnRect ? btnRect.top : 0,
            hasBtnRect ? btnRect.right : 0,
            hasBtnRect ? btnRect.bottom : 0,
            hasEditorRect ? editorRect.left : 0,
            hasEditorRect ? editorRect.top : 0,
            hasEditorRect ? editorRect.right : 0,
            hasEditorRect ? editorRect.bottom : 0,
            sharesComposerAncestor,
            out matchReason);
    }

    private static IUIAutomationElement SelectTrustedStopButtonFromList(
        IUIAutomation2 uia,
        IUIAutomationElement root,
        List<IUIAutomationElement> buttons,
        IUIAutomationElement editor,
        out string matchReason)
    {
        matchReason = "none";
        if (buttons == null || buttons.Count == 0)
        {
            return null;
        }
        tagRECT editorRect;
        bool hasEditorRect = TryGetValidBoundingRect(editor, out editorRect);
        for (int i = 0; i < buttons.Count; i++)
        {
            bool enabled;
            string reason;
            if (IsCandidateStopButton(uia, root, buttons[i], editor, ref hasEditorRect, ref editorRect, out enabled, out reason))
            {
                matchReason = reason;
                return buttons[i];
            }
        }
        return null;
    }

    private static IUIAutomationElement FindTrustedStopButton(
        IUIAutomation2 uia,
        IUIAutomationElement root,
        IUIAutomationElement editorHint,
        out bool isEnabled,
        out string matchReason)
    {
        isEnabled = false;
        matchReason = "none";
        IUIAutomationElement editor = editorHint ?? FindEditor(uia, root);
        tagRECT editorRect;
        bool hasEditorRect = TryGetValidBoundingRect(editor, out editorRect);

        IUIAutomationCacheRequest cacheReq = uia.CreateCacheRequest();
        cacheReq.TreeScope = TreeScope.TreeScope_Element;
        cacheReq.AddProperty(UIA_PropertyIds.UIA_NamePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_ClassNamePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_IsEnabledPropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_BoundingRectanglePropertyId);

        IUIAutomationCondition cond = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_ButtonControlTypeId);
        IUIAutomationElementArray btns = root.FindAllBuildCache(TreeScope.TreeScope_Descendants, cond, cacheReq);
        if (btns == null) return null;
        for (int i = 0; i < btns.Length; i++)
        {
            IUIAutomationElement el = btns.GetElement(i);
            bool enabled;
            string reason;
            if (IsCandidateStopButton(uia, root, el, editor, ref hasEditorRect, ref editorRect, out enabled, out reason))
            {
                isEnabled = enabled;
                matchReason = reason;
                return el;
            }
        }
        return null;
    }

    private static void DetectTaskStatus(UiSnapshot snap, string visibleText, string nonChatSafetyText)
    {
        if (snap == null) return;
        snap.TaskStatus = "none";
        snap.TaskProgress = "";
        if (!snap.IsTaskMode) return;
        if (string.Equals(snap.SafetyState, "captcha", StringComparison.Ordinal)
            || string.Equals(snap.SafetyState, "auth_wall", StringComparison.Ordinal)
            || string.Equals(snap.SafetyState, "rate_limited", StringComparison.Ordinal))
        {
            return;
        }
        bool hasApprovalCard = snap.HasConfirmCard;
        if (!hasApprovalCard && snap.InteractiveCards != null)
        {
            for (int i = 0; i < snap.InteractiveCards.Count; i++)
            {
                string k = snap.InteractiveCards[i].Kind ?? "";
                if (string.Equals(k, "sensitive_confirm", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(k, "unknown_dialog", StringComparison.OrdinalIgnoreCase))
                {
                    hasApprovalCard = true;
                    break;
                }
            }
        }
        if (hasApprovalCard)
        {
            snap.TaskStatus = "awaiting_approval";
            snap.TaskProgress = "Waiting for user approval";
            return;
        }
        string tailScope = !string.IsNullOrEmpty(nonChatSafetyText)
            ? (nonChatSafetyText + "\n" + (visibleText ?? ""))
            : (visibleText ?? "");
        if (tailScope.Length > 2400)
        {
            tailScope = tailScope.Substring(tailScope.Length - 2400);
        }
        if (!snap.Busy && ContainsAnySubstringIgnoreCase(tailScope, TaskCancelledMarkers))
        {
            snap.TaskStatus = "cancelled";
            snap.TaskProgress = "Task cancelled";
            return;
        }
        if (!snap.Busy && ContainsAnySubstringIgnoreCase(tailScope, TaskFailedMarkers))
        {
            snap.TaskStatus = "failed";
            snap.TaskProgress = "Task failed";
            return;
        }
        if (snap.Busy)
        {
            snap.TaskStatus = "running";
            snap.TaskProgress = ExtractSanitizedTaskProgressLabel(tailScope);
            return;
        }
        if (ContainsAnySubstringIgnoreCase(tailScope, TaskCompletedMarkers))
        {
            snap.TaskStatus = "completed";
            snap.TaskProgress = "Task completed";
            return;
        }
        string runningLabel = ExtractSanitizedTaskProgressLabel(tailScope);
        if (!string.IsNullOrEmpty(runningLabel))
        {
            snap.TaskStatus = "running";
            snap.TaskProgress = runningLabel;
            return;
        }
        if (snap.PromptObserved && !string.IsNullOrEmpty(snap.ReplyText))
        {
            snap.TaskStatus = "completed";
            snap.TaskProgress = "Task completed";
        }
    }

    private static string ExtractSanitizedTaskProgressLabel(string text)
    {
        if (string.IsNullOrEmpty(text)) return "";
        string[] lines = text.Replace("\r\n", "\n").Split('\n');
        for (int i = lines.Length - 1; i >= 0; i--)
        {
            string line = (lines[i] ?? "").Trim();
            if (line.Length == 0 || line.Length > 100) continue;
            if (ContainsAnySubstringIgnoreCase(line, TaskRunningMarkers))
            {
                return Truncate(line, 80);
            }
        }
        return "";
    }

    private static IUIAutomationElement FindButtonByNamesCached(IUIAutomation2 uia, IUIAutomationElement root, string[] names, bool substringMatch, out bool isEnabled)
    {
        isEnabled = false;
        IUIAutomationCacheRequest cacheReq = uia.CreateCacheRequest();
        cacheReq.TreeScope = TreeScope.TreeScope_Element;
        cacheReq.AddProperty(UIA_PropertyIds.UIA_NamePropertyId);
        cacheReq.AddProperty(UIA_PropertyIds.UIA_IsEnabledPropertyId);

        IUIAutomationCondition cond = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_ButtonControlTypeId);
        IUIAutomationElementArray btns = root.FindAllBuildCache(TreeScope.TreeScope_Descendants, cond, cacheReq);
        if (btns == null) return null;
        for (int i = 0; i < btns.Length; i++)
        {
            IUIAutomationElement el = btns.GetElement(i);
            string nm = SafeCachedName(el).Trim();
            if (string.IsNullOrEmpty(nm)) continue;
            for (int j = 0; j < names.Length; j++)
            {
                if (substringMatch
                    ? nm.IndexOf(names[j], StringComparison.OrdinalIgnoreCase) >= 0
                    : string.Equals(nm, names[j], StringComparison.OrdinalIgnoreCase))
                {
                    isEnabled = SafeCachedIsEnabled(el);
                    return el;
                }
            }
        }
        return null;
    }

    private static IUIAutomationElement FindMessageContainer(IUIAutomation2 uia, IUIAutomationElement root)
    {
        // Scope strictly under win.Hwnd's root (never desktop root): prefer Main landmark -> Document -> List -> root.
        try
        {
            IUIAutomationCondition condMain = uia.CreatePropertyCondition(UIA_LandmarkTypePropertyId, UIA_MainLandmarkTypeId);
            IUIAutomationElement mainEl = root.FindFirst(TreeScope.TreeScope_Descendants, condMain);
            if (mainEl != null)
            {
                return mainEl;
            }
        }
        catch
        {
        }
        try
        {
            IUIAutomationCondition condDoc = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_DocumentControlTypeId);
            IUIAutomationElement docEl = root.FindFirst(TreeScope.TreeScope_Descendants, condDoc);
            if (docEl != null)
            {
                return docEl;
            }
        }
        catch
        {
        }
        try
        {
            IUIAutomationCondition condList = uia.CreatePropertyCondition(UIA_PropertyIds.UIA_ControlTypePropertyId, UIA_ControlTypeIds.UIA_ListControlTypeId);
            IUIAutomationElement listEl = root.FindFirst(TreeScope.TreeScope_Descendants, condList);
            if (listEl != null)
            {
                return listEl;
            }
        }
        catch
        {
        }
        return root;
    }

    private static bool TryClearEditorElement(IUIAutomationElement edit)
    {
        if (edit == null) return false;
        try
        {
            object obj = edit.GetCurrentPattern(UIA_PatternIds.UIA_ValuePatternId);
            if (obj == null) return false;
            ((IUIAutomationValuePattern)obj).SetValue("");
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static bool TryReadEditorValueDirect(IUIAutomationElement edit, out string value)
    {
        value = "";
        if (edit == null) return false;
        try
        {
            object vpObj = edit.GetCurrentPattern(UIA_PatternIds.UIA_ValuePatternId);
            if (vpObj != null)
            {
                string val = ((IUIAutomationValuePattern)vpObj).CurrentValue;
                value = val ?? "";
                return true;
            }
            value = edit.CurrentName ?? "";
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static string ReadEditorValueCached(IUIAutomationElement edit)
    {
        if (edit == null) return "";
        try
        {
            object cachedVal = edit.GetCachedPropertyValue(UIA_PropertyIds.UIA_ValueValuePropertyId);
            if (cachedVal is string)
            {
                return (string)cachedVal;
            }
        }
        catch
        {
        }
        return ReadEditorValue(edit);
    }

    private static string ReadEditorValue(IUIAutomationElement edit)
    {
        if (edit == null) return "";
        try
        {
            object vpObj = edit.GetCurrentPattern(UIA_PatternIds.UIA_ValuePatternId);
            if (vpObj != null)
            {
                string val = ((IUIAutomationValuePattern)vpObj).CurrentValue;
                if (val != null) return val;
            }
        }
        catch { }
        return SafeName(edit);
    }

    private static string GetToggleStateCached(IUIAutomationElement el)
    {
        if (el == null) return "missing";
        try
        {
            object cachedState = el.GetCachedPropertyValue(UIA_PropertyIds.UIA_ToggleToggleStatePropertyId);
            if (cachedState is int)
            {
                return ((int)cachedState) == (int)ToggleState.ToggleState_On ? "on" : "off";
            }
            if (cachedState is ToggleState)
            {
                return ((ToggleState)cachedState) == ToggleState.ToggleState_On ? "on" : "off";
            }
        }
        catch
        {
        }
        return GetToggleState(el);
    }

    private static string GetToggleState(IUIAutomationElement el)
    {
        if (el == null) return "missing";
        try
        {
            object tpObj = el.GetCurrentPattern(UIA_PatternIds.UIA_TogglePatternId);
            if (tpObj != null)
            {
                ToggleState st = ((IUIAutomationTogglePattern)tpObj).CurrentToggleState;
                return st == ToggleState.ToggleState_On ? "on" : "off";
            }
        }
        catch { }
        return "unknown";
    }

    private static bool IsTaskPlaceholder(string value)
    {
        string trimmed = (value ?? "").Trim();
        for (int i = 0; i < TaskPlaceholders.Length; i++)
        {
            if (string.Equals(trimmed, TaskPlaceholders[i], StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }

    private static bool IsChatBlankPlaceholder(string value)
    {
        string trimmed = (value ?? "").Trim();
        for (int i = 0; i < ChatBlankPlaceholders.Length; i++)
        {
            if (string.Equals(trimmed, ChatBlankPlaceholders[i], StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }

    private static bool IsBlankPlaceholder(string value)
    {
        string trimmed = (value ?? "").Trim();
        if (trimmed.Length == 0) return true;
        for (int i = 0; i < AllBlankPlaceholders.Length; i++)
        {
            if (string.Equals(trimmed, AllBlankPlaceholders[i], StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }

    private static string ExtractTailVisibleTextExcludingEditor(IUIAutomation2 uia, List<IUIAutomationElement> textNodes, IUIAutomationElement edit, string editorVal, int maxChars)
    {
        if (textNodes == null || textNodes.Count == 0) return "";

        int[] editRuntimeId = SafeCachedRuntimeId(edit);
        tagRECT editRect;
        bool hasEditRect = TryGetValidBoundingRect(edit, out editRect);

        bool checkEditorTextFallback = (editRuntimeId != null && !IsBlankPlaceholder(editorVal));
        string normalizedEditorVal = checkEditorTextFallback ? NormalizeLineEndings(editorVal) : "";
        string[] editorLines = checkEditorTextFallback ? normalizedEditorVal.Split('\n') : null;

        // Collect from the tail backwards while strictly excluding editor text nodes so staging text never mutates TranscriptFingerprint.
        List<string> reversed = new List<string>();
        int totalChars = 0;
        for (int i = textNodes.Count - 1; i >= 0 && totalChars < maxChars; i--)
        {
            IUIAutomationElement el = textNodes[i];
            string t = SafeCachedName(el).Trim();
            if (t.Length == 0) continue;

            if (editRuntimeId != null)
            {
                int[] nodeRid = SafeCachedRuntimeId(el);
                if (nodeRid != null && SafeCompareRuntimeIds(uia, nodeRid, editRuntimeId))
                {
                    continue;
                }
            }

            if (hasEditRect)
            {
                tagRECT nodeRect;
                if (TryGetValidBoundingRect(el, out nodeRect) && IsRectInside(nodeRect, editRect, 2))
                {
                    continue;
                }
            }

            if (checkEditorTextFallback
                && MatchesEditorText(t, normalizedEditorVal, editorLines)
                && IsDescendantOfElement(uia, el, editRuntimeId, 4))
            {
                continue;
            }

            reversed.Add(t);
            totalChars += t.Length + 1;
        }
        reversed.Reverse();
        return string.Join("\n", reversed.ToArray());
    }

    private static bool MatchesEditorText(string nodeText, string normalizedEditorVal, string[] editorLines)
    {
        if (string.Equals(nodeText, normalizedEditorVal, StringComparison.Ordinal))
        {
            return true;
        }
        if (editorLines != null)
        {
            for (int i = 0; i < editorLines.Length; i++)
            {
                string line = editorLines[i].Trim();
                if (line.Length > 0 && string.Equals(nodeText, line, StringComparison.Ordinal))
                {
                    return true;
                }
            }
        }
        return false;
    }

    private static bool IsDescendantOfElement(IUIAutomation2 uia, IUIAutomationElement node, int[] targetRuntimeId, int maxDepth)
    {
        if (uia == null || node == null || targetRuntimeId == null || maxDepth <= 0)
        {
            return false;
        }
        if (IsDescendantWithWalker(uia, uia.ControlViewWalker, node, targetRuntimeId, maxDepth))
        {
            return true;
        }
        return IsDescendantWithWalker(uia, uia.RawViewWalker, node, targetRuntimeId, maxDepth);
    }

    private static bool IsDescendantWithWalker(IUIAutomation2 uia, IUIAutomationTreeWalker walker, IUIAutomationElement node, int[] targetRuntimeId, int maxDepth)
    {
        if (walker == null) return false;
        try
        {
            IUIAutomationElement cur = node;
            for (int depth = 0; depth < maxDepth; depth++)
            {
                IUIAutomationElement parent = walker.GetParentElement(cur);
                if (parent == null) break;
                int[] parentRid = SafeCurrentRuntimeId(parent);
                if (parentRid != null && SafeCompareRuntimeIds(uia, parentRid, targetRuntimeId))
                {
                    return true;
                }
                cur = parent;
            }
        }
        catch
        {
        }
        return false;
    }

    private static bool TryGetValidBoundingRect(IUIAutomationElement el, out tagRECT rect)
    {
        rect = default(tagRECT);
        if (el == null) return false;
        try
        {
            rect = el.CachedBoundingRectangle;
            if (rect.right > rect.left && rect.bottom > rect.top)
            {
                return true;
            }
        }
        catch
        {
        }
        try
        {
            rect = el.CurrentBoundingRectangle;
            return rect.right > rect.left && rect.bottom > rect.top;
        }
        catch
        {
            return false;
        }
    }

    private static bool IsRectInside(tagRECT inner, tagRECT outer, int tolerance)
    {
        return inner.left >= outer.left - tolerance
            && inner.top >= outer.top - tolerance
            && inner.right <= outer.right + tolerance
            && inner.bottom <= outer.bottom + tolerance;
    }

    private static bool SafeCompareRuntimeIds(IUIAutomation2 uia, int[] rid1, int[] rid2)
    {
        if (uia == null || rid1 == null || rid2 == null) return false;
        try
        {
            return uia.CompareRuntimeIds(rid1, rid2) != 0;
        }
        catch
        {
            return false;
        }
    }

    private static int[] SafeCachedRuntimeId(IUIAutomationElement el)
    {
        if (el == null) return null;
        try
        {
            object cached = el.GetCachedPropertyValue(UIA_PropertyIds.UIA_RuntimeIdPropertyId);
            int[] arr = cached as int[];
            if (arr != null && arr.Length > 0)
            {
                return arr;
            }
        }
        catch
        {
        }
        return SafeCurrentRuntimeId(el);
    }

    private static int[] SafeCurrentRuntimeId(IUIAutomationElement el)
    {
        if (el == null) return null;
        try
        {
            int[] arr = el.GetRuntimeId();
            if (arr != null && arr.Length > 0)
            {
                return arr;
            }
        }
        catch
        {
        }
        return null;
    }

    private static string StripFooterMarkers(string text)
    {
        if (string.IsNullOrEmpty(text)) return "";
        string res = NormalizeLineEndings(text);
        string[] footers = { "\n描述任务", "\n问问 Gemini", "\nGemini 是一款 AI 工具", "\nGemini can make mistakes", "\nGemini is AI" };
        int cut = res.Length;
        for (int i = 0; i < footers.Length; i++)
        {
            int fi = res.LastIndexOf(footers[i], StringComparison.Ordinal);
            if (fi > 0 && fi < cut && (res.Length - fi) < 500)
            {
                cut = fi;
            }
        }
        return res.Substring(0, cut).Trim();
    }

    private static string ComputeBaselineTail(string visibleText)
    {
        string body = StripFooterMarkers(visibleText);
        if (string.IsNullOrEmpty(body)) return "";
        // Only anchor non-empty conversations that already contain at least one completed assistant turn;
        // blank welcome greetings disappear after the first message is sent.
        int lastMarker = -1;
        for (int i = 0; i < ReplyMarkers.Length; i++)
        {
            int idx = body.LastIndexOf(ReplyMarkers[i], StringComparison.Ordinal);
            if (idx > lastMarker) lastMarker = idx;
        }
        if (lastMarker < 0) return "";
        string tailSource = body.Substring(lastMarker).Trim();
        return tailSource.Length > 240 ? tailSource.Substring(tailSource.Length - 240) : tailSource;
    }

    private static bool ContainsAnyReplyMarker(string text)
    {
        if (string.IsNullOrEmpty(text)) return false;
        for (int i = 0; i < ReplyMarkers.Length; i++)
        {
            if (text.IndexOf(ReplyMarkers[i], StringComparison.Ordinal) >= 0) return true;
        }
        return false;
    }

    private static List<int> FindAllAnchorEndsDescending(string body, string anchor)
    {
        List<int> ends = new List<int>();
        if (string.IsNullOrEmpty(body) || string.IsNullOrEmpty(anchor) || anchor.Length > body.Length)
        {
            return ends;
        }
        // Why: .NET String.LastIndexOf(value, startIndex) matches substrings ending at or before startIndex.
        int searchFrom = body.Length - 1;
        int minSearchFrom = anchor.Length - 1;
        while (searchFrom >= minSearchFrom)
        {
            int idx = body.LastIndexOf(anchor, searchFrom, StringComparison.Ordinal);
            if (idx < 0) break;
            ends.Add(idx + anchor.Length);
            if (idx == 0) break;
            searchFrom = idx + anchor.Length - 2;
        }
        return ends;
    }

    private static string ExtractLatestAssistantReply(string fullText, string expectedPrompt, string baselineTail, out bool promptObserved, out bool sessionSwitched)
    {
        promptObserved = false;
        sessionSwitched = false;
        if (string.IsNullOrEmpty(fullText)) return "";
        string body = StripFooterMarkers(fullText);
        string normBaseline = NormalizeLineEndings(baselineTail ?? "");
        string normalizedPrompt = NormalizeLineEndings(expectedPrompt ?? "");
        string addedScope = body;

        if (!string.IsNullOrEmpty(normBaseline))
        {
            List<int> candidateEnds = FindAllAnchorEndsDescending(body, normBaseline);
            if (candidateEnds.Count == 0 && normBaseline.Length > 120)
            {
                string shortAnchor = normBaseline.Substring(normBaseline.Length - 120);
                candidateEnds = FindAllAnchorEndsDescending(body, shortAnchor);
            }
            if (candidateEnds.Count == 0)
            {
                // Pre-send conversation tail vanished -> conversation switched in the same Gemini process.
                sessionSwitched = true;
                return "";
            }
            if (!string.IsNullOrEmpty(normalizedPrompt))
            {
                // Pick the latest baseline occurrence that precedes the current turn's prompt so identical consecutive
                // replies (e.g. "OK" followed by another "OK") never hijack the baseline anchor.
                int matchedBaseEnd = -1;
                int matchedPromptEnd = -1;
                for (int i = 0; i < candidateEnds.Count; i++)
                {
                    int candEnd = candidateEnds[i];
                    string candidateScope = body.Substring(candEnd);
                    int pStart;
                    int pEnd;
                    if (TryFindUserPromptRange(candidateScope, normalizedPrompt, out pStart, out pEnd))
                    {
                        matchedBaseEnd = candEnd;
                        matchedPromptEnd = pEnd;
                        break;
                    }
                }
                if (matchedBaseEnd < 0)
                {
                    return "";
                }
                promptObserved = true;
                addedScope = body.Substring(matchedBaseEnd);
                string replyScopeWithBaseline = addedScope.Substring(matchedPromptEnd);
                return ExtractFirstAssistantReplyFromScope(replyScopeWithBaseline);
            }
            addedScope = body.Substring(candidateEnds[0]);
        }

        string replyScope = addedScope;
        if (!string.IsNullOrEmpty(normalizedPrompt))
        {
            int promptStart;
            int promptEnd;
            if (!TryFindUserPromptRange(addedScope, normalizedPrompt, out promptStart, out promptEnd))
            {
                return "";
            }
            // When starting from a fresh chat (empty baselineTail), any assistant marker BEFORE our prompt proves
            // the window switched to an older pre-existing conversation that happened to share the same prompt text.
            if (string.IsNullOrEmpty(normBaseline) && ContainsAnyReplyMarker(addedScope.Substring(0, promptStart)))
            {
                sessionSwitched = true;
                return "";
            }
            promptObserved = true;
            replyScope = addedScope.Substring(promptEnd);
        }

        return ExtractFirstAssistantReplyFromScope(replyScope);
    }

    private static string ExtractFirstAssistantReplyFromScope(string replyScope)
    {
        int firstIdx = -1;
        int markerLen = 0;
        for (int i = 0; i < ReplyMarkers.Length; i++)
        {
            int idx = replyScope.IndexOf(ReplyMarkers[i], StringComparison.Ordinal);
            if (idx >= 0 && (firstIdx < 0 || idx < firstIdx))
            {
                firstIdx = idx;
                markerLen = ReplyMarkers[i].Length;
            }
        }
        if (firstIdx < 0) return "";
        return StripFooterMarkers(replyScope.Substring(firstIdx + markerLen));
    }

    private static bool TryFindUserPromptRange(string scope, string normalizedPrompt, out int startIdx, out int endIdx)
    {
        startIdx = -1;
        endIdx = -1;
        if (string.IsNullOrEmpty(scope) || string.IsNullOrEmpty(normalizedPrompt)) return false;

        // Prefer an exact line-bounded match from the start of the newly added turn so assistant replies repeating
        // short prompts (e.g. "继续") cannot hijack the anchor.
        int searchFrom = 0;
        while (searchFrom <= scope.Length - normalizedPrompt.Length)
        {
            int idx = scope.IndexOf(normalizedPrompt, searchFrom, StringComparison.Ordinal);
            if (idx < 0) break;
            bool leftBound = (idx == 0 || scope[idx - 1] == '\n');
            int after = idx + normalizedPrompt.Length;
            bool rightBound = (after == scope.Length || scope[after] == '\n');
            if (leftBound && rightBound)
            {
                startIdx = idx;
                endIdx = after;
                return true;
            }
            searchFrom = idx + 1;
        }

        int exactIdx = scope.IndexOf(normalizedPrompt, StringComparison.Ordinal);
        if (exactIdx >= 0)
        {
            startIdx = exactIdx;
            endIdx = exactIdx + normalizedPrompt.Length;
            return true;
        }

        if (normalizedPrompt.Length > 120)
        {
            string head = normalizedPrompt.Substring(0, 80);
            string tail = normalizedPrompt.Substring(normalizedPrompt.Length - 80);
            int headIdx = scope.IndexOf(head, StringComparison.Ordinal);
            if (headIdx >= 0)
            {
                int tailIdx = scope.IndexOf(tail, headIdx, StringComparison.Ordinal);
                if (tailIdx >= headIdx)
                {
                    startIdx = headIdx;
                    endIdx = tailIdx + tail.Length;
                    return true;
                }
            }
        }
        return false;
    }

    private static string ComputeSha256Hex(string value)
    {
        using (SHA256 sha = SHA256.Create())
        {
            byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes(value ?? ""));
            StringBuilder sb = new StringBuilder(64);
            for (int i = 0; i < hash.Length; i++)
            {
                sb.Append(hash[i].ToString("x2", CultureInfo.InvariantCulture));
            }
            return sb.ToString();
        }
    }

    private static string ComputeTranscriptFingerprint(string visibleText)
    {
        string normalized = NormalizeLineEndings(visibleText ?? "");
        string tail = normalized.Length > 1200 ? normalized.Substring(normalized.Length - 1200) : normalized;
        return ComputeSha256Hex(tail).Substring(0, 32);
    }

    private static bool DetectConfirmCard(string visibleText, List<string> confirmButtons)
    {
        bool hasPos = false;
        bool hasNeg = false;
        if (confirmButtons != null)
        {
            for (int i = 0; i < confirmButtons.Count; i++)
            {
                if (ArrayContainsIgnoreCase(ConfirmPositiveButtons, confirmButtons[i])) hasPos = true;
                if (ArrayContainsIgnoreCase(ConfirmNegativeButtons, confirmButtons[i])) hasNeg = true;
            }
        }
        if (hasPos && hasNeg) return true;

        bool hasAnyBtn = (confirmButtons != null && confirmButtons.Count > 0);
        if (!hasAnyBtn || string.IsNullOrEmpty(visibleText)) return false;

        string tail = visibleText.Length > 1500 ? visibleText.Substring(visibleText.Length - 1500) : visibleText;
        for (int i = 0; i < ConfirmCardMarkers.Length; i++)
        {
            if (tail.IndexOf(ConfirmCardMarkers[i], StringComparison.OrdinalIgnoreCase) >= 0)
            {
                return true;
            }
        }
        return false;
    }

    private static bool ContainsAnySubstringIgnoreCase(string text, string[] needles)
    {
        if (string.IsNullOrEmpty(text) || needles == null) return false;
        for (int i = 0; i < needles.Length; i++)
        {
            if (text.IndexOf(needles[i], StringComparison.OrdinalIgnoreCase) >= 0)
            {
                return true;
            }
        }
        return false;
    }

    private static bool ContainsAnySafetyMarker(string text)
    {
        return ContainsAnySubstringIgnoreCase(text, CaptchaMarkers)
            || ContainsAnySubstringIgnoreCase(text, AuthWallMarkers)
            || ContainsAnySubstringIgnoreCase(text, RateLimitMarkers)
            || ContainsAnySubstringIgnoreCase(text, ConfirmCardMarkers);
    }

    private static string SafeCachedAriaRole(IUIAutomationElement el)
    {
        if (el == null) return "";
        try
        {
            object v = el.GetCachedPropertyValue(UIA_AriaRolePropertyId);
            if (v is string) return ((string)v).Trim();
        }
        catch { }
        return SafeCurrentAriaRole(el);
    }

    private static string SafeCurrentAriaRole(IUIAutomationElement el)
    {
        if (el == null) return "";
        try
        {
            object v = el.GetCurrentPropertyValue(UIA_AriaRolePropertyId);
            if (v is string) return ((string)v).Trim();
        }
        catch { }
        return "";
    }

    private static int SafeCachedLiveSetting(IUIAutomationElement el)
    {
        if (el == null) return 0;
        try
        {
            object v = el.GetCachedPropertyValue(UIA_LiveSettingPropertyId);
            if (v is int) return (int)v;
        }
        catch { }
        return SafeCurrentLiveSetting(el);
    }

    private static int SafeCurrentLiveSetting(IUIAutomationElement el)
    {
        if (el == null) return 0;
        try
        {
            object v = el.GetCurrentPropertyValue(UIA_LiveSettingPropertyId);
            if (v is int) return (int)v;
        }
        catch { }
        return 0;
    }

    private static string SafeCurrentClass(IUIAutomationElement el)
    {
        if (el == null) return "";
        try { return el.CurrentClassName ?? ""; } catch { return ""; }
    }

    private static string SafeCurrentName(IUIAutomationElement el)
    {
        if (el == null) return "";
        try { return el.CurrentName ?? ""; } catch { return ""; }
    }

    private static int SafeCurrentControlType(IUIAutomationElement el)
    {
        if (el == null) return 0;
        try { return el.CurrentControlType; } catch { return 0; }
    }

    private static bool IsChatBodyControl(string cls, string role)
    {
        return string.Equals(role, "article", StringComparison.OrdinalIgnoreCase)
            || ContainsAnySubstringIgnoreCase(cls, ChatBodyClassHints);
    }

    private static bool IsSafetyOverlayControl(string cls, string role, int ctrlType, int live, int depth, string name)
    {
        if (ArrayContainsIgnoreCase(SafetyOverlayRoles, role)
            || ctrlType == UIA_StatusBarControlTypeId
            || ctrlType == UIA_ToolTipControlTypeId
            || (depth > 0 && ctrlType == UIA_WindowControlTypeId)
            || live == 2
            || ContainsAnySubstringIgnoreCase(cls, SafetyOverlayClassHints))
        {
            return true;
        }
        // Why: never trust depth-0 text node keywords alone; only match real embedded reCAPTCHA container ancestors.
        return depth > 0
            && (ctrlType == UIA_DocumentControlTypeId || ctrlType == UIA_PaneControlTypeId)
            && !string.IsNullOrEmpty(name)
            && name.IndexOf("reCAPTCHA", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    private static bool EvaluateNonChatSafetyAncestorChain(string[] classes, string[] roles, int[] ctrlTypes, int[] lives, string[] names)
    {
        if (classes == null || roles == null || ctrlTypes == null || lives == null || names == null)
        {
            return false;
        }
        int count = Math.Min(classes.Length, Math.Min(roles.Length, Math.Min(ctrlTypes.Length, Math.Min(lives.Length, names.Length))));
        bool matchedOverlay = false;
        // Walk the full ancestor chain so any chat-body ancestor always wins over descendant overlay signals.
        for (int depth = 0; depth < count; depth++)
        {
            if (IsChatBodyControl(classes[depth], roles[depth]))
            {
                return false;
            }
            if (!matchedOverlay && IsSafetyOverlayControl(classes[depth], roles[depth], ctrlTypes[depth], lives[depth], depth, names[depth]))
            {
                matchedOverlay = true;
            }
        }
        return matchedOverlay;
    }

    private static bool IsNonChatSafetyControl(IUIAutomation2 uia, IUIAutomationElement root, IUIAutomationElement node)
    {
        if (uia == null || node == null) return false;
        int[] rootRid = SafeCurrentRuntimeId(root);
        IUIAutomationTreeWalker walker = uia.ControlViewWalker;
        IUIAutomationElement cur = node;
        List<string> classes = new List<string>(14);
        List<string> roles = new List<string>(14);
        List<int> ctrlTypes = new List<int>(14);
        List<int> lives = new List<int>(14);
        List<string> names = new List<string>(14);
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
            classes.Add(depth == 0 ? SafeCachedClass(cur) : SafeCurrentClass(cur));
            roles.Add(depth == 0 ? SafeCachedAriaRole(cur) : SafeCurrentAriaRole(cur));
            ctrlTypes.Add(depth == 0 ? SafeCachedControlType(cur) : SafeCurrentControlType(cur));
            lives.Add(depth == 0 ? SafeCachedLiveSetting(cur) : SafeCurrentLiveSetting(cur));
            names.Add(depth == 0 ? SafeCachedName(cur) : SafeCurrentName(cur));

            if (walker == null) break;
            try { cur = walker.GetParentElement(cur); } catch { break; }
        }
        return EvaluateNonChatSafetyAncestorChain(
            classes.ToArray(),
            roles.ToArray(),
            ctrlTypes.ToArray(),
            lives.ToArray(),
            names.ToArray());
    }

    private static string ExtractNonChatSafetyText(
        IUIAutomation2 uia,
        IUIAutomationElement root,
        List<IUIAutomationElement> textNodes,
        IUIAutomationElement edit,
        string editorVal)
    {
        if (textNodes == null || textNodes.Count == 0) return "";
        int[] editRuntimeId = SafeCachedRuntimeId(edit);
        tagRECT editRect;
        bool hasEditRect = TryGetValidBoundingRect(edit, out editRect);
        List<string> matches = new List<string>();
        for (int i = 0; i < textNodes.Count; i++)
        {
            IUIAutomationElement el = textNodes[i];
            string t = SafeCachedName(el).Trim();
            if (t.Length == 0 || !ContainsAnySafetyMarker(t)) continue;

            if (editRuntimeId != null)
            {
                int[] nodeRid = SafeCachedRuntimeId(el);
                if (nodeRid != null && SafeCompareRuntimeIds(uia, nodeRid, editRuntimeId)) continue;
            }
            if (hasEditRect)
            {
                tagRECT nodeRect;
                if (TryGetValidBoundingRect(el, out nodeRect) && IsRectInside(nodeRect, editRect, 2)) continue;
            }
            if (IsNonChatSafetyControl(uia, root, el))
            {
                matches.Add(t);
            }
        }
        return matches.Count > 0 ? string.Join("\n", matches.ToArray()) : "";
    }

    private static void DetectSafetyState(string visibleText, string nonChatSafetyText, bool hasEditor, bool hasConfirmCard, out string safetyState, out string safetyReason)
    {
        safetyState = "ok";
        safetyReason = "";

        // When editor is absent (full-page login wall or captcha), inspect full visible text;
        // when inside an active chat, inspect ONLY non-chat overlays/alerts/status notices so chat bodies never false-trip.
        string scope = !hasEditor ? (visibleText ?? "") : (nonChatSafetyText ?? "");
        if (!string.IsNullOrEmpty(scope))
        {
            if (ContainsAnySubstringIgnoreCase(scope, CaptchaMarkers))
            {
                safetyState = "captcha";
                safetyReason = "Detected human verification challenge.";
                return;
            }
            if (ContainsAnySubstringIgnoreCase(scope, AuthWallMarkers))
            {
                safetyState = "auth_wall";
                safetyReason = "Gemini desktop sign-in wall detected.";
                return;
            }
            if (ContainsAnySubstringIgnoreCase(scope, RateLimitMarkers))
            {
                safetyState = "rate_limited";
                safetyReason = "Gemini desktop rate-limit or quota notice detected.";
                return;
            }
        }

        if (hasConfirmCard)
        {
            safetyState = "confirm_card";
            safetyReason = "Permission confirmation dialog detected in Gemini desktop app.";
        }
    }

    private static string NormalizeLineEndings(string value)
    {
        return (value ?? "").Replace("\r\n", "\n").Replace("\r", "\n").Trim();
    }

    private static bool ArrayContainsIgnoreCase(string[] arr, string val)
    {
        for (int i = 0; i < arr.Length; i++)
        {
            if (string.Equals(arr[i], val, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return false;
    }

    private static int SafeCachedControlType(IUIAutomationElement el)
    {
        if (el == null) return 0;
        try { return el.CachedControlType; } catch { }
        try { return el.CurrentControlType; } catch { return 0; }
    }

    private static bool SafeCachedIsEnabled(IUIAutomationElement el)
    {
        if (el == null) return false;
        try { return el.CachedIsEnabled != 0; } catch { }
        return SafeIsEnabled(el);
    }

    private static string SafeCachedName(IUIAutomationElement el)
    {
        if (el == null) return "";
        try { return el.CachedName ?? ""; } catch { }
        return SafeName(el);
    }

    private static string SafeCachedClass(IUIAutomationElement el)
    {
        if (el == null) return "";
        try { return el.CachedClassName ?? ""; } catch { }
        return SafeClass(el);
    }

    private static bool SafeIsEnabled(IUIAutomationElement el)
    {
        if (el == null) return false;
        try { return el.CurrentIsEnabled != 0; } catch { return false; }
    }

    private static string SafeName(IUIAutomationElement el)
    {
        if (el == null) return "";
        try { return el.CurrentName ?? ""; } catch { return ""; }
    }

    private static string SafeClass(IUIAutomationElement el)
    {
        if (el == null) return "";
        try { return el.CurrentClassName ?? ""; } catch { return ""; }
    }

    private static string Truncate(string s, int max)
    {
        if (string.IsNullOrEmpty(s)) return "";
        return s.Length <= max ? s : s.Substring(0, max);
    }

    private static string GetDictString(Dictionary<string, object> dict, string key)
    {
        object val;
        if (dict == null || !dict.TryGetValue(key, out val) || val == null)
        {
            return "";
        }
        return Convert.ToString(val, CultureInfo.InvariantCulture) ?? "";
    }

    private static int GetDictInt(Dictionary<string, object> dict, string key, int defaultValue)
    {
        object val;
        if (dict == null || !dict.TryGetValue(key, out val) || val == null)
        {
            return defaultValue;
        }
        if (val is int)
        {
            return (int)val;
        }
        try
        {
            return Convert.ToInt32(val, CultureInfo.InvariantCulture);
        }
        catch
        {
            int parsed;
            if (int.TryParse(Convert.ToString(val, CultureInfo.InvariantCulture), NumberStyles.Integer, CultureInfo.InvariantCulture, out parsed))
            {
                return parsed;
            }
            return defaultValue;
        }
    }

    private static string BuildSimpleErrorJson(string code, string message)
    {
        return "{\"ok\":false,\"code\":" + JsonStr(code) + ",\"error\":" + JsonStr(message) + "}";
    }

    private static string JsonBool(bool value)
    {
        return value ? "true" : "false";
    }

    private static string JsonStr(string s)
    {
        if (s == null) return "\"\"";
        StringBuilder sb = new StringBuilder(s.Length + 8);
        sb.Append('"');
        for (int i = 0; i < s.Length; i++)
        {
            char c = s[i];
            if (c == '"') sb.Append("\\\"");
            else if (c == '\\') sb.Append("\\\\");
            else if (c == '\b') sb.Append("\\b");
            else if (c == '\f') sb.Append("\\f");
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < 0x20) sb.AppendFormat("\\u{0:x4}", (int)c);
            else sb.Append(c);
        }
        sb.Append('"');
        return sb.ToString();
    }
}
