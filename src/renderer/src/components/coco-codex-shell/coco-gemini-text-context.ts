import { create } from 'zustand'
import { getIntlLocale } from '@/i18n/i18n'
import { GEMINI_DESKTOP_BRIDGE_MAX_CHARS } from '../../../../shared/agent-accounts/gemini-desktop-bridge-types'

export type GeminiDesktopTextAttachment = {
  id: string
  name: string
  content: string
  charCount: number
  truncated: boolean
}

export const GEMINI_TEXT_CONTEXT_ACCEPT =
  '.txt,.md,.markdown,.json,.ts,.tsx,.js,.jsx,.mjs,.cjs,.py,.cs,.go,.rs,.java,.kt,.c,.cpp,.h,.hpp,.css,.scss,.less,.html,.htm,.xml,.svg,.yaml,.yml,.toml,.sql,.sh,.bash,.zsh,.ps1,.bat,.cmd,.log,.csv,.tsv,.ini,.cfg,.conf,.env,.gitignore'

const BINARY_OR_MEDIA_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.bmp',
  '.ico',
  '.tiff',
  '.heic',
  '.avif',
  '.pdf',
  '.zip',
  '.rar',
  '.7z',
  '.tar',
  '.gz',
  '.exe',
  '.dll',
  '.msi',
  '.dmg',
  '.appimage',
  '.mp4',
  '.mov',
  '.avi',
  '.mkv',
  '.mp3',
  '.wav',
  '.flac',
  '.ogg',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx'
])

const MAX_RAW_FILE_BYTES = 512 * 1024
const TRUNCATE_SUFFIX = '\n…（已按 8,000 字上限截断）'

const EMPTY_ATTACHMENTS: readonly GeminiDesktopTextAttachment[] = []

type GeminiTextAttachmentStoreState = {
  byKey: Record<string, GeminiDesktopTextAttachment[]>
  addAttachment: (key: string, attachment: GeminiDesktopTextAttachment) => void
  removeAttachment: (key: string, id: string) => void
  clearAttachments: (key: string) => void
  resetForTests: () => void
}

export const useGeminiDesktopTextAttachmentsStore = create<GeminiTextAttachmentStoreState>(
  (set) => ({
    byKey: {},
    addAttachment: (key, attachment) =>
      set((state) => {
        const current = state.byKey[key] ?? []
        return {
          byKey: {
            ...state.byKey,
            [key]: [...current, attachment]
          }
        }
      }),
    removeAttachment: (key, id) =>
      set((state) => {
        const current = state.byKey[key]
        if (!current) {
          return state
        }
        const next = current.filter((item) => item.id !== id)
        const nextByKey = { ...state.byKey }
        if (next.length === 0) {
          delete nextByKey[key]
        } else {
          nextByKey[key] = next
        }
        return { byKey: nextByKey }
      }),
    clearAttachments: (key) =>
      set((state) => {
        if (!(key in state.byKey)) {
          return state
        }
        const nextByKey = { ...state.byKey }
        delete nextByKey[key]
        return { byKey: nextByKey }
      }),
    resetForTests: () => set({ byKey: {} })
  })
)

export function useGeminiDesktopTextAttachments(
  key: string
): readonly GeminiDesktopTextAttachment[] {
  return useGeminiDesktopTextAttachmentsStore((state) => state.byKey[key] ?? EMPTY_ATTACHMENTS)
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.')
  return idx !== -1 ? name.slice(idx).toLowerCase() : ''
}

function formatAttachmentBlock(
  attachment: Pick<GeminiDesktopTextAttachment, 'name' | 'content'>
): string {
  return `[文件：${attachment.name}]\n\`\`\`\n${attachment.content}\n\`\`\``
}

export function formatGeminiDesktopPromptWithContext(
  draft: string,
  attachments: readonly GeminiDesktopTextAttachment[],
  maxChars: number = GEMINI_DESKTOP_BRIDGE_MAX_CHARS
): { text: string; totalChars: number; overLimit: boolean } {
  const cleanDraft = draft.trim()
  if (attachments.length === 0) {
    return {
      text: cleanDraft,
      totalChars: draft.length,
      overLimit: draft.length > maxChars
    }
  }
  const blocks = attachments.map(formatAttachmentBlock).join('\n\n')
  const combined = cleanDraft ? `${cleanDraft}\n\n${blocks}` : blocks
  return {
    text: combined,
    totalChars: combined.length,
    overLimit: combined.length > maxChars
  }
}

export type ReadGeminiTextContextResult =
  | { ok: true; attachment: GeminiDesktopTextAttachment }
  | { ok: false; message: string }

export async function readFileAsGeminiTextContext(params: {
  file: File
  existingDraft: string
  existingAttachments: readonly GeminiDesktopTextAttachment[]
  maxChars?: number
}): Promise<ReadGeminiTextContextResult> {
  const maxChars = params.maxChars ?? GEMINI_DESKTOP_BRIDGE_MAX_CHARS
  const ext = getFileExtension(params.file.name)
  if (BINARY_OR_MEDIA_EXTENSIONS.has(ext) || params.file.type.startsWith('image/')) {
    return {
      ok: false,
      message: `「${params.file.name}」为图片或二进制文件；桌面端桥接仅支持代码与纯文本上下文。`
    }
  }
  if (params.file.size > MAX_RAW_FILE_BYTES) {
    return {
      ok: false,
      message: `「${params.file.name}」体积超过 512 KB，请精简后再作为文本上下文附加。`
    }
  }
  const rawText = await params.file.text()
  if (rawText.includes('\u0000')) {
    return {
      ok: false,
      message: `「${params.file.name}」包含二进制内容，无法作为纯文本上下文发送。`
    }
  }
  const normalized = rawText.replace(/\r\n/g, '\n').trimEnd()
  if (!normalized.trim()) {
    return {
      ok: false,
      message: `「${params.file.name}」内容为空，未添加。`
    }
  }
  const currentComposed = formatGeminiDesktopPromptWithContext(
    params.existingDraft,
    params.existingAttachments,
    maxChars
  )
  const wrapperOverhead = formatAttachmentBlock({ name: params.file.name, content: '' }).length + 4
  const remainingBudget = maxChars - currentComposed.totalChars - wrapperOverhead
  if (remainingBudget < 80) {
    return {
      ok: false,
      message: `已接近 ${maxChars.toLocaleString(getIntlLocale())} 字总上限，请先精简正文或移除部分上下文文件。`
    }
  }

  let content = normalized
  let truncated = false
  if (content.length > remainingBudget) {
    const sliceLen = Math.max(40, remainingBudget - TRUNCATE_SUFFIX.length)
    content = `${content.slice(0, sliceLen)}${TRUNCATE_SUFFIX}`
    truncated = true
  }

  return {
    ok: true,
    attachment: {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: params.file.name,
      content,
      charCount: content.length,
      truncated
    }
  }
}

export function resolveGeminiDesktopDraftPayload(draftKey: string, draft: string): string {
  const attachments = useGeminiDesktopTextAttachmentsStore.getState().byKey[draftKey] ?? []
  return formatGeminiDesktopPromptWithContext(draft, attachments).text
}

export function clearGeminiDesktopDraftAttachments(draftKey: string): void {
  useGeminiDesktopTextAttachmentsStore.getState().clearAttachments(draftKey)
}

export async function addFilesToGeminiTextContext(params: {
  files: readonly File[]
  draftKey: string
  draft: string
  onInfo: (message: string) => void
  onWarn: (message: string) => void
}): Promise<void> {
  const store = useGeminiDesktopTextAttachmentsStore.getState()
  let running = [...(store.byKey[params.draftKey] ?? [])]
  for (const file of params.files) {
    const res = await readFileAsGeminiTextContext({
      file,
      existingDraft: params.draft,
      existingAttachments: running
    })
    if (res.ok) {
      store.addAttachment(params.draftKey, res.attachment)
      running = [...running, res.attachment]
      if (res.attachment.truncated) {
        params.onInfo(`「${res.attachment.name}」已按 8,000 字总上限自动截断`)
      }
    } else {
      params.onWarn(res.message)
    }
  }
}
