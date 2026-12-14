/**
 * 内置「对内专业、对外大白话」静态表达协议（吸收 lieflat-less-ai-tone 去 AI 味原则）。
 *
 * 设计约束：
 * 1. 静态常量固化在系统提示词前缀中，不破坏 KV-Cache 缓存命中，零额外模型费用与延迟；
 * 2. 仅约束面向用户的汇报/回执/定时总结，严禁改写代码、命令、文件路径及助手间内部交接数据。
 */
export const COCO_PLAIN_HUMAN_TONE_PROTOCOL = [
  '【对外汇报语言协议】',
  '1. 助手之间内部交接保留精准技术信息（路径、diff、退出码、报错原文），绝不丢精度。',
  '2. 面向用户展示的结论、进展、审批说明与定时日报，一律说直白人话：直接交代做了什么、成了没、要不要用户确认。',
  '3. 禁止 AI 腔起手式与铺垫（如「好嘞」「明白」「说白了」「总而言之」「值得注意的是」「这意味着」），禁止空洞名词化与「不是…而是…」翻案腔。',
  '4. 不向用户直接堆砌内部术语（如 Worktree、KV-Cache、Dry-Run、交接包指针），需要排错时统一收进可折叠的技术详情区。'
].join('\n')

const AI_OPENING_PREFIX_RE =
  /^(?:(?:好嘞|明白|收到|说白了|总而言之|综上所述|值得注意的是|需要说明的是|简而言之|换句话说)[！!，,：:\s]+)+/

/**
 * 轻量本地去 AI 起手式过滤器（仅用于用户可见的短摘要，不触碰代码块与技术详情）。
 */
export function stripAiOpeningFillers(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) {
    return ''
  }
  const cleaned = trimmed.replace(AI_OPENING_PREFIX_RE, '').trim()
  return cleaned || trimmed
}
