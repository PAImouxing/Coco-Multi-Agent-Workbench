import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import type {
  CocoHealthCategory,
  CocoHealthCheckItem,
  CocoHealthCheckOptions,
  CocoHealthFixAction,
  CocoHealthReport,
  CocoHealthStatus
} from '../../shared/health-center/coco-health-types'
import { COCO_MULTI_MODEL_TEAM_SKILL_ID } from '../../shared/orchestration/multi-model-team-preset'
import type {
  EnvironmentDoctorCheck,
  EnvironmentDoctorResult
} from '../../shared/workspace-setup/environment-doctor/environment-doctor-types'
import { runEnvironmentDoctor } from './environment-doctor'
import { createHostEnvironmentDoctorDeps } from './environment-doctor-host'
import { listInstalledMarketplaceSkillIds } from '../skills/marketplace/skill-marketplace-installer'

export type NetworkProbeResult = {
  ok: boolean
  latencyMs: number
  statusCode?: number
  error?: string
}

export type ProxyEnvSummary = {
  hasHttpProxy: boolean
  hasHttpsProxy: boolean
}

export type CocoHealthCheckDeps = {
  runDoctor: (worktreePath: string) => Promise<EnvironmentDoctorResult>
  detectLegacyGlobalTeamSkill: () => Promise<boolean>
  probeNetwork: () => Promise<NetworkProbeResult>
  getProxyEnvSummary: () => ProxyEnvSummary
  checkProjectDirExists: (dir: string) => Promise<boolean>
}

const NETWORK_TIMEOUT_MS = 5000

async function defaultProbeNetwork(): Promise<NetworkProbeResult> {
  const startedAt = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS)
  try {
    let fetchFn: typeof fetch = fetch
    try {
      const electron = await import('electron')
      if (electron.net && typeof electron.net.fetch === 'function') {
        fetchFn = electron.net.fetch.bind(electron.net) as typeof fetch
      }
    } catch {
      // Fallback to global fetch in pure Node / Vitest environments.
    }
    const res = await fetchFn('https://api.github.com/zen', {
      method: 'GET',
      signal: controller.signal,
      headers: { 'User-Agent': 'Coco-Health-Center' }
    })
    return {
      ok: res.ok,
      latencyMs: Date.now() - startedAt,
      statusCode: res.status,
      ...(res.ok ? {} : { error: `HTTP ${res.status}` })
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: message
    }
  } finally {
    clearTimeout(timer)
  }
}

export function createDefaultCocoHealthCheckDeps(): CocoHealthCheckDeps {
  return {
    runDoctor: async (worktreePath) => {
      const hostDeps = createHostEnvironmentDoctorDeps()
      return runEnvironmentDoctor({ worktreePath, runSetup: false }, hostDeps)
    },
    detectLegacyGlobalTeamSkill: async () => {
      try {
        return (await listInstalledMarketplaceSkillIds()).includes(COCO_MULTI_MODEL_TEAM_SKILL_ID)
      } catch {
        return false
      }
    },
    probeNetwork: defaultProbeNetwork,
    getProxyEnvSummary: () => ({
      hasHttpProxy: Boolean(process.env.HTTP_PROXY || process.env.http_proxy),
      hasHttpsProxy: Boolean(process.env.HTTPS_PROXY || process.env.https_proxy)
    }),
    checkProjectDirExists: async (dir) => {
      try {
        const s = await stat(dir)
        return s.isDirectory()
      } catch {
        return false
      }
    }
  }
}

function mapDoctorCategory(category: EnvironmentDoctorCheck['category']): CocoHealthCategory {
  if (category === 'agents') {
    return 'agents'
  }
  return 'environment'
}

function inferFixActionFromDoctorCheck(
  check: EnvironmentDoctorCheck
): CocoHealthFixAction | undefined {
  if (check.status === 'pass') {
    return undefined
  }
  const remediation = check.remediation ?? ''
  if (remediation.includes('claude auth login')) {
    return { kind: 'copy-command', label: '复制登录命令', command: 'claude auth login' }
  }
  if (remediation.includes('codex login')) {
    return { kind: 'copy-command', label: '复制登录命令', command: 'codex login --device-auth' }
  }
  return undefined
}

function mapDoctorCheckToItem(check: EnvironmentDoctorCheck): CocoHealthCheckItem {
  return {
    id: check.id,
    category: mapDoctorCategory(check.category),
    status: check.status,
    title: check.id,
    summary: check.message,
    ...(check.remediation ? { remediation: check.remediation } : {}),
    ...(inferFixActionFromDoctorCheck(check)
      ? { fixAction: inferFixActionFromDoctorCheck(check) }
      : {})
  }
}

export async function runCocoHealthCheck(
  options: CocoHealthCheckOptions = {},
  deps: CocoHealthCheckDeps = createDefaultCocoHealthCheckDeps()
): Promise<CocoHealthReport> {
  const projectDir = options.projectDir?.trim() || null
  const doctorPath = projectDir ?? homedir()

  const [doctorResult, hasLegacySkill, netProbe, projectDirExists] = await Promise.all([
    deps.runDoctor(doctorPath).catch((err): EnvironmentDoctorResult => ({
      worktreePath: doctorPath,
      ok: false,
      checks: [
        {
          category: 'workspace',
          id: 'environment.doctor-error',
          status: 'fail',
          message: `环境探测异常：${err instanceof Error ? err.message : String(err)}`
        }
      ]
    })),
    deps.detectLegacyGlobalTeamSkill().catch(() => false),
    deps.probeNetwork(),
    projectDir ? deps.checkProjectDirExists(projectDir).catch(() => false) : Promise.resolve(true)
  ])

  const items: CocoHealthCheckItem[] = doctorResult.checks.map(mapDoctorCheckToItem)

  const proxy = deps.getProxyEnvSummary()
  const proxyHint =
    proxy.hasHttpProxy || proxy.hasHttpsProxy
      ? '已检测到系统代理环境变量，请确认代理端口正在监听并允许访问 api.github.com。'
      : '未检测到 HTTP_PROXY / HTTPS_PROXY 代理变量；国内网络访问 GitHub / Skill 市场超时时，建议开启系统代理或改用本地导入安装。'

  items.push(
    netProbe.ok
      ? {
          id: 'coco.network.github',
          category: 'network',
          status: 'pass',
          title: 'GitHub / Skill 市场连通性',
          summary: `访问 api.github.com 正常（耗时 ${netProbe.latencyMs}ms）`
        }
      : {
          id: 'coco.network.github',
          category: 'network',
          status: 'fail',
          title: 'GitHub / Skill 市场连通性',
          summary: `访问 api.github.com 失败（${netProbe.error ?? '网络超时'}，耗时 ${netProbe.latencyMs}ms）`,
          remediation: proxyHint,
          fixAction: { kind: 'recheck', label: '重新探测网络' }
        }
  )

  items.push(
    hasLegacySkill
      ? {
          id: 'coco.legacy-global-skill',
          category: 'team',
          status: 'warn',
          title: '旧版全局单团队技能冲突检查',
          summary: `检测到残留旧版全局技能 ${COCO_MULTI_MODEL_TEAM_SKILL_ID}，可能与当前多群组规则冲突。`,
          remediation: '点击一键清理即可移除旧版全局残留，不影响现有多群组配置。',
          fixAction: { kind: 'clean-legacy-skill', label: '一键清理旧版冲突技能' }
        }
      : {
          id: 'coco.legacy-global-skill',
          category: 'team',
          status: 'pass',
          title: '旧版全局单团队技能冲突检查',
          summary: '未发现旧版全局单团队技能残留，多群组隔离干净。'
        }
  )

  if (projectDir) {
    items.push(
      projectDirExists
        ? {
            id: 'coco.team.project-dir',
            category: 'team',
            status: 'pass',
            title: '当前群绑定项目目录',
            summary: `目录存在且可访问：${projectDir}`
          }
        : {
            id: 'coco.team.project-dir',
            category: 'team',
            status: 'fail',
            title: '当前群绑定项目目录',
            summary: `绑定目录不存在或无法访问：${projectDir}`,
            remediation: '请前往「多模型协同」重新选择项目目录。',
            fixAction: { kind: 'open-team-settings', label: '去修改绑定目录' }
          }
    )
  }

  const summaryCounts = {
    pass: items.filter((i) => i.status === 'pass').length,
    warn: items.filter((i) => i.status === 'warn').length,
    fail: items.filter((i) => i.status === 'fail').length
  }

  const overallStatus: CocoHealthStatus =
    summaryCounts.fail > 0 ? 'fail' : summaryCounts.warn > 0 ? 'warn' : 'pass'

  return {
    checkedAt: Date.now(),
    projectDir,
    overallStatus,
    summaryCounts,
    items
  }
}

export {
  formatSanitizedHealthReport,
  sanitizeDiagnosticText
} from '../../shared/health-center/coco-health-types'
