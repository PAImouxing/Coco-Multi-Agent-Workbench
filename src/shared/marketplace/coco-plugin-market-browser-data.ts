import type { CocoPluginMarketItem } from './coco-marketplace-types'

export const COCO_PLUGIN_MARKET_BROWSER_AND_DATA: readonly CocoPluginMarketItem[] = [
  {
    id: 'playwright',
    name: 'Playwright 浏览器自动化',
    description: '微软官方 MCP：基于无障碍树操控真实浏览器，自动测试与网页抓取。',
    category: 'browser',
    sourceLabel: 'Microsoft 官方',
    repoUrl: 'https://github.com/microsoft/playwright-mcp',
    badge: '官方 · 免配置',
    featured: true,
    tags: ['playwright', '浏览器', '自动化', '爬虫', '测试'],
    iconKey: 'playwright',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@playwright/mcp@latest']
    }
  },
  {
    id: 'chrome-devtools',
    name: 'Chrome DevTools',
    description: 'Google 官方 Chrome DevTools MCP：调试网络、控制台日志与性能分析。',
    category: 'browser',
    sourceLabel: 'ChromeDevTools 官方',
    repoUrl: 'https://github.com/ChromeDevTools/chrome-devtools-mcp',
    badge: '免配置',
    tags: ['chrome', 'devtools', '调试', '浏览器', '性能'],
    iconKey: 'chrome',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'chrome-devtools-mcp@latest']
    }
  },
  {
    id: 'fetch',
    name: 'Web Fetch 网页抓取',
    description: '将任意网页内容转为干净 Markdown 供代理快速阅读与总结。',
    category: 'browser',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    badge: '免配置',
    tags: ['fetch', '网页', '抓取', 'markdown'],
    iconKey: 'fetch',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-fetch']
    }
  },
  {
    id: 'brave-search',
    name: 'Brave Search',
    description: '实时网页与本地信息检索，返回高信噪比搜索摘要。',
    category: 'browser',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    tags: ['brave', 'search', '搜索', '联网'],
    iconKey: 'search',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-brave-search'],
      fields: [
        {
          key: 'BRAVE_API_KEY',
          label: 'Brave API Key',
          placeholder: 'BSAxxxxxxxx',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'tavily',
    name: 'Tavily AI 搜索',
    description: '专为 AI 代理优化的实时深度搜索与网页内容抽取引擎。',
    category: 'browser',
    sourceLabel: 'Tavily 官方',
    repoUrl: 'https://github.com/tavily-ai/tavily-mcp',
    tags: ['tavily', '搜索', '研究', '联网'],
    iconKey: 'search',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'tavily-mcp@latest'],
      fields: [
        {
          key: 'TAVILY_API_KEY',
          label: 'Tavily API Key',
          placeholder: 'tvly-xxxxxxxx',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'postgres',
    name: 'PostgreSQL',
    description: '只读探查 PostgreSQL 表结构并执行安全 SQL 查询分析。',
    category: 'data',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    tags: ['postgres', 'postgresql', 'sql', '数据库'],
    iconKey: 'database',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-postgres'],
      fields: [
        {
          key: 'POSTGRES_CONNECTION_STRING',
          label: '连接串',
          placeholder: 'postgresql://user:pass@localhost:5432/mydb',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'supabase',
    name: 'Supabase',
    description: '官方 Supabase MCP：管理表结构、迁移脚本、Edge Functions 与日志。',
    category: 'data',
    sourceLabel: 'Supabase 官方',
    repoUrl: 'https://github.com/supabase-community/supabase-mcp',
    badge: '官方',
    tags: ['supabase', 'postgres', '数据库', '云服务'],
    iconKey: 'supabase',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@supabase/mcp-server-supabase@latest'],
      fields: [
        {
          key: 'SUPABASE_ACCESS_TOKEN',
          label: 'Supabase Access Token',
          placeholder: 'sbp_xxxxxxxx',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    description: '官方 Cloudflare MCP：管理 Workers、KV、R2、D1 与部署日志。',
    category: 'data',
    sourceLabel: 'Cloudflare 官方',
    repoUrl: 'https://github.com/cloudflare/mcp-server-cloudflare',
    tags: ['cloudflare', 'workers', '云服务', '部署'],
    iconKey: 'cloud',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@cloudflare/mcp-server-cloudflare']
    }
  },
  {
    id: 'figma',
    name: 'Figma 设计稿',
    description: '读取 Figma 设计稿节点、样式变量与组件结构，高效还原前端代码。',
    category: 'design',
    sourceLabel: 'Figma 官方',
    repoUrl: 'https://github.com/figma/mcp-server-guide',
    badge: '设计',
    tags: ['figma', '设计', 'ui', '前端还原'],
    iconKey: 'figma',
    install: {
      kind: 'http',
      url: 'https://mcp.figma.com/mcp'
    }
  },
  {
    id: 'excalidraw',
    name: 'Excalidraw 手绘图表',
    description: '通过自然语言生成和编辑架构图、流程图与白板草图。',
    category: 'design',
    sourceLabel: 'GitHub 开源 MCP',
    repoUrl: 'https://github.com/yctimlin/mcp_excalidraw',
    tags: ['excalidraw', '流程图', '架构图', '白板'],
    iconKey: 'design',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'mcp-excalidraw']
    }
  },
  {
    id: 'memory',
    name: 'Memory 知识图谱记忆',
    description: '基于本地知识图谱持久化保存跨对话实体与关系记忆。',
    category: 'productivity',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    badge: '免配置',
    tags: ['memory', '记忆', '知识图谱', '持久化'],
    iconKey: 'memory',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-memory']
    }
  },
  {
    id: 'time',
    name: 'Time 时区与时间',
    description: '提供精确当前时间与跨时区转换，解决模型时间盲区。',
    category: 'productivity',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    badge: '免配置',
    tags: ['time', '时间', '时区', '效率'],
    iconKey: 'time',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-time']
    }
  }
]
