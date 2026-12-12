import type { Store } from '../../persistence/loading-store/store'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import {
  SkillDiscoveryTargetSchema,
  type SkillDiscoveryResult,
  type SkillDiscoveryTarget
} from '../../../shared/skills/discovery/skills'
import {
  BundledSkillAutoUpdateRequestSchema,
  LocalBundledSkillExecuteRequestSchema,
  LocalBundledSkillPlanRequestSchema,
  type BundledSkillInstallResult,
  type BundledSkillPlan
} from '../../../shared/skills/bundled/bundled-skill-plan'
import {
  discoverSkillsOnTarget,
  resolveSkillDiscoveryTarget
} from '../../skills/discovery/skill-discovery-target'
import { unavailableWhileWslDistroStopped } from '../../skills/discovery/skill-discovery-stopped-wsl-roots'
import { runAsWslUserAct, wslDistroForPath } from '../../wsl/filesystem/wsl-unc-access-gate'
import { registerSkillCloudIpcHandlers } from './skill-cloud-ipc-handlers'
import { handleMainWindowSkillIpc } from './skill-ipc-main-window'

export function registerSkillsHandlers(store: Store, runtime?: OrcaRuntimeService): void {
  const discoverResolved = async (
    resolvedTarget: Awaited<ReturnType<typeof resolveSkillDiscoveryTarget>>,
    refresh: boolean,
    readStoppedWslRootsFor?: 'all' | readonly string[]
  ): Promise<SkillDiscoveryResult> =>
    discoverSkillsOnTarget(resolvedTarget, store.getRepos(), {
      providerRootOverrides: await runtime?.resolveSkillDiscoveryProviderRoots(resolvedTarget),
      refresh,
      ...(readStoppedWslRootsFor ? { readStoppedWslRootsFor } : {})
    })
  // Passive UI mounts discovery, so it must not start a stopped WSL distro.
  const discover = async (target?: SkillDiscoveryTarget): Promise<SkillDiscoveryResult> => {
    const parsedTarget = target ? SkillDiscoveryTargetSchema.parse(target) : undefined
    return unavailableWhileWslDistroStopped(
      async () =>
        discoverResolved(
          await resolveSkillDiscoveryTarget(parsedTarget, { refuseStoppedWslDistro: true }),
          parsedTarget?.refresh === true
        ),
      parsedTarget?.sourceKinds
    )
  }
  // Share is a click on named skills: it may start their distro, as any user act may.
  const discoverForUserAct = async (
    target?: SkillDiscoveryTarget,
    skillDirectories?: readonly string[]
  ): Promise<SkillDiscoveryResult> => {
    const parsedTarget = target ? SkillDiscoveryTargetSchema.parse(target) : undefined
    const resolvedTarget = await resolveSkillDiscoveryTarget(parsedTarget)
    const distro =
      resolvedTarget.kind === 'wsl'
        ? resolvedTarget.distro
        : resolvedTarget.cwd
          ? wslDistroForPath(resolvedTarget.cwd)
          : null
    return runAsWslUserAct(distro, () =>
      // Only the chosen skills' roots may start a stopped distro; without folders, any may.
      discoverResolved(resolvedTarget, parsedTarget?.refresh === true, skillDirectories ?? 'all')
    )
  }

  handleMainWindowSkillIpc(
    'skills:discover',
    async (_event, target?: SkillDiscoveryTarget): Promise<SkillDiscoveryResult> => discover(target)
  )

  handleMainWindowSkillIpc('skills:marketplace:listInstalled', async (): Promise<string[]> => {
    const { listInstalledMarketplaceSkillIds } =
      await import('../../skills/marketplace/skill-marketplace-installer')
    return listInstalledMarketplaceSkillIds()
  })
  handleMainWindowSkillIpc(
    'skills:marketplace:install',
    async (_event, args: { skillId: string; rawSkillUrl: string }) => {
      const { installMarketplaceSkill } =
        await import('../../skills/marketplace/skill-marketplace-installer')
      return installMarketplaceSkill({
        skillId: typeof args?.skillId === 'string' ? args.skillId : '',
        rawSkillUrl: typeof args?.rawSkillUrl === 'string' ? args.rawSkillUrl : ''
      })
    }
  )
  handleMainWindowSkillIpc(
    'skills:marketplace:uninstall',
    async (_event, skillId: string, options?: { projectDir?: string | null }) => {
      const { uninstallMarketplaceSkill } =
        await import('../../skills/marketplace/skill-marketplace-installer')
      return uninstallMarketplaceSkill(typeof skillId === 'string' ? skillId : '', undefined, {
        allKnownProviders: true,
        projectDir: typeof options?.projectDir === 'string' ? options.projectDir : null
      })
    }
  )
  handleMainWindowSkillIpc(
    'skills:marketplace:preview',
    async (_event, args: { skillId: string; rawSkillUrl: string }) => {
      const { previewMarketplaceSkill } =
        await import('../../skills/marketplace/skill-marketplace-installer')
      return previewMarketplaceSkill({
        skillId: typeof args?.skillId === 'string' ? args.skillId : '',
        rawSkillUrl: typeof args?.rawSkillUrl === 'string' ? args.rawSkillUrl : ''
      })
    }
  )
  handleMainWindowSkillIpc(
    'skills:marketplace:scanGithubRepo',
    async (_event, repoInput: string) => {
      const { scanGithubSkillRepo } = await import('../../skills/marketplace/github-skill-repo')
      return scanGithubSkillRepo(typeof repoInput === 'string' ? repoInput : '')
    }
  )
  handleMainWindowSkillIpc('skills:marketplace:previewDesignMd', async (_event, slug: string) => {
    const { previewAwesomeDesignMd } = await import('../../skills/marketplace/design-md-catalog')
    return previewAwesomeDesignMd(typeof slug === 'string' ? slug : '')
  })
  handleMainWindowSkillIpc(
    'skills:marketplace:applyDesignMd',
    async (_event, args: { slug: string; projectDir: string }) => {
      const { applyAwesomeDesignMd } = await import('../../skills/marketplace/design-md-catalog')
      return applyAwesomeDesignMd({
        slug: typeof args?.slug === 'string' ? args.slug : '',
        projectDir: typeof args?.projectDir === 'string' ? args.projectDir : ''
      })
    }
  )
  handleMainWindowSkillIpc(
    'skills:marketplace:writeLocal',
    async (
      _event,
      args: {
        skillId: string
        content: string
        targetAgentIds?: string[]
        projectDir?: string | null
        previousProjectDir?: string | null
        cleanOtherRoots?: boolean
      }
    ) => {
      const { writeLocalMarketplaceSkill } =
        await import('../../skills/marketplace/skill-marketplace-installer')
      return writeLocalMarketplaceSkill({
        skillId: typeof args?.skillId === 'string' ? args.skillId : '',
        content: typeof args?.content === 'string' ? args.content : '',
        targetAgentIds: Array.isArray(args?.targetAgentIds)
          ? args.targetAgentIds.filter((item): item is string => typeof item === 'string')
          : undefined,
        projectDir: typeof args?.projectDir === 'string' ? args.projectDir : null,
        previousProjectDir:
          typeof args?.previousProjectDir === 'string' ? args.previousProjectDir : null,
        cleanOtherRoots: args?.cleanOtherRoots === true
      })
    }
  )
  handleMainWindowSkillIpc(
    'skills:teamGroup:initMemory',
    async (
      _event,
      args: {
        groupId: string
        groupName: string
        projectDir?: string | null
        isolateWithinProject?: boolean
      }
    ) => {
      const { initTeamGroupMemory } = await import('../../team-groups/team-group-memory-store')
      return initTeamGroupMemory({
        groupId: typeof args?.groupId === 'string' ? args.groupId : '',
        groupName: typeof args?.groupName === 'string' ? args.groupName : '协同群',
        projectDir: typeof args?.projectDir === 'string' ? args.projectDir : null,
        isolateWithinProject: args?.isolateWithinProject === true
      })
    }
  )
  handleMainWindowSkillIpc(
    'skills:teamGroup:readMemory',
    async (
      _event,
      args: {
        groupId: string
        projectDir?: string | null
        isolateWithinProject?: boolean
        skillId?: string
      }
    ) => {
      const { readTeamGroupMemory } = await import('../../team-groups/team-group-memory-store')
      return readTeamGroupMemory({
        groupId: typeof args?.groupId === 'string' ? args.groupId : '',
        projectDir: typeof args?.projectDir === 'string' ? args.projectDir : null,
        isolateWithinProject: args?.isolateWithinProject === true,
        skillId: typeof args?.skillId === 'string' ? args.skillId : undefined
      })
    }
  )
  handleMainWindowSkillIpc(
    'skills:teamGroup:saveMemory',
    async (
      _event,
      args: {
        groupId: string
        projectDir?: string | null
        isolateWithinProject?: boolean
        baseline?: string
        stateLog?: string
      }
    ) => {
      const { saveTeamGroupMemory } = await import('../../team-groups/team-group-memory-store')
      return saveTeamGroupMemory({
        groupId: typeof args?.groupId === 'string' ? args.groupId : '',
        projectDir: typeof args?.projectDir === 'string' ? args.projectDir : null,
        isolateWithinProject: args?.isolateWithinProject === true,
        baseline: typeof args?.baseline === 'string' ? args.baseline : undefined,
        stateLog: typeof args?.stateLog === 'string' ? args.stateLog : undefined
      })
    }
  )
  handleMainWindowSkillIpc('skills:teamGroup:pickProjectDir', async () => {
    const { dialog } = await import('electron')
    const picked = await dialog.showOpenDialog({
      title: '选择群组绑定的项目目录',
      properties: ['openDirectory']
    })
    return picked.canceled ? null : (picked.filePaths[0] ?? null)
  })
  handleMainWindowSkillIpc(
    'skills:teamGroup:openMemoryDir',
    async (
      _event,
      args: { groupId: string; projectDir?: string | null; isolateWithinProject?: boolean }
    ) => {
      const { resolveTeamGroupMemoryPaths } =
        await import('../../team-groups/team-group-memory-store')
      const resolved = await resolveTeamGroupMemoryPaths({
        groupId: typeof args?.groupId === 'string' ? args.groupId : '',
        projectDir: typeof args?.projectDir === 'string' ? args.projectDir : null,
        isolateWithinProject: args?.isolateWithinProject === true
      })
      if (!resolved.ok) {
        return resolved
      }
      const { shell } = await import('electron')
      const err = await shell.openPath(resolved.paths.memoryDir)
      return err ? { ok: false as const, error: err } : { ok: true as const }
    }
  )
  handleMainWindowSkillIpc(
    'skills:healthCenter:run',
    async (_event, args?: { projectDir?: string | null }) => {
      const { runCocoHealthCheck } = await import('../../environment-doctor/coco-health-center')
      return runCocoHealthCheck({
        projectDir: typeof args?.projectDir === 'string' ? args.projectDir : null
      })
    }
  )

  if (!runtime) {
    return
  }
  registerSkillCloudIpcHandlers(runtime, discoverForUserAct)

  // Local host only; paired hosts plan Orca's skills over RPC.
  handleMainWindowSkillIpc(
    'skills:bundledPlan',
    async (_event, value: unknown): Promise<BundledSkillPlan> =>
      runtime.planLocalBundledSkills(LocalBundledSkillPlanRequestSchema.parse(value ?? {}))
  )
  handleMainWindowSkillIpc(
    'skills:bundledExecute',
    async (_event, value: unknown): Promise<BundledSkillInstallResult> =>
      runtime.executeLocalBundledSkills(LocalBundledSkillExecuteRequestSchema.parse(value))
  )
  handleMainWindowSkillIpc(
    'skills:bundledAutoUpdate',
    async (_event, value: unknown): Promise<BundledSkillInstallResult> =>
      runtime.autoUpdateLocalBundledSkills(BundledSkillAutoUpdateRequestSchema.parse(value))
  )
}
