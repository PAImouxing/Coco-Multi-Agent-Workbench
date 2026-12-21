import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  COCO_GEMINI_BRIDGE_EXE_NAME,
  COCO_GEMINI_BRIDGE_MANIFEST_NAME,
  computeSha256Hex,
  isSafeManifestFileName,
  validateCocoGeminiBridgeManifest,
  verifyCocoGeminiBridgeBinary
} from './coco-gemini-bridge-binary'

const require = createRequire(import.meta.url)
const verifyModule: {
  verifyPackagedCocoGeminiBridge: (resourcesDir: string) => void
} = require('../../../config/scripts/desktop-distribution/runtime-verification/verify-packaged-coco-gemini-bridge.cjs')
const { verifyPackagedCocoGeminiBridge } = verifyModule

const createdDirs: string[] = []

async function createTempBinDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-gemini-bridge-bin-test-'))
  createdDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

describe('coco-gemini-bridge-binary', () => {
  it('校验通过：Windows + .NET 运行时存在 + 清单与二进制 SHA-256 完全匹配', async () => {
    const binDir = await createTempBinDir()
    const exeBytes = Buffer.from('MZ-fake-coco-gemini-bridge-binary-v1', 'utf8')
    const dllBytes = Buffer.from('MZ-fake-interop-uia-dll-v1', 'utf8')
    const exeHash = computeSha256Hex(exeBytes)
    const dllHash = computeSha256Hex(dllBytes)

    await writeFile(join(binDir, COCO_GEMINI_BRIDGE_EXE_NAME), exeBytes)
    await writeFile(join(binDir, 'Interop.UIAutomationClient.dll'), dllBytes)
    await writeFile(
      join(binDir, COCO_GEMINI_BRIDGE_MANIFEST_NAME),
      JSON.stringify({
        schemaVersion: 1,
        binary: COCO_GEMINI_BRIDGE_EXE_NAME,
        files: {
          [COCO_GEMINI_BRIDGE_EXE_NAME]: exeHash,
          'Interop.UIAutomationClient.dll': dllHash
        }
      }),
      'utf8'
    )

    const result = await verifyCocoGeminiBridgeBinary({
      platform: 'win32',
      binDir,
      env: { WINDIR: 'C:\\Windows' },
      pathExists: async (candidate) => candidate.endsWith('mscorlib.dll')
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.status).toBe('ready')
      expect(result.binaryPath).toBe(join(binDir, COCO_GEMINI_BRIDGE_EXE_NAME))
      expect(result.verifiedFiles[COCO_GEMINI_BRIDGE_EXE_NAME]).toBe(exeHash)
      expect(result.verifiedFiles['Interop.UIAutomationClient.dll']).toBe(dllHash)
    }
  })

  it('缺失降级：二进制被杀软隔离/缺失时优雅降级并给出本渠道恢复指引（不跨渠道导流）', async () => {
    const binDir = await createTempBinDir()
    await writeFile(
      join(binDir, COCO_GEMINI_BRIDGE_MANIFEST_NAME),
      JSON.stringify({
        schemaVersion: 1,
        binary: COCO_GEMINI_BRIDGE_EXE_NAME,
        files: {
          [COCO_GEMINI_BRIDGE_EXE_NAME]: 'a'.repeat(64)
        }
      }),
      'utf8'
    )

    const result = await verifyCocoGeminiBridgeBinary({
      platform: 'win32',
      binDir,
      pathExists: async () => true
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.status).toBe('missing_binary')
      expect(result.failedFile).toBe(COCO_GEMINI_BRIDGE_EXE_NAME)
      expect(result.message).toContain('杀毒软件隔离')
      expect(result.guidance).toContain('重新安装 Coco')
      expect(result.guidance).not.toContain('官方 Gemini API')
    }
  })

  it('完整性拦截：小组件被篡改导致 SHA-256 不一致时拒绝启动', async () => {
    const binDir = await createTempBinDir()
    const originalBytes = Buffer.from('trusted-bridge-exe', 'utf8')
    const tamperedBytes = Buffer.from('tampered-bridge-exe', 'utf8')
    await writeFile(join(binDir, COCO_GEMINI_BRIDGE_EXE_NAME), tamperedBytes)
    await writeFile(
      join(binDir, COCO_GEMINI_BRIDGE_MANIFEST_NAME),
      JSON.stringify({
        schemaVersion: 1,
        binary: COCO_GEMINI_BRIDGE_EXE_NAME,
        files: {
          [COCO_GEMINI_BRIDGE_EXE_NAME]: computeSha256Hex(originalBytes)
        }
      }),
      'utf8'
    )

    const result = await verifyCocoGeminiBridgeBinary({
      platform: 'win32',
      binDir,
      pathExists: async () => true
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.status).toBe('hash_mismatch')
      expect(result.failedFile).toBe(COCO_GEMINI_BRIDGE_EXE_NAME)
      expect(result.message).toContain('SHA-256')
    }
  })

  it('缺失降级：清单缺失、JSON 损坏与路径穿越文件名一律拒绝', async () => {
    const binDir = await createTempBinDir()
    const missing = await verifyCocoGeminiBridgeBinary({
      platform: 'win32',
      binDir,
      pathExists: async () => true
    })
    expect(missing.ok).toBe(false)
    if (!missing.ok) {
      expect(missing.status).toBe('missing_manifest')
    }

    await writeFile(join(binDir, COCO_GEMINI_BRIDGE_MANIFEST_NAME), '{invalid-json', 'utf8')
    const broken = await verifyCocoGeminiBridgeBinary({
      platform: 'win32',
      binDir,
      pathExists: async () => true
    })
    expect(broken.ok).toBe(false)
    if (!broken.ok) {
      expect(broken.status).toBe('invalid_manifest')
    }

    expect(isSafeManifestFileName('../evil.exe')).toBe(false)
    expect(isSafeManifestFileName('sub/coco-gemini-bridge.exe')).toBe(false)
    expect(
      validateCocoGeminiBridgeManifest({
        schemaVersion: 1,
        binary: COCO_GEMINI_BRIDGE_EXE_NAME,
        files: {
          [COCO_GEMINI_BRIDGE_EXE_NAME]: 'a'.repeat(64),
          '..\\outside.dll': 'b'.repeat(64)
        }
      })
    ).toBeNull()
  })

  it('缺失降级：缺少 .NET Framework 4.x 运行时或非 Windows 平台时优雅降级', async () => {
    const missingRuntime = await verifyCocoGeminiBridgeBinary({
      platform: 'win32',
      binDir: 'C:\\non-existent',
      pathExists: async () => false
    })
    expect(missingRuntime.ok).toBe(false)
    if (!missingRuntime.ok) {
      expect(missingRuntime.status).toBe('missing_dotnet_runtime')
      expect(missingRuntime.guidance).toContain('.NET Framework')
    }

    const nonWin = await verifyCocoGeminiBridgeBinary({
      platform: 'darwin',
      binDir: '/tmp/none'
    })
    expect(nonWin.ok).toBe(false)
    if (!nonWin.ok) {
      expect(nonWin.status).toBe('unsupported_platform')
    }
  })

  it('打包期验真脚本：正常清单通过，缺失文件或篡改哈希立刻抛错阻断打包', async () => {
    const resourcesDir = await createTempBinDir()
    const binDir = join(resourcesDir, 'bin')
    await mkdir(binDir, { recursive: true })
    const exeBytes = Buffer.from('packaged-coco-bridge-bytes', 'utf8')
    await writeFile(join(binDir, COCO_GEMINI_BRIDGE_EXE_NAME), exeBytes)
    await writeFile(
      join(binDir, COCO_GEMINI_BRIDGE_MANIFEST_NAME),
      JSON.stringify({
        schemaVersion: 1,
        binary: COCO_GEMINI_BRIDGE_EXE_NAME,
        files: {
          [COCO_GEMINI_BRIDGE_EXE_NAME]: computeSha256Hex(exeBytes)
        }
      }),
      'utf8'
    )

    expect(() => verifyPackagedCocoGeminiBridge(resourcesDir)).not.toThrow()

    await writeFile(join(binDir, COCO_GEMINI_BRIDGE_EXE_NAME), Buffer.from('tampered', 'utf8'))
    expect(() => verifyPackagedCocoGeminiBridge(resourcesDir)).toThrow(/SHA-256 mismatch/i)

    await rm(join(binDir, COCO_GEMINI_BRIDGE_EXE_NAME))
    expect(() => verifyPackagedCocoGeminiBridge(resourcesDir)).toThrow(/Missing packaged/i)
  })

  it.skipIf(process.platform !== 'win32')(
    'Windows 实编译小组件离线协议测谎仪：SHA-256 校验、ping 帧握手、伪造父 PID 与命令行直发拒接',
    async () => {
      const repoRoot = resolve(import.meta.dirname, '..', '..', '..')
      const verified = await verifyCocoGeminiBridgeBinary({
        platform: 'win32',
        repoRoot,
        isPackaged: false
      })
      expect(verified.ok).toBe(true)
      if (!verified.ok) {
        return
      }

      // 1. 合法父 PID + 4-byte BE length-prefixed ping 帧（零 UIA 访问）
      const pingResult = await new Promise<{ exitCode: number | null; response: unknown }>(
        (resolvePromise, rejectPromise) => {
          const child = spawn(
            verified.binaryPath,
            ['--stdio-json-frame', '--parent-pid', String(process.pid)],
            { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
          )
          const chunks: Buffer[] = []
          child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
          child.on('error', rejectPromise)
          child.on('close', (code) => {
            const combined = Buffer.concat(chunks)
            if (combined.length < 4) {
              resolvePromise({ exitCode: code, response: null })
              return
            }
            const len = combined.readUInt32BE(0)
            const body = combined.subarray(4, 4 + len).toString('utf8')
            resolvePromise({ exitCode: code, response: JSON.parse(body) })
          })
          const payload = Buffer.from(JSON.stringify({ action: 'ping' }), 'utf8')
          const frame = Buffer.alloc(4 + payload.length)
          frame.writeUInt32BE(payload.length, 0)
          payload.copy(frame, 4)
          child.stdin.end(frame)
        }
      )

      expect(pingResult.exitCode).toBe(0)
      expect(pingResult.response).toMatchObject({
        ok: true,
        action: 'ping',
        protocol_version: 1,
        parent_pid: process.pid
      })

      // 2. 伪造父 PID 必须以退出码 3 拒绝启动
      const forgedParentExit = await new Promise<number | null>((resolvePromise, rejectPromise) => {
        const child = spawn(
          verified.binaryPath,
          ['--stdio-json-frame', '--parent-pid', String(process.pid + 77777)],
          { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true }
        )
        child.on('error', rejectPromise)
        child.on('close', resolvePromise)
      })
      expect(forgedParentExit).toBe(3)

      // 3. 命令行直接传参发消息必须以退出码 2 拒绝启动
      const cliBypassExit = await new Promise<number | null>((resolvePromise, rejectPromise) => {
        const child = spawn(verified.binaryPath, ['dispatch', '--prompt', 'hello'], {
          stdio: ['ignore', 'ignore', 'ignore'],
          windowsHide: true
        })
        child.on('error', rejectPromise)
        child.on('close', resolvePromise)
      })
      expect(cliBypassExit).toBe(2)

      // 4. P0#1/#2: invoke_send_once 与 clear_editor 缺少三元组绑定时原生二进制直接拒绝（零 UIA 接触）
      const sendFrame = (req: Record<string, unknown>) =>
        new Promise<unknown>((resolvePromise, rejectPromise) => {
          const child = spawn(
            verified.binaryPath,
            ['--stdio-json-frame', '--parent-pid', String(process.pid)],
            { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
          )
          const chunks: Buffer[] = []
          child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
          child.on('error', rejectPromise)
          child.on('close', () => {
            const combined = Buffer.concat(chunks)
            const len = combined.readUInt32BE(0)
            resolvePromise(JSON.parse(combined.subarray(4, 4 + len).toString('utf8')))
          })
          const payload = Buffer.from(JSON.stringify(req), 'utf8')
          const frame = Buffer.alloc(4 + payload.length)
          frame.writeUInt32BE(payload.length, 0)
          payload.copy(frame, 4)
          child.stdin.end(frame)
        })

      await expect(
        sendFrame({ action: 'invoke_send_once', expected_process_instance_id: '1:1' })
      ).resolves.toMatchObject({ ok: false, code: 'missing_binding', invoke_state: 'not_invoked' })
      await expect(
        sendFrame({ action: 'clear_editor', expected_process_instance_id: '1:1' })
      ).resolves.toMatchObject({ ok: false, code: 'clear_unverified' })
      await expect(sendFrame({ action: 'stop_generation' })).resolves.toMatchObject({
        ok: false,
        code: 'missing_stop_credentials'
      })
      await expect(
        sendFrame({
          action: 'stop_generation',
          expected_process_instance_id: '1:1',
          baseline_fingerprint: 'fp-1'
        })
      ).resolves.toMatchObject({ ok: false, code: 'missing_stop_credentials' })

      // 5. P0#1/#2/#4 + R2 #3/#4: 直接反射调用真实编译二进制静态校验函数（零 UIA 接触）
      //    验证 InChatMode=false 不可绕过、短问句「继续」切会话必拦截、回复含「继续」正常提取、
      //    102 字符基线后追短问句不漏锚点不误判切换、以及聊天正文 reCAPTCHA 先排祖先不误熔断
      const psScript = [
        `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)`,
        `$asm = [System.Reflection.Assembly]::LoadFrom('${verified.binaryPath.replace(/'/g, "''")}')`,
        `$t = $asm.GetType('CocoGeminiBridge')`,
        `$bf = [System.Reflection.BindingFlags]'NonPublic,Static'`,
        `$snapT = $t.GetNestedType('UiSnapshot', [System.Reflection.BindingFlags]'NonPublic')`,
        `$snap = [Activator]::CreateInstance($snapT)`,
        `$snapT.GetField('EditorFound').SetValue($snap, $true)`,
        `$snapT.GetField('InChatMode').SetValue($snap, $false)`,
        `$snapT.GetField('IsTaskMode').SetValue($snap, $false)`,
        `$snapT.GetField('Busy').SetValue($snap, $false)`,
        `$snapT.GetField('SafetyState').SetValue($snap, 'ok')`,
        `$snapT.GetField('TranscriptFingerprint').SetValue($snap, 'fp-1')`,
        `$mVal = $t.GetMethod('ValidateUiPreconditions', $bf)`,
        `$valErr = $mVal.Invoke($null, @($snap, $false, 'fp-1', 'chat'))`,
        `$snapTask = [Activator]::CreateInstance($snapT)`,
        `$snapT.GetField('EditorFound').SetValue($snapTask, $true)`,
        `$snapT.GetField('InChatMode').SetValue($snapTask, $false)`,
        `$snapT.GetField('IsTaskMode').SetValue($snapTask, $true)`,
        `$snapT.GetField('Busy').SetValue($snapTask, $false)`,
        `$snapT.GetField('SafetyState').SetValue($snapTask, 'ok')`,
        `$snapT.GetField('TranscriptFingerprint').SetValue($snapTask, 'fp-1')`,
        `$valTaskErr = $mVal.Invoke($null, @($snapTask, $false, 'fp-1', 'task'))`,
        `$valModeMismatchErr = $mVal.Invoke($null, @($snapTask, $false, 'fp-1', 'chat'))`,
        `$mStop = $t.GetMethod('IsTrustedStopGenerationButtonMetadata', $bf)`,
        `function Test-Stop([string]$nm, [string]$cls, [bool]$en, [bool]$hasEd, [int]$bl, [int]$bt, [int]$br, [int]$bb, [int]$el, [int]$et, [int]$er, [int]$eb, [bool]$sameAnc=$false) { $a = [object[]]@($nm, $cls, $en, $hasEd, $bl, $bt, $br, $bb, $el, $et, $er, $eb, $sameAnc, ''); $ok = [bool]$mStop.Invoke($null, $a); return @{ ok=$ok; reason=[string]$a[13] } }`,
        `$stopPromoCard = Test-Stop "Stop paying for what I don't use" 'card-button' $true $true 100 660 360 710 100 650 800 720`,
        `$stopExactCard = Test-Stop 'Stop' 'card-button' $true $true 720 660 760 700 100 650 800 720`,
        `$stopDisabled = Test-Stop 'Stop' 'send-button' $false $true 720 660 760 700 100 650 800 720`,
        `$stopFarBody = Test-Stop 'Stop' 'mat-button' $true $true 720 100 760 132 100 680 800 740`,
        `$stopComposer = Test-Stop 'Stop' 'send-button' $true $true 720 665 760 705 100 650 800 720`,
        `$stopTaskZh = Test-Stop '停止生成' 'stop-btn' $true $true 720 665 760 705 100 650 800 720`,
        `$stopNoRectFailClosed = Test-Stop 'Stop task' 'btn' $true $false 0 0 0 0 0 0 0 0 $false`,
        `$stopNoRectHierarchy = Test-Stop 'Stop task' 'btn' $true $false 0 0 0 0 0 0 0 0 $true`,
        `$stopNoRectPromo = Test-Stop "Stop paying for what I don't use" 'btn' $true $false 0 0 0 0 0 0 0 0 $true`,
        `$mBase = $t.GetMethod('ComputeBaselineTail', $bf)`,
        `$tailA = $mBase.Invoke($null, @("第一轮问题\`nGemini 说\`nA会话的上一轮独特回答\`n问问 Gemini"))`,
        `$mExt = $t.GetMethod('ExtractLatestAssistantReply', $bf)`,
        `$argsSwitch = [object[]]@("B会话问题\`nGemini 说\`nB会话旧内容\`n继续\`nGemini 说\`nB的泄露答案", "继续", $tailA, $false, $false)`,
        `$rSwitch = $mExt.Invoke($null, $argsSwitch)`,
        `$argsFreshSwitch = [object[]]@("B旧问题\`nGemini 说\`nB历史回答\`n继续\`nGemini 说\`nB的旧答案", "继续", "", $false, $false)`,
        `$rFreshSwitch = $mExt.Invoke($null, $argsFreshSwitch)`,
        `$argsGood = [object[]]@("第一轮问题\`nGemini 说\`nA会话的上一轮独特回答\`n继续\`nGemini 说\`n好的，我们继续往下说。\`n问问 Gemini", "继续", $tailA, $false, $false)`,
        `$rGood = $mExt.Invoke($null, $argsGood)`,
        `$mFind = $t.GetMethod('FindAllAnchorEndsDescending', $bf)`,
        `$longAnchor = ('A' * 102)`,
        `$shortBody = $longAnchor + "\`nhi\`nGemini 说\`nOK"`,
        `$endsLong = @($mFind.Invoke($null, @($shortBody, $longAnchor)))`,
        `$endsOverlap = @($mFind.Invoke($null, @('aaa', 'aa')))`,
        `$endsExact = @($mFind.Invoke($null, @($longAnchor, $longAnchor)))`,
        `$argsLong = [object[]]@($shortBody, 'hi', $longAnchor, $false, $false)`,
        `$rLong = $mExt.Invoke($null, $argsLong)`,
        `$mSafe = $t.GetMethod('EvaluateNonChatSafetyAncestorChain', $bf)`,
        `$safeChatRecaptcha = $mSafe.Invoke($null, @([string[]]@('', '', ''), [string[]]@('', '', 'article'), [int[]]@(50020, 50026, 50026), [int[]]@(0, 0, 0), [string[]]@('如何配置 reCAPTCHA', '', '')))`,
        `$safeChatStatusChild = $mSafe.Invoke($null, @([string[]]@('', '', 'model-response'), [string[]]@('status', '', ''), [int[]]@(50020, 50026, 50026), [int[]]@(2, 0, 0), [string[]]@('rate limit', '', '')))`,
        `$safeBareText = $mSafe.Invoke($null, @([string[]]@(''), [string[]]@(''), [int[]]@(50020), [int[]]@(0), [string[]]@('reCAPTCHA')))`,
        `$safeIframeRecaptcha = $mSafe.Invoke($null, @([string[]]@('', ''), [string[]]@('', ''), [int[]]@(50020, 50030), [int[]]@(0, 0), [string[]]@('I am not a robot', 'reCAPTCHA')))`,
        `$safeDialog = $mSafe.Invoke($null, @([string[]]@('', ''), [string[]]@('', 'dialog'), [int[]]@(50020, 50026), [int[]]@(0, 0), [string[]]@('Sign in to Gemini', '')))`,
        `$candT = $t.GetNestedType('WindowCandidate', [System.Reflection.BindingFlags]'NonPublic')`,
        `$mSelect = $t.GetMethod('SelectPrimaryGeminiWindow', $bf)`,
        `function New-Cand([long]$hwnd, [int]$pidVal, [string]$title, [long]$style, [long]$exStyle, [int]$w, [int]$h, [bool]$hasOwner=$false, [bool]$vis=$true) { $c = [Activator]::CreateInstance($candT); $candT.GetField('Hwnd').SetValue($c, [IntPtr]$hwnd); $candT.GetField('Pid').SetValue($c, $pidVal); $candT.GetField('IsVisible').SetValue($c, $vis); $candT.GetField('IsMinimized').SetValue($c, $false); $candT.GetField('HasOwner').SetValue($c, $hasOwner); $candT.GetField('Title').SetValue($c, $title); $candT.GetField('ClassName').SetValue($c, 'Chrome_WidgetWin_1'); $candT.GetField('Style').SetValue($c, $style); $candT.GetField('ExStyle').SetValue($c, $exStyle); $candT.GetField('Width').SetValue($c, $w); $candT.GetField('Height').SetValue($c, $h); return $c }`,
        `function Invoke-Select($items) { $arr = [Array]::CreateInstance($candT, $items.Count); for ($i=0; $i -lt $items.Count; $i++) { $arr.SetValue($items[$i], $i) }; $args = [object[]]@($arr, [IntPtr]::Zero, 0, $false, $false); $mSelect.Invoke($null, $args) | Out-Null; return @{ hwnd=([IntPtr]$args[1]).ToInt64(); pid=[int]$args[2]; found=[bool]$args[3]; multi=[bool]$args[4] } }`,
        `$mainStyle = [long]0x15C70000; $mainEx = [long]0x00000100; $miniStyle = [long]0x04000000; $miniEx = [long]0x00000008`,
        `$cMain1 = New-Cand 1001 26996 'Gemini' $mainStyle $mainEx 1550 838`,
        `$cMain2SamePid = New-Cand 1002 26996 'Gemini' $mainStyle $mainEx 1200 800`,
        `$cMainSmallOtherPid = New-Cand 1003 27001 'Gemini' $mainStyle $mainEx 400 350`,
        `$cMiniFrameless = New-Cand 2001 26996 'Google Gemini' $miniStyle $miniEx 540 500`,
        `$cMiniTitle = New-Cand 2002 26996 'Gemini Mini Chat' $mainStyle $mainEx 520 480`,
        `$winSingle = Invoke-Select @($cMain1)`,
        `$winMainAndMini = Invoke-Select @($cMiniFrameless, $cMiniTitle, $cMain1)`,
        `$winSamePidTwoMain = Invoke-Select @($cMain1, $cMain2SamePid)`,
        `$winDiffPidSmallMain = Invoke-Select @($cMain1, $cMainSmallOtherPid)`,
        `$winOnlyMini = Invoke-Select @($cMiniFrameless, $cMiniTitle)`,
        `@{ valErr=$valErr; valTaskErr=$valTaskErr; valModeMismatchErr=$valModeMismatchErr; stopPromoCard=$stopPromoCard; stopExactCard=$stopExactCard; stopDisabled=$stopDisabled; stopFarBody=$stopFarBody; stopComposer=$stopComposer; stopTaskZh=$stopTaskZh; stopNoRectFailClosed=$stopNoRectFailClosed; stopNoRectHierarchy=$stopNoRectHierarchy; stopNoRectPromo=$stopNoRectPromo; rSwitch=$rSwitch; obsSwitch=$argsSwitch[3]; swSwitch=$argsSwitch[4]; rFresh=$rFreshSwitch; swFresh=$argsFreshSwitch[4]; rGood=$rGood; obsGood=$argsGood[3]; swGood=$argsGood[4]; endsLong=$endsLong; endsOverlap=$endsOverlap; endsExact=$endsExact; rLong=$rLong; obsLong=$argsLong[3]; swLong=$argsLong[4]; safeChatRecaptcha=$safeChatRecaptcha; safeChatStatusChild=$safeChatStatusChild; safeBareText=$safeBareText; safeIframeRecaptcha=$safeIframeRecaptcha; safeDialog=$safeDialog; winSingle=$winSingle; winMainAndMini=$winMainAndMini; winSamePidTwoMain=$winSamePidTwoMain; winDiffPidSmallMain=$winDiffPidSmallMain; winOnlyMini=$winOnlyMini } | ConvertTo-Json -Compress`
      ].join('; ')
      const encodedPs = Buffer.from(psScript, 'utf16le').toString('base64')
      const psRes = await new Promise<string>((resolvePromise, rejectPromise) => {
        const ps = spawn('powershell', ['-NoProfile', '-EncodedCommand', encodedPs], {
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true
        })
        const out: Buffer[] = []
        const err: Buffer[] = []
        ps.stdout.on('data', (d: Buffer) => out.push(d))
        ps.stderr.on('data', (d: Buffer) => err.push(d))
        ps.on('error', rejectPromise)
        ps.on('close', (code) => {
          if (code !== 0) {
            rejectPromise(new Error(`PS exit ${code}: ${Buffer.concat(err).toString('utf8')}`))
            return
          }
          resolvePromise(Buffer.concat(out).toString('utf8').trim())
        })
      })
      const parsed = JSON.parse(psRes)
      expect(parsed.valErr).toContain('not_in_chat_mode')
      expect(parsed.valTaskErr).toBeNull()
      expect(parsed.valModeMismatchErr).toContain('ui_mode_mismatch')
      // Stage 1 + Codex R1 #5: 忙碌误判修复测谎仪（首页推荐卡/card-button/禁用态/远离输入框/缺坐标无祖先均拒判，仅输入栏附近或已验证输入区祖先的精确停止按钮放行）
      expect(parsed.stopPromoCard).toEqual({ ok: false, reason: 'none' })
      expect(parsed.stopExactCard).toEqual({ ok: false, reason: 'none' })
      expect(parsed.stopDisabled).toEqual({ ok: false, reason: 'none' })
      expect(parsed.stopFarBody).toEqual({ ok: false, reason: 'none' })
      expect(parsed.stopComposer).toEqual({ ok: true, reason: 'composer_stop_button' })
      expect(parsed.stopTaskZh).toEqual({ ok: true, reason: 'composer_stop_button' })
      expect(parsed.stopNoRectFailClosed).toEqual({ ok: false, reason: 'none' })
      expect(parsed.stopNoRectHierarchy).toEqual({
        ok: true,
        reason: 'composer_stop_button_hierarchy'
      })
      expect(parsed.stopNoRectPromo).toEqual({ ok: false, reason: 'none' })
      expect(parsed.obsSwitch).toBe(false)
      expect(parsed.swSwitch).toBe(true)
      expect(parsed.rSwitch).toBe('')
      expect(parsed.swFresh).toBe(true)
      expect(parsed.rFresh).toBe('')
      expect(parsed.obsGood).toBe(true)
      expect(parsed.swGood).toBe(false)
      expect(parsed.rGood).toBe('好的，我们继续往下说。')
      expect(parsed.endsLong).toEqual([102])
      expect(parsed.endsOverlap).toEqual([3, 2])
      expect(parsed.endsExact).toEqual([102])
      expect(parsed.obsLong).toBe(true)
      expect(parsed.swLong).toBe(false)
      expect(parsed.rLong).toBe('OK')
      expect(parsed.safeChatRecaptcha).toBe(false)
      expect(parsed.safeChatStatusChild).toBe(false)
      expect(parsed.safeBareText).toBe(false)
      expect(parsed.safeIframeRecaptcha).toBe(true)
      expect(parsed.safeDialog).toBe(true)
      // P0#1: 顶层窗口枚举分类与多主窗熔断（覆盖同进程 Mini Chat、同进程双主窗、跨进程小主窗与仅 Mini Chat）
      expect(parsed.winSingle).toEqual({ hwnd: 1001, pid: 26996, found: true, multi: false })
      expect(parsed.winMainAndMini).toEqual({ hwnd: 1001, pid: 26996, found: true, multi: false })
      expect(parsed.winSamePidTwoMain).toMatchObject({ found: true, multi: true })
      expect(parsed.winDiffPidSmallMain).toMatchObject({ found: true, multi: true })
      expect(parsed.winOnlyMini).toMatchObject({ found: false, multi: false })
    }
  )
})
