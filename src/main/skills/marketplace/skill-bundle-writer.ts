import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isSafeRelativeSkillPath, type SkillBundleFile } from './github-skill-repo'

export function writeSkillBundleAcrossRoots(
  roots: readonly string[],
  skillId: string,
  files: readonly SkillBundleFile[]
): { ok: true; writtenPaths: string[] } | { ok: false; error: string } {
  for (const file of files) {
    if (!isSafeRelativeSkillPath(file.relativePath)) {
      return { ok: false, error: `拦截非法技能文件路径：${file.relativePath}` }
    }
  }
  const writtenPaths: string[] = []
  const snapshots: {
    skillDir: string
    existedBefore: boolean
    fileBackups: { targetFile: string; previousContent: string | null }[]
  }[] = []
  try {
    for (const root of roots) {
      const skillDir = join(root, skillId)
      const existedBefore = existsSync(skillDir)
      const fileBackups: { targetFile: string; previousContent: string | null }[] = []
      snapshots.push({ skillDir, existedBefore, fileBackups })
      mkdirSync(skillDir, { recursive: true })
      for (const file of files) {
        const targetFile = join(skillDir, ...file.relativePath.split('/'))
        const previousContent = existsSync(targetFile) ? readFileSync(targetFile, 'utf-8') : null
        fileBackups.push({ targetFile, previousContent })
        mkdirSync(dirname(targetFile), { recursive: true })
        writeFileSync(targetFile, file.content, 'utf-8')
        if (file.relativePath === 'SKILL.md') {
          writtenPaths.push(targetFile)
        }
      }
    }
    return { ok: true, writtenPaths }
  } catch (error) {
    for (const snap of snapshots) {
      try {
        if (!snap.existedBefore) {
          rmSync(snap.skillDir, { recursive: true, force: true })
        } else {
          for (const backup of snap.fileBackups) {
            if (backup.previousContent !== null) {
              mkdirSync(dirname(backup.targetFile), { recursive: true })
              writeFileSync(backup.targetFile, backup.previousContent, 'utf-8')
            } else if (existsSync(backup.targetFile)) {
              rmSync(backup.targetFile, { force: true })
            }
          }
        }
      } catch {
        // Ignore rollback failure.
      }
    }
    return { ok: false, error: `写入本地技能目录失败：${String(error)}` }
  }
}
