import { useState } from 'react'
import { Copy, Database, Eye, SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import type { TeamBotEmployee } from '../../../../shared/orchestration/multi-model-team-groups'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { launchTeamGroupFromApp } from './teamGroupLaunchActions'
import { openOrSyncTeamGroupNativeRoom } from './teamGroupNativeRoomActions'
import { TeamBotEmployeeDialog } from './TeamBotEmployeeDialog'
import { TeamGroupCreateDialog } from './TeamGroupCreateDialog'
import { TeamGroupHeaderBar, TeamGroupImportDialog } from './TeamGroupHeaderBar'
import { TeamGroupLeftPanel } from './TeamGroupLeftPanel'
import { TeamGroupMemoryTab } from './TeamGroupMemoryTab'
import { TeamGroupRulesTab } from './TeamGroupRulesTab'
import { useMultiModelTeamWorkspace } from './useMultiModelTeamWorkspace'

type ActiveTab = 'rules' | 'memory' | 'preview'

export default function MultiModelTeamPage(): React.JSX.Element {
  const team = useMultiModelTeamWorkspace()
  const [activeTab, setActiveTab] = useState<ActiveTab>('rules')
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [employeeDialogOpen, setEmployeeDialogOpen] = useState(false)
  const [editingEmployee, setEditingEmployee] = useState<TeamBotEmployee | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [importJson, setImportJson] = useState('')

  const isSynced = team.activeGroup.projectDir
    ? team.activeGroupSkillSynced
    : team.syncedSkillIds.has(team.activeGroup.skillId) || team.activeGroupSkillSynced

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-background text-foreground">
      <TeamGroupHeaderBar
        group={team.activeGroup}
        isSynced={isSynced}
        isDirty={team.isActiveGroupDirty}
        hasLegacyGlobalSkill={team.hasLegacyGlobalSkill}
        busy={team.busy}
        onRename={(name) => team.patchActiveGroup({ name })}
        onCopyLaunchPrompt={() => void team.handleCopyLaunchPrompt()}
        onExportTemplate={() => void team.handleExportTemplate()}
        onOpenImport={() => setImportOpen(true)}
        onCleanLegacySkill={() => void team.handleCleanLegacySkill()}
        onRemoveSkill={() => void team.handleRemoveSkill()}
        onApplyAndSync={() => void team.handleApplyAndSync()}
        onLaunchCollaboration={() =>
          void launchTeamGroupFromApp({
            group: team.activeGroup,
            isSynced,
            isDirty: team.isActiveGroupDirty,
            detectedAgentIds: team.detectedIds,
            memoryDir: team.memoryPaths?.memoryDir,
            syncGroup: team.handleApplyAndSync,
            onOpenHealthCenter: () => useAppStore.getState().openHealthPage()
          })
        }
        onOpenNativeRoom={() =>
          void openOrSyncTeamGroupNativeRoom({
            workspace: team.workspace,
            groupId: team.activeGroup.id,
            isSynced,
            isDirty: team.isActiveGroupDirty,
            memoryDir: team.memoryPaths?.memoryDir,
            syncGroupSkill: team.handleApplyAndSync,
            persistWorkspace: team.persistWorkspace
          })
        }
        onClose={team.closeTeamPage}
      />

      <div className="flex min-h-0 flex-1">
        <TeamGroupLeftPanel
          groups={team.workspace.groups}
          activeGroup={team.activeGroup}
          employees={team.workspace.employees}
          syncedSkillIds={team.syncedSkillIds}
          onSelectGroup={team.selectGroup}
          onOpenCreateGroup={() => setCreateGroupOpen(true)}
          onDeleteGroup={(g) => void team.handleDeleteGroup(g)}
          onToggleEmployeeInGroup={team.handleToggleEmployeeInGroup}
          onOpenNewEmployee={() => {
            setEditingEmployee(null)
            setEmployeeDialogOpen(true)
          }}
          onEditEmployee={(emp) => {
            setEditingEmployee(emp)
            setEmployeeDialogOpen(true)
          }}
          onDeleteEmployee={team.handleDeleteEmployee}
          onPullNativeBot={team.handlePullNativeBot}
        />

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-1 border-b border-border/50 px-5 py-2">
            {(
              [
                ['rules', '成员与群规则', SlidersHorizontal],
                ['memory', '群独立记忆库', Database],
                ['preview', '本群规范预览', Eye]
              ] as const
            ).map(([tabKey, label, Icon]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  activeTab === tabKey
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-sleek px-5 py-4">
            <div className="mx-auto max-w-4xl">
              {activeTab === 'rules' ? (
                <TeamGroupRulesTab
                  group={team.activeGroup}
                  inGroupEmployees={team.inGroupEmployees}
                  agentOptions={team.agentOptions}
                  onSelectCoreRoleAgent={team.handleSelectCoreRoleAgent}
                  onSelectCoreRoleModelEffort={team.handleSelectCoreRoleModelEffort}
                  onChangeReplyMode={(chatReplyMode) => team.patchActiveGroup({ chatReplyMode })}
                  onPatchRules={team.patchActiveRules}
                  onEditEmployee={(emp) => {
                    setEditingEmployee(emp)
                    setEmployeeDialogOpen(true)
                  }}
                  onRemoveEmployee={(id) => team.handleToggleEmployeeInGroup(id, false)}
                />
              ) : null}

              {activeTab === 'memory' ? (
                <TeamGroupMemoryTab
                  group={team.activeGroup}
                  isolateWithinProject={team.isolateWithinProject}
                  onUpdateProjectDir={(projectDir) => void team.handleUpdateProjectDir(projectDir)}
                  onMemoryPathsChange={team.setMemoryPaths}
                  onSkillSyncedChange={team.setActiveGroupSkillSynced}
                />
              ) : null}

              {activeTab === 'preview' ? (
                <div className="space-y-3 pb-10">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">
                      专属规范路径：
                      {team.activeGroup.projectDir
                        ? `${team.activeGroup.projectDir}/.agents/skills/${team.activeGroup.skillId}/SKILL.md`
                        : `~/.agents/skills/${team.activeGroup.skillId}/SKILL.md`}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        void navigator.clipboard.writeText(team.generatedMarkdown)
                        toast.success('已复制本群完整规范 Markdown')
                      }}
                    >
                      <Copy className="size-3" />
                      复制全文
                    </Button>
                  </div>
                  <pre className="whitespace-pre-wrap break-words rounded-lg border border-border/60 bg-muted/20 p-4 font-mono text-xs leading-relaxed text-foreground/90">
                    {team.generatedMarkdown}
                  </pre>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <TeamGroupCreateDialog
        open={createGroupOpen}
        onOpenChange={setCreateGroupOpen}
        agentOptions={team.agentOptions}
        onCreate={team.handleCreateGroup}
      />

      <TeamBotEmployeeDialog
        open={employeeDialogOpen}
        onOpenChange={setEmployeeDialogOpen}
        initialEmployee={editingEmployee}
        agentOptions={team.agentOptions}
        onSave={team.handleSaveEmployee}
      />

      <TeamGroupImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        value={importJson}
        onChange={setImportJson}
        onConfirm={() => {
          if (team.handleImportTemplate(importJson)) {
            setImportJson('')
            setImportOpen(false)
          }
        }}
      />
    </div>
  )
}
