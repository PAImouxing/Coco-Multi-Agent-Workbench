import type { CocoPluginMarketItem } from './coco-marketplace-types'

export const COCO_PLUGIN_MARKET_CN_PLATFORM: readonly CocoPluginMarketItem[] = [
  {
    id: 'wecom-bot',
    name: '企业微信机器人',
    description: '基于企业微信官方群机器人 Webhook，推送 Markdown 汇报、图片、文件与模板卡片。',
    category: 'cn-platform',
    sourceLabel: '官方 Webhook MCP',
    repoUrl: 'https://github.com/loonghao/wecom-bot-mcp-server',
    badge: '微信生态',
    featured: true,
    tags: ['企业微信', 'wecom', '微信', 'webhook', '通知', '办公'],
    iconKey: 'feishu',
    install: {
      kind: 'stdio',
      command: 'uvx',
      args: ['wecom-bot-mcp-server'],
      fields: [
        {
          key: 'WECOM_WEBHOOK_URL',
          label: '群机器人 Webhook URL',
          placeholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'wechat-mp',
    name: '微信公众号（官方 API）',
    description: '接入微信公众平台官方 AppID/AppSecret，支持素材上传、图文草稿箱管理与发布准备。',
    category: 'cn-platform',
    sourceLabel: '官方开放平台 API',
    repoUrl: 'https://github.com/qiangmzsx/wechat-mcp',
    badge: '微信生态',
    featured: true,
    tags: ['微信公众号', '微信', 'mp', '草稿箱', '自媒体', '内容'],
    iconKey: 'doc',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@xihe-lab/wechat-mp-mcp-server@latest'],
      fields: [
        {
          key: 'WECHAT_APP_ID',
          label: '公众号 AppID',
          placeholder: 'wx1234567890abcdef',
          required: true,
          target: 'env'
        },
        {
          key: 'WECHAT_APP_SECRET',
          label: '公众号 AppSecret',
          placeholder: '输入公众号开发者密钥（需配置 IP 白名单）',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'bilibili-open',
    name: '哔哩哔哩（官方开放平台）',
    description:
      '合规优先的 B站官方开放平台 MCP，走官方 OAuth 2.0 与 HMAC-SHA256 签名接入授权账号。',
    category: 'cn-platform',
    sourceLabel: 'B站开放平台 OAuth',
    repoUrl: 'https://github.com/nameefef/bilibili-mcp',
    badge: '合规官方',
    featured: true,
    tags: ['bilibili', 'b站', '哔哩哔哩', '视频', '开放平台'],
    iconKey: 'sparkles',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'bilibili-mcp'],
      fields: [
        {
          key: 'BILIBILI_CLIENT_ID',
          label: '开放平台 Client ID',
          placeholder: '输入 B站开放平台应用 Client ID',
          required: true,
          target: 'env'
        },
        {
          key: 'BILIBILI_CLIENT_SECRET',
          label: '开放平台 Client Secret',
          placeholder: '输入应用密钥',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'lark-openapi',
    name: '飞书官方 OpenAPI MCP',
    description: '飞书/Lark 官方维护的 OpenAPI MCP：全量覆盖云文档、多维表格、日历、群聊与审批。',
    category: 'cn-platform',
    sourceLabel: 'larksuite 官方',
    repoUrl: 'https://github.com/larksuite/lark-openapi-mcp',
    badge: '官方',
    featured: true,
    tags: ['飞书', 'lark', '官方', '文档', '多维表格', '日历'],
    iconKey: 'feishu',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@larksuiteoapi/lark-mcp', 'mcp'],
      fields: [
        {
          key: 'LARK_APP_ID',
          label: '飞书 App ID',
          placeholder: 'cli_xxxxxxxxxxxx',
          required: true,
          target: 'env'
        },
        {
          key: 'LARK_APP_SECRET',
          label: '飞书 App Secret',
          placeholder: '输入飞书自建应用密钥',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'amap-maps',
    name: '高德地图（官方 MCP）',
    description: '高德开放平台官方 MCP：地理编码、周边 POI 检索、驾车/公交路线规划与实时天气。',
    category: 'cn-platform',
    sourceLabel: '高德开放平台',
    repoUrl: 'https://github.com/sugarforever/amap-mcp-server',
    badge: '官方',
    featured: true,
    tags: ['高德地图', 'amap', '地图', '出行', '天气', 'poi'],
    iconKey: 'search',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@amap/amap-maps-mcp-server'],
      fields: [
        {
          key: 'AMAP_MAPS_API_KEY',
          label: '高德 Web 服务 Key',
          placeholder: '输入高德开放平台 API Key',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'baidu-maps',
    name: '百度地图（官方 MCP）',
    description: '百度地图官方 MCP：地点搜索、逆地理编码、驾车/骑行/步行导航与城市天气查询。',
    category: 'cn-platform',
    sourceLabel: 'baidu-maps 官方',
    repoUrl: 'https://github.com/baidu-maps/mcp',
    badge: '官方',
    tags: ['百度地图', 'baidu', '地图', '出行', '天气', 'lbs'],
    iconKey: 'search',
    install: {
      kind: 'stdio',
      command: 'npx',
      args: ['-y', '@baidumap/mcp-server-baidu-map'],
      fields: [
        {
          key: 'BAIDU_MAP_API_KEY',
          label: '百度地图 AK',
          placeholder: '输入百度地图开放平台服务端 AK',
          required: true,
          secret: true,
          target: 'env'
        }
      ]
    }
  },
  {
    id: 'tencent-maps',
    name: '腾讯位置服务（官方远程 MCP）',
    description: '腾讯地图官方托管远程 MCP，免本地进程直接调用地址解析、POI 检索与路线规划。',
    category: 'cn-platform',
    sourceLabel: '腾讯位置服务官方',
    repoUrl: 'https://github.com/TencentLBS/tencentmap-webservice-skill',
    badge: '官方',
    tags: ['腾讯地图', 'lbs', '地图', '远程mcp', '出行'],
    iconKey: 'search',
    install: {
      kind: 'http',
      url: 'https://mcp.map.qq.com/mcp',
      fields: [
        {
          key: 'Authorization',
          label: '腾讯位置服务 Key',
          placeholder: '输入腾讯位置服务 API Key',
          required: true,
          secret: true,
          target: 'header',
          headerPrefix: 'Bearer '
        }
      ]
    }
  }
]
