import { join } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import type { AcpDialect } from '../acp/acp-dialects/acp-dialect'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { agentSessionSetupFor } from '../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import {
  resumeInvocationFromOptions,
  type StructuredAgentSessionHistory
} from '../native-chat/conversation-adoption/structured-agent-cli-conversations'
import {
  applyGeminiCliProxyEnvironment,
  formatGeminiCliPromptErrorDetail,
  isGeminiCliAuthError
} from './gemini-cli-proxy-and-diagnostics'

const GEMINI_ACP_DIALECT: AcpDialect = {
  // Why: /clear, /reset, /new would empty the CLI session underneath the structured chat transcript.
  withheldCommands: ['compress', 'clear', 'reset', 'new'],
  promptErrorDetail: formatGeminiCliPromptErrorDetail,
  authenticationRequired: isGeminiCliAuthError
}

const GEMINI_SESSION_HISTORY: StructuredAgentSessionHistory = {
  rowAgents: [],
  rowSessionId: (link) => link.handle.nativeId,
  parseResumeArgs: (args) =>
    resumeInvocationFromOptions(args, {
      targetless: [],
      markers: ['-r', '--resume']
    })
}

export const GEMINI_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'gemini',
  command: 'gemini',
  // Why: `@google/gemini-cli` natively serves Agent Client Protocol over stdio via `--acp`.
  args: () => ['--acp'],
  env: {},
  scrubEnvironment: (env, inherited) => {
    applyGeminiCliProxyEnvironment(env, inherited)
    return []
  },
  dialect: GEMINI_ACP_DIALECT,
  loginCommand: agentSessionSetupFor('gemini')?.loginCommand ?? ['gemini'],
  account: directoryAccountBinding('GEMINI_CLI_HOME', (homePath) => join(homePath, '.gemini')),
  installDirectories: ({ env, homePath }) =>
    process.platform === 'win32'
      ? [
          join(
            env.LOCALAPPDATA?.trim() || join(homePath, 'AppData', 'Local'),
            'Programs',
            'nodejs'
          ),
          join(env.APPDATA?.trim() || join(homePath, 'AppData', 'Roaming'), 'npm')
        ]
      : [join(homePath, '.local', 'bin')],
  // Why: `@google/gemini-cli` 0.71.x does not implement ACP `session/set_config_option` (-32601); rely on standard ACP permission callbacks instead.
  modelDiscovery: { kind: 'session', listingNamesConfiguredModel: false },
  compaction: true,
  transcriptImport: null,
  sessionHistory: GEMINI_SESSION_HISTORY,
  keepsEverySession: true
}
