import { describe, expect, it } from 'vitest'
import { hasNonEmptyYamlOauthToken } from './structured-agent-prewarm-credentials'

describe('hasNonEmptyYamlOauthToken', () => {
  it('rejects empty quotes, comments, null, tilde, and blank values', () => {
    const invalidCases = [
      'github.com:\n  oauth_token: ""\n',
      "github.com:\n  oauth_token: ''\n",
      'github.com:\n  oauth_token: "   " # empty\n',
      'github.com:\n  oauth_token: # comment only\n',
      'github.com:\n  # oauth_token: gho_commented_out\n',
      'github.com:\n  oauth_token:\n',
      'github.com:\n  oauth_token: null\n',
      'github.com:\n  oauth_token: NULL # unset\n',
      'github.com:\n  oauth_token: ~\n'
    ]
    for (const sample of invalidCases) {
      expect(hasNonEmptyYamlOauthToken(sample), sample).toBe(false)
    }
  })

  it('accepts non-empty unquoted or quoted oauth_token values and strips inline comments', () => {
    const validCases = [
      'github.com:\n  oauth_token: gho_validToken123\n',
      'github.com:\n  oauth_token: gho_validToken123 # personal\n',
      'github.com:\n  oauth_token: "gho_validToken123"\n',
      "github.com:\n  oauth_token: 'gho_validToken123' # comment\n",
      'a.example.com:\n  oauth_token: ""\ngithub.com:\n  oauth_token: gho_secondHost\n'
    ]
    for (const sample of validCases) {
      expect(hasNonEmptyYamlOauthToken(sample), sample).toBe(true)
    }
  })
})
