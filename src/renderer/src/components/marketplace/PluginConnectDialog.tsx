import { useState } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import type { CocoPluginMarketItem } from '../../../../shared/marketplace/coco-marketplace-catalog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type PluginConnectDialogProps = {
  item: CocoPluginMarketItem | null
  busy: boolean
  onClose: () => void
  onSubmit: (item: CocoPluginMarketItem, values: Record<string, string>) => Promise<void>
}

export function PluginConnectDialog({
  item,
  busy,
  onClose,
  onSubmit
}: PluginConnectDialogProps): React.JSX.Element {
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const fields = item?.install.fields ?? []

  const handleConfirm = async (): Promise<void> => {
    if (!item) {
      return
    }
    for (const field of fields) {
      if (field.required && !(values[field.key] ?? '').trim()) {
        setError(`请填写 ${field.label}`)
        return
      }
    }
    setError(null)
    await onSubmit(item, values)
    setValues({})
  }

  return (
    <Dialog
      open={item !== null}
      onOpenChange={(open) => {
        if (!open && !busy) {
          setError(null)
          setValues({})
          onClose()
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>连接 {item?.name}</DialogTitle>
        </DialogHeader>
        {item ? (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">{item.description}</p>
            <div className="space-y-3">
              {fields.map((field) => (
                <div key={field.key} className="space-y-1.5">
                  <Label htmlFor={`market-field-${field.key}`} variant="dialog-field">
                    {field.label}
                  </Label>
                  <Input
                    id={`market-field-${field.key}`}
                    type={field.secret ? 'password' : 'text'}
                    value={values[field.key] ?? ''}
                    placeholder={field.placeholder}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => {
                      const nextValue = event.target.value
                      setValues((current) => ({ ...current, [field.key]: nextValue }))
                    }}
                  />
                </div>
              ))}
            </div>
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
            <div className="flex items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="ghost-muted"
                size="xs"
                onClick={() => window.open(item.repoUrl, '_blank', 'noopener,noreferrer')}
              >
                <ExternalLink className="size-3" />
                查看文档
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>
                  取消
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleConfirm()}
                >
                  {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  确认连接
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
