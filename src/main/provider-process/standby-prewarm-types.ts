import type { StandbyKind } from './standby-launch-key'

export type StandbyHandle<T> = {
  readonly value: T
  isAlive: () => boolean
  dispose: () => Promise<void>
}

export type StandbyTakeMissReason =
  | 'disposed'
  | 'aborted'
  | 'no_slot'
  | 'kind_mismatch'
  | 'key_mismatch'
  | 'dead_handle'

export type StandbyTakeResult<T> =
  | { handle: StandbyHandle<T>; missReason?: undefined }
  | { handle: null; missReason: StandbyTakeMissReason }

export type StandbyPoolSnapshot = {
  hasSlot: boolean
  key: string | null
  kind: StandbyKind | null
  agent: string | null
  settled: boolean
}

export type ActiveStandbySlot = {
  key: string
  kind: StandbyKind
  agent: string
  createdAt: number
  settled: boolean
  failed: boolean
  handle: StandbyHandle<unknown> | null
  disposePromise: Promise<void> | null
  abort: AbortController
  timer: ReturnType<typeof setTimeout> | null
  ready: Promise<StandbyHandle<unknown> | null>
}
