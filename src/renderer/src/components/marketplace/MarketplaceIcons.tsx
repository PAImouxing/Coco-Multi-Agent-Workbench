import {
  Blocks,
  BookOpen,
  Bot,
  Brain,
  Bug,
  CheckCircle2,
  Clock,
  Cloud,
  Code2,
  Database,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  Layers,
  Lightbulb,
  ListChecks,
  MessageSquare,
  Palette,
  Search,
  ShieldAlert,
  Sparkles,
  TestTube2,
  Workflow
} from 'lucide-react'

export function MarketplaceItemIcon({ iconKey }: { iconKey: string }): React.JSX.Element {
  const cls = 'size-5 text-foreground/80'
  switch (iconKey) {
    case 'feishu':
    case 'dingtalk':
    case 'slack':
      return <MessageSquare className={cls} />
    case 'notion':
    case 'doc':
      return <FileText className={cls} />
    case 'linear':
    case 'plan':
      return <ListChecks className={cls} />
    case 'github':
    case 'git':
      return <GitBranch className={cls} />
    case 'context7':
    case 'book':
      return <BookOpen className={cls} />
    case 'thinking':
    case 'memory':
      return <Brain className={cls} />
    case 'filesystem':
      return <FolderOpen className={cls} />
    case 'playwright':
    case 'chrome':
    case 'fetch':
      return <Globe className={cls} />
    case 'search':
      return <Search className={cls} />
    case 'database':
    case 'supabase':
      return <Database className={cls} />
    case 'cloud':
      return <Cloud className={cls} />
    case 'sentry':
      return <ShieldAlert className={cls} />
    case 'figma':
    case 'design':
      return <Palette className={cls} />
    case 'time':
      return <Clock className={cls} />
    case 'bug':
      return <Bug className={cls} />
    case 'test':
      return <TestTube2 className={cls} />
    case 'check':
      return <CheckCircle2 className={cls} />
    case 'idea':
      return <Lightbulb className={cls} />
    case 'code':
      return <Code2 className={cls} />
    case 'workflow':
      return <Workflow className={cls} />
    case 'layers':
      return <Layers className={cls} />
    case 'bot':
      return <Bot className={cls} />
    case 'sparkles':
      return <Sparkles className={cls} />
    default:
      return <Blocks className={cls} />
  }
}
