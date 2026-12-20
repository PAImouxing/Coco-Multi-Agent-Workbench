import { describe, expect, it } from 'vitest'
import {
  extractDispatchedEffortFromOptions,
  formatDispatchedEffortBadge
} from './native-chat-dispatched-effort-context'

describe('native-chat-dispatched-effort-context', () => {
  it('extracts and formats client-dispatched Codex reasoning effort without altering message text', () => {
    expect(
      extractDispatchedEffortFromOptions([
        {
          id: 'effort',
          label: 'Reasoning',
          category: 'thought_level',
          valueSource: 'applied',
          transport: 'agent-session',
          settable: true,
          kind: {
            type: 'select',
            currentValue: 'low',
            choices: [{ value: 'low', label: 'Low' }]
          }
        }
      ])
    ).toBe('low')

    expect(formatDispatchedEffortBadge('low')).toBe('已下发推理：低')
    expect(formatDispatchedEffortBadge('xhigh')).toBe('已下发推理：超高')
    expect(formatDispatchedEffortBadge('')).toBeNull()
    expect(formatDispatchedEffortBadge(null)).toBeNull()
  })
})
