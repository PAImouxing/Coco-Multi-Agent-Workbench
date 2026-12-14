import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from '@/store/index'
import type { CocoShellSection, CocoTeamArea } from './coco-codex-shell-store'

type NavEntry = { section: CocoShellSection; teamArea: CocoTeamArea }

export function useCocoNavHistory(params: {
  activeSection: CocoShellSection
  activeTeamArea: CocoTeamArea
  setActiveSection: (section: CocoShellSection) => void
  setActiveTeamArea: (area: CocoTeamArea) => void
}): {
  canGoBack: boolean
  canGoForward: boolean
  handleGoBack: () => void
  handleGoForward: () => void
} {
  const { activeSection, activeTeamArea, setActiveSection, setActiveTeamArea } = params
  const [navHistory, setNavHistory] = useState<{ entries: NavEntry[]; index: number }>(() => ({
    entries: [{ section: activeSection, teamArea: activeTeamArea }],
    index: 0
  }))
  const historyRef = useRef(navHistory)
  historyRef.current = navHistory
  const navigatingRef = useRef(false)

  useEffect(() => {
    if (navigatingRef.current) {
      navigatingRef.current = false
      return
    }
    setNavHistory((prev) => {
      const current = prev.entries[prev.index]
      if (current && current.section === activeSection && current.teamArea === activeTeamArea) {
        return prev
      }
      const nextEntries = [
        ...prev.entries.slice(0, prev.index + 1),
        { section: activeSection, teamArea: activeTeamArea }
      ].slice(-40)
      return { entries: nextEntries, index: nextEntries.length - 1 }
    })
  }, [activeSection, activeTeamArea])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault()
        if (useAppStore.getState().activeView === 'health') {
          useAppStore.getState().closeHealthPage()
        }
        setActiveSection(activeSection === 'settings' ? 'chat' : 'settings')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeSection, setActiveSection])

  const navigateBy = useCallback(
    (delta: -1 | 1) => {
      const prev = historyRef.current
      const nextIndex = prev.index + delta
      if (nextIndex < 0 || nextIndex >= prev.entries.length) {
        return
      }
      const target = prev.entries[nextIndex]
      if (useAppStore.getState().activeView === 'health') {
        useAppStore.getState().closeHealthPage()
      }
      navigatingRef.current = true
      setNavHistory({ ...prev, index: nextIndex })
      setActiveSection(target.section)
      setActiveTeamArea(target.teamArea)
    },
    [setActiveSection, setActiveTeamArea]
  )

  return {
    canGoBack: navHistory.index > 0,
    canGoForward: navHistory.index < navHistory.entries.length - 1,
    handleGoBack: useCallback(() => navigateBy(-1), [navigateBy]),
    handleGoForward: useCallback(() => navigateBy(1), [navigateBy])
  }
}
