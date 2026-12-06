import { ipcRenderer } from 'electron'
import type {
  SkillDeletePlan,
  SkillDeleteRequest,
  SkillDeleteResult
} from '../../../shared/skills/deletion/skill-delete-contract'
import type {
  SkillDiscoveryResult,
  SkillDiscoveryTarget
} from '../../../shared/skills/discovery/skills'
import type {
  SkillCloudOwnedShare,
  SkillCloudOperation,
  SkillCloudPackageDetails
} from '../../../shared/skills/sharing/skill-cloud-contract'
import type {
  SkillBundleInstallPreviewInput,
  SkillBundleInstallPreviewOperation,
  SkillBundlePackageVersionInstallInput,
  SkillBundleShareInstallInput,
  SkillBundleShareInstallOperation,
  SkillInstallPreviewInput,
  SkillInstallPreviewOperation,
  ManagedSkillInstallListOperation,
  SkillPackageVersionInstallInput,
  SkillRemoveInput,
  SkillRemoveOperation,
  SkillShareInstallInput,
  SkillShareInstallOperation,
  SkillInstallCancelInput,
  SkillInstallProgress,
  SkillSharePreview,
  SkillShareProgress,
  SkillSharePublishInput,
  SkillSharePublishOperation,
  SkillShareResolvedOperation
} from '../../../shared/skills/sharing/skill-sharing-contract'
import type {
  BundledSkillAutoUpdateRequest,
  LocalBundledSkillExecuteRequest,
  BundledSkillInstallResult,
  BundledSkillPlan,
  LocalBundledSkillPlanRequest
} from '../../../shared/skills/bundled/bundled-skill-plan'
import type { PreloadApi } from '../../api-types'

export const skillsApi = {
  discover: (target?: SkillDiscoveryTarget): Promise<SkillDiscoveryResult> =>
    ipcRenderer.invoke('skills:discover', target),
  bundledPlan: (request?: LocalBundledSkillPlanRequest): Promise<BundledSkillPlan> =>
    ipcRenderer.invoke('skills:bundledPlan', request ?? {}),
  bundledExecute: (request: LocalBundledSkillExecuteRequest): Promise<BundledSkillInstallResult> =>
    ipcRenderer.invoke('skills:bundledExecute', request),
  bundledAutoUpdate: (request: BundledSkillAutoUpdateRequest): Promise<BundledSkillInstallResult> =>
    ipcRenderer.invoke('skills:bundledAutoUpdate', request),
  prepareShare: (input: {
    skillIds: string[]
    skillDirectories?: string[]
    bundleName: string
    target?: SkillDiscoveryTarget
    packageId?: string
  }): Promise<SkillSharePreview> => ipcRenderer.invoke('skills:prepareShare', input),
  publishShare: (input: SkillSharePublishInput): Promise<SkillSharePublishOperation> =>
    ipcRenderer.invoke('skills:publishShare', input),
  cancelShare: (preparationId: string): Promise<void> =>
    ipcRenderer.invoke('skills:cancelShare', preparationId),
  releaseShare: (preparationId: string): Promise<void> =>
    ipcRenderer.invoke('skills:releaseShare', preparationId),
  resolveShare: (shareId: string): Promise<SkillShareResolvedOperation> =>
    ipcRenderer.invoke('skills:resolveShare', shareId),
  installShare: (input: SkillShareInstallInput): Promise<SkillShareInstallOperation> =>
    ipcRenderer.invoke('skills:installShare', input),
  installBundleShare: (
    input: SkillBundleShareInstallInput
  ): Promise<SkillBundleShareInstallOperation> =>
    ipcRenderer.invoke('skills:installBundleShare', input),
  installBundlePackageVersion: (
    input: SkillBundlePackageVersionInstallInput
  ): Promise<SkillBundleShareInstallOperation> =>
    ipcRenderer.invoke('skills:installBundlePackageVersion', input),
  installPackageVersion: (
    input: SkillPackageVersionInstallInput
  ): Promise<SkillShareInstallOperation> =>
    ipcRenderer.invoke('skills:installPackageVersion', input),
  cancelInstall: (input: SkillInstallCancelInput): Promise<{ cancelled: boolean }> =>
    ipcRenderer.invoke('skills:cancelInstall', input),
  previewInstall: (input: SkillInstallPreviewInput): Promise<SkillInstallPreviewOperation> =>
    ipcRenderer.invoke('skills:previewInstall', input),
  previewBundleInstall: (
    input: SkillBundleInstallPreviewInput
  ): Promise<SkillBundleInstallPreviewOperation> =>
    ipcRenderer.invoke('skills:previewBundleInstall', input),
  removeInstall: (input: SkillRemoveInput): Promise<SkillRemoveOperation> =>
    ipcRenderer.invoke('skills:removeInstall', input),
  deleteSupported: (): Promise<boolean> => Promise.resolve(true),
  previewDelete: (request: SkillDeleteRequest): Promise<SkillDeletePlan> =>
    ipcRenderer.invoke('skills:previewDelete', request),
  delete: (request: SkillDeleteRequest): Promise<SkillDeleteResult> =>
    ipcRenderer.invoke('skills:delete', request),
  listManagedInstalls: (environmentId?: string): Promise<ManagedSkillInstallListOperation> =>
    ipcRenderer.invoke('skills:listManagedInstalls', environmentId),
  getPackage: (packageId: string): Promise<SkillCloudOperation<SkillCloudPackageDetails>> =>
    ipcRenderer.invoke('skills:getPackage', packageId),
  listOwnedShares: (): Promise<SkillCloudOperation<SkillCloudOwnedShare[]>> =>
    ipcRenderer.invoke('skills:listOwnedShares'),
  revokeShare: (shareId: string): Promise<SkillCloudOperation<void>> =>
    ipcRenderer.invoke('skills:revokeShare', shareId),
  deletePackage: (packageId: string): Promise<SkillCloudOperation<void>> =>
    ipcRenderer.invoke('skills:deletePackage', packageId),
  listWslDistros: (environmentId?: string): Promise<string[]> =>
    ipcRenderer.invoke('skills:listWslDistros', environmentId),
  marketplaceListInstalled: (): Promise<string[]> =>
    ipcRenderer.invoke('skills:marketplace:listInstalled'),
  marketplaceInstall: (args: { skillId: string; rawSkillUrl: string }) =>
    ipcRenderer.invoke('skills:marketplace:install', args),
  marketplaceUninstall: (skillId: string, options?: { projectDir?: string | null }) =>
    ipcRenderer.invoke('skills:marketplace:uninstall', skillId, options),
  marketplacePreview: (args: { skillId: string; rawSkillUrl: string }) =>
    ipcRenderer.invoke('skills:marketplace:preview', args),
  marketplaceScanGithubRepo: (repoInput: string) =>
    ipcRenderer.invoke('skills:marketplace:scanGithubRepo', repoInput),
  marketplacePreviewDesignMd: (slug: string) =>
    ipcRenderer.invoke('skills:marketplace:previewDesignMd', slug),
  marketplaceApplyDesignMd: (args: { slug: string; projectDir: string }) =>
    ipcRenderer.invoke('skills:marketplace:applyDesignMd', args),
  marketplaceWriteLocal: (args: {
    skillId: string
    content: string
    targetAgentIds?: string[]
    projectDir?: string | null
    previousProjectDir?: string | null
    cleanOtherRoots?: boolean
  }) => ipcRenderer.invoke('skills:marketplace:writeLocal', args),
  teamGroupInitMemory: (args: {
    groupId: string
    groupName: string
    projectDir?: string | null
    isolateWithinProject?: boolean
  }) => ipcRenderer.invoke('skills:teamGroup:initMemory', args),
  teamGroupReadMemory: (args: {
    groupId: string
    projectDir?: string | null
    isolateWithinProject?: boolean
    skillId?: string
  }) => ipcRenderer.invoke('skills:teamGroup:readMemory', args),
  teamGroupSaveMemory: (args: {
    groupId: string
    projectDir?: string | null
    isolateWithinProject?: boolean
    baseline?: string
    stateLog?: string
  }) => ipcRenderer.invoke('skills:teamGroup:saveMemory', args),
  teamGroupPickProjectDir: (): Promise<string | null> =>
    ipcRenderer.invoke('skills:teamGroup:pickProjectDir'),
  teamGroupOpenMemoryDir: (args: {
    groupId: string
    projectDir?: string | null
    isolateWithinProject?: boolean
  }) => ipcRenderer.invoke('skills:teamGroup:openMemoryDir', args),
  runHealthCheck: (options?: { projectDir?: string | null }) =>
    ipcRenderer.invoke('skills:healthCenter:run', options ?? {}),
  onInstallProgress: (callback: (progress: SkillInstallProgress) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: SkillInstallProgress): void =>
      callback(progress)
    ipcRenderer.on('skills:installProgress', listener)
    return () => ipcRenderer.removeListener('skills:installProgress', listener)
  },
  onShareProgress: (callback: (progress: SkillShareProgress) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: SkillShareProgress): void =>
      callback(progress)
    ipcRenderer.on('skills:shareProgress', listener)
    return () => ipcRenderer.removeListener('skills:shareProgress', listener)
  }
} satisfies PreloadApi['skills']
