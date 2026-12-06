import { useState } from 'react'
import { FolderGit2, Palette } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CocoDesignMdLibraryDialog } from './CocoDesignMdLibraryDialog'
import { CocoGithubSkillImportDialog } from './CocoGithubSkillImportDialog'

type MarketplaceSkillToolbarActionsProps = {
  installedSkillSet: ReadonlySet<string>
  onInstalled: () => Promise<void>
}

export function MarketplaceSkillToolbarActions({
  installedSkillSet,
  onInstalled
}: MarketplaceSkillToolbarActionsProps): React.JSX.Element {
  const [githubImportOpen, setGithubImportOpen] = useState(false)
  const [designMdOpen, setDesignMdOpen] = useState(false)

  return (
    <>
      <Button type="button" variant="outline" size="xs" onClick={() => setDesignMdOpen(true)}>
        <Palette className="size-3" />
        DESIGN.md 规范库
      </Button>
      <Button type="button" variant="outline" size="xs" onClick={() => setGithubImportOpen(true)}>
        <FolderGit2 className="size-3" />
        从 GitHub 导入
      </Button>
      <CocoGithubSkillImportDialog
        open={githubImportOpen}
        installedSkillSet={installedSkillSet}
        onClose={() => setGithubImportOpen(false)}
        onInstalled={onInstalled}
      />
      <CocoDesignMdLibraryDialog open={designMdOpen} onClose={() => setDesignMdOpen(false)} />
    </>
  )
}
