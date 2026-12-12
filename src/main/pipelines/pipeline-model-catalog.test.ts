import { describe, expect, it } from 'vitest'
import { buildPipelineModelCatalog } from './pipeline-model-catalog'

describe('pipeline-model-catalog', () => {
  it('reports zero CLIs on a clean Windows machine when none are installed and exposes API token models', () => {
    const clean = buildPipelineModelCatalog({
      tokens: [
        {
          id: 'tok-ds',
          name: 'DeepSeek',
          provider: 'openai-compatible',
          baseUrl: 'https://api.deepseek.com/v1',
          maskedApiKey: 'sk-d••••1234',
          defaultModel: 'deepseek-chat',
          models: ['deepseek-chat', 'deepseek-reasoner'],
          enabled: true,
          updatedAt: 1
        }
      ],
      customAgents: [
        {
          id: 'c-missing',
          name: 'Ghost CLI',
          kind: 'cli',
          commandOrUrl: 'nonexistent-cli-xyz-9999'
        },
        {
          id: 'c-web',
          name: 'DeepSeek Web',
          kind: 'web',
          commandOrUrl: 'https://chat.deepseek.com'
        }
      ],
      detectCli: () => null
    })

    expect(clean.cliCount).toBe(0)
    expect(clean.apiTokenModelCount).toBe(2)
    expect(clean.models.find((m) => m.id === 'web:c-web')?.available).toBe(false)
    expect(clean.models.find((m) => m.id === 'cli:custom:c-missing')?.available).toBe(false)
  })

  it('does not falsely mark nonexistent custom CLI as available with real default resolver', () => {
    const res = buildPipelineModelCatalog({
      tokens: [],
      customAgents: [
        {
          id: 'c-nope',
          name: 'Not Installed',
          kind: 'cli',
          commandOrUrl: '__coco_definitely_not_installed_binary_99182__'
        }
      ]
    })
    expect(res.models.find((m) => m.id === 'cli:custom:c-nope')?.available).toBe(false)
  })

  it('auto-detects installed domestic and open-source ACP CLIs with standard protocol metadata', () => {
    const installed = new Set(['qwen', 'kimi', 'dsh', 'cbc', 'mcode', 'opencode', 'gemini'])
    const catalog = buildPipelineModelCatalog({
      tokens: [],
      detectCli: (cmd) => (installed.has(cmd) ? `C:\\bin\\${cmd}.cmd` : null)
    })

    expect(catalog.cliCount).toBe(7)
    const qwen = catalog.models.find((m) => m.id === 'cli:qwen-code:default')
    const dsh = catalog.models.find((m) => m.id === 'cli:deepseek-harness:default')
    const cb = catalog.models.find((m) => m.id === 'cli:codebuddy:default')
    expect(qwen?.cliProtocol).toBe('acp')
    expect(qwen?.acpArgs).toEqual(['--acp'])
    expect(dsh?.acpArgs).toEqual(['--profile', 'acp'])
    expect(cb?.cliCommand).toBe('cbc')
    expect(cb?.cliProtocol).toBe('acp')
  })
})
