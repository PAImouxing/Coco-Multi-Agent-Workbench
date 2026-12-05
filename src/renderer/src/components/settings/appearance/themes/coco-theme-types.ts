export type CocoThemeAppearance = 'light' | 'dark'

export type CocoThemeId =
  | 'unit00'
  | 'miku'
  | 'unit02'
  | 'unit01'
  | 'frieren'
  | 'zerotwo'
  | 'rem'
  | 'lucy'
  | 'gojo'

export type CocoBootMode = 'always' | 'first-run' | 'off'

export type CocoSynthPreset =
  | 'nerv-cold'
  | 'vocaloid-arp'
  | 'nerv-alert'
  | 'eva-berserk'
  | 'arcane-harp'
  | 'franxx-pulse'
  | 'frost-chime'
  | 'cyber-sweep'
  | 'domain-bell'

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
  previews: Readonly<Record<CocoThemeAppearance, CocoThemePaletteColors>>
  boot: CocoThemeBootConfig
}>

export type CocoThemeFxSettings = Readonly<{
  showArtwork: boolean
  showMechaChrome: boolean
  voiceEnabled: boolean
}>

export type CocoThemeCustomAssets = Readonly<{
  artworkDataUrl?: string
  avatarDataUrl?: string
  audioDataUrl?: string
}>
