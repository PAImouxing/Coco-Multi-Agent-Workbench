import type { Readable } from 'node:stream'
import type { ManagedProviderProcess } from '../../provider-process/managed-provider-process'
import { PROVIDER_EXIT_OUTPUT_DRAIN_MS } from '../../provider-process/provider-exit-output-drain'

export function waitForAcpChildSpawned(child: ManagedProviderProcess['child']): Promise<void> {
  return new Promise((resolve) => {
    if (child.pid !== undefined) {
      resolve()
      return
    }
    const done = (): void => {
      child.removeListener('spawn', done)
      child.removeListener('error', done)
      resolve()
    }
    child.once('spawn', done)
    child.once('error', done)
  })
}

export async function waitForAcpStderrDrain(stderr: Readable): Promise<void> {
  if (stderr.readableEnded || stderr.destroyed) {
    return
  }
  await new Promise<void>((resolve) => {
    const finish = (): void => {
      clearTimeout(timer)
      stderr.removeListener('end', finish)
      stderr.removeListener('close', finish)
      resolve()
    }
    const timer = setTimeout(finish, PROVIDER_EXIT_OUTPUT_DRAIN_MS)
    timer.unref?.()
    stderr.once('end', finish)
    stderr.once('close', finish)
  })
}
