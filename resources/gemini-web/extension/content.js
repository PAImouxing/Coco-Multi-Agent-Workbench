// MV3 content bridge for Coco Gemini Web: probe, streaming observation, stop, and controls.
;(() => {
  const EDITOR_SELECTORS =
    'rich-textarea [contenteditable="true"], [contenteditable="true"][role="textbox"], div[contenteditable="true"], textarea'
  const SEND_BUTTON_SELECTORS =
    'button[data-test-id*="send"], button[aria-label*="Send" i], button[aria-label*="发送"], button.send-button'
  const STOP_BUTTON_SELECTORS =
    'button[data-test-id*="stop"], button[aria-label*="Stop" i], button[aria-label*="停止"], button.stop-button'
  const RESPONSE_SELECTORS =
    'model-response, [data-test-id*="model-response"], [data-message-author-role="model"], .model-response-text, .response-content, message-content'
  const RESPONSE_BODY_SELECTORS =
    '.markdown, .model-response-text, [data-test-id="response-text"], .response-content'
  const MODEL_OPTION_SELECTORS =
    '[data-test-id*="model-option"], [data-model-id], [data-control="model-option"], [role="menuitemradio"][data-value]'
  const MODEL_TRIGGER_SELECTORS =
    'button[data-test-id*="model-picker"], button[data-test-id*="model-selector"], button[aria-label*="Model" i], button[aria-label*="模型"]'
  const THINKING_OPTION_SELECTORS =
    '[data-test-id*="thinking-option"], [data-thinking-level], [data-control="thinking-option"]'
  const THINKING_TRIGGER_SELECTORS =
    'button[data-test-id*="thinking-picker"], button[aria-label*="Thinking" i], button[aria-label*="思考"]'
  const DEEP_RESEARCH_SELECTORS =
    'button[data-test-id*="deep-research"], [data-control="deep-research"], button[aria-label*="Deep Research" i], button[aria-label*="深度研究"]'
  const MODE_OPTION_SELECTORS =
    '[data-mode="chat"], [data-mode="task"], [data-test-id*="mode-chat"], [data-test-id*="mode-task"], [data-control="mode-option"]'
  const NEW_CHAT_BUTTON_SELECTORS =
    'button[data-test-id*="new-chat"], a[href="/app"], button[aria-label*="New chat" i], button[aria-label*="新对话"], button[aria-label*="新建对话"]'

  const ASYNC_COMMANDS = new Set([
    'PAGE_INSPECT',
    'SEND_PROMPT',
    'STOP_GENERATION',
    'LIST_CONTROLS',
    'SELECT_MODEL',
    'TOGGLE_DEEP_RESEARCH',
    'SET_MODE',
    'UPLOAD_CHUNK',
    'UPLOAD_COMMIT',
    'WAIT_ATTACHMENTS_READY',
    'SCAN_CARDS',
    'CLICK_CARD',
    'CHECK_RECOVERY'
  ])

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  function resolveDomApi(overrideApi) {
    if (overrideApi) {
      return overrideApi
    }
    if (globalThis.CocoGeminiWebDom) {
      return globalThis.CocoGeminiWebDom
    }
    if (typeof require === 'function') {
      return require('./content-dom.js')
    }
    throw new Error('CocoGeminiWebDom helper is not loaded')
  }

  function resolveAttachmentsApi(overrideApi) {
    if (overrideApi) {
      return overrideApi
    }
    if (globalThis.CocoGeminiWebAttachments) {
      return globalThis.CocoGeminiWebAttachments
    }
    if (typeof require === 'function') {
      return require('./content-attachments.js')
    }
    throw new Error('CocoGeminiWebAttachments helper is not loaded')
  }

  function resolveCardsApi(overrideApi) {
    if (overrideApi) {
      return overrideApi
    }
    if (globalThis.CocoGeminiWebCards) {
      return globalThis.CocoGeminiWebCards
    }
    if (typeof require === 'function') {
      return require('./content-cards.js')
    }
    throw new Error('CocoGeminiWebCards helper is not loaded')
  }

  function buildCardsSignature(cards) {
    return cards
      .map((card) => {
        const actionsSig = Array.isArray(card.actions)
          ? card.actions.map((action) => `${action.actionId}:${action.label}`).join(',')
          : ''
        return `${card.kind}|${card.title || ''}|${Boolean(card.hasCustomInput)}|${actionsSig}`
      })
      .join('||')
  }

  function isDisabled(el) {
    return Boolean(el.disabled || el.getAttribute?.('aria-disabled') === 'true')
  }

  function isInteractiveVisible(el, dom) {
    return Boolean(el && !isDisabled(el) && dom.isElementVisibleOffscreen(el))
  }

  function isControlSelected(el) {
    if (!el) {
      return false
    }
    if (
      el.getAttribute?.('aria-selected') === 'true' ||
      el.getAttribute?.('aria-pressed') === 'true' ||
      el.getAttribute?.('aria-checked') === 'true' ||
      el.getAttribute?.('data-selected') === 'true' ||
      el.getAttribute?.('data-active') === 'true'
    ) {
      return true
    }
    if (typeof el.checked === 'boolean') {
      return el.checked
    }
    return Boolean(el.classList?.contains('selected') || el.classList?.contains('active'))
  }

  function normalizeLabel(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function sameValue(left, right) {
    if (typeof left !== 'string' || typeof right !== 'string') {
      return false
    }
    return left.trim().toLowerCase() === right.trim().toLowerCase()
  }

  function extractConversationId(url) {
    const match = /\/(?:app|gem\/[^/]+)\/([A-Za-z0-9_-]+)/.exec(String(url || ''))
    return match ? match[1] : undefined
  }

  function findVisibleEditor(doc, dom) {
    const candidates = Array.from(doc.querySelectorAll(EDITOR_SELECTORS))
    return candidates.find((el) => isInteractiveVisible(el, dom)) || null
  }

  function findSendButton(doc, dom) {
    const candidates = Array.from(doc.querySelectorAll(SEND_BUTTON_SELECTORS))
    return candidates.find((el) => isInteractiveVisible(el, dom)) || null
  }

  function findStopButton(doc, dom) {
    const candidates = Array.from(doc.querySelectorAll(STOP_BUTTON_SELECTORS))
    return candidates.find((el) => isInteractiveVisible(el, dom)) || null
  }

  function findResponseNodes(doc) {
    const all = Array.from(doc.querySelectorAll(RESPONSE_SELECTORS))
    return all.filter((node) => !all.some((other) => other !== node && other.contains?.(node)))
  }

  function extractResponseText(node, dom) {
    if (!node) {
      return ''
    }
    const body = node.querySelector?.(RESPONSE_BODY_SELECTORS)
    return dom.domToMarkdown(body || node)
  }

  function sourcesEqual(prev, next) {
    if (prev.length !== next.length) {
      return false
    }
    for (let i = 0; i < prev.length; i += 1) {
      if (prev[i].url !== next[i].url || prev[i].title !== next[i].title) {
        return false
      }
    }
    return true
  }

  function readOptionList(doc, selector, idAttrs) {
    const nodes = Array.from(doc.querySelectorAll(selector))
    const seen = new Set()
    const items = []
    for (const el of nodes) {
      let rawId = ''
      for (const attr of idAttrs) {
        const value = normalizeLabel(el.getAttribute?.(attr))
        if (value) {
          rawId = value
          break
        }
      }
      const label = normalizeLabel(el.getAttribute?.('aria-label') || el.textContent || rawId)
      const id = rawId || label
      if (!id || seen.has(id.toLowerCase())) {
        continue
      }
      seen.add(id.toLowerCase())
      items.push({ id, label: label || id, selected: isControlSelected(el), el })
    }
    return items
  }

  function parseModeValue(el) {
    const raw = normalizeLabel(
      el.getAttribute?.('data-mode') ||
        el.getAttribute?.('data-value') ||
        el.getAttribute?.('aria-label') ||
        el.textContent
    ).toLowerCase()
    if (raw === 'task' || raw.includes('task') || raw.includes('任务')) {
      return 'task'
    }
    if (raw === 'chat' || raw.includes('chat') || raw.includes('对话') || raw.includes('聊天')) {
      return 'chat'
    }
    return null
  }

  function findDeepResearchControl(doc, dom) {
    const direct = Array.from(doc.querySelectorAll(DEEP_RESEARCH_SELECTORS)).find((el) =>
      dom.isElementVisibleOffscreen(el)
    )
    if (direct) {
      return direct
    }
    const buttons = Array.from(doc.querySelectorAll('button, [role="switch"], [role="button"]'))
    return (
      buttons.find(
        (el) =>
          dom.isElementVisibleOffscreen(el) &&
          /deep\s*research|深度研究/i.test(normalizeLabel(el.textContent))
      ) || null
    )
  }

  function readControlsState(doc, dom) {
    const modelItems = readOptionList(doc, MODEL_OPTION_SELECTORS, ['data-model-id', 'data-value'])
    const thinkingItems = readOptionList(doc, THINKING_OPTION_SELECTORS, [
      'data-thinking-level',
      'data-value'
    ])
    const modelTrigger = doc.querySelector(MODEL_TRIGGER_SELECTORS)
    const thinkingTrigger = doc.querySelector(THINKING_TRIGGER_SELECTORS)
    const selectedModelItem = modelItems.find((item) => item.selected)
    const selectedThinkingItem = thinkingItems.find((item) => item.selected)
    const currentModel =
      selectedModelItem?.label ||
      normalizeLabel(
        modelTrigger?.getAttribute?.('data-current-model') || modelTrigger?.textContent
      ) ||
      undefined
    const currentThinkingLevel =
      selectedThinkingItem?.label ||
      normalizeLabel(
        thinkingTrigger?.getAttribute?.('data-current-thinking') || thinkingTrigger?.textContent
      ) ||
      undefined

    const modeNodes = Array.from(doc.querySelectorAll(MODE_OPTION_SELECTORS))
    const modeEntries = []
    for (const el of modeNodes) {
      const mode = parseModeValue(el)
      if (mode && !modeEntries.some((entry) => entry.mode === mode)) {
        modeEntries.push({ mode, selected: isControlSelected(el), el })
      }
    }
    const currentMode = modeEntries.find((entry) => entry.selected)?.mode
    const deepResearchEl = findDeepResearchControl(doc, dom)
    const deepResearchAvailable = Boolean(deepResearchEl)
    const deepResearchEnabled = deepResearchEl ? isControlSelected(deepResearchEl) : undefined

    return {
      modelItems,
      thinkingItems,
      modeEntries,
      deepResearchEl,
      snapshot: {
        models: modelItems.map(({ id, label, selected }) => ({ id, label, selected })),
        thinkingLevels: thinkingItems.map(({ id, label, selected }) => ({ id, label, selected })),
        modes: modeEntries.map((entry) => entry.mode),
        deepResearchAvailable,
        ...(currentModel ? { currentModel } : {}),
        ...(currentThinkingLevel ? { currentThinkingLevel } : {}),
        ...(currentMode ? { currentMode } : {}),
        ...(deepResearchEnabled !== undefined ? { deepResearchEnabled } : {})
      }
    }
  }

  function matchOption(items, expected) {
    return items.find((item) => sameValue(item.id, expected) || sameValue(item.label, expected))
  }

  function writePromptToEditor(editor, text) {
    const tag = String(editor.tagName || '').toLowerCase()
    if (tag === 'textarea' || tag === 'input') {
      editor.value = text
    } else {
      editor.textContent = text
    }
    if (typeof editor.dispatchEvent === 'function') {
      const EventCtor = editor.ownerDocument?.defaultView?.Event || Event
      editor.dispatchEvent(new EventCtor('input', { bubbles: true }))
    }
  }

  function createContentBridge(options = {}) {
    const doc = options.document || globalThis.document
    const getUrl =
      options.getUrl || (() => String(doc?.location?.href || globalThis.location?.href || ''))
    const dom = resolveDomApi(options.domApi)
    const attachmentsApi = resolveAttachmentsApi(options.attachmentsApi)
    const cardsApi = resolveCardsApi(options.cardsApi)
    const assembler = attachmentsApi.createAttachmentAssembler()
    const cardRegistry = cardsApi.createInteractiveCardRegistry({
      detectSafetyWall: () => dom.detectSafetyWall(doc, getUrl())
    })
    let streamProgress = null
    const buildProgressToken = (text, thoughtSummary, sourcesCount, imageCount) =>
      `${text.length}:${text.slice(-32)}:${thoughtSummary ? thoughtSummary.length : 0}:${sourcesCount}:${imageCount}`
    const throttleMs = Number.isFinite(options.throttleMs) ? options.throttleMs : 80
    const stableWindowMs = Number.isFinite(options.stableWindowMs) ? options.stableWindowMs : 250
    const positive = (value) =>
      typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
    const optionTotalTimeoutMs = positive(options.totalTimeoutMs)
    const optionMaxObserveMs = positive(options.maxObserveMs)
    const optionFirstTokenTimeoutMs = positive(options.firstTokenTimeoutMs)
    const optionIdleTimeoutMs = positive(options.idleTimeoutMs)
    const stopPollIntervalMs = Number.isFinite(options.stopPollIntervalMs)
      ? options.stopPollIntervalMs
      : 50
    const stopVerifyTimeoutMs = Number.isFinite(options.stopVerifyTimeoutMs)
      ? options.stopVerifyTimeoutMs
      : 1500
    const controlReadbackDelayMs = Number.isFinite(options.controlReadbackDelayMs)
      ? options.controlReadbackDelayMs
      : 10
    const sendRuntimeEvent =
      options.sendMessage ||
      ((eventMsg) => {
        const runtime = globalThis.chrome?.runtime
        if (runtime && typeof runtime.sendMessage === 'function') {
          try {
            const maybePromise = runtime.sendMessage(eventMsg)
            if (maybePromise && typeof maybePromise.catch === 'function') {
              maybePromise.catch(() => undefined)
            }
          } catch {
            // Ignore disconnected background worker during page unload.
          }
        }
      })

    function checkSafetyWall() {
      return dom.detectSafetyWall(doc, getUrl())
    }

    function handleProbePing(msg) {
      return {
        ok: true,
        title: doc.title,
        url: getUrl(),
        visibilityState: doc.visibilityState,
        echo: msg.echo,
        now: Date.now()
      }
    }

    function handlePageInspect() {
      const safetyWall = checkSafetyWall()
      if (safetyWall) {
        return { ok: false, safetyWall }
      }
      const { snapshot } = readControlsState(doc, dom)
      const isGenerating = Boolean(findStopButton(doc, dom))
      let progressFields = {}
      if (isGenerating) {
        const latestNode = findResponseNodes(doc).at(-1) || null
        const domText = latestNode ? extractResponseText(latestNode, dom) : ''
        const domThought = latestNode ? dom.extractThoughtSummary(latestNode) : undefined
        const domSources = latestNode ? dom.extractSearchSources(latestNode) : []
        const domImages = latestNode ? attachmentsApi.collectTurnGeneratedImageUrls(latestNode) : []
        const domToken = buildProgressToken(
          domText,
          domThought,
          domSources.length,
          domImages.length
        )
        if (streamProgress) {
          // Prefer live DOM progress when ahead of throttled stream observer so long replies never look stale.
          const hasDomContent =
            domText.length > 0 ||
            Boolean(domThought) ||
            domSources.length > 0 ||
            domImages.length > 0
          const domAhead =
            hasDomContent &&
            (domText.length > streamProgress.outputLength ||
              (domToken !== streamProgress.progressToken &&
                domText.length >= streamProgress.outputLength))
          if (domAhead) {
            streamProgress = {
              lastOutputAt: Date.now(),
              outputLength: domText.length,
              progressToken: domToken
            }
          }
          progressFields = {
            outputLength: streamProgress.outputLength,
            progressToken: streamProgress.progressToken || domToken,
            lastOutputAt: streamProgress.lastOutputAt
          }
        } else {
          progressFields = {
            outputLength: domText.length,
            progressToken: domToken
          }
        }
      }
      const accountHint =
        typeof dom.detectNonSensitiveAccountHint === 'function'
          ? dom.detectNonSensitiveAccountHint(doc, getUrl())
          : null
      return {
        ok: true,
        pageReady: Boolean(findVisibleEditor(doc, dom)),
        url: getUrl(),
        ...(accountHint ? { accountHint } : {}),
        isGenerating,
        ...progressFields,
        models: snapshot.models,
        modes: snapshot.modes,
        deepResearchAvailable: snapshot.deepResearchAvailable,
        ...(snapshot.currentModel ? { currentModel: snapshot.currentModel } : {}),
        ...(snapshot.currentThinkingLevel
          ? { currentThinkingLevel: snapshot.currentThinkingLevel }
          : {}),
        ...(snapshot.currentMode ? { currentMode: snapshot.currentMode } : {}),
        ...(snapshot.deepResearchEnabled !== undefined
          ? { deepResearchEnabled: snapshot.deepResearchEnabled }
          : {})
      }
    }

    function handleListControls() {
      const safetyWall = checkSafetyWall()
      if (safetyWall) {
        return { ok: false, safetyWall }
      }
      const { snapshot } = readControlsState(doc, dom)
      return { ok: true, ...snapshot }
    }

    async function handleSelectModel(payload) {
      const safetyWall = checkSafetyWall()
      if (safetyWall) {
        return { ok: false, safetyWall }
      }
      const targetModel = typeof payload.model === 'string' ? payload.model.trim() : ''
      const targetThinking =
        typeof payload.thinkingLevel === 'string' && payload.thinkingLevel.trim()
          ? payload.thinkingLevel.trim()
          : undefined
      if (!targetModel && !targetThinking) {
        return { ok: false, errorCode: 'model_switch_failed', detail: 'missing_model' }
      }

      let state = readControlsState(doc, dom)
      if (targetModel) {
        let modelOpt = matchOption(state.modelItems, targetModel)
        if (!modelOpt) {
          const trigger = doc.querySelector(MODEL_TRIGGER_SELECTORS)
          if (trigger && isInteractiveVisible(trigger, dom)) {
            trigger.click()
            await delay(controlReadbackDelayMs)
            state = readControlsState(doc, dom)
            modelOpt = matchOption(state.modelItems, targetModel)
          }
        }
        if (!modelOpt) {
          return {
            ok: false,
            errorCode: 'model_switch_failed',
            ...(state.snapshot.currentModel
              ? {
                  selectedModel: state.snapshot.currentModel,
                  currentModel: state.snapshot.currentModel
                }
              : {})
          }
        }
        modelOpt.el.click()
      }

      if (targetThinking) {
        if (targetModel) {
          await delay(controlReadbackDelayMs)
          state = readControlsState(doc, dom)
        }
        let thinkingOpt = matchOption(state.thinkingItems, targetThinking)
        if (!thinkingOpt) {
          const trigger = doc.querySelector(THINKING_TRIGGER_SELECTORS)
          if (trigger && isInteractiveVisible(trigger, dom)) {
            trigger.click()
            await delay(controlReadbackDelayMs)
            state = readControlsState(doc, dom)
            thinkingOpt = matchOption(state.thinkingItems, targetThinking)
          }
        }
        if (thinkingOpt) {
          thinkingOpt.el.click()
        }
      }

      await delay(controlReadbackDelayMs)
      const after = readControlsState(doc, dom)
      const selectedModel = after.snapshot.currentModel
      const selectedThinkingLevel = after.snapshot.currentThinkingLevel
      const matchedModelItem = after.modelItems.find((item) => item.selected)
      const matchedThinkingItem = after.thinkingItems.find((item) => item.selected)
      const modelOk =
        !targetModel ||
        sameValue(selectedModel, targetModel) ||
        sameValue(matchedModelItem?.id, targetModel) ||
        sameValue(matchedModelItem?.label, targetModel)
      const thinkingOk =
        !targetThinking ||
        sameValue(selectedThinkingLevel, targetThinking) ||
        sameValue(matchedThinkingItem?.id, targetThinking) ||
        sameValue(matchedThinkingItem?.label, targetThinking)

      if (!modelOk || !thinkingOk) {
        return {
          ok: false,
          errorCode: 'model_switch_failed',
          ...(selectedModel ? { selectedModel, currentModel: selectedModel } : {}),
          ...(selectedThinkingLevel
            ? { selectedThinkingLevel, currentThinkingLevel: selectedThinkingLevel }
            : {})
        }
      }
      return {
        ok: true,
        ...(selectedModel || targetModel
          ? {
              selectedModel: selectedModel || targetModel,
              currentModel: selectedModel || targetModel
            }
          : {}),
        ...(matchedModelItem?.id ? { selectedModelId: matchedModelItem.id } : {}),
        ...(selectedThinkingLevel
          ? { selectedThinkingLevel, currentThinkingLevel: selectedThinkingLevel }
          : {}),
        ...(matchedThinkingItem?.id ? { selectedThinkingLevelId: matchedThinkingItem.id } : {})
      }
    }

    async function handleToggleDeepResearch(payload) {
      const safetyWall = checkSafetyWall()
      if (safetyWall) {
        return { ok: false, safetyWall }
      }
      const desired = typeof payload.enabled === 'boolean' ? payload.enabled : undefined
      const control = findDeepResearchControl(doc, dom)
      if (!control) {
        return { ok: false, errorCode: 'deep_research_toggle_failed', detail: 'control_not_found' }
      }
      const before = isControlSelected(control)
      if (desired === undefined || before !== desired) {
        control.click()
      }
      await delay(controlReadbackDelayMs)
      const refreshed = findDeepResearchControl(doc, dom) || control
      const actual = isControlSelected(refreshed)
      if (desired !== undefined && actual !== desired) {
        return {
          ok: false,
          errorCode: 'deep_research_toggle_failed',
          enabled: actual,
          deepResearchEnabled: actual
        }
      }
      return { ok: true, enabled: actual, deepResearchEnabled: actual }
    }

    async function handleSetMode(payload) {
      const safetyWall = checkSafetyWall()
      if (safetyWall) {
        return { ok: false, safetyWall }
      }
      const desiredMode = payload.mode === 'chat' || payload.mode === 'task' ? payload.mode : null
      const before = readControlsState(doc, dom)
      if (!desiredMode) {
        return {
          ok: false,
          errorCode: 'mode_switch_failed',
          ...(before.snapshot.currentMode ? { currentMode: before.snapshot.currentMode } : {})
        }
      }
      const entry = before.modeEntries.find((item) => item.mode === desiredMode)
      if (!entry) {
        return {
          ok: false,
          errorCode: 'mode_switch_failed',
          ...(before.snapshot.currentMode ? { currentMode: before.snapshot.currentMode } : {})
        }
      }
      if (!entry.selected) {
        entry.el.click()
      }
      await delay(controlReadbackDelayMs)
      const after = readControlsState(doc, dom)
      const actualMode = after.snapshot.currentMode
      if (actualMode !== desiredMode) {
        return {
          ok: false,
          errorCode: 'mode_switch_failed',
          ...(actualMode ? { mode: actualMode, currentMode: actualMode } : {})
        }
      }
      return { ok: true, mode: actualMode, currentMode: actualMode }
    }

    async function handleStopGeneration(payload) {
      const safetyWall = checkSafetyWall()
      if (safetyWall) {
        return { ok: false, safetyWall, confirmedStopped: false }
      }
      const stopBtn = findStopButton(doc, dom)
      if (!stopBtn) {
        return { ok: true, confirmedStopped: true }
      }
      stopBtn.click()
      const timeoutMs =
        typeof payload.timeoutMs === 'number' && payload.timeoutMs > 0
          ? payload.timeoutMs
          : stopVerifyTimeoutMs
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        await delay(stopPollIntervalMs)
        if (!findStopButton(doc, dom)) {
          return { ok: true, confirmedStopped: true }
        }
      }
      return { ok: true, confirmedStopped: !findStopButton(doc, dom) }
    }

    function verifySessionAnchor(payload) {
      const expectedConversationId =
        typeof payload.expectedConversationId === 'string' && payload.expectedConversationId.trim()
          ? payload.expectedConversationId.trim()
          : undefined
      const requireNewConversation = payload.requireNewConversation === true
      const forbiddenConversationIds = Array.isArray(payload.forbiddenConversationIds)
        ? payload.forbiddenConversationIds.filter((item) => typeof item === 'string' && item.trim())
        : []
      const currentConvId = extractConversationId(getUrl())
      if (expectedConversationId && currentConvId !== expectedConversationId) {
        return {
          ok: false,
          errorCode: 'session_anchor_mismatch',
          detail: 'conversation_id_mismatch'
        }
      }
      if (
        !expectedConversationId &&
        (requireNewConversation ||
          (currentConvId && forbiddenConversationIds.includes(currentConvId)))
      ) {
        if (currentConvId) {
          const newChatBtn = Array.from(doc.querySelectorAll(NEW_CHAT_BUTTON_SELECTORS)).find(
            (el) => isInteractiveVisible(el, dom)
          )
          if (newChatBtn) {
            newChatBtn.click()
            return delay(controlReadbackDelayMs).then(() =>
              extractConversationId(getUrl())
                ? {
                    ok: false,
                    errorCode: 'session_anchor_mismatch',
                    detail: 'new_conversation_unconfirmed'
                  }
                : null
            )
          }
          if (extractConversationId(getUrl())) {
            return {
              ok: false,
              errorCode: 'session_anchor_mismatch',
              detail: 'new_conversation_unconfirmed'
            }
          }
        }
      }
      return null
    }

    async function handleSendPrompt(msg) {
      const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : msg
      const safetyWall = checkSafetyWall()
      if (safetyWall) {
        return { ok: false, safetyWall }
      }
      const text = typeof payload.text === 'string' ? payload.text : ''
      if (!text.trim()) {
        return { ok: false, errorCode: 'invalid_text' }
      }
      const anchorCheck = verifySessionAnchor(payload)
      const anchorFailure =
        anchorCheck && typeof anchorCheck.then === 'function' ? await anchorCheck : anchorCheck
      if (anchorFailure) {
        return anchorFailure
      }
      const expectedMode =
        payload.expectedMode === 'chat' || payload.expectedMode === 'task'
          ? payload.expectedMode
          : undefined
      if (expectedMode) {
        const { snapshot } = readControlsState(doc, dom)
        if (!snapshot.currentMode || snapshot.currentMode !== expectedMode) {
          return {
            ok: false,
            errorCode: 'mode_mismatch',
            ...(snapshot.currentMode ? { currentMode: snapshot.currentMode } : {}),
            detail: snapshot.currentMode ? 'mode_mismatch' : 'mode_unknown'
          }
        }
      }
      const editor = findVisibleEditor(doc, dom)
      if (!editor) {
        return { ok: false, errorCode: 'dom_mismatch', detail: 'editor_not_found' }
      }
      const sendBtn = findSendButton(doc, dom)
      if (!sendBtn) {
        return {
          ok: false,
          errorCode: 'dom_mismatch',
          detail: 'send_button_not_found'
        }
      }

      const requestId =
        typeof payload.requestId === 'string'
          ? payload.requestId
          : typeof msg.requestId === 'string'
            ? msg.requestId
            : ''
      const sessionId =
        typeof payload.sessionId === 'string'
          ? payload.sessionId
          : typeof msg.sessionId === 'string'
            ? msg.sessionId
            : ''

      const existingResponses = findResponseNodes(doc)
      const baselineCount = existingResponses.length
      const baselineNode = existingResponses.at(-1) || null
      const baselineText = baselineNode ? extractResponseText(baselineNode, dom) : ''

      writePromptToEditor(editor, text)
      sendBtn.click()
      const submittedUrl = getUrl()
      const submittedConvId = extractConversationId(submittedUrl)
      sendRuntimeEvent({
        type: 'SEND_SUBMITTED',
        payload: {
          requestId,
          sessionId,
          ...(submittedConvId ? { conversationId: submittedConvId } : {}),
          webUrl: submittedUrl
        }
      })

      return new Promise((resolve) => {
        let settled = false
        streamProgress = { lastOutputAt: Date.now(), outputLength: 0, progressToken: '' }
        let lastText = ''
        let lastThoughtSummary
        let lastSources = []
        let lastImageUrls = []
        let lastResponseNode = null
        let lastCardsSignature = ''
        let sawStop = Boolean(findStopButton(doc, dom))
        let throttleTimer = null
        let stableTimer = null
        let firstTokenTimer = null
        let idleTimer = null
        let totalTimer = null

        const totalTimeoutMs =
          positive(payload.totalTimeoutMs) ??
          positive(payload.timeoutMs) ??
          optionTotalTimeoutMs ??
          optionMaxObserveMs ??
          180000
        const firstTokenTimeoutMs =
          positive(payload.firstTokenTimeoutMs) ??
          optionFirstTokenTimeoutMs ??
          Math.min(45000, totalTimeoutMs)
        const idleTimeoutMs =
          positive(payload.idleTimeoutMs) ?? optionIdleTimeoutMs ?? Math.min(35000, totalTimeoutMs)

        const ObserverCtor = doc.defaultView?.MutationObserver || globalThis.MutationObserver
        let observer = null

        const cleanup = () => {
          streamProgress = null
          if (observer) {
            observer.disconnect()
            observer = null
          }
          if (throttleTimer !== null) {
            clearTimeout(throttleTimer)
            throttleTimer = null
          }
          if (stableTimer !== null) {
            clearTimeout(stableTimer)
            stableTimer = null
          }
          if (firstTokenTimer !== null) {
            clearTimeout(firstTokenTimer)
            firstTokenTimer = null
          }
          if (idleTimer !== null) {
            clearTimeout(idleTimer)
            idleTimer = null
          }
          if (totalTimer !== null) {
            clearTimeout(totalTimer)
            totalTimer = null
          }
        }

        const finish = (result) => {
          if (settled) {
            return
          }
          settled = true
          cleanup()
          resolve(result)
        }

        const emitSafetyWallAndAbort = (wallCode) => {
          sendRuntimeEvent({
            type: 'SAFETY_WALL',
            payload: { code: wallCode, safetyWall: wallCode, requestId, sessionId }
          })
          finish({ ok: false, safetyWall: wallCode })
        }

        const resolveActiveResponseNode = () => {
          const nodes = findResponseNodes(doc)
          if (nodes.length > baselineCount) {
            return nodes.at(-1) || null
          }
          const candidate = nodes.at(-1) || null
          if (!candidate) {
            return null
          }
          if (candidate !== baselineNode) {
            return candidate
          }
          return extractResponseText(candidate, dom) !== baselineText ? candidate : null
        }

        const collectMergedImageUrls = () => {
          const finalNode = lastResponseNode || resolveActiveResponseNode()
          const collected = attachmentsApi.collectTurnGeneratedImageUrls(finalNode)
          return Array.from(new Set([...lastImageUrls, ...collected]))
        }

        const emitDoneAndFinish = () => {
          const webUrl = getUrl()
          const conversationId = extractConversationId(webUrl)
          const generatedImageUrls = collectMergedImageUrls()
          const imageField = generatedImageUrls.length > 0 ? { generatedImageUrls } : {}
          const donePayload = {
            requestId,
            sessionId,
            text: lastText,
            ...(lastThoughtSummary !== undefined ? { thoughtSummary: lastThoughtSummary } : {}),
            sources: lastSources,
            webUrl,
            ...(conversationId ? { conversationId } : {}),
            ...imageField
          }
          sendRuntimeEvent({ type: 'STREAM_DONE', payload: donePayload })
          finish({
            ok: true,
            text: lastText,
            ...(lastThoughtSummary !== undefined ? { thoughtSummary: lastThoughtSummary } : {}),
            sources: lastSources,
            webUrl,
            ...(conversationId ? { conversationId } : {}),
            ...imageField
          })
        }

        const timeoutErrorCodeFor = (reason) => {
          if (reason === 'first_token_timeout') {
            return 'stream_first_token_timeout'
          }
          if (reason === 'idle_timeout') {
            return 'stream_idle_timeout'
          }
          return 'stream_total_timeout'
        }

        const emitIncompleteAndFinish = (reason) => {
          if (settled) {
            return
          }
          const finalCheck = readAndEmitUpdate()
          if (finalCheck.aborted || settled) {
            return
          }
          if (
            (reason === 'first_token_timeout' || reason === 'idle_timeout') &&
            finalCheck.changed
          ) {
            // Effective output arrived inside the throttle window before timeout fired; cancel timeout settlement.
            const stopVisible = Boolean(findStopButton(doc, dom))
            if (stopVisible) {
              sawStop = true
              if (stableTimer !== null) {
                clearTimeout(stableTimer)
                stableTimer = null
              }
            } else if (sawStop) {
              scheduleStableCheck()
            }
            return
          }
          const errorCode = timeoutErrorCodeFor(reason)
          const webUrl = getUrl()
          const conversationId = extractConversationId(webUrl)
          const generatedImageUrls = collectMergedImageUrls()
          const imageField = generatedImageUrls.length > 0 ? { generatedImageUrls } : {}
          sendRuntimeEvent({
            type: 'STREAM_INCOMPLETE',
            payload: {
              requestId,
              sessionId,
              finishReason: reason,
              errorCode,
              incomplete: true,
              text: lastText,
              ...(lastThoughtSummary !== undefined ? { thoughtSummary: lastThoughtSummary } : {}),
              sources: lastSources,
              webUrl,
              ...(conversationId ? { conversationId } : {}),
              ...imageField
            }
          })
          finish({
            ok: false,
            incomplete: true,
            finishReason: reason,
            errorCode,
            detail: reason,
            text: lastText,
            ...(lastThoughtSummary !== undefined ? { thoughtSummary: lastThoughtSummary } : {}),
            sources: lastSources,
            webUrl,
            ...(conversationId ? { conversationId } : {}),
            ...imageField
          })
        }

        const resetIdleTimer = () => {
          if (idleTimer !== null) {
            clearTimeout(idleTimer)
          }
          idleTimer = setTimeout(() => {
            idleTimer = null
            emitIncompleteAndFinish('idle_timeout')
          }, idleTimeoutMs)
        }

        const markEffectiveOutput = () => {
          if (firstTokenTimer !== null) {
            clearTimeout(firstTokenTimer)
            firstTokenTimer = null
          }
          resetIdleTimer()
        }

        const readAndEmitUpdate = () => {
          const wallCode = checkSafetyWall()
          if (wallCode) {
            emitSafetyWallAndAbort(wallCode)
            return { aborted: true, changed: false }
          }
          const node = resolveActiveResponseNode()
          let changed = false
          if (node) {
            lastResponseNode = node
            const nextText = extractResponseText(node, dom)
            const thoughtSummary = dom.extractThoughtSummary(node)
            const sources = dom.extractSearchSources(node)
            const diff = dom.computeStreamDiff(lastText, nextText)
            const metaChanged =
              thoughtSummary !== lastThoughtSummary || !sourcesEqual(lastSources, sources)
            const nextImageUrls = attachmentsApi.collectTurnGeneratedImageUrls(node)
            const hasNewImage =
              nextImageUrls.length > lastImageUrls.length ||
              nextImageUrls.some((url) => !lastImageUrls.includes(url))
            if (hasNewImage) {
              lastImageUrls = nextImageUrls
            }
            if (diff) {
              lastText = nextText
              lastThoughtSummary = thoughtSummary
              lastSources = sources
              changed = true
              streamProgress = {
                lastOutputAt: Date.now(),
                outputLength: nextText.length,
                progressToken: buildProgressToken(
                  nextText,
                  thoughtSummary,
                  sources.length,
                  lastImageUrls.length
                )
              }
              markEffectiveOutput()
              const eventPayload = {
                requestId,
                sessionId,
                ...(diff.type === 'STREAM_DELTA' ? { delta: diff.delta } : { text: diff.text }),
                ...(thoughtSummary !== undefined ? { thoughtSummary } : {}),
                ...(sources.length > 0 ? { sources } : {})
              }
              sendRuntimeEvent({ type: diff.type, payload: eventPayload })
            } else if (metaChanged || hasNewImage) {
              lastThoughtSummary = thoughtSummary
              lastSources = sources
              changed = true
              streamProgress = {
                lastOutputAt: Date.now(),
                outputLength: nextText.length,
                progressToken: buildProgressToken(
                  nextText,
                  thoughtSummary,
                  sources.length,
                  lastImageUrls.length
                )
              }
              markEffectiveOutput()
            }
          }
          const cards = sessionId ? cardRegistry.scanInteractiveCards(doc, sessionId) : []
          if (cards.length > 0) {
            const cardsSignature = buildCardsSignature(cards)
            if (cardsSignature !== lastCardsSignature) {
              lastCardsSignature = cardsSignature
              sendRuntimeEvent({
                type: 'INTERACTIVE_CARDS',
                payload: { requestId, sessionId, cards }
              })
            }
          } else {
            lastCardsSignature = ''
          }
          return { aborted: false, changed }
        }

        const scheduleStableCheck = () => {
          if (!sawStop) {
            return
          }
          if (stableTimer !== null) {
            clearTimeout(stableTimer)
          }
          stableTimer = setTimeout(() => {
            stableTimer = null
            if (settled) {
              return
            }
            const check = readAndEmitUpdate()
            if (check.aborted) {
              return
            }
            const stopVisible = Boolean(findStopButton(doc, dom))
            if (stopVisible) {
              sawStop = true
              return
            }
            if (!sawStop) {
              return
            }
            if (check.changed) {
              scheduleStableCheck()
              return
            }
            emitDoneAndFinish()
          }, stableWindowMs)
        }

        const sampleStream = () => {
          if (settled) {
            return
          }
          const result = readAndEmitUpdate()
          if (result.aborted) {
            return
          }
          const stopVisible = Boolean(findStopButton(doc, dom))
          if (stopVisible) {
            sawStop = true
            if (stableTimer !== null) {
              clearTimeout(stableTimer)
              stableTimer = null
            }
            return
          }
          if (sawStop) {
            if (result.changed || stableTimer === null) {
              scheduleStableCheck()
            }
          }
        }

        const scheduleSample = () => {
          if (settled || throttleTimer !== null) {
            return
          }
          throttleTimer = setTimeout(() => {
            throttleTimer = null
            sampleStream()
          }, throttleMs)
        }

        const observeTarget = doc.body || doc.documentElement
        if (observeTarget && typeof ObserverCtor === 'function') {
          observer = new ObserverCtor(() => {
            scheduleSample()
          })
          observer.observe(observeTarget, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true
          })
        }

        firstTokenTimer = setTimeout(() => {
          firstTokenTimer = null
          emitIncompleteAndFinish('first_token_timeout')
        }, firstTokenTimeoutMs)

        totalTimer = setTimeout(() => {
          totalTimer = null
          emitIncompleteAndFinish('total_timeout')
        }, totalTimeoutMs)

        scheduleSample()
      })
    }

    function resolveSessionId(msg, payload) {
      if (typeof payload.sessionId === 'string') {
        return payload.sessionId
      }
      if (typeof msg.sessionId === 'string') {
        return msg.sessionId
      }
      return ''
    }

    function handleUploadChunk(payload) {
      return assembler.receiveChunk(payload)
    }

    async function handleUploadCommit(payload) {
      const anchorCheck = verifySessionAnchor(payload)
      const anchorFailure =
        anchorCheck && typeof anchorCheck.then === 'function' ? await anchorCheck : anchorCheck
      if (anchorFailure) {
        return anchorFailure
      }
      const uploadId = typeof payload.uploadId === 'string' ? payload.uploadId : ''
      const assembled = assembler.commitUpload(uploadId)
      if (!assembled.ok || !assembled.file) {
        return { ok: false, errorCode: assembled.errorCode || 'attachment_incomplete' }
      }
      const injected = attachmentsApi.injectFileWithFallback(doc, assembled.file)
      if (!injected.ok) {
        return {
          ok: false,
          errorCode: 'attachment_injection_failed',
          method: injected.method || 'none',
          ...(injected.error ? { detail: injected.error } : {})
        }
      }
      return { ok: true, uploadId, method: injected.method }
    }

    async function handleWaitAttachmentsReady(payload) {
      const expectedCount = typeof payload.expectedCount === 'number' ? payload.expectedCount : 1
      const waitOptions = {}
      if (typeof payload.timeoutMs === 'number' && payload.timeoutMs > 0) {
        waitOptions.timeoutMs = payload.timeoutMs
      }
      if (typeof payload.pollIntervalMs === 'number' && payload.pollIntervalMs > 0) {
        waitOptions.pollIntervalMs = payload.pollIntervalMs
      }
      return attachmentsApi.waitAttachmentsReady(doc, expectedCount, waitOptions)
    }

    function handleScanCards(msg, payload) {
      const safetyWall = checkSafetyWall()
      if (safetyWall) {
        return {
          ok: false,
          errorCode: safetyWall,
          safetyWall,
          detail: `safety_wall:${safetyWall}`
        }
      }
      const sessionId = resolveSessionId(msg, payload)
      const cards = cardRegistry.scanInteractiveCards(doc, sessionId)
      return { ok: true, cards }
    }

    function handleClickCard(msg, payload) {
      const safetyWall = checkSafetyWall()
      if (safetyWall) {
        return {
          ok: false,
          errorCode: safetyWall,
          safetyWall,
          detail: `safety_wall:${safetyWall}`
        }
      }
      const sessionId = resolveSessionId(msg, payload)
      return cardRegistry.clickInteractiveCard({
        cardId: payload.cardId,
        sessionId,
        actionId: payload.actionId,
        customInputText: payload.customInputText
      })
    }

    function handleCheckRecovery() {
      const state = cardsApi.detectPageRecoveryState(doc, getUrl(), dom)
      return { ok: true, ...state }
    }

    async function handleContentCommand(msg) {
      if (!msg || typeof msg.type !== 'string') {
        return { ok: false, errorCode: 'dom_mismatch', detail: 'invalid_message' }
      }
      const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : msg
      switch (msg.type) {
        case 'PROBE_PING': {
          return handleProbePing(msg)
        }
        case 'PAGE_INSPECT': {
          return handlePageInspect()
        }
        case 'SEND_PROMPT': {
          return handleSendPrompt(msg)
        }
        case 'STOP_GENERATION': {
          return handleStopGeneration(payload)
        }
        case 'LIST_CONTROLS': {
          return handleListControls()
        }
        case 'SELECT_MODEL': {
          return handleSelectModel(payload)
        }
        case 'TOGGLE_DEEP_RESEARCH': {
          return handleToggleDeepResearch(payload)
        }
        case 'SET_MODE': {
          return handleSetMode(payload)
        }
        case 'UPLOAD_CHUNK': {
          return handleUploadChunk(payload)
        }
        case 'UPLOAD_COMMIT': {
          return handleUploadCommit(payload)
        }
        case 'WAIT_ATTACHMENTS_READY': {
          return handleWaitAttachmentsReady(payload)
        }
        case 'SCAN_CARDS': {
          return handleScanCards(msg, payload)
        }
        case 'CLICK_CARD': {
          return handleClickCard(msg, payload)
        }
        case 'CHECK_RECOVERY': {
          return handleCheckRecovery()
        }
        default: {
          return { ok: false, errorCode: 'dom_mismatch', detail: `unsupported_type:${msg.type}` }
        }
      }
    }

    return { handleContentCommand }
  }

  function handleContentCommand(msg, options) {
    return createContentBridge(options).handleContentCommand(msg)
  }

  if (globalThis.chrome?.runtime?.onMessage?.addListener) {
    const defaultBridge = createContentBridge()
    globalThis.chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || typeof msg.type !== 'string') {
        return false
      }
      if (msg.type === 'PROBE_PING') {
        sendResponse({
          ok: true,
          title: document.title,
          url: location.href,
          visibilityState: document.visibilityState,
          echo: msg.echo,
          now: Date.now()
        })
        return false
      }
      if (!ASYNC_COMMANDS.has(msg.type)) {
        return false
      }
      defaultBridge
        .handleContentCommand(msg)
        .then((result) => {
          sendResponse(result)
        })
        .catch((err) => {
          sendResponse({
            ok: false,
            errorCode: 'dom_mismatch',
            detail: err instanceof Error ? err.message : String(err)
          })
        })
      return true
    })
  }

  if (typeof module === 'object' && module !== null && module.exports) {
    module.exports = { handleContentCommand, createContentBridge }
  }
})()
