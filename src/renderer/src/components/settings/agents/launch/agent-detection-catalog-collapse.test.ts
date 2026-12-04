import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AGENT_CATALOG_COLLAPSE,
  parseAgentCatalogCollapseState,
  resolveEffectiveAgentCatalogCollapsed,
  serializeAgentCatalogCollapseState,
  toggleAgentCatalogCollapseSection
} from './agent-detection-catalog-collapse'

describe('agent-detection-catalog-collapse (四角度契约)', () => {
  it('角度1：默认已安装展开、可安装折叠，且单组切换互不干扰', () => {
    expect(DEFAULT_AGENT_CATALOG_COLLAPSE).toEqual({
      installed: false,
      available: true
    })

    const afterOpenAvailable = toggleAgentCatalogCollapseSection(
      DEFAULT_AGENT_CATALOG_COLLAPSE,
      'available'
    )
    expect(afterOpenAvailable).toEqual({ installed: false, available: false })

    const afterCloseInstalled = toggleAgentCatalogCollapseSection(afterOpenAvailable, 'installed')
    expect(afterCloseInstalled).toEqual({ installed: true, available: false })
  })

  it('角度2：正常持久化往返，且当分组内有强制展开行时自动展开不藏匿目标项', () => {
    const saved = serializeAgentCatalogCollapseState({ installed: true, available: true })
    expect(parseAgentCatalogCollapseState(saved)).toEqual({ installed: true, available: true })

    expect(
      resolveEffectiveAgentCatalogCollapsed({
        collapsed: true,
        hasForcedExpandedRow: true
      })
    ).toBe(false)
    expect(
      resolveEffectiveAgentCatalogCollapsed({
        collapsed: true,
        hasForcedExpandedRow: false
      })
    ).toBe(true)
  })

  it('角度3：连续切换两次回到初始状态', () => {
    const once = toggleAgentCatalogCollapseSection(DEFAULT_AGENT_CATALOG_COLLAPSE, 'available')
    const twice = toggleAgentCatalogCollapseSection(once, 'available')
    expect(twice).toEqual(DEFAULT_AGENT_CATALOG_COLLAPSE)
  })

  it('角度4：脏存储 JSON、非对象与非布尔字段安全降级为默认值', () => {
    expect(parseAgentCatalogCollapseState(null)).toEqual(DEFAULT_AGENT_CATALOG_COLLAPSE)
    expect(parseAgentCatalogCollapseState('{broken')).toEqual(DEFAULT_AGENT_CATALOG_COLLAPSE)
    expect(parseAgentCatalogCollapseState('[]')).toEqual(DEFAULT_AGENT_CATALOG_COLLAPSE)
    expect(parseAgentCatalogCollapseState('{"installed":"yes","available":false}')).toEqual({
      installed: false,
      available: false
    })
  })
})
