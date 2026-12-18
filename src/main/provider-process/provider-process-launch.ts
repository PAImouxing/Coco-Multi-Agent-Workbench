import { removeAppImageRuntimeEnv } from '../pty/shell-startup/appimage-terminal-env'
import { applyWindowsSystemProxyFallback } from './windows-system-proxy'

export type ProviderProcessLaunch = {
  command: string
  args: string[]
  /** Workspace directory used by the provider process itself. */
  cwd?: string
  /** Overlay on the inherited environment. */
  env?: Record<string, string>
  /** Keys stripped after the overlay. */
  envToDelete?: readonly string[]
}

export function resolveProviderChildEnv(
  launch: Pick<ProviderProcessLaunch, 'env' | 'envToDelete'>,
  baseEnv: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform
): NodeJS.ProcessEnv {
  const childEnv: NodeJS.ProcessEnv = { ...baseEnv }
  const isWin32 = platform === 'win32'
  if (launch.env) {
    for (const [key, value] of Object.entries(launch.env)) {
      if (isWin32) {
        const lower = key.toLowerCase()
        for (const existingKey of Object.keys(childEnv)) {
          if (existingKey !== key && existingKey.toLowerCase() === lower) {
            delete childEnv[existingKey]
          }
        }
      }
      childEnv[key] = value
    }
  }
  removeAppImageRuntimeEnv(childEnv)
  const deleteKeys = launch.envToDelete ?? []
  if (isWin32 && deleteKeys.length > 0) {
    const deleteLower = new Set(deleteKeys.map((key) => key.toLowerCase()))
    for (const existingKey of Object.keys(childEnv)) {
      if (deleteLower.has(existingKey.toLowerCase())) {
        delete childEnv[existingKey]
      }
    }
  } else {
    for (const key of deleteKeys) {
      delete childEnv[key]
    }
  }
  // 桌面快捷方式启动时继承不到终端代理变量，兜底透传已缓存的 Windows 系统代理
  applyWindowsSystemProxyFallback(childEnv)
  return childEnv
}
