import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathExists } from '../../storage/coco-async-file-io'
import { isSafeRelativeSkillPath, type SkillBundleFile } from './github-skill-repo'

export async function writeSkillBundleAcrossRoots(
  roots: readonly string[],
  skillId: string,
  files: readonly SkillBundleFile[]
): Promise<{ ok: true; writtenPaths: string[] } | { ok: false; error: string }> {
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
      const existedBefore = await pathExists(skillDir)
      const fileBackups: { targetFile: string; previousContent: string | null }[] = []
      snapshots.push({ skillDir, existedBefore, fileBackups })
      await mkdir(skillDir, { recursive: true })
      for (const file of files) {
        const targetFile = join(skillDir, ...file.relativePath.split('/'))
        const previousContent = (await pathExists(targetFile))
          ? await readFile(targetFile, 'utf-8')
          : null
        fileBackups.push({ targetFile, previousContent })
        await mkdir(dirname(targetFile), { recursive: true })
        await writeFile(targetFile, file.content, 'utf-8')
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
          await rm(snap.skillDir, { recursive: true, force: true })
        } else {
          for (const backup of snap.fileBackups) {
            if (backup.previousContent !== null) {
              await mkdir(dirname(backup.targetFile), { recursive: true })
              await writeFile(backup.targetFile, backup.previousContent, 'utf-8')
            } else if (await pathExists(backup.targetFile)) {
              await rm(backup.targetFile, { force: true })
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
