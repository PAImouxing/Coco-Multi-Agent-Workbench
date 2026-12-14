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
  baseEnv: NodeJS.ProcessEnv
): NodeJS.ProcessEnv {
  const childEnv: NodeJS.ProcessEnv = { ...baseEnv, ...launch.env }
  removeAppImageRuntimeEnv(childEnv)
  for (const key of launch.envToDelete ?? []) {
    delete childEnv[key]
  }
  // 桌面快捷方式启动时继承不到终端代理变量，兜底透传已缓存的 Windows 系统代理
  applyWindowsSystemProxyFallback(childEnv)
  return childEnv
}
