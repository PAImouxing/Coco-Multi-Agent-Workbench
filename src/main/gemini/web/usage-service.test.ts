import { describe, expect, it, vi } from 'vitest'
import {
  GeminiWebUsageService,
  type GeminiWebUsageFetcher,
  type GeminiWebUsageFetchResult,
  type GeminiWebUsageSnapshot
} from './usage-service'

type FetchContext = Parameters<GeminiWebUsageFetcher>[0]

function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeOkResult(
  overrides: Partial<GeminiWebUsageFetchResult> = {}
): GeminiWebUsageFetchResult {
  return {
    sourcePath: '/usage',
    usedPercent: 35,
    remainingPercent: 65,
    resetsAt: null,
    resetText: 'Resets in 4h',
    items: [
      {
        label: 'Pro',
        usedPercent: 35,
        remainingPercent: 65,
        resetsAt: null,
        resetText: 'Resets in 4h'
      }
    ],
    ...overrides
  }
}

describe('GeminiWebUsageService', () => {
  it('stays completely idle with zero calls when no events occur over long periods', () => {
    let now = 1_000_000
    const fetcher = vi.fn(async () => makeOkResult())
    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    expect(service.getSnapshot()).toBeNull()
    now += 3_600_000
    expect(service.getSnapshot()).toBeNull()
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('triggers auto sync on 3 normal turns and on 5-minute age threshold', async () => {
    let now = 1_000_000
    const fetcher = vi.fn(async () => makeOkResult())
    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    // First turn with no cache triggers initial sync.
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)

    // Advance past 180s cooldown, still below 5m age.
    now += 190_000
    await service.recordTurnCompleted()
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(service.getSnapshot()?.turnsSinceSync).toBe(2)

    // 3rd normal turn hits threshold.
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(service.getSnapshot()?.turnsSinceSync).toBe(0)

    // Advance 5 minutes (300s): single turn triggers age-based sync.
    now += 300_000
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('triggers auto sync immediately on high-cost turn even below normal turn threshold', async () => {
    let now = 1_000_000
    const fetcher = vi.fn(async () => makeOkResult())
    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)

    now += 180_000
    await service.recordTurnCompleted({ highCost: true })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('records pendingAutoSync during 180s auto cooldown and flushes after cooldown ends', async () => {
    let now = 1_000_000
    const fetcher = vi.fn(async () => makeOkResult())
    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)

    // Within 180s cooldown, high-cost turn records pending without fetching.
    now += 60_000
    await service.recordTurnCompleted({ highCost: true })
    expect(fetcher).toHaveBeenCalledTimes(1)

    // Still in cooldown at +179s.
    now += 119_000
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)

    // Cooldown ends at +180s; next turn flushes pendingAutoSync even on normal turn.
    now += 1_000
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('gives user send absolute priority: aborts in-flight fetch, sets pending, and rejects new syncs while sending', async () => {
    let now = 1_000_000
    const firstFetch = createDeferred<GeminiWebUsageFetchResult>()
    const captured: { signal: AbortSignal | null } = { signal: null }
    let callCount = 0

    const fetcher = vi.fn(async (ctx: FetchContext) => {
      callCount += 1
      if (callCount === 1) {
        captured.signal = ctx.signal
        return firstFetch.promise
      }
      return makeOkResult({ usedPercent: 50, remainingPercent: 50 })
    })

    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    const inflightPromise = service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(captured.signal?.aborted).toBe(false)

    // Starting a user send immediately aborts the in-flight usage fetch.
    service.notifySendStarted()
    expect(captured.signal?.aborted).toBe(true)

    // Even if fetcher resolves late, the aborted result is discarded.
    firstFetch.resolve(makeOkResult({ usedPercent: 99, remainingPercent: 1 }))
    await inflightPromise
    expect(service.getSnapshot()).toBeNull()

    // While send is in flight, manual, SWR, and auto sync are all rejected.
    const manualBlocked = await service.manualRefresh()
    expect(manualBlocked).toEqual({ ok: false, reason: 'send_in_flight', snapshot: null })
    expect(service.openPopover()).toBeNull()
    await service.recordTurnCompleted({ highCost: true })
    expect(fetcher).toHaveBeenCalledTimes(1)

    // Once send ends, pendingAutoSync triggers on next turn completion.
    service.notifySendEnded()
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(service.getSnapshot()?.usedPercent).toBe(50)
  })

  it('implements SWR on openPopover: <90s returns cache with 0 calls, >=90s returns cache and silently refreshes', async () => {
    let now = 1_000_000
    let version = 1
    const secondFetch = createDeferred<GeminiWebUsageFetchResult>()

    const fetcher = vi.fn(async () => {
      const currentVersion = version
      version += 1
      if (currentVersion === 1) {
        return makeOkResult({ usedPercent: 20, remainingPercent: 80 })
      }
      return secondFetch.promise
    })

    const service = new GeminiWebUsageService({ fetcher, now: () => now })
    const updates: (GeminiWebUsageSnapshot | null)[] = []
    const unsubscribe = service.subscribe((snap) => {
      updates.push(snap)
    })

    await service.manualRefresh()
    expect(fetcher).toHaveBeenCalledTimes(1)

    // < 90s: cache hit, 0 network requests.
    now += 89_000
    const fresh = service.openPopover()
    expect(fresh?.usedPercent).toBe(20)
    expect(fetcher).toHaveBeenCalledTimes(1)

    // >= 90s: returns stale cache immediately and kicks off single-flight silent refresh.
    now += 1_000
    const stale1 = service.openPopover()
    const stale2 = service.openPopover()
    expect(stale1?.usedPercent).toBe(20)
    expect(stale2?.usedPercent).toBe(20)
    expect(fetcher).toHaveBeenCalledTimes(2)

    secondFetch.resolve(makeOkResult({ usedPercent: 45, remainingPercent: 55 }))
    await vi.waitFor(() => {
      expect(service.getSnapshot()?.usedPercent).toBe(45)
    })
    expect(updates.at(-1)?.usedPercent).toBe(45)
    unsubscribe()
  })

  it('enforces independent 30s manualRefresh cooldown and resets turnsSinceSync on success', async () => {
    let now = 1_000_000
    const fetcher = vi.fn(async () => makeOkResult({ sourcePath: 'settings_usage_limits' }))
    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    // Auto sync does not trigger manual cooldown.
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)

    const firstManual = await service.manualRefresh()
    expect(firstManual.ok).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(2)

    // Within 30s manual cooldown -> returns remaining ms without fetching.
    now += 12_000
    const blocked = await service.manualRefresh()
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) {
      expect(blocked.reason).toBe('cooldown')
      expect(blocked.cooldownRemainingMs).toBe(18_000)
    }
    expect(fetcher).toHaveBeenCalledTimes(2)

    // After 30s cooldown -> succeeds and resets turnsSinceSync.
    now += 18_000
    const secondManual = await service.manualRefresh()
    expect(secondManual.ok).toBe(true)
    expect(secondManual.snapshot?.turnsSinceSync).toBe(0)
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('updates snapshot immediately from passive rate-limit banner with zero network calls and no fabricated percent', () => {
    const now = 2_000_000
    const fetcher = vi.fn(async () => makeOkResult())
    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    const snap = service.recordRateLimitBanner({
      text: 'You reached your limit until 5:00 PM',
      resetsAt: now + 600_000,
      resetText: '5:00 PM'
    })

    expect(fetcher).not.toHaveBeenCalled()
    expect(snap.status).toBe('limited')
    expect(snap.sourcePath).toBe('rate_limit_banner')
    expect(snap.rateLimitBannerText).toBe('You reached your limit until 5:00 PM')
    expect(snap.usedPercent).toBeNull()
    expect(snap.remainingPercent).toBeNull()
    expect(snap.resetsAt).toBe(now + 600_000)
    expect(snap.resetText).toBe('5:00 PM')
  })

  it('locally marks snapshot expired when now reaches resetsAt without triggering network requests', async () => {
    let now = 1_000_000
    const resetsAt = now + 120_000
    const fetcher = vi.fn(async () => makeOkResult({ resetsAt }))
    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    await service.manualRefresh()
    expect(service.getSnapshot()?.status).toBe('ok')
    expect(service.getSnapshot()?.expired).toBe(false)

    now = resetsAt
    const expiredSnap = service.getSnapshot()
    expect(expiredSnap?.status).toBe('expired')
    expect(expiredSnap?.expired).toBe(true)
    expect(expiredSnap?.stale).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('isolates state across accounts and discards stale in-flight responses after switching accounts', async () => {
    let now = 1_000_000
    const pendingAccountA = createDeferred<GeminiWebUsageFetchResult>()
    const seenContexts: FetchContext[] = []

    const fetcher = vi.fn(async (ctx: FetchContext) => {
      seenContexts.push(ctx)
      if (ctx.accountKey === 'acct-a' && seenContexts.length === 1) {
        return pendingAccountA.promise
      }
      return makeOkResult({
        sourcePath: ctx.accountKey === 'acct-b' ? 'settings_usage_limits' : '/usage',
        usedPercent: ctx.accountKey === 'acct-b' ? 80 : 10,
        remainingPercent: ctx.accountKey === 'acct-b' ? 20 : 90
      })
    })

    const service = new GeminiWebUsageService({ fetcher, accountKey: 'acct-a', now: () => now })

    const inflightA = service.manualRefresh()
    service.setAccountKey('acct-b')

    // Stale acct-a fetch must be aborted and discarded.
    expect(seenContexts[0]?.signal.aborted).toBe(true)
    pendingAccountA.resolve(makeOkResult({ usedPercent: 77, remainingPercent: 23 }))
    const resA = await inflightA
    expect(resA.ok).toBe(false)
    expect(service.getSnapshot()).toBeNull()

    // Fetch on acct-b populates only acct-b and caches its preferredPath.
    await service.manualRefresh()
    expect(service.getSnapshot()?.accountKey).toBe('acct-b')
    expect(service.getSnapshot()?.usedPercent).toBe(80)

    // Switching back to acct-a does not leak acct-b data or preferredPath.
    service.setAccountKey('acct-a')
    expect(service.getSnapshot()).toBeNull()
    await service.manualRefresh()
    expect(seenContexts.at(-1)?.preferredPath).toBeNull()
  })

  it('remembers preferredPath per account and passes it on subsequent fetches', async () => {
    let now = 1_000_000
    const receivedPaths: (string | null)[] = []
    const fetcher = vi.fn(async (ctx: FetchContext) => {
      receivedPaths.push(ctx.preferredPath)
      return makeOkResult({ sourcePath: 'settings_usage_limits' })
    })

    const service = new GeminiWebUsageService({ fetcher, now: () => now })
    await service.manualRefresh()
    now += 35_000
    await service.manualRefresh()

    expect(receivedPaths).toEqual([null, 'settings_usage_limits'])
  })

  it('never fabricates percentages when remote omits numeric values (text_only and unavailable)', async () => {
    let now = 1_000_000
    let mode: 'text' | 'empty' = 'text'
    const fetcher = vi.fn(async (): Promise<GeminiWebUsageFetchResult> => {
      if (mode === 'text') {
        return {
          sourcePath: '/usage',
          summaryText: 'Standard usage active',
          usedPercent: null,
          remainingPercent: null,
          resetText: 'Resets daily'
        }
      }
      return {
        sourcePath: '/usage',
        usedPercent: null,
        remainingPercent: null
      }
    })

    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    await service.recordTurnCompleted()
    const textSnap = service.getSnapshot()
    expect(textSnap?.status).toBe('text_only')
    expect(textSnap?.usedPercent).toBeNull()
    expect(textSnap?.remainingPercent).toBeNull()

    mode = 'empty'
    now += 35_000
    await service.manualRefresh()
    const unavailableSnap = service.getSnapshot()
    expect(unavailableSnap?.status).toBe('unavailable')
    expect(unavailableSnap?.usedPercent).toBeNull()
    expect(unavailableSnap?.remainingPercent).toBeNull()
  })

  it('preserves usable snapshot as stale without resetting turnsSinceSync and enforces 180s auto cooldown on throw or null', async () => {
    let now = 1_000_000
    let mode: 'ok' | 'throw' | 'null' = 'ok'
    const fetcher = vi.fn(async (): Promise<GeminiWebUsageFetchResult | null> => {
      if (mode === 'throw') {
        throw new Error('network failed')
      }
      if (mode === 'null') {
        return null
      }
      return makeOkResult({ usedPercent: 40, remainingPercent: 60 })
    })

    const service = new GeminiWebUsageService({ fetcher, now: () => now })
    const updates: (GeminiWebUsageSnapshot | null)[] = []
    const unsubscribe = service.subscribe((snap) => {
      updates.push(snap)
    })

    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(service.getSnapshot()?.stale).toBe(false)

    // After cooldown, thrown error keeps usable snapshot, marks stale, preserves turnsSinceSync, and triggers 180s cooldown.
    now += 180_000
    mode = 'throw'
    await service.recordTurnCompleted({ highCost: true })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(service.getSnapshot()?.status).toBe('ok')
    expect(service.getSnapshot()?.usedPercent).toBe(40)
    expect(service.getSnapshot()?.stale).toBe(true)
    expect(service.getSnapshot()?.turnsSinceSync).toBe(1)
    expect(updates.at(-1)?.stale).toBe(true)

    // Within 180s cooldown after throw -> must not hammer fetcher.
    now += 60_000
    await service.recordTurnCompleted({ highCost: true })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(service.getSnapshot()?.turnsSinceSync).toBe(2)

    // After 180s cooldown -> pendingAutoSync retries on normal turn; null keeps usable snapshot as stale and cools down again.
    now += 120_000
    mode = 'null'
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(service.getSnapshot()?.status).toBe('ok')
    expect(service.getSnapshot()?.usedPercent).toBe(40)
    expect(service.getSnapshot()?.stale).toBe(true)
    expect(service.getSnapshot()?.turnsSinceSync).toBe(3)
    expect(updates.at(-1)?.stale).toBe(true)

    // Within 180s cooldown after null failure -> blocked.
    now += 60_000
    await service.recordTurnCompleted({ highCost: true })
    expect(fetcher).toHaveBeenCalledTimes(3)

    // Without any usable snapshot, returning null writes unavailable.
    service.setAccountKey('empty-acct')
    const emptyRes = await service.manualRefresh()
    expect(emptyRes.ok).toBe(false)
    if (!emptyRes.ok) {
      expect(emptyRes.reason).toBe('error')
    }
    expect(service.getSnapshot()?.status).toBe('unavailable')
    unsubscribe()
  })

  it('enforces 30s manualRefresh cooldown after reusing an in-flight auto or swr fetch', async () => {
    let now = 1_000_000
    let callCount = 0
    const swrDeferred = createDeferred<GeminiWebUsageFetchResult>()

    const fetcher = vi.fn(async () => {
      callCount += 1
      if (callCount === 1) {
        return makeOkResult({ usedPercent: 20, remainingPercent: 80 })
      }
      return swrDeferred.promise
    })

    const service = new GeminiWebUsageService({ fetcher, now: () => now })
    await service.manualRefresh()
    expect(fetcher).toHaveBeenCalledTimes(1)

    // Advance past 90s SWR fresh window and 30s manual cooldown; openPopover starts an in-flight swr fetch.
    now += 90_000
    service.openPopover()
    expect(fetcher).toHaveBeenCalledTimes(2)

    // manualRefresh reuses the in-flight swr fetch instead of starting a new one.
    const manualPromise = service.manualRefresh()
    expect(fetcher).toHaveBeenCalledTimes(2)

    swrDeferred.resolve(makeOkResult({ usedPercent: 55, remainingPercent: 45 }))
    const manualRes = await manualPromise
    expect(manualRes.ok).toBe(true)
    expect(manualRes.snapshot?.usedPercent).toBe(55)

    // Immediate retry within 30s must be blocked by manual cooldown.
    now += 10_000
    const blocked = await service.manualRefresh()
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) {
      expect(blocked.reason).toBe('cooldown')
      expect(blocked.cooldownRemainingMs).toBe(20_000)
    }
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('aborts in-flight fetch on recordRateLimitBanner so a late response cannot overwrite limited status', async () => {
    const now = 2_000_000
    const inflightDeferred = createDeferred<GeminiWebUsageFetchResult>()
    const captured: { signal: AbortSignal | null } = { signal: null }

    const fetcher = vi.fn(async (ctx: FetchContext) => {
      captured.signal = ctx.signal
      return inflightDeferred.promise
    })

    const service = new GeminiWebUsageService({ fetcher, now: () => now })
    const inflightPromise = service.manualRefresh()
    expect(captured.signal?.aborted).toBe(false)

    const limitedSnap = service.recordRateLimitBanner({
      text: 'You reached your limit until 6:00 PM',
      resetsAt: now + 600_000,
      resetText: '6:00 PM'
    })
    expect(captured.signal?.aborted).toBe(true)
    expect(limitedSnap.status).toBe('limited')

    // Late resolution from the aborted fetch must be discarded.
    inflightDeferred.resolve(makeOkResult({ usedPercent: 10, remainingPercent: 90 }))
    const res = await inflightPromise
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.reason).toBe('aborted')
    }
    expect(service.getSnapshot()?.status).toBe('limited')
    expect(service.getSnapshot()?.sourcePath).toBe('rate_limit_banner')
    expect(service.getSnapshot()?.rateLimitBannerText).toBe('You reached your limit until 6:00 PM')
  })

  it('enforces 30s manualRefresh cooldown after fetch returns null or rejects', async () => {
    let now = 1_000_000
    let mode: 'null' | 'reject' | 'ok' = 'null'
    const fetcher = vi.fn(async (): Promise<GeminiWebUsageFetchResult | null> => {
      if (mode === 'null') {
        return null
      }
      if (mode === 'reject') {
        throw new Error('manual fetch failed')
      }
      return makeOkResult({ usedPercent: 30, remainingPercent: 70 })
    })

    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    // Returning null fails with 'error' and starts 30s manual cooldown.
    const nullRes = await service.manualRefresh()
    expect(nullRes.ok).toBe(false)
    if (!nullRes.ok) {
      expect(nullRes.reason).toBe('error')
    }
    expect(fetcher).toHaveBeenCalledTimes(1)

    now += 1_000
    const blockedAfterNull = await service.manualRefresh()
    expect(blockedAfterNull.ok).toBe(false)
    if (!blockedAfterNull.ok) {
      expect(blockedAfterNull.reason).toBe('cooldown')
      expect(blockedAfterNull.cooldownRemainingMs).toBe(29_000)
    }
    expect(fetcher).toHaveBeenCalledTimes(1)

    // After 30s cooldown, rejected promise also fails with 'error' and starts 30s manual cooldown.
    now += 29_000
    mode = 'reject'
    const rejectRes = await service.manualRefresh()
    expect(rejectRes.ok).toBe(false)
    if (!rejectRes.ok) {
      expect(rejectRes.reason).toBe('error')
    }
    expect(fetcher).toHaveBeenCalledTimes(2)

    now += 1_000
    const blockedAfterReject = await service.manualRefresh()
    expect(blockedAfterReject.ok).toBe(false)
    if (!blockedAfterReject.ok) {
      expect(blockedAfterReject.reason).toBe('cooldown')
      expect(blockedAfterReject.cooldownRemainingMs).toBe(29_000)
    }
    expect(fetcher).toHaveBeenCalledTimes(2)

    // Once cooldown expires, manualRefresh succeeds again.
    now += 29_000
    mode = 'ok'
    const okRes = await service.manualRefresh()
    expect(okRes.ok).toBe(true)
    expect(okRes.snapshot?.usedPercent).toBe(30)
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('handles synchronous fetcher throw without rejecting, marks usable snapshot stale, and enforces 180s auto cooldown', async () => {
    let now = 1_000_000
    let shouldThrowSync = false
    const fetcher = vi.fn((): Promise<GeminiWebUsageFetchResult | null> => {
      if (shouldThrowSync) {
        throw new Error('sync fetcher failure')
      }
      return Promise.resolve(makeOkResult({ usedPercent: 25, remainingPercent: 75 }))
    })

    const service = new GeminiWebUsageService({ fetcher, now: () => now })
    const updates: (GeminiWebUsageSnapshot | null)[] = []
    const unsubscribe = service.subscribe((snap) => {
      updates.push(snap)
    })

    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(service.getSnapshot()?.stale).toBe(false)

    // Advance 5 minutes so auto sync triggers; synchronous throw must not reject.
    now += 300_000
    shouldThrowSync = true
    const snapAfterSyncThrow = await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(snapAfterSyncThrow?.status).toBe('ok')
    expect(snapAfterSyncThrow?.usedPercent).toBe(25)
    expect(snapAfterSyncThrow?.stale).toBe(true)
    expect(snapAfterSyncThrow?.turnsSinceSync).toBe(1)
    expect(updates.at(-1)?.stale).toBe(true)

    // Within 180s cooldown after sync throw -> must not call fetcher again.
    now += 60_000
    await service.recordTurnCompleted({ highCost: true })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(service.getSnapshot()?.turnsSinceSync).toBe(2)

    // After 180s cooldown -> pendingAutoSync retries and clears stale on success.
    now += 120_000
    shouldThrowSync = false
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(service.getSnapshot()?.stale).toBe(false)
    expect(service.getSnapshot()?.turnsSinceSync).toBe(0)
    unsubscribe()
  })

  it('refcounts overlapping sends so a rejected concurrent send B never clears active send A protection', async () => {
    let now = 1_000_000
    const fetcher = vi.fn(async () => makeOkResult({ usedPercent: 18, remainingPercent: 82 }))
    const service = new GeminiWebUsageService({ fetcher, now: () => now })

    // Prime snapshot so SWR would trigger when stale.
    await service.recordTurnCompleted()
    expect(fetcher).toHaveBeenCalledTimes(1)
    now += 6 * 60_000

    // Send A starts, then concurrent send B starts and immediately fails/ends.
    service.notifySendStarted()
    service.notifySendStarted()
    service.notifySendEnded()

    // Send A is still active: both SWR and manualRefresh must remain blocked.
    service.openPopover()
    await new Promise((r) => setTimeout(r, 10))
    expect(fetcher).toHaveBeenCalledTimes(1)
    const blockedManual = await service.manualRefresh()
    expect(blockedManual).toMatchObject({ ok: false, reason: 'send_in_flight' })
    expect(fetcher).toHaveBeenCalledTimes(1)

    // Once send A finishes, manualRefresh is allowed again.
    service.notifySendEnded()
    const okManual = await service.manualRefresh()
    expect(okManual.ok).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
