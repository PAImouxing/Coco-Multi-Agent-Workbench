import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import type {
  CocoPluginMarketItem,
  CocoSkillMarketItem
} from '../../../../shared/marketplace/coco-marketplace-catalog'
import type { BotToolInput } from '../../../../shared/bot-tools'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  addMcpServer,
  readMcpServerList,
  removeMcpServer,
  type McpServerView
} from '@/runtime/mcp-servers/mcp-servers-client'

const LOCAL_RUNTIME_CLIENT_TARGET: RuntimeClientTarget = { kind: 'local' }

function buildBotToolInput(
  item: CocoPluginMarketItem,
  values: Record<string, string>
): BotToolInput {
  if (item.install.kind === 'http') {
    const headers = (item.install.fields ?? [])
      .filter((field) => field.target === 'header')
      .map((field) => {
        const raw = (values[field.key] ?? '').trim()
        const prefix = field.headerPrefix ?? ''
        const value = prefix && raw && !raw.startsWith(prefix) ? `${prefix}${raw}` : raw
        return { key: field.key, value }
      })
      .filter((row) => row.value.length > 0)
    return { name: item.id, url: item.install.url, transport: 'http', headers }
  }
  const env = (item.install.fields ?? [])
    .filter((field) => field.target === 'env')
    .map((field) => ({ key: field.key, value: (values[field.key] ?? '').trim() }))
    .filter((row) => row.value.length > 0)
  return {
    name: item.id,
    command: item.install.command,
    args: item.install.args,
    env
  }
}

export function useMarketplaceState() {
  const [mcpServers, setMcpServers] = useState<McpServerView[]>([])
  const [installedSkillIds, setInstalledSkillIds] = useState<string[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [connectTarget, setConnectTarget] = useState<CocoPluginMarketItem | null>(null)
  const [previewState, setPreviewState] = useState<{
    item: CocoSkillMarketItem | null
    loading: boolean
    content: string | null
    error: string | null
  }>({ item: null, loading: false, content: null, error: null })

  const refresh = useCallback(async (): Promise<void> => {
    const [mcpResult, skillsResult] = await Promise.allSettled([
      readMcpServerList(LOCAL_RUNTIME_CLIENT_TARGET),
      window.api.skills.marketplaceListInstalled()
    ])
    if (mcpResult.status === 'fulfilled') {
      setMcpServers(mcpResult.value.servers)
    }
    if (skillsResult.status === 'fulfilled') {
      setInstalledSkillIds(skillsResult.value)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const mcpByName = useMemo(() => {
    const map = new Map<string, McpServerView>()
    for (const server of mcpServers) {
      map.set(server.name.toLowerCase(), server)
    }
    return map
  }, [mcpServers])

  const installedPluginIds = useMemo(
    () => new Set(mcpServers.map((server) => server.name.toLowerCase())),
    [mcpServers]
  )
  const installedSkillSet = useMemo(() => new Set(installedSkillIds), [installedSkillIds])

  const installPlugin = useCallback(
    async (item: CocoPluginMarketItem, values: Record<string, string>): Promise<void> => {
      setBusyId(item.id)
      try {
        await addMcpServer(LOCAL_RUNTIME_CLIENT_TARGET, {
          config: buildBotToolInput(item, values)
        })
        await refresh()
        setConnectTarget(null)
        toast.success(`已连接插件：${item.name}（已写入 Coco MCP 配置，新开对话生效）`)
      } catch (error) {
        toast.error(`连接 ${item.name} 失败：${String(error)}`)
      } finally {
        setBusyId(null)
      }
    },
    [refresh]
  )

  const handlePluginAction = useCallback(
    async (item: CocoPluginMarketItem): Promise<void> => {
      const existing = mcpByName.get(item.id.toLowerCase())
      if (existing) {
        setBusyId(item.id)
        try {
          await removeMcpServer(LOCAL_RUNTIME_CLIENT_TARGET, existing.id)
          await refresh()
          toast.success(`已断开插件：${item.name}（新开对话生效）`)
        } catch (error) {
          toast.error(`断开 ${item.name} 失败：${String(error)}`)
        } finally {
          setBusyId(null)
        }
        return
      }
      if ((item.install.fields ?? []).length > 0) {
        setConnectTarget(item)
        return
      }
      await installPlugin(item, {})
    },
    [installPlugin, mcpByName, refresh]
  )

  const handleSkillAction = useCallback(
    async (item: CocoSkillMarketItem): Promise<void> => {
      setBusyId(item.id)
      try {
        if (installedSkillSet.has(item.id)) {
          const result = await window.api.skills.marketplaceUninstall(item.id)
          if (result.ok) {
            await refresh()
            toast.success(`已卸载 Skill：${item.name}`)
          } else {
            toast.error(result.error)
          }
        } else {
          const result = item.inlineContent
            ? await window.api.skills.marketplaceWriteLocal({
                skillId: item.id,
                content: item.inlineContent
              })
            : await window.api.skills.marketplaceInstall({
                skillId: item.id,
                rawSkillUrl: item.rawSkillUrl ?? ''
              })
          if (result.ok) {
            await refresh()
            const syncCount = result.installedPaths?.length ?? 1
            const fileCount =
              'installedFileCount' in result && typeof result.installedFileCount === 'number'
                ? result.installedFileCount
                : 1
            const companionSuffix = fileCount > 1 ? `，整包 ${fileCount} 个文件` : ''
            const noteSuffix =
              'companionNote' in result && result.companionNote ? `；${result.companionNote}` : ''
            toast.success(
              syncCount > 1
                ? `已安装 Skill：${item.name}（已同步至 ${syncCount} 个代理目录${companionSuffix}${noteSuffix}）`
                : `已安装 Skill：${item.name}（~/.agents/skills/${item.id}${companionSuffix}${noteSuffix}）`
            )
          } else {
            toast.error(result.error)
          }
        }
      } finally {
        setBusyId(null)
      }
    },
    [installedSkillSet, refresh]
  )

  const openSkillPreview = useCallback(async (item: CocoSkillMarketItem): Promise<void> => {
    if (item.inlineContent) {
      setPreviewState({ item, loading: false, content: item.inlineContent, error: null })
      return
    }
    setPreviewState({ item, loading: true, content: null, error: null })
    const result = await window.api.skills.marketplacePreview({
      skillId: item.id,
      rawSkillUrl: item.rawSkillUrl ?? ''
    })
    setPreviewState({
      item,
      loading: false,
      content: result.ok ? result.content : null,
      error: result.ok ? null : result.error
    })
  }, [])

  return {
    busyId,
    connectTarget,
    setConnectTarget,
    previewState,
    closePreview: () => setPreviewState({ item: null, loading: false, content: null, error: null }),
    installedPluginIds,
    installedSkillSet,
    installPlugin,
    handlePluginAction,
    handleSkillAction,
    openSkillPreview,
    refresh
  }
}
