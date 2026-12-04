import { describe, expect, it } from 'vitest'
import { isInternalDesktopPairingPort } from './use-browser-new-tab-servers'

describe('isInternalDesktopPairingPort', () => {
  it('filters out Coco and Orca desktop pairing processes', () => {
    expect(isInternalDesktopPairingPort({ processName: 'Coco.exe' })).toBe(true)
    expect(isInternalDesktopPairingPort({ processName: 'Orca.exe' })).toBe(true)
    expect(isInternalDesktopPairingPort({ processName: 'coco' })).toBe(true)
    expect(isInternalDesktopPairingPort({ processName: 'orca' })).toBe(true)
  })

  it('keeps user dev server processes', () => {
    expect(isInternalDesktopPairingPort({ processName: 'node.exe' })).toBe(false)
    expect(isInternalDesktopPairingPort({ processName: 'python.exe' })).toBe(false)
    expect(isInternalDesktopPairingPort({ processName: '' })).toBe(false)
    expect(isInternalDesktopPairingPort({ processName: undefined })).toBe(false)
  })
})
