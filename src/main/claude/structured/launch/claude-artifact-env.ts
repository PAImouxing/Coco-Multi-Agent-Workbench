const CLAUDE_ARTIFACT_ENV = 'CLAUDE_CODE_ARTIFACT'
const CLAUDE_TOOL_SEARCH_ENV = 'ENABLE_TOOL_SEARCH'

function hasEnvKey(env: Record<string, string>, name: string, platform: NodeJS.Platform): boolean {
  return Object.keys(env).some(
    (key) => key === name || (platform === 'win32' && key.toUpperCase() === name)
  )
}

// SDK entrypoints hide Claude's Artifact tools unless this is set; a user value still wins,
// matched case-insensitively on Windows, where claude_code_artifact=0 is the same opt-out.
export function withClaudeArtifactDefault(
  env: Record<string, string>,
  platform: NodeJS.Platform = process.platform
): Record<string, string> {
  return hasEnvKey(env, CLAUDE_ARTIFACT_ENV, platform)
    ? env
    : { ...env, [CLAUDE_ARTIFACT_ENV]: '1' }
}

// Default to Claude Code's official deferred MCP tool loading unless the user explicitly overrides it,
// keeping initial context overhead lean for clean installs with MCP servers connected.
export function withClaudeToolSearchDefault(
  env: Record<string, string>,
  platform: NodeJS.Platform = process.platform
): Record<string, string> {
  return hasEnvKey(env, CLAUDE_TOOL_SEARCH_ENV, platform)
    ? env
    : { ...env, [CLAUDE_TOOL_SEARCH_ENV]: 'auto' }
}
