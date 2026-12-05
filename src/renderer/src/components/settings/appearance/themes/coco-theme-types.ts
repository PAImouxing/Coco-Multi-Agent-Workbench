export type CocoThemeAppearance = 'light' | 'dark'

export type CocoThemeId =
  | 'unit00'
  | 'miku'
  | 'unit02'
  | 'unit01'
  | 'frieren'
  | 'lucy'
  | 'gojo'
  | 'raiden'
  | 'rhine'

export type CocoBootMode = 'always' | 'first-run' | 'off'
export type CocoBootStyle = 'sync' | 'terminal'
export type CocoBootExitFx = 'doors' | 'decode' | 'glitch' | 'iris'
export type CocoBackdropPattern = 'grid' | 'diagonal' | 'horizon' | 'plain'
export type CocoResumeFx = 'scan' | 'iris' | 'glitch' | 'off'

export type CocoSurfaceStyle =
  | 'mecha'
  | 'glass-stage'
  | 'tactical'
  | 'berserk'
  | 'arcane'
  | 'cyber-chamfer'
  | 'void-float'
  | 'lacquer'
  | 'lab-archive'

export type CocoChromeStyle =
  | 'nerv-hex'
  | 'miku-eq'
  | 'nerv-alert'
  | 'eva-grid'
  | 'arcane-circle'
  | 'cyber-scan'
  | 'void-rings'
  | 'inazuma-electro'
  | 'rhine-archive'

export type CocoFontTone =
  | 'precision'
  | 'modern-round'
  | 'tactical-bold'
  | 'serif-arcane'
  | 'cyber-mono'
  | 'void-clean'
  | 'serif-regal'

export type CocoUiSfxKind = 'select' | 'click' | 'send' | 'tab'

export type CocoSynthPreset =
  | 'nerv-cold'
  | 'vocaloid-arp'
  | 'nerv-alert'
  | 'eva-berserk'
  | 'arcane-harp'
  | 'cyber-sweep'
  | 'domain-bell'
  | 'electro-koto'
  | 'rhine-chime'

export type CocoThemeStyleProfile = Readonly<{
  radius: string
  surfaceStyle: CocoSurfaceStyle
  chromeStyle: CocoChromeStyle
  fontTone: CocoFontTone
  displayFont: string
  defaultBootStyle: CocoBootStyle
  defaultExitFx: CocoBootExitFx
  defaultResumeFx: CocoResumeFx
  backdropUrl: string
  sfxBaseHz: number
  sfxWave: OscillatorType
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
  styleProfile: CocoThemeStyleProfile
  previews: Readonly<Record<CocoThemeAppearance, CocoThemePaletteColors>>
  boot: CocoThemeBootConfig
}>

export type CocoThemeFxSettings = Readonly<{
  showArtwork: boolean
  showMechaChrome: boolean
  voiceEnabled: boolean
  uiSfxEnabled: boolean
  bootStyle: CocoBootStyle
  bootExitFx: CocoBootExitFx
  backdropPattern: CocoBackdropPattern
  resumeFx: CocoResumeFx
  artworkOpacity: number
  artworkBlur: number
  contentScrim: number
}>

export type CocoThemeCustomAssets = Readonly<{
  artworkDataUrl?: string
  avatarDataUrl?: string
  audioDataUrl?: string
}>
