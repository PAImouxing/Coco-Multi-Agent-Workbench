import { execFile } from 'node:child_process'
import { access } from 'node:fs/promises'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

async function pathExists(target: string): Promise<boolean> {
  if (!target) {
    return false
  }
  try {
    await access(target)
    return true
  } catch {
    return false
  }
}

/** 只读读取工作区 git diff 摘要与正文，严禁写盘或修改索引。 */
export async function readWorkspaceGitDiffReadOnly(workDir: string): Promise<string> {
  if (!(await pathExists(workDir))) {
    return ''
  }
  try {
    const { stdout: statOut } = await execFileAsync('git', ['diff', '--stat'], {
      cwd: workDir,
      timeout: 5000,
      maxBuffer: 1024 * 1024,
      windowsHide: true
    })
    const { stdout: diffOut } = await execFileAsync('git', ['diff', '--no-color'], {
      cwd: workDir,
      timeout: 8000,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true
    })
    return [statOut.trim(), diffOut.trim()].filter(Boolean).join('\n\n')
  } catch {
    return ''
  }
}

export async function hasWorkspaceGitDiffReadOnly(workDir: string): Promise<boolean> {
  if (!(await pathExists(workDir))) {
    return false
  }
  try {
    const { stdout } = await execFileAsync('git', ['status', '--porcelain'], {
      cwd: workDir,
      timeout: 4000,
      maxBuffer: 256 * 1024,
      windowsHide: true
    })
    return stdout.trim().length > 0
  } catch {
    return false
  }
}
