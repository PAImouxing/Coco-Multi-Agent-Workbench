import type { NativeImage } from 'electron'
import { stampTrayDevBadge } from './tray-dev-badge'

// Coco is Windows-only; macOS template menu bar icons have been pruned from the bundle.
export function createMacMenuBarImage(): NativeImage | null {
  return null
}

// Badge dev pixels inside the production-width template; attention tint inherits them, unlike a separate tray title.
export function stampMacDevBadge(base: NativeImage): NativeImage {
  try {
    const stamped = stampTrayDevBadge(base)
    if (base.getScaleFactors().includes(2)) {
      // Bitmap creation drops 2x data; rebuild it so the dev badge stays sharp on Retina.
      const retinaStamped = stampTrayDevBadge(base, 2)
      stamped.addRepresentation({
        scaleFactor: 2,
        dataURL: retinaStamped.toDataURL()
      })
    }
    stamped.setTemplateImage(true)
    return stamped
  } catch (error) {
    // Diagnostic dev badges must degrade to the plain icon rather than abort creation.
    console.warn('[system-tray] dev badge could not be stamped; showing plain icon', error)
    return base
  }
}
