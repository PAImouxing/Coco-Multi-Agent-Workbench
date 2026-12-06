export type CocoThemeAppearance = 'light' | 'dark'

export type CocoThemeId =
  | 'whale-fantasy'
  | 'rainy-night'
  | 'xinghai-heart'
  | 'whale-senren'
  | 'shorekeeper'
  | 'cyber-neon'
  | 'silver-glass'

export type CocoBootMode = 'always' | 'first-run' | 'off'
export type CocoBootStyle = 'sync' | 'terminal'
export type CocoBootExitFx = 'doors' | 'decode' | 'glitch' | 'iris'
export type CocoBackdropPattern = 'grid' | 'diagonal' | 'horizon' | 'plain'
export type CocoResumeFx = 'scan' | 'iris' | 'glitch' | 'off'

export type CocoSurfaceStyle =
  | 'whale-glass'
  | 'rainy-glass'
  | 'xinghai-glass'
  | 'senren-glass'
  | 'shore-glass'
  | 'cyber-glass'
  | 'silver-glass'

export type CocoChromeStyle =
  | 'whale-deep'
  | 'rainy-neon'
  | 'xinghai-pulse'
  | 'senren-bloom'
  | 'shore-astral'
  | 'cyber-horizon'
  | 'silver-dream'

export type CocoFontTone =
  | 'editorial-clean'
  | 'modern-round'
  | 'precision'
  | 'cyber-clean'
  | 'serif-regal'
  | 'tactical-clean'

export type CocoInteractiveBootKind =
  | 'whale-awake'
  | 'rainy-open'
  | 'xinghai-flow'
  | 'senren-bloom'
  | 'shore-tide'
  | 'cyber-pulse'
  | 'silver-dissolve'

export type CocoTactileSfxKind = 'click' | 'switch' | 'confirm'

export type CocoSynthPreset =
  | 'asuka-pulse'
  | 'vocaloid-arp'
  | 'nerv-cold'
  | 'cyber-sweep'
  | 'rhine-chime'
  | 'electro-koto'

export type CocoThemeStyleProfile = Readonly<{
  radius: string
  surfaceStyle: CocoSurfaceStyle
  chromeStyle: CocoChromeStyle
  fontTone: CocoFontTone
  displayFont: string
  interactiveBootKind: CocoInteractiveBootKind
  statusBadge: string
  defaultBootStyle: CocoBootStyle
  defaultExitFx: CocoBootExitFx
  defaultResumeFx: CocoResumeFx
  backdropUrl: string
  defaultVideoUrl: string
  defaultBootVideoUrl?: string
  bgmUrl: string
  bgmTitle: string
  bgLoopStart?: number
  bgLoopEnd?: number
  bootHasIndependentVideo: boolean
  lineartUrl?: string
  avatarUrl?: string
  sparkColor: string
  sparkSecondary: string
  tactileBaseHz: number
}>

export type CocoThemePaletteColors = Readonly<{
  canvas: string
  surface: string
  sidebar: string
  sidebarGradient: string
  stripeColor: string
  scanGlow: string
  text: string
  textMuted: string
  border: string
  input: string
  focus: string
  accent: string
  accentSecondary: string
  accentSurface: string
  messageAction: string
}>

export type CocoBootCue = Readonly<{
  ja: string
  zh: string
}>

export type CocoThemeBootConfig = Readonly<{
  systemTag: string
  pilotName: string
  pilotTitle: string
  confirmButtonLabel: string
  targetSyncPercent: number
  targetSyncLabel: string
  ringColor: string
  liquidColor: string
  liquidGlow: string
  codeLines: readonly string[]
  voice: Readonly<{
    pitch: number
    rate: number
    synthPreset: CocoSynthPreset
  }>
  cues: readonly [CocoBootCue, CocoBootCue, CocoBootCue, CocoBootCue, CocoBootCue, CocoBootCue]
}>

export type CocoThemePreset = Readonly<{
  id: CocoThemeId
  label: string
  subtitle: string
  codeName: string
  watermarkText: string
  lockedMode: CocoThemeAppearance
  styleProfile: CocoThemeStyleProfile
  palette: CocoThemePaletteColors
  boot: CocoThemeBootConfig
}>

export type CocoThemeFxSettings = Readonly<{
  showArtwork: boolean
  showMechaChrome: boolean
  bgmEnabled: boolean
  voiceEnabled: boolean
  uiSfxEnabled: boolean
  clickSparkEnabled: boolean
  auroraRainEnabled: boolean
  singleVideoDualUse: boolean
  bootStyle: CocoBootStyle
  bootExitFx: CocoBootExitFx
  backdropPattern: CocoBackdropPattern
  resumeFx: CocoResumeFx
  artworkOpacity: number
  artworkBlur: number
  glassBlur: number
}>

export type CocoThemeCustomAssets = Readonly<{
  artworkDataUrl?: string
  avatarDataUrl?: string
  audioDataUrl?: string
}>
