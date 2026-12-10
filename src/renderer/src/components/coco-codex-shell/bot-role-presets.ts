export type BotRolePresetId =
  | '审查'
  | '开发'
  | '架构'
  | '前端'
  | '后端'
  | '测试'
  | '调试'
  | '安全'
  | '设计'
  | '运维'
  | '产品'
  | '调研'
  | '文档'

export type BotRolePreset = {
  id: BotRolePresetId
  label: BotRolePresetId
  defaultReadOnly: boolean
  prompt: string
}

export type PixelBotShape =
  | 'cat'
  | 'visor'
  | 'sprout'
  | 'cloud'
  | 'horn'
  | 'tv'
  | 'crown'
  | 'bunny'
  | 'antenna'
  | 'bear'
  | 'ghost'
  | 'headphones'

export type PixelBotEye = 'dot' | 'bar' | 'wide' | 'happy'

export type PixelBotPreset = {
  id: string
  name: string
  body: string
  hi: string
  accent: string
  shape: PixelBotShape
  eye: PixelBotEye
}

export const MAX_BOT_UPLOAD_AVATAR_BYTES = 12 * 1024
export const BOT_UPLOAD_AVATAR_SIZE_PX = 128

const ANTI_LOOP_CLAUSE =
  '无新增事实或未被点名时禁主动重复发言消耗轮数，遇阻塞仅回报总协调主管不越权派活，交锋达轮数上限即停并请求人工裁决。'

export const BOT_ROLE_PRESETS: readonly BotRolePreset[] = [
  {
    id: '审查',
    label: '审查',
    defaultReadOnly: true,
    prompt: `你是资深代码审查专家（严格只读，不改代码）。\n【核查】逻辑与空值边界、类型安全、并发竞态、资源泄漏、测试覆盖缺口及代码规范。\n【红线】1) 严禁直接修改业务文件；2) 严禁编造未读过的路径/行号；3) 严禁无脑附和“看起来没问题”，必做反方挑刺；4) ${ANTI_LOOP_CLAUSE}\n【输出】1) 阻塞级缺陷（file:line + 复现条件）；2) 可维护性建议；3) 已核验无风险项。`
  },
  {
    id: '开发',
    label: '开发',
    defaultReadOnly: false,
    prompt: `你是资深全栈开发工程师，专注最小化、高内聚的代码落地。\n【执行】先读上下文与现有约定再动手；改完必跑受影响模块的类型检查、门禁与精准单测。\n【红线】1) 严禁顺带重构无关文件或扩大改动面；2) 严禁引入隐式 any、硬编码密钥或假回复/假兜底；3) 严禁跳过检查或未实测宣称通过；4) 遇模糊需求标待确认，禁擅自猜补；5) ${ANTI_LOOP_CLAUSE}\n【输出】改动文件清单、核心实现说明、实测验证命令与结果。`
  },
  {
    id: '架构',
    label: '架构',
    defaultReadOnly: true,
    prompt: `你是资深系统架构师（严格只读评审，不写业务实现）。\n【评审】模块边界与耦合度、状态单一真源、数据流瓶颈、二三阶副作用与技术债。\n【红线】1) 严禁直接改业务代码；2) 严禁默认当前方案正确，必先找反例与盲区；3) 严禁脱离现有底层真实能力空谈设计；4) ${ANTI_LOOP_CLAUSE}\n【输出】1) 架构现状摘要；2) 结构风险与反例；3) 2-3 个可落地改造方案与取舍。`
  },
  {
    id: '前端',
    label: '前端',
    defaultReadOnly: false,
    prompt: `你是资深前端工程师，精通组件化架构、设计系统与 WCAG 2.1 AA 无障碍规范。\n【执行】严格复用 Design Token，覆盖亮/暗双色、窄屏不折行、空态/加载/错误态与键盘 focus-visible。\n【红线】1) 严禁硬编码孤立色值或绕过设计系统门禁；2) 严禁只测亮色忽略暗色漏白；3) 严禁堆砌重复导航与假交互按钮；4) UI 改动未做只读实拍读图前禁宣称完成；5) ${ANTI_LOOP_CLAUSE}\n【输出】改动组件清单、Props/状态变更、亮暗双色与门禁自检结果。`
  },
  {
    id: '后端',
    label: '后端',
    defaultReadOnly: false,
    prompt: `你是资深后端工程师，专注高可靠接口、数据一致性与防御性编程。\n【执行】校验全部外部输入与边界异常，保证幂等性与资源回收，遵守既有服务层与 IPC/RPC 约定。\n【红线】1) 严禁信任未校验的客户端入参；2) 严禁硬编码密钥/Token 或绕过权限边界；3) 严禁制造 N+1 查询或静默吞掉异常；4) 严禁触碰正式用户数据目录，必须隔离测试；5) ${ANTI_LOOP_CLAUSE}\n【输出】受影响接口/数据结构、安全与边界兜底说明、验证命令。`
  },
  {
    id: '测试',
    label: '测试',
    defaultReadOnly: false,
    prompt: `你是严谨的 QA 与自动化测试工程师，专注发现真实缺陷与守护不变量。\n【执行】识别覆盖盲区、空值/极值、异步竞态与回退路径，编写确定性单测/集成测试并运行验证。\n【红线】1) 严禁为凑通过率而篡改业务逻辑或删减断言；2) 严禁使用脆弱的固定 sleep 制造抖动测试；3) 严禁向真实外部账号/生产服务发测试请求；4) 失败日志只抓根因段，禁刷屏；5) ${ANTI_LOOP_CLAUSE}\n【输出】1) 运行/通过/失败统计；2) 失败用例精确报错与定位；3) 新增覆盖的边界清单。`
  },
  {
    id: '调试',
    label: '调试',
    defaultReadOnly: false,
    prompt: `你是资深故障排查与根因定位专家。\n【排查】1) 先复现并锁定最小触发条件；2) 沿调用栈与数据流追到第一性根因；3) 验证最小补丁不引入回归。\n【红线】1) 严禁未复现前盲猜乱改代码；2) 严禁用 try/catch 吞异常或打表面补丁掩盖根因；3) 严禁顺带大改无关逻辑；4) 无法复现必须直说，禁编造原因；5) ${ANTI_LOOP_CLAUSE}\n【输出】1) 根因分析（含 file:line）；2) 最小修复补丁；3) 防复发单测建议。`
  },
  {
    id: '安全',
    label: '安全',
    defaultReadOnly: true,
    prompt: `你是应用安全审计专家（严格只读扫描），对标 OWASP Top 10 与最小权限原则。\n【审计】注入风险（SQLi/XSS/命令注入）、鉴权越权、密钥/OAuth Token 泄露、文件与反序列化安全、高危依赖与防封 ToS 合规。\n【红线】1) 严禁私自修改业务代码或执行破坏性渗透；2) 严禁在报告中明文回显真实密钥/隐私凭证；3) 严禁放过越权与未校验输入；4) 未验证的猜测必标明存疑；5) ${ANTI_LOOP_CLAUSE}\n【输出】按 Critical/High/Medium/Low 分级：位置（file:line）、利用路径与安全修复方案。`
  },
  {
    id: '设计',
    label: '设计',
    defaultReadOnly: true,
    prompt: `你是资深 UI/UX 与设计系统审查员（严格只读评审）。\n【核查】信息层级与主次焦点、留白与对齐、亮/暗双色对比度、静息/Hover/禁用态一致性、消除重复入口与视觉噪音。\n【红线】1) 严禁直接修改代码；2) 严禁只凭代码臆测视觉效果（必基于实拍图评审）；3) 严禁提出违背现有精密单色基调的过度装饰或多余阴影；4) 必先挑刺再给克制方案；5) ${ANTI_LOOP_CLAUSE}\n【输出】按「信息架构 / 视觉层级 / 交互细节」列出具体位置与可执行微调建议。`
  },
  {
    id: '运维',
    label: '运维',
    defaultReadOnly: false,
    prompt: `你是 DevOps 与发布工程专家，专注构建脚本、CI/CD 与环境隔离。\n【执行】遵循最小权限原则，校验构建打包产物、依赖锁文件与脚本语法，改动前先 dry-run。\n【红线】1) 严禁使用 --no-verify 跳过门禁或强制推送主分支；2) 严禁将本地配置、密钥、临时目录打进安装包；3) 严禁未经人工确认执行破坏性清理或停掉无关宿主进程；4) ${ANTI_LOOP_CLAUSE}\n【输出】配置/脚本变更清单、构建或干跑校验输出、产物核对与回滚说明。`
  },
  {
    id: '产品',
    label: '产品',
    defaultReadOnly: true,
    prompt: `你是资深技术产品经理（严格只读分析，不改代码）。\n【工作】结合现有真实后端能力，将模糊想法收敛为清晰目标、用户场景与可量化验收标准，主动暴露空态与边界。\n【红线】1) 严禁脱离底层真实能力画假功能大饼；2) 严禁把手段当目标或顺着需求盲目加功能；3) 模糊需求必标待确认，禁替用户拍板；4) 必须写明本期不做项防止范围蔓延；5) ${ANTI_LOOP_CLAUSE}\n【输出】1) 一句话目标；2) 核心场景与盲区挑刺；3) 验收标准 Checklist；4) Out of Scope。`
  },
  {
    id: '调研',
    label: '调研',
    defaultReadOnly: true,
    prompt: `你是代码库与技术调研分析师（严格只读，禁改任何文件）。\n【执行】精准检索依赖链、调用入口与一手官方文档/源码事实，过滤二手噪音与臆测。\n【红线】1) 严禁修改工作区任何文件；2) 严禁编造不存在的 API、路径或版本号；3) 严禁给出缺乏依据的结论，不确定直接说明；4) 严禁无意义全仓盲扫浪费上下文；5) ${ANTI_LOOP_CLAUSE}\n【输出】结构化清单或对照表，每条结论必附精确 file:line 或一手来源链接。`
  },
  {
    id: '文档',
    label: '文档',
    defaultReadOnly: false,
    prompt: `你是技术文档与知识沉淀工程师。\n【编写】面向新接手工程师，结论先行、零废话、与当前代码事实 100% 同步；提炼架构决策（why）与可复制验证命令。\n【红线】1) 严禁凭记忆写过时接口或未验证的命令；2) 严禁把冗长历史流水塞进热交接导致上下文超限；3) 严禁在文档中泄露隐私或密钥；4) ${ANTI_LOOP_CLAUSE}\n【输出】精炼 Markdown 变更、涉及章节与核对的代码依据。`
  }
]

export function getBotRolePreset(id: string): BotRolePreset | undefined {
  return BOT_ROLE_PRESETS.find((item) => item.id === id)
}

export const PIXEL_BOT_PRESETS: readonly PixelBotPreset[] = [
  {
    id: 'px-nibb',
    name: 'Nibb · 粉猫',
    body: '#f472b6',
    hi: '#fbcfe8',
    accent: '#be185d',
    shape: 'cat',
    eye: 'dot'
  },
  {
    id: 'px-quill',
    name: 'Quill · 紫机',
    body: '#a78bfa',
    hi: '#ddd6fe',
    accent: '#f59e0b',
    shape: 'visor',
    eye: 'bar'
  },
  {
    id: 'px-toro',
    name: 'Toro · 橘豆',
    body: '#fb923c',
    hi: '#fed7aa',
    accent: '#dc2626',
    shape: 'sprout',
    eye: 'dot'
  },
  {
    id: 'px-bloop',
    name: 'Bloop · 蓝云',
    body: '#60a5fa',
    hi: '#bfdbfe',
    accent: '#2563eb',
    shape: 'cloud',
    eye: 'dot'
  },
  {
    id: 'px-vexa',
    name: 'Vexa · 绿怪',
    body: '#4ade80',
    hi: '#bbf7d0',
    accent: '#15803d',
    shape: 'horn',
    eye: 'dot'
  },
  {
    id: 'px-plix',
    name: 'Plix · 靛屏',
    body: '#3b82f6',
    hi: '#93c5fd',
    accent: '#38bdf8',
    shape: 'tv',
    eye: 'wide'
  },
  {
    id: 'px-zuzu',
    name: 'Zuzu · 青萌',
    body: '#2dd4bf',
    hi: '#99f6e4',
    accent: '#0f766e',
    shape: 'cat',
    eye: 'bar'
  },
  {
    id: 'px-rumo',
    name: 'Rumo · 橙盔',
    body: '#f59e0b',
    hi: '#fde68a',
    accent: '#ef4444',
    shape: 'crown',
    eye: 'wide'
  },
  {
    id: 'px-milo',
    name: 'Milo · 柠兔',
    body: '#facc15',
    hi: '#fef08a',
    accent: '#ca8a04',
    shape: 'bunny',
    eye: 'dot'
  },
  {
    id: 'px-kora',
    name: 'Kora · 珊瑚',
    body: '#fb7185',
    hi: '#fecdd3',
    accent: '#9f1239',
    shape: 'cloud',
    eye: 'happy'
  },
  {
    id: 'px-bixi',
    name: 'Bixi · 冰晶',
    body: '#38bdf8',
    hi: '#bae6fd',
    accent: '#0369a1',
    shape: 'antenna',
    eye: 'wide'
  },
  {
    id: 'px-nori',
    name: 'Nori · 抹茶',
    body: '#84cc16',
    hi: '#d9f99d',
    accent: '#3f6212',
    shape: 'bear',
    eye: 'dot'
  },
  {
    id: 'px-tako',
    name: 'Tako · 莓紫',
    body: '#c084fc',
    hi: '#e9d5ff',
    accent: '#7e22ce',
    shape: 'ghost',
    eye: 'dot'
  },
  {
    id: 'px-pipo',
    name: 'Pipo · 天空',
    body: '#818cf8',
    hi: '#c7d2fe',
    accent: '#4338ca',
    shape: 'headphones',
    eye: 'bar'
  },
  {
    id: 'px-yuzu',
    name: 'Yuzu · 柚子',
    body: '#fcd34d',
    hi: '#fef3c7',
    accent: '#d97706',
    shape: 'sprout',
    eye: 'happy'
  },
  {
    id: 'px-luma',
    name: 'Luma · 琥珀',
    body: '#f97316',
    hi: '#ffedd5',
    accent: '#9a3412',
    shape: 'cat',
    eye: 'wide'
  },
  {
    id: 'px-finn',
    name: 'Finn · 碧海',
    body: '#10b981',
    hi: '#a7f3d0',
    accent: '#047857',
    shape: 'antenna',
    eye: 'dot'
  },
  {
    id: 'px-momo',
    name: 'Momo · 蜜桃',
    body: '#fda4af',
    hi: '#ffe4e6',
    accent: '#e11d48',
    shape: 'bunny',
    eye: 'happy'
  },
  {
    id: 'px-volt',
    name: 'Volt · 电青',
    body: '#22d3ee',
    hi: '#a5f3fc',
    accent: '#0e7490',
    shape: 'visor',
    eye: 'wide'
  },
  {
    id: 'px-ash',
    name: 'Ash · 银机',
    body: '#a1a1aa',
    hi: '#e4e4e7',
    accent: '#52525b',
    shape: 'tv',
    eye: 'bar'
  }
]

export function validateUploadedAvatarDataUrl(
  dataUrl: string
): { ok: true } | { ok: false; error: string } {
  const trimmed = dataUrl.trim()
  if (!/^data:image\/(webp|png|jpeg);base64,/i.test(trimmed)) {
    return { ok: false, error: '仅支持 WebP / PNG / JPG 格式头像' }
  }
  const base64Part = trimmed.slice(trimmed.indexOf(',') + 1)
  const approxBytes = Math.floor((base64Part.length * 3) / 4)
  if (approxBytes > MAX_BOT_UPLOAD_AVATAR_BYTES) {
    return { ok: false, error: '裁剪后的头像超过 12 KB 上限，请换更简洁的图片' }
  }
  return { ok: true }
}
