import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { containsApiSecret } from '../api-tokens/custom-api-protocol-urls'
import { pathExists } from '../storage/coco-async-file-io'

const MAX_READ_CHARS = 32_000
const MAX_SEARCH_HITS = 40
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'out', '.coco-runs', 'target', '.venv'])

export type SandboxToolSchema = {
  name: string
  description: string
  parameters: Record<string, unknown>
}

/** 严格限制所有路径操作在隔离工作目录之内，任何 .. 或跨盘路径一律硬拒绝 */
export function resolveSafeSandboxPath(rootDir: string, requestedPath: string): string {
  const normalizedRoot = resolve(rootDir)
  const cleanRel = (requestedPath || '.').trim()
  const resolved = resolve(normalizedRoot, cleanRel)
  const rel = relative(normalizedRoot, resolved)
  if (rel === '..' || rel.startsWith(`..${sep}`) || rel.includes(`${sep}..${sep}`)) {
    throw new Error(`路径越界被拦截：「${requestedPath}」不在隔离工作区内。`)
  }
  if (
    process.platform === 'win32' &&
    resolved.slice(0, 2).toLowerCase() !== normalizedRoot.slice(0, 2).toLowerCase()
  ) {
    throw new Error(`跨盘符路径越界被拦截：「${requestedPath}」。`)
  }
  return resolved
}

export function buildSandboxToolSchemas(allowWrite: boolean): SandboxToolSchema[] {
  const base: SandboxToolSchema[] = [
    {
      name: 'list_dir',
      description: '列出隔离工作区内指定相对目录的文件与子目录',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '相对路径，默认 "."' } }
      }
    },
    {
      name: 'read_file',
      description: '读取隔离工作区内指定相对路径的文本文件内容',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '相对文件路径' } },
        required: ['path']
      }
    },
    {
      name: 'search_text',
      description: '在隔离工作区中按文本关键字搜索匹配行',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '搜索关键字' },
          path: { type: 'string', description: '可选相对目录路径' }
        },
        required: ['query']
      }
    }
  ]

  if (!allowWrite) {
    return base
  }
  return [
    ...base,
    {
      name: 'write_file',
      description: '在隔离工作区内创建或覆写文本文件',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '相对文件路径' },
          content: { type: 'string', description: '完整文件内容' }
        },
        required: ['path', 'content']
      }
    },
    {
      name: 'edit_file',
      description: '在隔离工作区内按精确原文片段替换修改文件内容',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '相对文件路径' },
          target: { type: 'string', description: '待替换的精确原文' },
          replacement: { type: 'string', description: '替换后的新文本' }
        },
        required: ['path', 'target', 'replacement']
      }
    }
  ]
}

export async function executeSandboxTool(
  workDir: string,
  allowWrite: boolean,
  name: string,
  args: Record<string, unknown>,
  options?: { forbiddenSecret?: string }
): Promise<string> {
  try {
    if (name === 'list_dir') {
      const target = resolveSafeSandboxPath(workDir, String(args.path ?? '.'))
      if (!(await pathExists(target))) {
        return `目录不存在：${String(args.path ?? '.')}`
      }
      const entries = (await readdir(target, { withFileTypes: true }))
        .filter((e) => !SKIP_DIRS.has(e.name))
        .slice(0, 120)
        .map((e) => `${e.isDirectory() ? '[dir]' : '[file]'} ${e.name}`)
      return entries.length > 0 ? entries.join('\n') : '(空目录)'
    }

    if (name === 'read_file') {
      const reqPath = String(args.path ?? '')
      if (!reqPath.trim()) {
        return '错误：缺少 path 参数'
      }
      const target = resolveSafeSandboxPath(workDir, reqPath)
      if (!(await pathExists(target)) || !(await stat(target)).isFile()) {
        return `文件不存在：${reqPath}`
      }
      const raw = await readFile(target, 'utf8')
      return raw.length <= MAX_READ_CHARS
        ? raw
        : `${raw.slice(0, MAX_READ_CHARS)}\n... [文件已截断，共 ${raw.length} 字符]`
    }

    if (name === 'search_text') {
      const query = String(args.query ?? '').trim()
      if (!query) {
        return '错误：缺少 query 参数'
      }
      const base = resolveSafeSandboxPath(workDir, String(args.path ?? '.'))
      const hits: string[] = []
      const walk = async (dir: string): Promise<void> => {
        if (hits.length >= MAX_SEARCH_HITS || !(await pathExists(dir))) {
          return
        }
        for (const entry of await readdir(dir, { withFileTypes: true })) {
          if (hits.length >= MAX_SEARCH_HITS || SKIP_DIRS.has(entry.name)) {
            continue
          }
          const full = join(dir, entry.name)
          if (entry.isDirectory()) {
            await walk(full)
          } else if (entry.isFile()) {
            try {
              if ((await stat(full)).size > 512 * 1024) {
                continue
              }
              const lines = (await readFile(full, 'utf8')).split(/\r?\n/)
              const relFile = relative(workDir, full).split(sep).join('/')
              for (let i = 0; i < lines.length && hits.length < MAX_SEARCH_HITS; i += 1) {
                if (lines[i].includes(query)) {
                  hits.push(`${relFile}:${i + 1}: ${lines[i].slice(0, 160)}`)
                }
              }
            } catch {
              // Skip unreadable/binary files
            }
          }
        }
      }
      await walk(base)
      return hits.length > 0 ? hits.join('\n') : `未搜索到「${query}」`
    }

    if (name === 'write_file') {
      if (!allowWrite) {
        return '权限拒绝：当前步骤为只读模式，禁止写入文件。'
      }
      const reqPath = String(args.path ?? '')
      const content = typeof args.content === 'string' ? args.content : ''
      if (!reqPath.trim()) {
        return '错误：缺少 path 参数'
      }
      const target = resolveSafeSandboxPath(workDir, reqPath)
      if (options?.forbiddenSecret && containsApiSecret(content, options.forbiddenSecret)) {
        return '错误：写入内容包含敏感 API 密钥，为防止密钥明文落盘已拦截本次写入。'
      }
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, content, 'utf8')
      return `已写入 ${reqPath}（${content.length} 字符）`
    }

    if (name === 'edit_file') {
      if (!allowWrite) {
        return '权限拒绝：当前步骤为只读模式，禁止修改文件。'
      }
      const reqPath = String(args.path ?? '')
      const targetText = typeof args.target === 'string' ? args.target : ''
      const replacement = typeof args.replacement === 'string' ? args.replacement : ''
      if (!reqPath.trim() || !targetText) {
        return '错误：缺少 path 或 target 参数'
      }
      const target = resolveSafeSandboxPath(workDir, reqPath)
      if (!(await pathExists(target)) || !(await stat(target)).isFile()) {
        return `文件不存在：${reqPath}`
      }
      const current = await readFile(target, 'utf8')
      if (!current.includes(targetText)) {
        return `未在 ${reqPath} 中找到完全匹配的 target 片段，请先 read_file 核对原文。`
      }
      const nextContent = current.replace(targetText, () => replacement)
      if (options?.forbiddenSecret && containsApiSecret(nextContent, options.forbiddenSecret)) {
        return '错误：编辑后的最终文件内容包含敏感 API 密钥，为防止密钥明文落盘已拦截本次修改。'
      }
      await writeFile(target, nextContent, 'utf8')
      return `已更新 ${reqPath}`
    }

    return `不支持的工具：${name}`
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
