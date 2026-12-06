export type CocoBgmPlaybackConditions = Readonly<{
  bgmEnabled: boolean
  isDocumentVisible: boolean
  isWindowFocused: boolean
  isBootPlaying: boolean
  hasTrackUrl: boolean
}>

/**
 * Background music plays only when the user kept music enabled, the workbench
 * window is visible and focused (not minimized and not switched to another app),
 * and no boot intro video is actively playing.
 */
export function shouldCocoBgmPlay(conditions: CocoBgmPlaybackConditions): boolean {
  return (
    conditions.bgmEnabled &&
    conditions.hasTrackUrl &&
    conditions.isDocumentVisible &&
    conditions.isWindowFocused &&
    !conditions.isBootPlaying
  )
}
