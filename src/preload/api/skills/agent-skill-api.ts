import type {
  CocoHealthCheckOptions,
  CocoHealthReport
} from '../../../shared/health-center/coco-health-types'
import type {
  SkillDiscoveryResult,
  SkillDiscoveryTarget
} from '../../../shared/skills/discovery/skills'
import type {
  SkillCloudOperation,
  SkillCloudOwnedShare,
  SkillCloudPackageDetails
} from '../../../shared/skills/sharing/skill-cloud-contract'
import type {
  ManagedSkillInstallListOperation,
  SkillBundleInstallPreviewInput,
  SkillBundleInstallPreviewOperation,
  SkillBundlePackageVersionInstallInput,
  SkillBundleShareInstallInput,
  SkillBundleShareInstallOperation,
  SkillInstallCancelInput,
  SkillInstallPreviewInput,
  SkillInstallPreviewOperation,
  SkillInstallProgress,
  SkillPackageVersionInstallInput,
  SkillRemoveInput,
  SkillRemoveOperation,
  SkillShareInstallInput,
  SkillShareInstallOperation,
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

import type {
  SkillDeletePlan,
  SkillDeleteRequest,
  SkillDeleteResult
} from '../../../shared/skills/deletion/skill-delete-contract'

export type SkillsApi = {
  discover: (target?: SkillDiscoveryTarget) => Promise<SkillDiscoveryResult>
  /** This machine's plan for Orca's installed skills; paired hosts plan over RPC. */
  bundledPlan: (request?: LocalBundledSkillPlanRequest) => Promise<BundledSkillPlan>
  bundledExecute: (request: LocalBundledSkillExecuteRequest) => Promise<BundledSkillInstallResult>
  bundledAutoUpdate: (request: BundledSkillAutoUpdateRequest) => Promise<BundledSkillInstallResult>
  prepareShare: (input: {
    skillIds: string[]
    skillDirectories?: string[]
    bundleName: string
    target?: SkillDiscoveryTarget
    packageId?: string
  }) => Promise<SkillSharePreview>
  publishShare: (input: SkillSharePublishInput) => Promise<SkillSharePublishOperation>
  cancelShare: (preparationId: string) => Promise<void>
  releaseShare: (preparationId: string) => Promise<void>
  resolveShare: (shareId: string) => Promise<SkillShareResolvedOperation>
  installShare: (input: SkillShareInstallInput) => Promise<SkillShareInstallOperation>
  installBundleShare: (
    input: SkillBundleShareInstallInput
  ) => Promise<SkillBundleShareInstallOperation>
  installBundlePackageVersion: (
    input: SkillBundlePackageVersionInstallInput
  ) => Promise<SkillBundleShareInstallOperation>
  installPackageVersion: (
    input: SkillPackageVersionInstallInput
  ) => Promise<SkillShareInstallOperation>
  cancelInstall: (input: SkillInstallCancelInput) => Promise<{ cancelled: boolean }>
  previewInstall: (input: SkillInstallPreviewInput) => Promise<SkillInstallPreviewOperation>
  previewBundleInstall: (
    input: SkillBundleInstallPreviewInput
  ) => Promise<SkillBundleInstallPreviewOperation>
  removeInstall: (input: SkillRemoveInput) => Promise<SkillRemoveOperation>
  /** Always true on desktop; web clients may use a server predating skill deletion. */
  deleteSupported: () => Promise<boolean>
  previewDelete: (request: SkillDeleteRequest) => Promise<SkillDeletePlan>
  delete: (request: SkillDeleteRequest) => Promise<SkillDeleteResult>
  listManagedInstalls: (environmentId?: string) => Promise<ManagedSkillInstallListOperation>
  getPackage: (packageId: string) => Promise<SkillCloudOperation<SkillCloudPackageDetails>>
  listOwnedShares: () => Promise<SkillCloudOperation<SkillCloudOwnedShare[]>>
  revokeShare: (shareId: string) => Promise<SkillCloudOperation<void>>
  deletePackage: (packageId: string) => Promise<SkillCloudOperation<void>>
  listWslDistros: (environmentId?: string) => Promise<string[]>
  marketplaceListInstalled: () => Promise<string[]>
  marketplaceInstall: (args: { skillId: string; rawSkillUrl: string }) => Promise<
    | {
        ok: true
        skillId: string
        installedPath: string
        installedPaths?: string[]
        installedFileCount?: number
        companionNote?: string
      }
    | { ok: false; error: string }
  >
  marketplaceUninstall: (
    skillId: string,
    options?: { projectDir?: string | null }
  ) => Promise<{ ok: true; skillId: string; installedPath: string } | { ok: false; error: string }>
  marketplacePreview: (args: {
    skillId: string
    rawSkillUrl: string
  }) => Promise<{ ok: true; content: string } | { ok: false; error: string }>
  marketplaceScanGithubRepo: (repoInput: string) => Promise<
    | {
        ok: true
        owner: string
        repo: string
        ref: string
        repoUrl: string
        skills: {
          skillId: string
          repoPath: string
          rawSkillUrl: string
          fileCount: number
          hasScripts: boolean
        }[]
      }
    | { ok: false; error: string }
  >
  marketplacePreviewDesignMd: (
    slug: string
  ) => Promise<
    { ok: true; slug: string; content: string; sourceUrl: string } | { ok: false; error: string }
  >
  marketplaceApplyDesignMd: (args: {
    slug: string
    projectDir: string
  }) => Promise<{ ok: true; slug: string; targetPath: string } | { ok: false; error: string }>
  marketplaceWriteLocal: (args: {
    skillId: string
    content: string
    targetAgentIds?: string[]
    projectDir?: string | null
    previousProjectDir?: string | null
    cleanOtherRoots?: boolean
  }) => Promise<
    | { ok: true; skillId: string; installedPath: string; installedPaths?: string[] }
    | { ok: false; error: string }
  >
  teamGroupInitMemory: (args: {
    groupId: string
    groupName: string
    projectDir?: string | null
    isolateWithinProject?: boolean
  }) => Promise<
    | {
        ok: true
        paths: { memoryDir: string; baselinePath: string; stateLogPath: string }
        createdFiles: string[]
        skippedFiles: string[]
        gitExcludeUpdated: boolean
      }
    | { ok: false; error: string }
  >
  teamGroupReadMemory: (args: {
    groupId: string
    projectDir?: string | null
    isolateWithinProject?: boolean
    skillId?: string
  }) => Promise<
    | {
        ok: true
        paths: { memoryDir: string; baselinePath: string; stateLogPath: string }
        initialized: boolean
        baseline: string
        stateLog: string
        skillSynced?: boolean
      }
    | { ok: false; error: string }
  >
  teamGroupSaveMemory: (args: {
    groupId: string
    projectDir?: string | null
    isolateWithinProject?: boolean
    baseline?: string
    stateLog?: string
  }) => Promise<
    | { ok: true; paths: { memoryDir: string; baselinePath: string; stateLogPath: string } }
    | { ok: false; error: string }
  >
  teamGroupPickProjectDir: () => Promise<string | null>
  teamGroupOpenMemoryDir: (args: {
    groupId: string
    projectDir?: string | null
    isolateWithinProject?: boolean
  }) => Promise<{ ok: true } | { ok: false; error: string }>
  runHealthCheck: (options?: CocoHealthCheckOptions) => Promise<CocoHealthReport>
  onInstallProgress: (callback: (progress: SkillInstallProgress) => void) => () => void
  onShareProgress: (callback: (progress: SkillShareProgress) => void) => () => void
}
