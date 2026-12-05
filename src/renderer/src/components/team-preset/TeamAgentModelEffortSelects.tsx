import {
  resolveTeamAgentEffortChoices,
  resolveTeamAgentModelOptions,
  type TeamAgentModelChoice
} from '../../../../shared/orchestration/team-group-model-options'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

const DEFAULT_VALUE = '__default__'

type TeamAgentModelEffortSelectsProps = {
  agentId: string
  modelId?: string
  effort?: string
  discoveredModels?: readonly TeamAgentModelChoice[]
  loading?: boolean
  layout?: 'row' | 'stack'
  onChangeModel: (modelId: string | undefined) => void
  onChangeEffort: (effort: string | undefined) => void
}

export function TeamAgentModelEffortSelects({
  agentId,
  modelId,
  effort,
  discoveredModels,
  loading = false,
  layout = 'row',
  onChangeModel,
  onChangeEffort
}: TeamAgentModelEffortSelectsProps): React.JSX.Element {
  const models = resolveTeamAgentModelOptions(agentId, discoveredModels, modelId)
  const effortChoices = resolveTeamAgentEffortChoices(agentId, modelId)
  const selectedModel = modelId?.trim() || DEFAULT_VALUE
  const selectedEffort = effort?.trim() || DEFAULT_VALUE

  const handleModelChange = (next: string): void => {
    const nextModel = next === DEFAULT_VALUE ? undefined : next
    onChangeModel(nextModel)
    if (effort) {
      const nextEfforts = resolveTeamAgentEffortChoices(agentId, nextModel)
      if (!nextEfforts.some((item) => item.value === effort)) {
        onChangeEffort(undefined)
      }
    }
  }

  const handleEffortChange = (next: string): void => {
    onChangeEffort(next === DEFAULT_VALUE ? undefined : next)
  }

  const modelPlaceholder = loading && models.length === 0 ? '默认模型（加载中…）' : '默认模型'

  return (
    <div className={layout === 'stack' ? 'space-y-1.5' : 'grid grid-cols-2 gap-1.5'}>
      <Select value={selectedModel} onValueChange={handleModelChange}>
        <SelectTrigger size="sm" className="h-7 w-full" title="具体模型（不选则跟随代理默认）">
          <SelectValue placeholder={modelPlaceholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={DEFAULT_VALUE}>{modelPlaceholder}</SelectItem>
          {models.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {effortChoices.length > 0 ? (
        <Select value={selectedEffort} onValueChange={handleEffortChange}>
          <SelectTrigger size="sm" className="h-7 w-full" title="思考深度（effort）">
            <SelectValue placeholder="默认深度" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DEFAULT_VALUE}>默认深度</SelectItem>
            {effortChoices.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </div>
  )
}
