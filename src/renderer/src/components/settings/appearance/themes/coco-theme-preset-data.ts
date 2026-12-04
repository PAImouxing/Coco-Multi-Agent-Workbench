export type CocoThemeAppearance = 'light' | 'dark'

export type CocoThemePaletteColors = Readonly<{
  canvas: string
  surface: string
  sidebar: string
  text: string
  textMuted: string
  border: string
  input: string
  focus: string
  accent: string
  accentSurface: string
  messageAction: string
}>

export type CocoThemePreset = Readonly<{
  id: string
  label: string
  previews: Readonly<Record<CocoThemeAppearance, CocoThemePaletteColors>>
}>

// Ported from pingdotgg/t3code themePreview.ts + themePalettes.ts with color-palette names.
export const COCO_THEME_PRESETS: readonly CocoThemePreset[] = [
  {
    id: 'default',
    label: '云曜',
    previews: {
      light: {
        canvas: '#fcfcfc',
        surface: '#ffffff',
        sidebar: '#fafafa',
        text: '#09090b',
        textMuted: '#71717a',
        border: '#e4e4e7',
        input: '#e4e4e7',
        focus: '#4f46e5',
        accent: '#f4f4f5',
        accentSurface: '#f4f4f5',
        messageAction: '#4f46e5'
      },
      dark: {
        canvas: '#0a0a0a',
        surface: '#121212',
        sidebar: '#0f0f10',
        text: '#fafafa',
        textMuted: '#a1a1aa',
        border: '#27272a',
        input: '#27272a',
        focus: '#8b9cff',
        accent: '#1c1c1f',
        accentSurface: '#27272a',
        messageAction: '#8b9cff'
      }
    }
  },
  {
    id: 'sakura',
    label: '绯樱',
    previews: {
      light: {
        canvas: 'oklch(0.982446 0.010114 325.653)',
        surface: 'oklch(0.971835 0.012884 321.894)',
        sidebar: 'oklch(0.928886 0.031178 322.592)',
        text: 'oklch(0.325698 0.116116 325.037)',
        textMuted: 'oklch(0.494754 0.190937 354.544)',
        border: 'oklch(0.923531 0.021247 328.096)',
        input: 'oklch(0.851713 0.055822 336.6)',
        focus: 'oklch(0.591646 0.217985 0.584)',
        accent: 'oklch(0.591646 0.217985 0.584)',
        accentSurface: 'oklch(0.939552 0.024286 321.664)',
        messageAction: 'oklch(0.591646 0.217985 0.584)'
      },
      dark: {
        canvas: 'oklch(0.22813 0.020366 307.469)',
        surface: 'oklch(0.267101 0.02016 311.799)',
        sidebar: 'oklch(0.185778 0.019368 322.159)',
        text: 'oklch(0.980735 0.004092 301.426)',
        textMuted: 'oklch(0.880303 0.03077 342.696)',
        border: 'oklch(0.266943 0.015262 302.425)',
        input: 'oklch(0.266817 0.02897 344.461)',
        focus: 'oklch(0.591646 0.217985 0.584)',
        accent: 'oklch(0.460685 0.185347 4.099)',
        accentSurface: 'oklch(0.364912 0.050794 308.491)',
        messageAction: 'oklch(0.460685 0.185347 4.099)'
      }
    }
  },
  {
    id: 'grove',
    label: '森屿',
    previews: {
      light: {
        canvas: 'oklch(0.972369 0.005497 157.15)',
        surface: 'oklch(0.972369 0.005497 157.15)',
        sidebar: 'oklch(0.936464 0.014601 163.554)',
        text: 'oklch(0.222003 0.03479 328.979)',
        textMuted: 'oklch(0.540472 0.014944 326.176)',
        border: 'oklch(0.864831 0.01312 167.255)',
        input: 'oklch(0.829746 0.016084 168.234)',
        focus: 'oklch(0.523295 0.112292 158.089)',
        accent: 'oklch(0.523295 0.112292 158.089)',
        accentSurface: 'oklch(0.909438 0.021521 164.612)',
        messageAction: 'oklch(0.535028 0.106403 77.549)'
      },
      dark: {
        canvas: 'oklch(0.260865 0.02152 162.75)',
        surface: 'oklch(0.260865 0.02152 162.75)',
        sidebar: 'oklch(0.309925 0.032827 160.944)',
        text: 'oklch(0.990339 0.008411 325.64)',
        textMuted: 'oklch(0.666747 0.004239 187.292)',
        border: 'oklch(0.457475 0.044046 160.971)',
        input: 'oklch(0.519849 0.049896 160.863)',
        focus: 'oklch(0.796228 0.133058 157.319)',
        accent: 'oklch(0.796228 0.133058 157.319)',
        accentSurface: 'oklch(0.437021 0.060312 158.962)',
        messageAction: 'oklch(0.791603 0.129713 83.299)'
      }
    }
  },
  {
    id: 'ocean',
    label: '沧海',
    previews: {
      light: {
        canvas: 'oklch(0.974199 0.002856 241.597)',
        surface: 'oklch(0.974199 0.002856 241.597)',
        sidebar: 'oklch(0.939254 0.01193 241.729)',
        text: 'oklch(0.222003 0.03479 328.979)',
        textMuted: 'oklch(0.541555 0.017468 323.531)',
        border: 'oklch(0.867646 0.013482 252.362)',
        input: 'oklch(0.832939 0.017389 252.598)',
        focus: 'oklch(0.536684 0.120219 247.01)',
        accent: 'oklch(0.536684 0.120219 247.01)',
        accentSurface: 'oklch(0.91295 0.018827 241.836)',
        messageAction: 'oklch(0.493961 0.08175 201.584)'
      },
      dark: {
        canvas: 'oklch(0.242641 0.024125 250.573)',
        surface: 'oklch(0.242641 0.024125 250.573)',
        sidebar: 'oklch(0.290387 0.032043 247.274)',
        text: 'oklch(0.990339 0.008411 325.64)',
        textMuted: 'oklch(0.652227 0.01149 273.31)',
        border: 'oklch(0.438653 0.039496 245.44)',
        input: 'oklch(0.500905 0.043574 244.781)',
        focus: 'oklch(0.758933 0.105833 241.548)',
        accent: 'oklch(0.758933 0.105833 241.548)',
        accentSurface: 'oklch(0.413315 0.051874 243.855)',
        messageAction: 'oklch(0.793363 0.105022 199.893)'
      }
    }
  },
  {
    id: 'ember',
    label: '琥珀',
    previews: {
      light: {
        canvas: 'oklch(0.976527 0.002685 60.725)',
        surface: 'oklch(0.976527 0.002685 60.725)',
        sidebar: 'oklch(0.942267 0.01151 50.785)',
        text: 'oklch(0.222003 0.03479 328.979)',
        textMuted: 'oklch(0.543023 0.017316 331.964)',
        border: 'oklch(0.870631 0.013204 39.431)',
        input: 'oklch(0.836213 0.017153 38.661)',
        focus: 'oklch(0.552831 0.129438 44.656)',
        accent: 'oklch(0.552831 0.129438 44.656)',
        accentSurface: 'oklch(0.916502 0.01832 49.597)',
        messageAction: 'oklch(0.516323 0.161628 24.82)'
      },
      dark: {
        canvas: 'oklch(0.245899 0.019144 42.044)',
        surface: 'oklch(0.245899 0.019144 42.044)',
        sidebar: 'oklch(0.293349 0.029554 46.882)',
        text: 'oklch(0.990339 0.008411 325.64)',
        textMuted: 'oklch(0.654017 0.009505 13.287)',
        border: 'oklch(0.44099 0.040202 48.807)',
        input: 'oklch(0.503003 0.045721 49.44)',
        focus: 'oklch(0.762174 0.124117 52.082)',
        accent: 'oklch(0.762174 0.124117 52.082)',
        accentSurface: 'oklch(0.416048 0.055354 50.484)',
        messageAction: 'oklch(0.747955 0.135578 29.432)'
      }
    }
  },
  {
    id: 'iris',
    label: '鸢尾',
    previews: {
      light: {
        canvas: 'oklch(0.976531 0.003855 303.226)',
        surface: 'oklch(0.976531 0.003855 303.226)',
        sidebar: 'oklch(0.941387 0.014687 300.474)',
        text: 'oklch(0.222003 0.03479 328.979)',
        textMuted: 'oklch(0.543042 0.018894 325.652)',
        border: 'oklch(0.869608 0.018226 303.859)',
        input: 'oklch(0.834773 0.023405 303.676)',
        focus: 'oklch(0.525348 0.15373 294.176)',
        accent: 'oklch(0.525348 0.15373 294.176)',
        accentSurface: 'oklch(0.914882 0.022965 299.986)',
        messageAction: 'oklch(0.516084 0.185229 340.776)'
      },
      dark: {
        canvas: 'oklch(0.225975 0.031062 293.741)',
        surface: 'oklch(0.225975 0.031062 293.741)',
        sidebar: 'oklch(0.266743 0.044689 294.138)',
        text: 'oklch(0.990339 0.008411 325.64)',
        textMuted: 'oklch(0.640465 0.016197 304.171)',
        border: 'oklch(0.40874 0.058536 295.893)',
        input: 'oklch(0.46756 0.065775 296.265)',
        focus: 'oklch(0.671712 0.169136 293.929)',
        accent: 'oklch(0.671712 0.169136 293.929)',
        accentSurface: 'oklch(0.372436 0.07841 294.204)',
        messageAction: 'oklch(0.789904 0.130063 337.621)'
      }
    }
  }
]
