import type { LucideIcon } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

export type SelectableAgentOption = {
  id: string
  label: string
  installed: boolean
  strength?: string
}

type TeamRoleCardProps = {
  icon: LucideIcon
  roleTitle: string
  roleSubtitle: string
  duties: string
  selectedAgentId: string
  options: readonly SelectableAgentOption[]
  onSelectAgent: (agentId: string) => void
}

export function TeamRoleCard({
  icon: Icon,
  roleTitle,
  roleSubtitle,
  duties,
  selectedAgentId,
  options,
  onSelectAgent
}: TeamRoleCardProps): React.JSX.Element {
  const current = options.find((item) => item.id === selectedAgentId)

  return (
    <div className="flex flex-col justify-between gap-3 rounded-lg border border-border/60 bg-card/70 p-4">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border/50 bg-muted/40">
            <Icon className="size-4 text-foreground/85" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">{roleTitle}</h3>
            <p className="text-[11px] text-muted-foreground">{roleSubtitle}</p>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{duties}</p>
      </div>

      <div className="space-y-1.5 pt-1">
        <Select value={selectedAgentId} onValueChange={onSelectAgent}>
          <SelectTrigger size="sm" className="w-full">
            <SelectValue placeholder="选择代理" />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                {option.installed ? `${option.label}（已安装）` : option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {current?.strength ? (
          <p className="text-[11px] text-muted-foreground">{current.strength}</p>
        ) : null}
      </div>
    </div>
  )
}
