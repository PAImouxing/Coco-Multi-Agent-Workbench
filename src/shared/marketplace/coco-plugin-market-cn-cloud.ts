import type { CocoPluginMarketItem } from './coco-marketplace-types'

export const COCO_PLUGIN_MARKET_CN_CLOUD: readonly CocoPluginMarketItem[] = [
  {
    id: 'volcengine-ark',
    name: '火山引擎（官方 MCP 套件）',
    description:
      '字节跳动火山引擎官方开源 MCP，覆盖火山方舟知识库（Viking）、TOS 对象存储与音视频服务。',
    category: 'cn-platform',
    sourceLabel: 'volcengine 官方',
    repoUrl: 'https://github.com/volcengine/mcp-server',
    badge: '官方',
    featured: true,
    tags: ['火山引擎', '豆包', 'volcengine', '知识库', '云服务'],
    iconKey: 'cloud',
    install: {
      kind: 'stdio',
      command: 'uvx',
      args: ['mcp-server-tos'],
      fields: [
        {
          key: 'VOLCENGINE_ACCESS_KEY',
          label: 'Access Key ID',
          placeholder: '输入火山引擎 AccessKey',
          required: true,
          target: 'env'
        },
        {
          key: 'VOLCENGINE_SECRET_KEY',
          label: 'Secret Access Key',
          placeholder: '输入火山引擎 SecretKey',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'deepseek-thinker',
    name: 'DeepSeek 深度推理 MCP',
    description: '通过官方 DeepSeek API 将 R1/V3 深度思考链（CoT）作为独立推理顾问接入任意对话。',
    category: 'productivity',
    sourceLabel: 'DeepSeek API MCP',
    repoUrl: 'https://github.com/ruixingshi/deepseek-thinker-mcp',
    badge: 'AI 推理',
    featured: true,
    tags: ['deepseek', 'r1', '推理', '思维链', 'ai'],
    iconKey: 'thinking',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'deepseek-thinker-mcp'],
      fields: [
        {
          key: 'API_KEY',
          label: 'DeepSeek API Key',
          placeholder: 'sk-xxxxxxxxxxxxxxxx',
          required: true,
          secret: true,
          target: 'env'
        },
        {
          key: 'BASE_URL',
          label: 'API Base URL（可选）',
          placeholder: 'https://api.deepseek.com',
          required: false,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'modelscope-official',
    name: '魔搭社区 ModelScope（官方）',
    description: '阿里魔搭社区官方 MCP：一站式检索开源模型、数据集、论文与创空间 AIGC 能力。',
    category: 'cn-platform',
    sourceLabel: 'modelscope 官方',
    repoUrl: 'https://github.com/modelscope/modelscope_hub',
    badge: '官方',
    tags: ['魔搭', 'modelscope', '模型', '数据集', 'ai'],
    iconKey: 'bot',
    install: {
      kind: 'stdio',
      command: 'uvx',
      args: ['modelscope-mcp-server'],
      fields: [
        {
          key: 'MODELSCOPE_API_TOKEN',
          label: 'ModelScope Access Token',
          placeholder: '输入魔搭社区个人访问令牌',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'aliyun-ops',
    name: '阿里云运维（官方 MCP）',
    description: '阿里云官方开源 MCP：安全查询与管理 ECS、RDS、OSS、VPC 与云监控告警。',
    category: 'data',
    sourceLabel: 'aliyun 官方',
    repoUrl: 'https://github.com/aliyun/alibaba-cloud-ops-mcp-server',
    badge: '官方',
    tags: ['阿里云', 'aliyun', 'ecs', 'oss', '云运维'],
    iconKey: 'cloud',
    install: {
      kind: 'stdio',
      command: 'uvx',
      args: ['alibaba-cloud-ops-mcp-server@latest'],
      fields: [
        {
          key: 'ALIBABA_CLOUD_ACCESS_KEY_ID',
          label: 'AccessKey ID',
          placeholder: 'LTAIxxxxxxxxxxxx',
          required: true,
          target: 'env'
        },
        {
          key: 'ALIBABA_CLOUD_ACCESS_KEY_SECRET',
          label: 'AccessKey Secret',
          placeholder: '输入阿里云 RAM 子账号密钥',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'aliyun-devops',
    name: '阿里云云效 DevOps（官方）',
    description: '阿里云云效官方 MCP：读取需求与缺陷、管理代码库与合并请求（MR）、触发流水线。',
    category: 'dev',
    sourceLabel: 'aliyun 官方',
    repoUrl: 'https://github.com/aliyun/alibabacloud-devops-mcp-server',
    badge: '官方',
    tags: ['云效', 'devops', '阿里云', '研发', 'mr'],
    iconKey: 'git',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'alibabacloud-devops-mcp-server'],
      fields: [
        {
          key: 'YUNXIAO_ACCESS_TOKEN',
          label: '云效个人访问令牌',
          placeholder: 'pt-xxxxxxxxxxxxxxxx',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'alipay-official',
    name: '支付宝开放平台（官方）',
    description: '支付宝官方 MCP：标准接入交易创建、订单查询与退款对账等开放平台商业支付能力。',
    category: 'cn-platform',
    sourceLabel: 'alipay 官方',
    repoUrl: 'https://github.com/alipay/global-alipayplus-mcp',
    badge: '官方',
    tags: ['支付宝', 'alipay', '支付', '财税', '开放平台'],
    iconKey: 'check',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@alipay/mcp-server-alipay'],
      fields: [
        {
          key: 'AP_APP_ID',
          label: '支付宝 App ID',
          placeholder: '2021xxxxxxxxxxxx',
          required: true,
          target: 'env'
        },
        {
          key: 'AP_APP_KEY',
          label: '应用私钥',
          placeholder: '输入应用 RSA2 私钥',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'workbuddy-cli',
    name: 'WorkBuddy CLI 协同桥接',
    description: '通过官方 workbuddy/codebuddy CLI 封装为标准 MCP，与本机已装 WorkBuddy 合规协同。',
    category: 'productivity',
    sourceLabel: 'CLI 桥接 MCP',
    repoUrl: 'https://github.com/LinHaiJ/workbuddy-mcp',
    badge: '协同',
    tags: ['workbuddy', 'codebuddy', 'cli', '多代理', '协同'],
    iconKey: 'workflow',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'workbuddy-mcp']
    }
  },
  {
    id: 'sqlite-official',
    name: 'SQLite 本地数据库',
    description: '官方参考 SQLite MCP：直接查询本地 .db 数据库、查看表结构与运行统计分析 SQL。',
    category: 'data',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    tags: ['sqlite', 'sql', '数据库', '本地分析'],
    iconKey: 'database',
    install: {
      kind: 'stdio',
      command: 'uvx',
      args: ['mcp-server-sqlite', '--db-path', './data.db']
    }
  },
  {
    id: 'git-official',
    name: 'Git 本地仓库（官方）',
    description: '官方参考 Git MCP：读取提交历史、分支差异、Blame 归因与暂存区状态。',
    category: 'dev',
    sourceLabel: 'MCP 官方参考',
    repoUrl: 'https://github.com/modelcontextprotocol/servers',
    tags: ['git', '版本控制', 'diff', '研发'],
    iconKey: 'git',
    install: {
      kind: 'stdio',
      command: 'uvx',
      args: ['mcp-server-git']
    }
  }
]
