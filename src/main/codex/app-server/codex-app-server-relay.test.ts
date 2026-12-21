import { afterEach, describe, expect, it, vi } from 'vitest'
import * as appProviderRelays from '../../provider-relay/app-provider-relays'
import { ProviderRelayKeptState } from '../../daemon/provider-relay/provider-relay-kept-state'
import type { RelayedProviderChild } from '../../provider-relay/relayed-provider-child'
import {
  codexKeptLaunchOutgrown,
  codexLaunchToolsKey,
  codexRelayKeepFor,
  openRelayedCodexAppServer
} from './codex-app-server-relay'

function fakeReattachedChild(launchNote: string | undefined): RelayedProviderChild {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: codexKeptLaunchOutgrown reads only attachResult and replayAcked.
  return {
    attachResult: launchNote === undefined ? {} : { launchNote },
    replayAcked: () => true
  } as unknown as RelayedProviderChild
}

describe('codexRelayKeepFor launchNote round-trip', () => {
  it('survives keep-spec parsing (including pre-fix daemons) and avoids false outgrown retirement', async () => {
    const toolsKey = await codexLaunchToolsKey(undefined)
    expect(toolsKey).toBe('none')

    const spec = codexRelayKeepFor(toolsKey)
    expect(spec?.note).toBe('tools=none')
    // Adopted pre-fix daemons drop keep specs whose named arrays are all empty.
    expect(spec?.answers.length).toBeGreaterThan(0)

    const kept = new ProviderRelayKeptState()
    kept.configure(spec)
    kept.observeRequest('j:1', 1, 'initialize', '{"id":1,"method":"initialize","params":{}}')
    expect(kept.awaiting).toBe(false)

    const { launchNote } = kept.attachDetails(0)
    expect(launchNote).toBe('tools=none')

    const sameTools = codexKeptLaunchOutgrown(fakeReattachedChild(launchNote), toolsKey)
    expect(await sameTools(false, async () => false)).toBeUndefined()

    const changedTools = codexKeptLaunchOutgrown(fakeReattachedChild(launchNote), 'other-key')
    expect(await changedTools(false, async () => false)).toBe(true)
  })
})

describe('openRelayedCodexAppServer reattach probe vs appBoundGrants separation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not mark a normal reattach probe (only: reattach without appBoundGrants) as launchOutgrown', async () => {
    const toolsKey = await codexLaunchToolsKey(undefined)
    const child = fakeReattachedChild(`tools=${toolsKey}`)
    const launchSpy = vi
      .spyOn(appProviderRelays, 'launchRelayedProviderProcess')
      .mockResolvedValue({
        reattached: true,
        child,
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: offline test double
        managed: {} as never
      })

    const normalReattach = await openRelayedCodexAppServer(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: launch is forwarded to mocked launcher
      {} as never,
      {
        chatKey: 'chat-existing',
        only: 'reattach',
        toolsKey: async () => toolsKey
      },
      () => 0
    )

    expect(launchSpy).toHaveBeenCalledTimes(1)
    expect(normalReattach?.connectionRelay.launchOutgrown).toBeTypeOf('function')
    expect(
      await normalReattach?.connectionRelay.launchOutgrown?.(false, async () => false)
    ).toBeUndefined()

    const appBoundReattach = await openRelayedCodexAppServer(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: launch is forwarded to mocked launcher
      {} as never,
      {
        chatKey: 'chat-app-bound',
        only: 'reattach',
        appBoundGrants: true,
        toolsKey: async () => toolsKey
      },
      () => 0
    )

    expect(await appBoundReattach?.connectionRelay.launchOutgrown?.(false, async () => false)).toBe(
      true
    )
  })
})
