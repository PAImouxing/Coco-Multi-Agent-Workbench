import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import { SKILL_INSTALL_PROVIDERS } from '../../../shared/skills/installation/skill-install-providers'

export function defaultMarketplaceSkillsRoot(homeDir: string = homedir()): string {
  return join(homeDir, '.agents', 'skills')
}

export function resolveAgentSkillRoots(
  agentIds: readonly string[],
  homeDir: string = homedir()
): string[] {
  const roots = new Set<string>([defaultMarketplaceSkillsRoot(homeDir)])
  for (const agentId of agentIds) {
    const provider = SKILL_INSTALL_PROVIDERS.find((entry) => entry.id === agentId)
    if (!provider || !provider.globalSegments) {
      continue
    }
    roots.add(join(homeDir, ...provider.globalSegments))
  }
  return Array.from(roots)
}

export function allKnownProviderSkillRoots(homeDir: string = homedir()): string[] {
  const roots = new Set<string>([defaultMarketplaceSkillsRoot(homeDir)])
  for (const provider of SKILL_INSTALL_PROVIDERS) {
    if (provider.globalSegments) {
      roots.add(join(homeDir, ...provider.globalSegments))
    }
  }
  return Array.from(roots)
}

export function resolveInstalledProviderSkillRoots(homeDir: string = homedir()): string[] {
  const roots = new Set<string>([defaultMarketplaceSkillsRoot(homeDir)])
  for (const provider of SKILL_INSTALL_PROVIDERS) {
    if (!provider.globalSegments || provider.globalSegments.length === 0) {
      continue
    }
    const hostRootSegments =
      provider.globalSegments.length > 1
        ? provider.globalSegments.slice(0, -1)
        : provider.globalSegments
    if (existsSync(join(homeDir, ...hostRootSegments))) {
      roots.add(join(homeDir, ...provider.globalSegments))
    }
  }
  return Array.from(roots)
}

export function isValidDirectory(dirPath: string | null | undefined): dirPath is string {
  if (!dirPath || !dirPath.trim()) {
    return false
  }
  try {
    return existsSync(dirPath.trim()) && statSync(dirPath.trim()).isDirectory()
  } catch {
    return false
  }
}

export function resolveWorkspaceAgentSkillRoots(
  projectDir: string,
  agentIds: readonly string[]
): string[] {
  const trimmed = projectDir.trim()
  const roots = new Set<string>([join(trimmed, '.agents', 'skills')])
  for (const agentId of agentIds) {
    const provider = SKILL_INSTALL_PROVIDERS.find((entry) => entry.id === agentId)
    if (!provider || !provider.workspaceSegments) {
      continue
    }
    roots.add(join(trimmed, ...provider.workspaceSegments))
  }
  return Array.from(roots)
}

export function allKnownWorkspaceSkillRoots(projectDir: string): string[] {
  const trimmed = projectDir.trim()
  const roots = new Set<string>([join(trimmed, '.agents', 'skills')])
  for (const provider of SKILL_INSTALL_PROVIDERS) {
    if (provider.workspaceSegments) {
      roots.add(join(trimmed, ...provider.workspaceSegments))
    }
  }
  return Array.from(roots)
}

export function isSkillInstalledAtTarget(
  skillId: string,
  projectDir?: string | null,
  homeDir: string = homedir()
): boolean {
  const roots = isValidDirectory(projectDir)
    ? allKnownWorkspaceSkillRoots(projectDir)
    : [defaultMarketplaceSkillsRoot(homeDir)]
  return roots.some((root) => existsSync(join(root, skillId, 'SKILL.md')))
}

export function appendProjectSkillGitExclude(
  projectDir: string,
  writtenRoots: readonly string[],
  skillId: string
): boolean {
  const trimmed = projectDir.trim()
  const gitDir = join(trimmed, '.git')
  if (!existsSync(gitDir)) {
    return false
  }
  try {
    const infoDir = join(gitDir, 'info')
    mkdirSync(infoDir, { recursive: true })
    const excludePath = join(infoDir, 'exclude')
    const current = existsSync(excludePath) ? readFileSync(excludePath, 'utf-8') : ''
    const existingLines = new Set(current.split(/\r?\n/).map((line) => line.trim()))
    const toAppend: string[] = []
    for (const root of writtenRoots) {
      const rel = relative(trimmed, join(root, skillId)).replace(/\\/g, '/').replace(/^\/+/, '')
      if (!rel || rel.startsWith('..')) {
        continue
      }
      const pattern = `${rel.replace(/\/+$/, '')}/`
      if (!existingLines.has(pattern)) {
        existingLines.add(pattern)
        toAppend.push(pattern)
      }
    }
    if (toAppend.length === 0) {
      return false
    }
    const prefix = current.endsWith('\n') || current.length === 0 ? current : `${current}\n`
    writeFileSync(excludePath, `${prefix}${toAppend.join('\n')}\n`, 'utf-8')
    return true
  } catch {
    return false
  }
}
