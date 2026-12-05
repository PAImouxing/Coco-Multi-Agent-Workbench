export type CocoThemeAppearance = 'light' | 'dark'

export type CocoThemeId = 'unit00' | 'asuka' | 'rhine' | 'miku' | 'lucy' | 'raiden'

export type CocoBootMode = 'always' | 'first-run' | 'off'
export type CocoBootStyle = 'sync' | 'terminal'
export type CocoBootExitFx = 'doors' | 'decode' | 'glitch' | 'iris'
export type CocoBackdropPattern = 'grid' | 'diagonal' | 'horizon' | 'plain'
export type CocoResumeFx = 'scan' | 'iris' | 'glitch' | 'off'

export type CocoSurfaceStyle =
  | 'rei-glass'
  | 'asuka-obsidian'
  | 'rhine-paper'
  | 'miku-glass'
  | 'lucy-neon'
  | 'raiden-lacquer'

export type CocoChromeStyle =
  | 'rei-minimal'
  | 'asuka-tactical'
  | 'rhine-editorial'
  | 'miku-stage'
  | 'lucy-midnight'
  | 'raiden-gold'

export type CocoFontTone =
  | 'precision'
  | 'tactical-clean'
  | 'editorial-clean'
  | 'modern-round'
  | 'cyber-clean'
  | 'serif-regal'

export type CocoInteractiveBootKind =
  | 'sync-slider'
  | 'asuka-beast'
  | 'rhine-clearance'
  | 'miku-synth'
  | 'cyber-breach'
  | 'raiden-tomoe'

export type CocoTactileSfxKind = 'click' | 'switch' | 'confirm'

export type CocoSynthPreset =
  | 'nerv-cold'
  | 'asuka-pulse'
  | 'rhine-chime'
  | 'vocaloid-arp'
  | 'cyber-sweep'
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
  voiceEnabled: boolean
  uiSfxEnabled: boolean
  clickSparkEnabled: boolean
  bootStyle: CocoBootStyle
  bootExitFx: CocoBootExitFx
  backdropPattern: CocoBackdropPattern
  resumeFx: CocoResumeFx
  artworkOpacity: number
  artworkBlur: number
}>

export type CocoThemeCustomAssets = Readonly<{
  artworkDataUrl?: string
  avatarDataUrl?: string
  audioDataUrl?: string
}>
