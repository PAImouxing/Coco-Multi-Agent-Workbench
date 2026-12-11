import { describe, expect, it } from 'vitest'
import { withClaudeArtifactDefault, withClaudeToolSearchDefault } from './claude-artifact-env'

describe('claude default launch environment helpers', () => {
  it('injects ENABLE_TOOL_SEARCH=auto when unset and preserves explicit overrides', () => {
    expect(withClaudeToolSearchDefault({}, 'win32')).toEqual({ ENABLE_TOOL_SEARCH: 'auto' })
    expect(withClaudeToolSearchDefault({ ENABLE_TOOL_SEARCH: 'false' }, 'win32')).toEqual({
      ENABLE_TOOL_SEARCH: 'false'
    })
    expect(withClaudeToolSearchDefault({ enable_tool_search: 'false' }, 'win32')).toEqual({
      enable_tool_search: 'false'
    })
  })

  it('injects CLAUDE_CODE_ARTIFACT=1 when unset and preserves explicit overrides', () => {
    expect(withClaudeArtifactDefault({}, 'win32')).toEqual({ CLAUDE_CODE_ARTIFACT: '1' })
    expect(withClaudeArtifactDefault({ claude_code_artifact: '0' }, 'win32')).toEqual({
      claude_code_artifact: '0'
    })
  })
})
