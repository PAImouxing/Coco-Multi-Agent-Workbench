const {
  chmodSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} = require('node:fs')
const { join, resolve } = require('node:path')
const electronBuilderNativeRebuild = require('./scripts/desktop-distribution/runtime-verification/electron-builder-native-rebuild.cjs')
const {
  assertPackagedDaemonEntryExists,
  verifyPackagedDaemonEntryBoots
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-daemon-entry.cjs')
const {
  verifyPackagedMainChunks
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-main-chunks.cjs')
const {
  assertPackagedNativeVariantsInstalled,
  assertProcessHostOutputBuilt,
  createPackagedRuntimeNodeModuleResources,
  normalizeElectronArchitecture,
  prunePackagedRuntimeNodeModules,
  prunePackagedUnusedSharedFiles,
  verifyPackagedMainRuntimeDeps
} = require('./packaged-runtime-node-modules.cjs')
const { minifyPackagedRuntimeNodeModules } = require('./minify-packaged-runtime-node-modules.cjs')
const {
  assertNoWindowsExecutablesInRuntimeNodeModules
} = require('./packaged-windows-only-runtime-files.cjs')
const {
  verifyPackagedWindowsAgentHook
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-windows-agent-hook.cjs')
const {
  verifyPackagedCocoGeminiWeb
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-coco-gemini-web.cjs')
const {
  createUpdateManifestReleaseInfo
} = require('./scripts/release/publication/update-manifest-release-info.cjs')
const {
  MOBILE_WEB_BUNDLE_DIR,
  assertMobileWebBundleBuilt
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-mobile-web-bundle.cjs')
const {
  verifyPackagedPluginResources,
  verifyPackagedPluginTypings
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-plugin-resources.cjs')
const {
  assertPackagedServeSelectionEntry,
  assertPackagedWebClient
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-serve-payload.cjs')
const {
  assertBundledRipgrepInstalled,
  bundledRipgrepExtraResources,
  finalizePackagedRipgrep
} = require('./bundled-ripgrep-resources.cjs')
const {
  verifyPackagedWindowsNodePty
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-node-pty-job-ownership.cjs')
const {
  assertOrcadTemplateBuilt,
  finalizePackagedOrcadTemplate,
  orcadTemplateExtraResource,
  orcadTemplateNodeModulesExtraResource
} = require('./scripts/orcad-distribution/template/packaged-orcad-template.cjs')
const {
  verifySkillsCliRuntime
} = require('./scripts/runtime-verification/skills-cli/verify-skills-cli-runtime.cjs')
const { assertNotDarkBuild } = require('./dark-build-switches.cjs')
const {
  applyWindowsInstallerArchiveFilter,
  getWindowsInstallerArtifactName,
  getWindowsUpdateChannelPublishOptions
} = require('./windows-package-architecture.cjs')

applyWindowsInstallerArchiveFilter()
const {
  signWindowsUninstallerViaSignPath
} = require('./scripts/desktop-distribution/windows/windows-uninstaller-signing.cjs')
const {
  packageWindowsWerHelper
} = require('./scripts/desktop-distribution/windows/package-windows-wer-helper.cjs')

// Windows-only packaging: keep Windows dev-channel flags; macOS/Linux channels are removed.
const isWinHourly = process.env.ORCA_WIN_HOURLY === '1'
const isWinAdhoc = process.env.ORCA_WIN_ADHOC === '1'
const isWinDevChannel = isWinHourly || isWinAdhoc
const localBuildVersion = isWinDevChannel ? undefined : process.env.ORCA_LOCAL_BUILD_VERSION
const isHourlyChannel = isWinHourly
const isAdhocChannel = isWinAdhoc
const devChannelBuildVersion = isHourlyChannel
  ? process.env.ORCA_HOURLY_BUILD_VERSION
  : isAdhocChannel
    ? process.env.ORCA_ADHOC_BUILD_VERSION
    : undefined
// Separate dev-channel repos: 24 hourly tags/day would evict stable/RC from the ten-entry release feed; isolate adhoc from hourly subscribers too.
const devChannelRepo = isHourlyChannel ? 'orca-hourly' : isAdhocChannel ? 'orca-adhoc' : null
const brand = require('./coco-branding.cjs')
// Freshness checks need immutable build identity, not skill bytes or runtime network access.
const skillFreshnessResources = {
  from: 'resources/skills',
  to: 'skills'
}
// The bundled agent-browser binary finds its version-matched catalog via the nearest skills/ above it (Resources/).
const agentBrowserSkillResources = [
  { from: 'node_modules/agent-browser/skills/agent-browser', to: 'skills/agent-browser' },
  { from: 'node_modules/agent-browser/skill-data', to: 'skill-data' }
]
// Native agents load plugins by path and cannot read inside app.asar.
const nativeChatVisualsResource = {
  from: 'resources/native-chat-visuals',
  to: 'native-chat-visuals'
}
// SSH deploy resolves process.resourcesPath/relay; extraResources keeps bundles on real disk.
const relayExtraResource = {
  from: 'out/relay',
  to: 'relay'
}
// Bootstrap verifies/publishes immutable plugin bytes from ordinary directories.
const bundledPluginResources = {
  from: 'resources/plugins/launch',
  to: 'plugins/launch'
}
// electron-builder always drops `*.d.ts` from app files, so `orca plugin types` reads these copies.
const pluginAuthorTypingsResources = {
  from: 'resources/plugins',
  to: 'plugins',
  filter: ['declarative/*.d.ts', 'types/*.d.ts']
}
// Packaged main/CLI/SSH/speech paths lack pnpm links; copy runtime closure so bare requires cannot fall through to checkout dependencies.
// Ship only the 166KB emoji dataset used by worktree naming, not all 49MB of emojibase-data.
const emojiShortcodeDatasetResource = {
  from: 'node_modules/emojibase-data/en/shortcodes/emojibase.json',
  to: 'node_modules/emojibase-data/en/shortcodes/emojibase.json'
}
// The native dependency rebuild runs after beforePack and replaces node-pty/build.
const journalFileLockBuildDir = 'native/journal-file-lock/.build'
const orcaSidecarBuildDir = 'native/orca-sidecar/.build'
const orcaTerminalHostBuildDir = 'native/orca-terminal-host/.build'
const commonExtraResources = [
  {
    from: `${journalFileLockBuildDir}/\${arch}`,
    to: 'bin',
    filter: ['journal-file-lock', 'journal-file-lock.exe']
  },
  {
    from: `${orcaSidecarBuildDir}/\${arch}`,
    to: 'bin',
    filter: ['orca-sidecar', 'orca-sidecar.exe']
  },
  {
    from: `${orcaTerminalHostBuildDir}/\${arch}`,
    to: 'bin',
    filter: ['orca-terminal-host', 'orca-terminal-host.exe']
  },
  relayExtraResource,
  orcadTemplateExtraResource,
  orcadTemplateNodeModulesExtraResource,
  ...bundledRipgrepExtraResources,
  bundledPluginResources,
  pluginAuthorTypingsResources,
  skillFreshnessResources,
  ...agentBrowserSkillResources,
  nativeChatVisualsResource,
  emojiShortcodeDatasetResource
]
// Config loads without unused Windows addons; beforePack enforces target natives. Only @vscode/windows-process-tree has os:win32; workspace links prove no binary exists.
const windowsRuntimeResources = existsSync(
  join(__dirname, '..', 'node_modules', '@vscode', 'windows-process-tree', 'package.json')
)
  ? createPackagedRuntimeNodeModuleResources('win32')
  : []

/** @type {import('electron-builder').Configuration} */
module.exports = {
  // Coco's identity is injected as one spread so upstream changes to appId/productName never conflict.
  ...brand.buildIdentity(),
  releaseInfo: createUpdateManifestReleaseInfo(),
  // Ensure packaged app.asar/package.json uses Coco identity so Electron's default userData stays in %APPDATA%\Coco instead of colliding with %APPDATA%\Orca.
  extraMetadata: {
    name: 'coco',
    productName: brand.productName,
    ...(devChannelBuildVersion
      ? { version: devChannelBuildVersion }
      : localBuildVersion
        ? { version: localBuildVersion }
        : {})
  },
  directories: {
    buildResources: 'resources/build'
  },
  files: [
    '!**/.vscode/*',
    // Repo inputs already bundled/copied through extraResources would bloat app.asar.
    '!src{,/**/*}',
    '!out/orcad{,/**/*}',
    // Never in app.asar: the template ships via orcadTemplateExtraResource; prebuilds are build inputs.
    '!out/orcad-*{,/**/*}',
    '!out/.orcad-*{,/**/*}',
    // Why: the pinned Node a local orcad build references (~120 MB) and its download cache.
    '!out/runtimes{,/**/*}',
    '!out/node-runtime-cache{,/**/*}',
    '!config{,/**/*}',
    // Cloud services deploy separately; their sources are not desktop runtime resources.
    '!cloud{,/**/*}',
    // Release archives and other build staging are not runtime resources.
    '!.build{,/**/*}',
    // Worktree-local build, typecheck, test, and lint caches are development inputs.
    '!.cache{,/**/*}',
    '!.tmp{,/**/*}',
    '!.anti-slop-plugin{,/**/*}',
    '!.mcp.json',
    '!docs{,/**/*}',
    '!mobile{,/**/*}',
    '!native{,/**/*}',
    '!skills{,/**/*}',
    // Authoring guides/stubs compile into runtime artifacts; source trees only duplicate content.
    '!skill-guides{,/**/*}',
    '!skill-stubs{,/**/*}',
    '!tests{,/**/*}',
    // Examples have no runtime consumer and include adversarial hostile-panel; ship only resources/plugins/launch.
    '!examples{,/**/*}',
    // Exclude gitignored local screenshot evidence defensively so packaging cannot pick up stray captures.
    '!pr-evidence{,/**/*}',
    // Local build logs and rollback copies are never application resources.
    '!notes{,/**/*}',
    // Local tooling, dev profile, and project memory directories are never runtime inputs and must never leak into app.asar.
    '!.coco-dev-profile{,/**/*}',
    '!.project-memory{,/**/*}',
    '!{.claude,.grok,.agents,.codex,.gemini,.gemini-task,.cursor}{,/**/*}',
    '!Casks{,/**/*}',
    '!{AGENTS.md,CLAUDE.md,GEMINI.md,HANDOFF.md,DESIGN.md,DEVELOPING.md,CHANGELOG.zh-CN.md,bundle-size-progress.md,ORCHESTRATION_IMPLEMENTATION_CHECKLIST.md,ORCHESTRATION_STRUCTURED_OUTPUT_DESIGN.md}',
    '!*.{bat,cmd}',
    '!out/**/*.test.js',
    // Why: main builds with sourcemap:'hidden' so release CI can publish maps
    // for decoding minified crash traces. The app never loads them (no
    // sourceMappingURL is emitted), and packing them would add ~34MB to app.asar.
    '!out/**/*.map',
    // Why: Vite's manifest is only used to project the paired web client.
    '!out/renderer/.vite{,/**/*}',
    // The installed browser serves its allowlisted assets from the unpacked renderer.
    '!out/web{,/**/*}',
    // Local dev Electron.app caches (~270MB/branch) and dev-only native/fixture outputs must not enter packaged builds.
    '!out/electron-dev{,/**/*}',
    '!out/native{,/**/*}',
    '!out/packages{,/**/*}',
    // extraResources already ships relay; duplicating it in asar added 14MB and let script-heuristic quarantine gut the whole archive (#20966/#20972).
    '!out/relay{,/**/*}',
    '!electron.vite.config.{js,ts,mjs,cjs}',
    '!{.oxlintrc.json,.oxfmtrc.json,.antigravityignore,components.json,opencode.json,orca.yaml,pnpm-workspace.yaml,vite.web.config.ts}',
    '!{.eslintcache,eslint.config.mjs,.prettierignore,.prettierrc.yaml,CHANGELOG.md,README.md}',
    '!{.env,.env.*,.npmrc,pnpm-lock.yaml}',
    '!tsconfig.json',
    // Feature media is read from process.resourcesPath via extraResources; exclude duplicate sources.
    '!resources/onboarding/feature-wall/**',
    '!resources/skills/**',
    '!resources/native-chat-visuals/**',
    // extraResources already ships plugin bytes; exclude source duplicates.
    '!resources/plugins/launch/**',
    // extraResources already ships Gemini Web extension & notices; exclude duplicates from app.asar.
    '!resources/gemini-web{,/**/*}',
    // extraResources/afterPack copy pruned runtime deps to resources/node_modules; exclude node_modules from app.asar so CI does not duplicate unpruned deps.
    '!node_modules{,/**/*}',
    // CLI shim belongs beside resources/bin/orca.exe; unpacking source creates a second .cmd without its executable (#7351).
    '!resources/win32{,/**/*}',
    '!resources/licenses/ripgrep{,/**/*}',
    '!resources/tray/*Template*.png',
    // Renderer-only assets bundled into out/renderer/assets by Vite (?url) and icon source scripts.
    '!resources/{gremlin,opencode,claude}.webp',
    '!resources/ghostty.svg',
    '!resources/openclaude-logo.png',
    '!resources/icon-source{,/**/*}'
  ],
  // Node-mode CLI/daemon/foreign SQLite reader/serve entries cannot read asar; unpack their shared/main dependencies too.
  // Keep out/package.json’s CommonJS boundary and remote CLI WebSocket/E2EE deps. Electron-only workers may stay packed.
  // Renderer/mobile-web assets need real paths: swept temporary asar extracts are not recreated (#27976).
  asarUnpack: [
    'out/package.json',
    'out/cli/**',
    'out/shared/**',
    'out/main/worker-threads/{worker-thread-entry-path,worker-thread-spawn,worker-send-ledger}.js',
    'out/main/agent-hooks/**',
    'out/main/antigravity/**',
    'out/main/claude/**',
    'out/main/codex/**',
    // The CLI loads the socket-dir check; tsc-emitted output also needs its mode constants beside it.
    'out/main/daemon/endpoint/publication/daemon-{socket-endpoint-path,private-file-modes}.js',
    'out/main/copilot/**',
    'out/main/cursor/**',
    'out/main/droid/**',
    'out/main/gitlab/projects/project-ref-parser.js',
    'out/main/grok/**',
    'out/main/hermes/**',
    'out/main/filesystem/asar-transparent-fs.js',
    'out/main/filesystem/macos-tree-clone.js',
    'out/main/orca-profiles/profile-index-store.js',
    'out/main/persistence/profile-state/**',
    'out/main/plugins/artifacts/plugin-artifact-validation.js',
    'out/main/plugins/artifacts/plugin-content-hash.js',
    'out/main/plugins/artifacts/plugin-host-call-validation.js',
    'out/main/plugins/catalog/plugin-catalog-release-entry.js',
    'out/main/environment-doctor/environment-doctor.js',
    'out/main/environment-doctor/environment-doctor-host.js',
    // `orca plugin test` and `orca plugin check` load the runtime, kit and hooks in Node.
    'resources/plugins/declarative/*.mjs',
    'out/main/skills/bundled-skill-install/bundled-skill-local-host.js',
    'out/main/skills/bundled-skill-install/bundled-skill-installation.js',
    'out/main/startup/network-compatibility/http1-compatibility-marker.js',
    // `orca agent hooks` gives main hook code an app environment in the CLI process.
    'out/main/backend/node-service-environment.js',
    'out/main/mcp-servers/agent-files/mcp-connect-bridge.js',
    'out/main/daemon-entry.js',
    'out/main/daemon-relay-entry.js',
    'out/main/session-scanner-service-entry.js',
    'out/main/wsl-transcript-fs-process-entry.js',
    'out/main/foreign-sqlite-reader-entry.js',
    'out/main/agent-identity-worker-entry.js',
    'out/main/bots-db-worker-entry.js',
    'out/main/orchestration-reader-entry.js',
    'out/main/session-search-worker-entry.js',
    'out/main/journal-sql-worker-entry.js',
    'out/main/journal-sql-reader-entry.js',
    'out/main/plugin-host-entry.js',
    'out/main/browser-extension-native-host-supervisor-entry.js',
    'out/main/computer-sidecar.js',
    'out/main/parcel-watcher-process-entry.js',
    'out/main/orcad/orcad-local-serve-selection-entry.js',
    'out/main/orcad/instance-lock/orcad-stale-lock-reclaim.js',
    'out/main/orcad/profile-state/orcad-host-identity-reset.js',
    // Unpack plain-Node/CLI/daemon shared chunks and non-JS ?asset&asarUnpack assets; desktop main JS chunks stay inside app.asar.
    'out/main/chunks/node-*.js',
    'out/main/chunks/!(*.js)',
    'out/renderer/**',
    'out/mobile-web/**',
    'resources/**'
  ],
  // electron-builder calls this with the context alone. The second parameter is the bundle root,
  // so a test can point the guard at a scratch bundle instead of needing the repo's out/ built.
  beforePack: (
    context,
    mobileWebBundleDir = MOBILE_WEB_BUNDLE_DIR,
    orcadTemplateDir = join(__dirname, '..', orcadTemplateExtraResource.from)
  ) => {
    // The template is the server every SSH host gets, so a dark test template must never ship.
    assertNotDarkBuild([join(__dirname, '..', 'out', 'main'), mobileWebBundleDir, orcadTemplateDir])
    assertPackagedNativeVariantsInstalled(context.electronPlatformName, context.arch)
    assertBundledRipgrepInstalled()
    assertProcessHostOutputBuilt()
    assertOrcadTemplateBuilt()
    assertMobileWebBundleBuilt(mobileWebBundleDir)
    return Promise.all([
      import('./scripts/native-build/build-journal-file-lock.mjs').then(
        ({ buildJournalFileLock }) => {
          const lockName =
            context.electronPlatformName === 'win32' ? 'journal-file-lock.exe' : 'journal-file-lock'
          const arch = normalizeElectronArchitecture(context.arch)
          buildJournalFileLock(
            join(__dirname, '..', journalFileLockBuildDir, arch, lockName),
            arch,
            {
              glibcFloor: context.electronPlatformName === 'linux' ? 'desktop' : false
            }
          )
        }
      ),
      import('./scripts/native-build/build-orca-sidecar.mjs').then(({ buildOrcaSidecar }) => {
        const sidecarName =
          context.electronPlatformName === 'win32' ? 'orca-sidecar.exe' : 'orca-sidecar'
        const arch = normalizeElectronArchitecture(context.arch)
        buildOrcaSidecar(join(__dirname, '..', orcaSidecarBuildDir, arch, sidecarName), arch, {
          platform: context.electronPlatformName,
          optional: true
        })
      }),
      import('./scripts/native-build/build-orca-terminal-host.mjs').then(
        ({ buildOrcaTerminalHost }) => {
          const binName =
            context.electronPlatformName === 'win32'
              ? 'orca-terminal-host.exe'
              : 'orca-terminal-host'
          const arch = normalizeElectronArchitecture(context.arch)
          buildOrcaTerminalHost(
            join(__dirname, '..', orcaTerminalHostBuildDir, arch, binName),
            arch,
            {
              platform: context.electronPlatformName,
              optional: true
            }
          )
        }
      )
    ])
  },
  afterPack: async (context) => {
    if (context.electronPlatformName === 'win32') {
      packageWindowsWerHelper(context.appOutDir, context.packager.appInfo.productFilename)
    }
    const resourcesDir = join(context.appOutDir, 'resources')
    if (!existsSync(resourcesDir)) {
      throw new Error(`Missing packaged resources directory: ${resourcesDir}`)
    }
    stampPackagedCliVersion(resourcesDir, context.packager.appInfo.version)
    // Coco v2 不内置离线 Whisper 语音转录（省 ~55.3 MB）；仅保留中英 Chromium 与前端语言包（再省 ~60 MB）。
    prunePackagedElectronLocales(context.appOutDir)
    prunePackagedUnusedRendererLocales(resourcesDir)
    prunePackagedRuntimeNodeModules(resourcesDir, context.electronPlatformName, context.arch)
    minifyPackagedRuntimeNodeModules(resourcesDir)
    prunePackagedUnusedSharedFiles(resourcesDir)
    // Platform-specific app icons: remove macOS -mac variants from Windows packages.
    for (const macIcon of ['app-icons/orca-watercolor-mac.png', 'icon-dev-mac.png']) {
      rmSync(join(resourcesDir, 'app.asar.unpacked', 'resources', macIcon), { force: true })
    }
    assertNoWindowsExecutablesInRuntimeNodeModules(resourcesDir, context.electronPlatformName)
    verifyPackagedMainRuntimeDeps(resourcesDir)
    verifyPackagedMainChunks(resourcesDir)
    // Smoke only host-runnable slices: daemon JS loads target-arch node-pty. Arch enum ia32=0, x64=1, armv7l=2, arm64=3, universal=4.
    const archEnumByNodeArch = { ia32: 0, x64: 1, armv7l: 2, arm64: 3 }
    const hostArchEnum = archEnumByNodeArch[process.arch]
    const canExecuteTargetArch = context.arch === hostArchEnum || context.arch === 4
    if (context.electronPlatformName === 'win32') {
      verifyPackagedWindowsNodePty(resourcesDir, context.arch, { canExecuteTargetArch })
      verifyPackagedWindowsAgentHook(resourcesDir, context.arch)
      verifyPackagedCocoGeminiWeb(resourcesDir, context.arch)
    }
    verifySkillsCliRuntime(join(resourcesDir, 'app.asar.unpacked', 'out'), resourcesDir, {
      executeCommands: canExecuteTargetArch
    })
    if (!canExecuteTargetArch) {
      console.log(
        `[verify-skills-cli-runtime] skipped command probes on cross-arch slice (target ${context.arch}, host ${process.arch})`
      )
    }
    if (canExecuteTargetArch) {
      verifyPackagedDaemonEntryBoots(resourcesDir)
    } else {
      // Cross-arch smoke cannot run, but missing unpacked entry is always a packaging error.
      assertPackagedDaemonEntryExists(resourcesDir)
      console.log(
        `[verify-packaged-daemon-entry] skipped boot on cross-arch slice (target ${context.arch}, host ${process.arch})`
      )
    }
    // Validate real electron-builder output so broken extraResources mappings fail before shipping.
    verifyPackagedPluginResources(resourcesDir)
    verifyPackagedPluginTypings(resourcesDir)
    assertPackagedWebClient(resourcesDir)
    assertPackagedServeSelectionEntry(resourcesDir)
    finalizePackagedRipgrep(resourcesDir)
    const agentBrowserDrivers = readdirSync(resourcesDir).filter((filename) =>
      filename.startsWith('agent-browser-')
    )
    // Each driver now comes from its own optional package, which a host-only install skips.
    if (agentBrowserDrivers.length === 0) {
      throw new Error(
        `No agent-browser driver in ${resourcesDir}; install with --cpu/--os for the target`
      )
    }
    for (const filename of agentBrowserDrivers) {
      // Upstream executable bits vary; restore them so packaged execFile works.
      chmodSync(join(resourcesDir, filename), 0o755)
    }
    await finalizePackagedOrcadTemplate(resourcesDir, {
      platform: context.electronPlatformName
    })
    chmodUnixCliLaunchers(resourcesDir, context.electronPlatformName)
  },
  win: {
    executableName: 'Coco',
    // Personal Coco releases are built independently without upstream SignPath certificates.
    signtoolOptions: {
      sign: signWindowsUninstallerViaSignPath
    },
    verifyUpdateCodeSignature: false,
    extraResources: [
      ...commonExtraResources,
      ...windowsRuntimeResources,
      {
        from: 'resources/win32/bin/orca.cmd',
        to: 'bin/orca.cmd'
      },
      {
        from: 'native/windows-cli-launcher/.build/orca.exe',
        to: 'bin/orca.exe'
      },
      {
        from: 'native/windows-cli-launcher/.build/orca-administrator-restart.exe',
        to: 'bin/orca-administrator-restart.exe'
      },
      // Why resources/bin: SignPath signs every unsigned PE under win-unpacked, and the hook
      // installer copies this signed file into ~/.orca/agent-hooks (#20913).
      {
        from: 'native/windows-agent-hook/.build/orca-agent-hook.exe',
        to: 'bin/orca-agent-hook.exe'
      },
      {
        from: 'native/coco-window-host/.build',
        to: 'gemini-web/bin',
        filter: ['coco-window-host.exe', 'integrity.sha256.json']
      },
      {
        from: 'resources/gemini-web/extension',
        to: 'gemini-web/extension',
        filter: [
          'background.js',
          'content-attachments.js',
          'content-cards.js',
          'content-dom.js',
          'content-usage.js',
          'content.js',
          'manifest.json'
        ]
      },
      {
        from: 'resources/gemini-web/THIRD-PARTY-NOTICES.txt',
        to: 'gemini-web/THIRD-PARTY-NOTICES.txt'
      },
      {
        from: 'node_modules/@agent-browser/cli-win32-x64-msvc/bin/agent-browser.exe',
        to: 'agent-browser-win32-x64.exe'
      },
      {
        from: 'native/computer-use-windows/runtime.ps1',
        to: 'computer-use-windows/runtime.ps1'
      }
    ]
  },
  nsis: {
    artifactName: getWindowsInstallerArtifactName(),
    shortcutName: '${productName}',
    uninstallDisplayName: '${productName}',
    createDesktopShortcut: 'always',
    // One NSIS include hosts update-guarded daemon cleanup and additive markdown Open With registration.
    // Avoid fileAssociations: it would steal default .md ownership; see the include’s header.
    include: resolve(__dirname, 'nsis', 'orca-installer-hooks.nsh')
  },
  beforeBuild: electronBuilderNativeRebuild,
  // Dual-arch builds need target node-pty rebuilds or Intel Macs get arm64 binaries and posix_spawnp failure.
  // beforeBuild performs targeted rebuild then returns false to skip optional cpu-features.
  npmRebuild: true,
  publish: {
    provider: 'github',
    owner: brand.githubOwner,
    repo: brand.releaseRepo,
    // Keep main-repo releases draft until release-cut verifies all assets; early --publish always would expose missing Windows installers.
    releaseType: devChannelRepo ? 'prerelease' : 'draft',
    ...getWindowsUpdateChannelPublishOptions()
  }
}

// 仅保留中英 Chromium 语言包（zh-CN.pak / en-US.pak），剔除其余 53 国语言包（省 ~47.7 MB）。
function prunePackagedElectronLocales(appOutDir) {
  const localesDir = join(appOutDir, 'locales')
  if (!existsSync(localesDir)) {
    return
  }
  const keep = new Set(['zh-CN.pak', 'en-US.pak'])
  for (const filename of readdirSync(localesDir)) {
    if (filename.endsWith('.pak') && !keep.has(filename)) {
      rmSync(join(localesDir, filename), { force: true })
    }
  }
}

// 剔除未使用的非中英巨型前端翻译 JSON（ru/ja/ko/fr/de/pt/es/tr，省 ~12.4 MB），保留 zh / zh-Hant / en，并同步更新 web client 清单。
function prunePackagedUnusedRendererLocales(resourcesDir) {
  const rendererDir = join(resourcesDir, 'app.asar.unpacked', 'out', 'renderer')
  const assetsDir = join(rendererDir, 'assets')
  if (!existsSync(assetsDir)) {
    return
  }
  const dropPattern = /^(ru|ja|ko|fr|de|pt|es|tr)-[A-Za-z0-9_-]+\.json$/
  const removedRelPaths = new Set()
  for (const filename of readdirSync(assetsDir)) {
    if (dropPattern.test(filename)) {
      rmSync(join(assetsDir, filename), { force: true })
      removedRelPaths.add(`assets/${filename}`)
    }
  }
  const manifestPath = join(rendererDir, '.orca-web-client-files.json')
  if (removedRelPaths.size > 0 && existsSync(manifestPath)) {
    const files = JSON.parse(readFileSync(manifestPath, 'utf8'))
    if (Array.isArray(files)) {
      const filtered = files.filter((item) => !removedRelPaths.has(item))
      writeFileSync(manifestPath, `${JSON.stringify(filtered, null, 2)}\n`, 'utf8')
    }
  }
}

// Stamp the effective channel version where node-mode CLI code can read it.
function stampPackagedCliVersion(resourcesDir, version) {
  const packageJsonPath = join(resourcesDir, 'app.asar.unpacked', 'out', 'package.json')
  if (!existsSync(packageJsonPath)) {
    throw new Error(`Missing unpacked CLI package boundary: ${packageJsonPath}`)
  }
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'))
  writeFileSync(packageJsonPath, `${JSON.stringify({ ...packageJson, version }, null, 2)}\n`)
}

function chmodUnixCliLaunchers(resourcesDir, electronPlatformName) {
  if (electronPlatformName === 'win32') {
    return
  }
  for (const launcherName of ['orca', 'orca-ide']) {
    const launcherPath = join(resourcesDir, 'bin', launcherName)
    if (!existsSync(launcherPath)) {
      continue
    }
    // Public shell commands need executable extraResources modes despite source/packager drift.
    chmodSync(launcherPath, 0o755)
  }
}
