import { AGENT_FAVICON_ASSETS } from '@/components/agent/icons/agent-favicon-assets'
import copilotUrl from '../../../../shared/agent-icons/copilot.png?url'
import droidUrl from '../../../../shared/agent-icons/droid.png?url'
import kiloUrl from '../../../../shared/agent-icons/kilo.png?url'
import openclaudeUrl from '../../../../shared/agent-icons/openclaude.png?url'
import opencodeUrl from '../../../../shared/agent-icons/opencode.png?url'
import aiderUrl from '../../assets/coco-agent-icons/aider.png?url'
import baichuanUrl from '../../assets/coco-agent-icons/baichuan.png?url'
import deepseekUrl from '../../assets/coco-agent-icons/deepseek.png?url'
import doubaoUrl from '../../assets/coco-agent-icons/doubao.png?url'
import manusUrl from '../../assets/coco-agent-icons/manus.png?url'
import minimaxUrl from '../../assets/coco-agent-icons/minimax.png?url'
import ollamaUrl from '../../assets/coco-agent-icons/ollama.png?url'
import perplexityUrl from '../../assets/coco-agent-icons/perplexity.png?url'
import poeUrl from '../../assets/coco-agent-icons/poe.png?url'
import stepfunUrl from '../../assets/coco-agent-icons/stepfun.png?url'
import wenxinUrl from '../../assets/coco-agent-icons/wenxin.png?url'
import windsurfUrl from '../../assets/coco-agent-icons/windsurf.png?url'
import yuanbaoUrl from '../../assets/coco-agent-icons/yuanbao.png?url'
import zhipuUrl from '../../assets/coco-agent-icons/zhipu.png?url'

export const COCO_AGENT_ICON_URLS: Readonly<Record<string, string | undefined>> = {
  ...(AGENT_FAVICON_ASSETS as Record<string, string | undefined>),
  copilot: copilotUrl,
  droid: droidUrl,
  kilo: kiloUrl,
  openclaude: openclaudeUrl,
  opencode: opencodeUrl,
  aider: aiderUrl,
  baichuan: baichuanUrl,
  deepseek: deepseekUrl,
  doubao: doubaoUrl,
  manus: manusUrl,
  minimax: minimaxUrl,
  ollama: ollamaUrl,
  perplexity: perplexityUrl,
  poe: poeUrl,
  stepfun: stepfunUrl,
  wenxin: wenxinUrl,
  windsurf: windsurfUrl,
  yuanbao: yuanbaoUrl,
  zhipu: zhipuUrl
}
