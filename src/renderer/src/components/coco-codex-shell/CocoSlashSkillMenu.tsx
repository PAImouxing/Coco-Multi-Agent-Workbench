import React, { useEffect, useState } from 'react'
import {
  mapDiscoveredSkills,
  mapRealSkills,
  mergeRealSkills,
  type RealSkillRow
} from './coco-customize-helper'

export function useInstalledSlashSkills(): readonly RealSkillRow[] {
  const [skills, setSkills] = useState<RealSkillRow[]>([])
  useEffect(() => {
    let active = true
    void Promise.allSettled([
      window.api.skills.discover(),
      window.api.skills.listManagedInstalls()
    ]).then(([discoveredRes, managedRes]) => {
      if (!active) {
        return
      }
      const discovered =
        discoveredRes.status === 'fulfilled' ? mapDiscoveredSkills(discoveredRes.value) : []
      const managed =
        managedRes.status === 'fulfilled' && managedRes.value?.status === 'ok'
          ? mapRealSkills(managedRes.value.value)
          : []
      setSkills(mergeRealSkills(discovered, managed))
    })
    return () => {
      active = false
    }
  }, [])
  return skills
}

export function filterSlashSkills(
  skills: readonly RealSkillRow[],
  draft: string,
  dismissed: boolean
): RealSkillRow[] {
  if (dismissed || !draft.startsWith('/') || draft.includes('\n') || draft.includes(' ')) {
    return []
  }
  const query = draft.slice(1).toLowerCase()
  return skills
    .filter(
      (item) =>
        !query ||
        item.key.toLowerCase().includes(query) ||
        item.name.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query)
    )
    .slice(0, 8)
}

export function handleSlashMenuKeyDown(params: {
  event: React.KeyboardEvent<HTMLTextAreaElement>
  skills: readonly RealSkillRow[]
  activeIndex: number
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>
  onPickSkill: (skill: RealSkillRow) => void
  onDismiss: () => void
}): boolean {
  const { event, skills, activeIndex, setActiveIndex, onPickSkill, onDismiss } = params
  if (skills.length === 0) {
    return false
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const delta = event.key === 'ArrowDown' ? 1 : -1
    setActiveIndex((i) => (i + delta + skills.length) % skills.length)
    return true
  }
  if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey)) {
    event.preventDefault()
    const picked = skills[activeIndex] ?? skills[0]
    if (picked) {
      onPickSkill(picked)
    }
    return true
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    onDismiss()
    return true
  }
  return false
}

export function CocoSlashSkillMenu(props: {
  skills: readonly RealSkillRow[]
  activeIndex: number
  onHoverIndex: (index: number) => void
  onPickSkill: (skill: RealSkillRow) => void
}): React.JSX.Element | null {
  const { skills, activeIndex, onHoverIndex, onPickSkill } = props
  if (skills.length === 0) {
    return null
  }
  return (
    <div className="coco-v2-slash-menu" role="listbox" aria-label="本机已装技能补全">
      <div className="coco-v2-slash-menu-head">
        <span>本机已装技能（↑↓ 选择，Enter / Tab 插入）</span>
        <span>{skills.length}</span>
      </div>
      {skills.map((skill, idx) => (
        <button
          key={skill.key}
          type="button"
          role="option"
          aria-selected={idx === activeIndex}
          className="coco-v2-slash-item"
          data-active={idx === activeIndex ? 'true' : 'false'}
          onMouseEnter={() => onHoverIndex(idx)}
          onMouseDown={(event) => {
            event.preventDefault()
            onPickSkill(skill)
          }}
        >
          <span className="coco-v2-slash-item-cmd">/{skill.name}</span>
          <span className="coco-v2-slash-item-desc">{skill.description || skill.scopeLabel}</span>
        </button>
      ))}
    </div>
  )
}
