import type { SshConnectionStatus } from '../../../../../../shared/remote-runtime/ssh/ssh-types'
import { translate } from '@/i18n/i18n'

export const STATUS_LABELS: Record<SshConnectionStatus, string> = {
  get disconnected() {
    return translate('settings.ssh.status.disconnected', 'Disconnected')
  },
  get connecting() {
    return translate('settings.ssh.status.connecting', 'Connecting…')
  },
  get 'auth-failed'() {
    return translate('settings.ssh.status.auth-failed', 'Auth failed')
  },
  get 'deploying-relay'() {
    return translate('settings.ssh.status.deploying-relay', 'Deploying relay…')
  },
  get connected() {
    return translate('settings.ssh.status.connected', 'Connected')
  },
  get reconnecting() {
    return translate('settings.ssh.status.reconnecting', 'Reconnecting…')
  },
  get 'reconnection-failed'() {
    return translate('settings.ssh.status.reconnection-failed', 'Reconnection failed')
  },
  get error() {
    return translate('auto.components.settings.SshTargetCard.18968ede9e', 'Error')
  }
}

export function statusColor(status: SshConnectionStatus): string {
  switch (status) {
    case 'connected':
      return 'bg-status-success'
    case 'connecting':
    case 'deploying-relay':
    case 'reconnecting':
      return 'bg-status-warning'
    case 'auth-failed':
    case 'reconnection-failed':
    case 'error':
      return 'bg-destructive'
    case 'disconnected':
      return 'bg-muted-foreground/40'
  }
}
