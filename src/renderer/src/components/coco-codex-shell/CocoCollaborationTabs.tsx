import { useCocoCodexShellStore } from './coco-codex-shell-store'
export function CocoCollaborationTabs() {
  const activeSection = useCocoCodexShellStore((s) => s.activeSection)
  const setActiveSection = useCocoCodexShellStore((s) => s.setActiveSection)
  const activeTeamArea = useCocoCodexShellStore((s) => s.activeTeamArea)
  const setActiveTeamArea = useCocoCodexShellStore((s) => s.setActiveTeamArea)
  return (
    <div className="coco-v2-review-seg cols-3" aria-label="协作">
      {(['group', 'pipeline', 'automations'] as const).map((area, i) => (
        <button
          key={area}
          type="button"
          className="coco-v2-review-seg-btn"
          data-active={
            (activeSection === 'automations' ? area === 'automations' : area === activeTeamArea)
              ? 'true'
              : 'false'
          }
          onClick={() => {
            if (area === 'automations') {
              setActiveSection('automations')
            } else {
              setActiveTeamArea(area)
              setActiveSection('team')
            }
          }}
        >
          {['多模型协作', 'Bot 团队', '定时任务'][i]}
        </button>
      ))}
    </div>
  )
}
