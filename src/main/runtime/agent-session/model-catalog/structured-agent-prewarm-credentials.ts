import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { agyCredentialPresence } from '../../../antigravity/agy-credential-presence'

const MAX_CREDENTIAL_INSPECT_BYTES = 64 * 1024

async function readSmallFileUtf8(target: string): Promise<string | null> {
  try {
    const info = await stat(target)
    if (!info.isFile() || info.size === 0 || info.size > MAX_CREDENTIAL_INSPECT_BYTES) {
      return null
    }
    return await readFile(target, 'utf8')
  } catch {
    return null
  }
}

function jsonContainsNonEmptyStringKey(
  value: unknown,
  keys: ReadonlySet<string>,
  depth = 0
): boolean {
  if (depth > 5 || !value || typeof value !== 'object') {
    return false
  }
  if (Array.isArray(value)) {
    return value.some((item) => jsonContainsNonEmptyStringKey(item, keys, depth + 1))
  }
  for (const [k, v] of Object.entries(value)) {
    if (keys.has(k.toLowerCase()) && typeof v === 'string' && v.trim().length > 0) {
      return true
    }
    if (v && typeof v === 'object' && jsonContainsNonEmptyStringKey(v, keys, depth + 1)) {
      return true
    }
  }
  return false
}

async function jsonFileHasCredentialKeys(
  target: string,
  keys: ReadonlySet<string>
): Promise<boolean> {
  const raw = await readSmallFileUtf8(target)
  if (!raw) {
    return false
  }
  try {
    return jsonContainsNonEmptyStringKey(JSON.parse(raw), keys)
  } catch {
    return false
  }
}

const OAUTH_CRED_KEYS = new Set(['access_token', 'refresh_token', 'id_token', 'token'])
const GITHUB_CRED_KEYS = new Set(['oauth_token', 'token', 'access_token'])
const GENERIC_AUTH_KEYS = new Set(['api_key', 'apikey', 'access_token', 'refresh_token', 'token'])
const YAML_NULL_LITERALS = new Set(['null', '~'])

/** Checks whether a YAML file has a non-empty, non-null scalar value for `oauth_token`. */
export function hasNonEmptyYamlOauthToken(raw: string): boolean {
  for (const line of raw.split(/\r?\n/)) {
    const match = /^\s*oauth_token\s*:\s*(.*)$/.exec(line)
    if (!match) {
      continue
    }
    const rest = match[1]!.trim()
    if (!rest || rest.startsWith('#')) {
      continue
    }
    if (rest.startsWith('"') || rest.startsWith("'")) {
      const quote = rest[0]!
      const closeIndex = rest.indexOf(quote, 1)
      const inner = (closeIndex >= 1 ? rest.slice(1, closeIndex) : rest.slice(1)).trim()
      if (inner.length > 0) {
        return true
      }
      continue
    }
    const value = rest.replace(/\s+#.*$/, '').trim()
    if (value.length > 0 && !YAML_NULL_LITERALS.has(value.toLowerCase())) {
      return true
    }
  }
  return false
}

/** Pure read-only local credential guard for session-based prewarm so background checks never trigger interactive login dialogs. */
export async function hasLocalPrewarmCredential(
  agent: string,
  accountHome: AgentSessionAccountHome
): Promise<boolean> {
  const homePath = 'path' in accountHome ? accountHome.path : null
  if (agent === 'antigravity') {
    if (process.env.GEMINI_API_KEY?.trim()) {
      return true
    }
    if (
      homePath &&
      (await jsonFileHasCredentialKeys(join(homePath, 'oauth_creds.json'), OAUTH_CRED_KEYS))
    ) {
      return true
    }
    const presence = await agyCredentialPresence(homedir(), {
      trustKeyringFallbackMarker: false,
      requireConfirmedCredentials: true
    }).catch(() => 'absent' as const)
    return presence === 'present'
  }
  if (agent === 'copilot') {
    if (
      process.env.COPILOT_GITHUB_TOKEN?.trim() ||
      process.env.GH_TOKEN?.trim() ||
      process.env.GITHUB_TOKEN?.trim()
    ) {
      return true
    }
    if (
      homePath &&
      ((await jsonFileHasCredentialKeys(join(homePath, 'hosts.json'), GITHUB_CRED_KEYS)) ||
        (await jsonFileHasCredentialKeys(join(homePath, 'apps.json'), GITHUB_CRED_KEYS)))
    ) {
      return true
    }
    const ghHosts = await readSmallFileUtf8(join(homedir(), '.config', 'gh', 'hosts.yml'))
    return Boolean(ghHosts && hasNonEmptyYamlOauthToken(ghHosts))
  }
  if (agent === 'hermes') {
    if (!homePath) {
      return false
    }
    if (await jsonFileHasCredentialKeys(join(homePath, 'auth.json'), GENERIC_AUTH_KEYS)) {
      return true
    }
    const envRaw = await readSmallFileUtf8(join(homePath, '.env'))
    return Boolean(
      envRaw && /^\s*[A-Z0-9_]*(?:API_KEY|TOKEN|SECRET)\s*=\s*["']?[^\s"'#]+/im.test(envRaw)
    )
  }
  return false
}
