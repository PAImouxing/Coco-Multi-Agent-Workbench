import { mkdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import { SKILL_INSTALL_PROVIDERS } from '../../../shared/skills/installation/skill-install-providers'
import { atomicWriteFile, enqueuePathWrite, pathExists } from '../../storage/coco-async-file-io'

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

export async function resolveInstalledProviderSkillRoots(
  homeDir: string = homedir()
): Promise<string[]> {
  const roots = new Set<string>([defaultMarketplaceSkillsRoot(homeDir)])
  for (const provider of SKILL_INSTALL_PROVIDERS) {
    if (!provider.globalSegments || provider.globalSegments.length === 0) {
      continue
    }
    const hostRootSegments =
      provider.globalSegments.length > 1
        ? provider.globalSegments.slice(0, -1)
        : provider.globalSegments
    if (await pathExists(join(homeDir, ...hostRootSegments))) {
      roots.add(join(homeDir, ...provider.globalSegments))
    }
  }
  return Array.from(roots)
}

export async function isValidDirectory(dirPath: string | null | undefined): Promise<boolean> {
  if (!dirPath || !dirPath.trim()) {
    return false
  }
  const trimmed = dirPath.trim()
  try {
    return (await stat(trimmed)).isDirectory()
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

export async function isSkillInstalledAtTarget(
  skillId: string,
  projectDir?: string | null,
  homeDir: string = homedir()
): Promise<boolean> {
  const hasValidProjectDir = Boolean(projectDir && (await isValidDirectory(projectDir)))
  const roots =
    hasValidProjectDir && projectDir
      ? allKnownWorkspaceSkillRoots(projectDir)
      : [defaultMarketplaceSkillsRoot(homeDir)]
  const checks = await Promise.all(roots.map((root) => pathExists(join(root, skillId, 'SKILL.md'))))
  return checks.some(Boolean)
}

export async function appendProjectSkillGitExclude(
  projectDir: string,
  writtenRoots: readonly string[],
  skillId: string
): Promise<boolean> {
  const trimmed = projectDir.trim()
  const gitDir = join(trimmed, '.git')
  if (!(await pathExists(gitDir))) {
    return false
  }
  try {
    const infoDir = join(gitDir, 'info')
    await mkdir(infoDir, { recursive: true })
    const excludePath = join(infoDir, 'exclude')
    return await enqueuePathWrite(excludePath, async () => {
      const current = (await pathExists(excludePath)) ? await readFile(excludePath, 'utf-8') : ''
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
      await atomicWriteFile(excludePath, `${prefix}${toAppend.join('\n')}\n`)
      return true
    })
  } catch {
    return false
  }
}
