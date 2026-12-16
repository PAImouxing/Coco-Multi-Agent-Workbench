import { BOT_UPLOAD_AVATAR_SIZE_PX, validateUploadedAvatarDataUrl } from './bot-role-presets'

export async function cropImageFileToWebpDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('无法解析所选图片'))
    el.src = rawDataUrl
  })
  const canvas = document.createElement('canvas')
  canvas.width = BOT_UPLOAD_AVATAR_SIZE_PX
  canvas.height = BOT_UPLOAD_AVATAR_SIZE_PX
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('当前环境不支持头像裁剪')
  }
  const side = Math.min(img.width, img.height)
  const sx = Math.floor((img.width - side) / 2)
  const sy = Math.floor((img.height - side) / 2)
  ctx.drawImage(img, sx, sy, side, side, 0, 0, BOT_UPLOAD_AVATAR_SIZE_PX, BOT_UPLOAD_AVATAR_SIZE_PX)
  for (const quality of [0.82, 0.58]) {
    const webp = canvas.toDataURL('image/webp', quality)
    if (validateUploadedAvatarDataUrl(webp).ok) {
      return webp
    }
  }
  return canvas.toDataURL('image/png')
}
