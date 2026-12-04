import type { CocoPluginMarketItem } from './coco-marketplace-types'

export const COCO_PLUGIN_MARKET_OFFICE_AND_DEV: readonly CocoPluginMarketItem[] = [
  {
    id: 'feishu',
    name: '飞书 / Lark',
    description: '读写飞书云文档、多维表格与群消息，联动企业协作工作流。',
    category: 'office',
    sourceLabel: 'GitHub 开源 MCP',
    repoUrl: 'https://github.com/csooner/feishu-mcp-server',
    badge: '热门',
    featured: true,
    tags: ['飞书', 'feishu', 'lark', '办公', '文档', '多维表格'],
    iconKey: 'feishu',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'feishu-mcp'],
      fields: [
        {
          key: 'FEISHU_APP_ID',
          label: 'Feishu App ID',
          placeholder: 'cli_xxxxxxxxxxxx',
          required: true,
          target: 'env'
        },
        {
          key: 'FEISHU_APP_SECRET',
          label: 'Feishu App Secret',
          placeholder: '输入应用密钥',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'dingtalk',
    name: '钉钉 DingTalk',
    description: '连接钉钉企业群通知、日程、文档与工作台消息能力。',
    category: 'office',
    sourceLabel: 'GitHub 开源 MCP',
    repoUrl: 'https://github.com/1lib/mcp-server-dingtalk',
    badge: '办公',
    featured: true,
    tags: ['钉钉', 'dingtalk', '办公', '通知', '协作'],
    iconKey: 'dingtalk',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'mcp-server-dingtalk'],
      fields: [
        {
          key: 'DINGTALK_APP_KEY',
          label: 'App Key',
          placeholder: '输入钉钉 AppKey',
          required: true,
          target: 'env'
        },
        {
          key: 'DINGTALK_APP_SECRET',
          label: 'App Secret',
          placeholder: '输入钉钉 AppSecret',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'notion',
    name: 'Notion',
    description: '官方 Notion MCP：检索知识库、创建与更新页面和数据库记录。',
    category: 'office',
    sourceLabel: 'makenotion 官方',
    repoUrl: 'https://github.com/makenotion/notion-mcp-server',
    badge: '官方',
    featured: true,
    tags: ['notion', '笔记', '知识库', '文档', '数据库'],
    iconKey: 'notion',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@notionhq/notion-mcp-server'],
      fields: [
        {
          key: 'NOTION_TOKEN',
          label: 'Notion Integration Token',
          placeholder: 'ntn_xxxxxxxxxxxx',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'slack',
    name: 'Slack',
    description: '读取频道消息、回复线程与检索团队历史讨论。',
    category: 'office',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    tags: ['slack', '聊天', '团队', '消息'],
    iconKey: 'slack',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-slack'],
      fields: [
        {
          key: 'SLACK_BOT_TOKEN',
          label: 'Slack Bot Token',
          placeholder: 'xoxb-xxxxxxxx',
          required: true,
          secret: true,
          target: 'env'
        },
        {
          key: 'SLACK_TEAM_ID',
          label: 'Team ID',
          placeholder: 'T01234567',
          required: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'linear',
    name: 'Linear',
    description: '管理研发 Issue、迭代周期、项目进度与状态流转。',
    category: 'office',
    sourceLabel: 'Linear 官方 MCP',
    repoUrl: 'https://github.com/linear/linear',
    tags: ['linear', '任务', '项目管理', 'issue'],
    iconKey: 'linear',
    install: {
      kind: 'http',
      url: 'https://mcp.linear.app/mcp'
    }
  },
  {
    id: 'github',
    name: 'GitHub',
    description: '官方 GitHub MCP：查询仓库、PR、Issue、代码搜索与工作流状态。',
    category: 'dev',
    sourceLabel: 'GitHub 官方',
    repoUrl: 'https://github.com/github/github-mcp-server',
    badge: '官方',
    featured: true,
    tags: ['github', 'git', 'pr', 'issue', '代码'],
    iconKey: 'github',
    install: {
      kind: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      fields: [
        {
          key: 'Authorization',
          label: 'GitHub PAT Token',
          placeholder: 'ghp_xxxxxxxxxxxx',
          required: true,
          secret: true,
          target: 'header',
          headerPrefix: 'Bearer '
        }
      ]
    }
  },
  {
    id: 'context7',
    name: 'Context7 实时文档',
    description: '实时拉取 React、Next.js、Tailwind 等数千个开源库最新版本文档。',
    category: 'dev',
    sourceLabel: 'Upstash 官方',
    repoUrl: 'https://github.com/upstash/context7',
    badge: '免配置',
    featured: true,
    tags: ['context7', '文档', 'api', 'react', 'nextjs', '研发'],
    iconKey: 'context7',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@upstash/context7-mcp']
    }
  },
  {
    id: 'sequential-thinking',
    name: 'Sequential Thinking',
    description: 'MCP 官方结构化深度推理工具，适合复杂架构拆解与多步排错。',
    category: 'dev',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    badge: '免配置',
    tags: ['thinking', '推理', '思考', '架构'],
    iconKey: 'thinking',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-sequential-thinking']
    }
  },
  {
    id: 'filesystem',
    name: 'Filesystem 文件系统',
    description: '安全授权指定目录的文件读写、检索与目录树分析能力。',
    category: 'dev',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    tags: ['filesystem', '文件', '本地', '读写'],
    iconKey: 'filesystem',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '.']
    }
  },
  {
    id: 'sentry',
    name: 'Sentry 错误监控',
    description: '拉取线上报错堆栈与 Issue 上下文，辅助代理快速定位根因。',
    category: 'dev',
    sourceLabel: 'Sentry 官方',
    repoUrl: 'https://github.com/getsentry/sentry-mcp',
    tags: ['sentry', '报错', '监控', '日志'],
    iconKey: 'sentry',
    install: {
      kind: 'http',
      url: 'https://mcp.sentry.dev/mcp'
    }
  }
]
