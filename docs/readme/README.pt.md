<h1 align="center">
  <a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench"><img src="../../resources/build/icon.png" alt="Coco" width="64" valign="middle" /></a> Coco
</h1>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-08C?style=flat" alt="License: MIT" />
  <img src="https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-4493F8?style=flat-square" alt="Supported platforms: macOS, Windows, and Linux" />
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="README.zh-CN.md">中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.pt.md">Português</a> · <a href="README.tr.md">Türkçe</a> · <a href="README.ru.md">Русский</a></sub>
</p>

<p align="center"><em>Esta página foi traduzida automaticamente e pode precisar de revisão nativa.</em></p>

<h2 align="center">Bots dentro do seu IDE de agentes.</h2>

<p align="center">
Coco é uma bancada de trabalho multiagente privada, customizada e redesenhada a partir do código-base do <a href="https://github.com/stablyai/orca">Orca</a>. Traga seu Claude Code ou Codex, suas máquinas locais ou remotas e suas ferramentas. Peça tarefas pelo Slack ou celular; quando precisar da sua intervenção, está a uma aba de distância.
</p>

<h3 align="center"><a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases"><ins>Baixar Coco</ins></a></h3>

<p align="center">
  <img src="../assets/readme-hero.jpg" alt="Coco desktop app with a coordinator agent running worker agents in parallel workspaces, and the Coco mobile app in the corner" width="960" />
</p>

## Recursos

<table>
<tr>
<td width="50%" valign="middle">

### Coco Bots

Peça a um bot no Slack, Linear ou GitHub para corrigir um bug e volte a um pull request testado. Ele roda no seu próprio Claude Code ou Codex. Abra o worktree no Coco para revisar ou assumir o controle.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/bots.webp" type="image/webp"><img src="../assets/readme-features/bots.poster.jpg" alt="A bot in Coco that fixed a checkout bug with two workers, linked the pull request, and is waiting on a question under Needs you" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Chat ou Terminal

Execute qualquer agente na interface de chat ou como CLI cru, e mova uma conversa entre os dois sem perder o contexto.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/chat-or-terminal.webp" type="image/webp"><img src="../assets/readme-features/chat-or-terminal.poster.jpg" alt="The same agent conversation in Chat UI and in the terminal, side by side" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Orquestrar agentes

Delegue uma tarefa grande a um agente. Ele divide o trabalho, inicia agentes trabalhadores em seus próprios workspaces e traz os resultados de volta.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orchestration.webp" type="image/webp"><img src="../assets/readme-features/orchestration.poster.jpg" alt="A coordinator agent splitting a task between two worker agents and reporting their results" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Executar em qualquer lugar

Pareie um servidor Coco remoto, trabalhe em qualquer host SSH ou dê a um worktree sua própria VM na nuvem. Os agentes continuam rodando quando o notebook dorme.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/remote.webp" type="image/webp"><img src="../assets/readme-features/remote.poster.jpg" alt="Choosing which machine a new worktree runs on, from this computer to an SSH host or a per-workspace environment" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Aplicativo móvel

Pareie o Coco com o aplicativo móvel para ser avisado quando um agente precisar de você, responder no chat e manter o trabalho andando em qualquer máquina fora da mesa.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/mobile-companion.webp" type="image/webp"><img src="../assets/readme-features/mobile-companion.poster.jpg" alt="The Coco mobile app getting a notification that Claude needs input, opening the session, and replying so the agent opens the PR" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Revisar saídas de IA

Revise diffs, deixe notas nas linhas exatas alteradas e envie feedback focado de volta ao agente.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/annotate-ai-diffs.webp" type="image/webp"><img src="../assets/readme-features/annotate-ai-diffs.poster.jpg" alt="A note on a changed diff line sent back to the agent" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Integração com Git

Redija mensagens de commit e pull requests a partir do diff, e devolva checagens falhas ou comentários de revisão ao agente para corrigir.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/git-integration.webp" type="image/webp"><img src="../assets/readme-features/git-integration.poster.jpg" alt="Drafting a commit and pull request, then sending a review comment back to the agent" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Worktrees paralelos

Divida tarefas rapidamente em ambientes isolados, para que vários agentes trabalhem lado a lado sem interferir.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/parallel-worktrees.webp" type="image/webp"><img src="../assets/readme-features/parallel-worktrees.poster.jpg" alt="Creating a new worktree with its own agent next to other running worktrees" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Modo design

Clique em qualquer elemento no navegador do Coco para copiar HTML, estilos e seletor, e cole no chat do agente.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/design-mode.webp" type="image/webp"><img src="../assets/readme-features/design-mode.poster.jpg" alt="Picking a button in Coco's browser and sending it to the agent's chat" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### GitHub e Linear nativos

Veja suas tarefas do GitHub e Linear em um só lugar e, quando pronto, abra um workspace para cada uma.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/github-linear-tasks.webp" type="image/webp"><img src="../assets/readme-features/github-linear-tasks.poster.jpg" alt="GitHub and Linear issues in Coco, with a workspace started from a Linear issue" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Coco CLI

Tudo o que você faz no Coco, seus agentes também fazem: criar worktrees, iniciar workers, controlar navegador e apps de desktop e agendar automações, tudo pela linha de comando.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orca-cli.webp" type="image/webp"><img src="../assets/readme-features/orca-cli.poster.jpg" alt="An agent running the CLI to create a worker in a new worktree" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Plugins

Temas, editores, idiomas e painéis da comunidade, instalados com um clique.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/plugins.webp" type="image/webp"><img src="../assets/readme-features/plugins.poster.jpg" alt="Installing a theme from the plugin catalog" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Dividir qualquer coisa

Coloque agentes, terminais, navegadores e diffs em painéis divididos moldados à tarefa.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/split-anything.webp" type="image/webp"><img src="../assets/readme-features/split-anything.poster.jpg" alt="Dragging tabs into split panes with an agent, browser, terminal, and diff" width="100%" /></picture>
</td>
</tr>
</table>

**Também incluso:**

- **Bot Schedules &amp; Triggers**: execute um bot todo dia útil às 9, ou quando uma pull request abrir, uma checagem falhar ou um webhook disparar.
- **Bot Memory in Markdown**: a alma e a memória do bot são arquivos Markdown simples (`SOUL.md`, `MEMORY.md`) que você pode ler e editar.
- **Drag Files to Agents**: arraste arquivos do explorador ou imagens da área de trabalho direto para o prompt do agente.
- **Jump Anywhere**: um atalho salta para qualquer workspace ou aba em todos os repositórios e hosts.
- **Rich Previews**: abra imagens, PDFs e Markdown no workspace, ao lado do agente que os criou.
- **Mobile Emulator**: execute um simulador iOS ou emulador Android ao lado do agente, e deixe-o tocar, digitar e verificar seu próprio trabalho.
- **Dictation**: pressione um atalho e fale; Coco digita o que você diz no prompt ou terminal do agente.
- **Usage &amp; Accounts**: veja quanto dos limites do agente você usou e quando resetam, e troque de conta sem sair.
- **Automations**: agende prompts em qualquer repositório: atualizações noturnas de dependências, triagem semanal, limpeza de testes instáveis.
- **Computer Use**: quando não há CLI ou API, os agentes podem ver e dirigir apps de desktop e navegadores externos.
- **Release notes**: as mudanças próprias do Coco estão no [CHANGELOG](../../CHANGELOG.md).

---

## Agentes compatíveis

**Qualquer agente CLI** é compatível: se roda em um terminal, roda no Coco.

<p>
  <a href="https://docs.anthropic.com/claude/docs/claude-code"><kbd><img src="../assets/claude-logo.svg" alt="Claude Code logo" width="16" valign="middle" /> Claude Code</kbd></a> &nbsp;
  <a href="https://github.com/openai/codex"><kbd><img src="https://www.google.com/s2/favicons?domain=openai.com&sz=64" alt="Codex logo" width="16" valign="middle" /> Codex</kbd></a> &nbsp;
  <a href="https://x.ai/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=x.ai&sz=64" alt="Grok logo" width="16" valign="middle" /> Grok</kbd></a> &nbsp;
  <a href="https://cursor.com/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=cursor.com&sz=64" alt="Cursor logo" width="16" valign="middle" /> Cursor</kbd></a> &nbsp;
  <a href="https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli"><kbd><img src="https://www.google.com/s2/favicons?domain=github.com&sz=64" alt="GitHub Copilot logo" width="16" valign="middle" /> GitHub Copilot</kbd></a> &nbsp;
  <a href="https://dev.meta.ai/docs/muse-code"><kbd><img src="../../src/shared/agent-icons/muse.png" alt="Muse logo" width="16" valign="middle" /> Muse</kbd></a> &nbsp;
  <a href="https://deepseek-harness.github.io/deepseek-harness/"><kbd><img src="../../src/shared/agent-icons/dsh.png" alt="DeepSeek Harness logo" width="16" valign="middle" /> DeepSeek Harness</kbd></a> &nbsp;
  <a href="https://zcode.z.ai/en/docs"><kbd><img src="../../src/shared/agent-icons/zcode.png" alt="ZCode logo" width="16" valign="middle" /> ZCode</kbd></a> &nbsp;
  <a href="https://opencode.ai/docs/cli/"><kbd><img src="https://www.google.com/s2/favicons?domain=opencode.ai&sz=64" alt="OpenCode logo" width="16" valign="middle" /> OpenCode</kbd></a> &nbsp;
  <a href="https://ampcode.com/manual#install"><kbd><img src="https://www.google.com/s2/favicons?domain=ampcode.com&sz=64" alt="Amp logo" width="16" valign="middle" /> Amp</kbd></a> &nbsp;
  <a href="https://openclaude.gitlawb.com/"><kbd><img src="../../resources/openclaude-logo.png" alt="OpenClaude logo" width="16" valign="middle" /> OpenClaude</kbd></a> &nbsp;
  <a href="https://antigravity.google/docs/getting-started?tab=cli"><kbd><img src="https://www.google.com/s2/favicons?domain=antigravity.google&sz=64" alt="Antigravity logo" width="16" valign="middle" /> Antigravity</kbd></a> &nbsp;
  <a href="https://pi.dev"><kbd><img src="https://pi.dev/favicon.svg" alt="Pi logo" width="16" valign="middle" /> Pi</kbd></a> &nbsp;
  <a href="https://omp.sh"><kbd><img src="https://omp.sh/favicon.svg" alt="oh-my-pi logo" width="16" valign="middle" /> oh-my-pi</kbd></a> &nbsp;
  <a href="https://hermes-agent.nousresearch.com/docs/"><kbd><img src="https://www.google.com/s2/favicons?domain=nousresearch.com&sz=64" alt="Hermes Agent logo" width="16" valign="middle" /> Hermes Agent</kbd></a> &nbsp;
  <a href="https://devin.ai/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=devin.ai&sz=64" alt="Devin logo" width="16" valign="middle" /> Devin</kbd></a> &nbsp;
  <a href="https://goose-docs.ai/docs/quickstart/"><kbd><img src="https://www.google.com/s2/favicons?domain=goose-docs.ai&sz=64" alt="Goose logo" width="16" valign="middle" /> Goose</kbd></a> &nbsp;
  <a href="https://docs.augmentcode.com/cli/overview"><kbd><img src="https://www.google.com/s2/favicons?domain=augmentcode.com&sz=64" alt="Auggie logo" width="16" valign="middle" /> Auggie</kbd></a> &nbsp;
  <a href="https://github.com/autohandai/code-cli"><kbd><img src="https://www.google.com/s2/favicons?domain=autohand.ai&sz=64" alt="Autohand Code logo" width="16" valign="middle" /> Autohand Code</kbd></a> &nbsp;
  <a href="https://github.com/charmbracelet/crush"><kbd><img src="https://www.google.com/s2/favicons?domain=charm.sh&sz=64" alt="Charm logo" width="16" valign="middle" /> Charm</kbd></a> &nbsp;
  <a href="https://docs.cline.bot/cline-cli/overview"><kbd><img src="https://www.google.com/s2/favicons?domain=cline.bot&sz=64" alt="Cline logo" width="16" valign="middle" /> Cline</kbd></a> &nbsp;
  <a href="https://www.codebuddy.ai/cli"><kbd><img src="https://www.google.com/s2/favicons?domain=codebuddy.ai&sz=64" alt="CodeBuddy logo" width="16" valign="middle" /> CodeBuddy</kbd></a> &nbsp;
  <a href="https://www.codebuff.com/docs/help/quick-start"><kbd><img src="https://www.google.com/s2/favicons?domain=codebuff.com&sz=64" alt="Codebuff logo" width="16" valign="middle" /> Codebuff</kbd></a> &nbsp;
  <a href="https://freebuff.com"><kbd><img src="../../src/shared/agent-icons/freebuff.png" alt="Freebuff logo" width="16" valign="middle" /> Freebuff</kbd></a> &nbsp;
  <a href="https://commandcode.ai/docs/quickstart"><kbd><img src="https://www.google.com/s2/favicons?domain=commandcode.ai&sz=64" alt="Command Code logo" width="16" valign="middle" /> Command Code</kbd></a> &nbsp;
  <a href="https://docs.continue.dev/cli/quickstart"><kbd><img src="https://www.google.com/s2/favicons?domain=continue.dev&sz=64" alt="Continue logo" width="16" valign="middle" /> Continue</kbd></a> &nbsp;
  <a href="https://docs.factory.ai/cli/getting-started/quickstart"><kbd><img src="../assets/droid-logo.svg" alt="Droid logo" width="16" valign="middle" /> Droid</kbd></a> &nbsp;
  <a href="https://kilo.ai/docs/cli"><kbd><img src="https://raw.githubusercontent.com/Kilo-Org/kilocode/main/packages/kilo-vscode/assets/icons/kilo-light.svg" alt="Kilocode logo" width="16" valign="middle" /> Kilocode</kbd></a> &nbsp;
  <a href="https://www.kimi.com/code/docs/en/kimi-code-cli/getting-started.html"><kbd><img src="https://www.google.com/s2/favicons?domain=moonshot.cn&sz=64" alt="Kimi logo" width="16" valign="middle" /> Kimi</kbd></a> &nbsp;
  <a href="https://kiro.dev/docs/cli/"><kbd><img src="https://www.google.com/s2/favicons?domain=kiro.dev&sz=64" alt="Kiro logo" width="16" valign="middle" /> Kiro</kbd></a> &nbsp;
  <a href="https://github.com/mistralai/mistral-vibe"><kbd><img src="https://www.google.com/s2/favicons?domain=mistral.ai&sz=64" alt="Mistral Vibe logo" width="16" valign="middle" /> Mistral Vibe</kbd></a> &nbsp;
  <a href="https://github.com/QwenLM/qwen-code"><kbd><img src="https://www.google.com/s2/favicons?domain=qwenlm.github.io&sz=64" alt="Qwen Code logo" width="16" valign="middle" /> Qwen Code</kbd></a> &nbsp;
  <a href="https://support.atlassian.com/rovo/docs/install-and-run-rovo-dev-cli-on-your-device/"><kbd><img src="https://www.google.com/s2/favicons?domain=atlassian.com&sz=64" alt="Rovo Dev logo" width="16" valign="middle" /> Rovo Dev</kbd></a>
  <kbd>+ qualquer agente CLI</kbd>
</p>

---

## Instalação

### Desktop — macOS, Windows, Linux

Os produtos compilados são publicados na [página de Releases](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases) deste repositório.

---

## Comunidade e suporte

- **Feedback:** falta algum recurso? Abra uma [issue](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/issues) neste repositório.
- **Apoie:** [Marque com Star](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench) este repositório para acompanhar os lançamentos.

---

## Desenvolvimento

Para contribuir ou executar localmente, consulte o guia [CONTRIBUTING.md](../../.github/CONTRIBUTING.md).

## License

Coco é uma compilação personalizada baseada no projeto ascendente [Orca](https://github.com/stablyai/orca) e é software livre sob a [licença MIT](../../LICENSE). Os direitos autorais do projeto ascendente pertencem aos autores originais.
