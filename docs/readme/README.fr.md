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

<p align="center"><em>Cette page est traduite automatiquement et peut nécessiter une relecture native.</em></p>

<h2 align="center">Des Bots dans votre IDE agent.</h2>

<p align="center">
Coco est un poste de travail multi-agent privé, personnalisé et renommé à partir du code source d'<a href="https://github.com/stablyai/orca">Orca</a>. Apportez votre Claude Code ou Codex, vos machines locales ou distantes et vos outils. Lancez des tâches depuis Slack ou le mobile ; dès que votre intervention est requise, l'agent est à un onglet de distance.
</p>

<h3 align="center"><a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases"><ins>Télécharger Coco</ins></a></h3>

<p align="center">
  <img src="../assets/readme-hero.jpg" alt="Coco desktop app with a coordinator agent running worker agents in parallel workspaces, and the Coco mobile app in the corner" width="960" />
</p>

## Fonctionnalités

<table>
<tr>
<td width="50%" valign="middle">

### Coco Bots

Demandez à un bot sur Slack, Linear ou GitHub de corriger un bug, et revenez à une pull request testée. Il tourne sur votre propre Claude Code ou Codex. Ouvrez son worktree dans Coco pour relire ou prendre la main.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/bots.webp" type="image/webp"><img src="../assets/readme-features/bots.poster.jpg" alt="A bot in Coco that fixed a checkout bug with two workers, linked the pull request, and is waiting on a question under Needs you" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Chat ou Terminal

Lancez tout agent dans l'interface de chat ou en CLI brut, et déplacez une conversation entre les deux sans perdre le contexte.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/chat-or-terminal.webp" type="image/webp"><img src="../assets/readme-features/chat-or-terminal.poster.jpg" alt="The same agent conversation in Chat UI and in the terminal, side by side" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Orchestrer les agents

Confiez une grande tâche à un agent. Il découpe le travail, lance des agents workers dans leurs propres workspaces et vous rapporte les résultats.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orchestration.webp" type="image/webp"><img src="../assets/readme-features/orchestration.poster.jpg" alt="A coordinator agent splitting a task between two worker agents and reporting their results" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Partout

Associez un serveur Coco distant, travaillez sur n'importe quel hôte SSH ou donnez à un worktree sa propre VM cloud. Vos agents continuent de tourner quand votre ordinateur portable dort.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/remote.webp" type="image/webp"><img src="../assets/readme-features/remote.poster.jpg" alt="Choosing which machine a new worktree runs on, from this computer to an SSH host or a per-workspace environment" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Application mobile

Associez Coco à l'application mobile pour être alerté quand un agent a besoin de vous, répondre dans le chat et faire avancer le travail sur vos machines quand vous êtes loin du bureau.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/mobile-companion.webp" type="image/webp"><img src="../assets/readme-features/mobile-companion.poster.jpg" alt="The Coco mobile app getting a notification that Claude needs input, opening the session, and replying so the agent opens the PR" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Relire les sorties IA

Relisez les diffs, laissez des notes sur les lignes modifiées et renvoyez un retour ciblé à l'agent.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/annotate-ai-diffs.webp" type="image/webp"><img src="../assets/readme-features/annotate-ai-diffs.poster.jpg" alt="A note on a changed diff line sent back to the agent" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Intégration Git

Rédigez les messages de commit et les pull requests depuis le diff, puis renvoyez les checks échoués ou les commentaires de revue à l'agent pour qu'il corrige.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/git-integration.webp" type="image/webp"><img src="../assets/readme-features/git-integration.poster.jpg" alt="Drafting a commit and pull request, then sending a review comment back to the agent" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Worktrees parallèles

Découpez rapidement les tâches en environnements isolés, pour que plusieurs agents travaillent côte à côte sans se gêner.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/parallel-worktrees.webp" type="image/webp"><img src="../assets/readme-features/parallel-worktrees.poster.jpg" alt="Creating a new worktree with its own agent next to other running worktrees" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Mode design

Cliquez sur un élément dans le navigateur de Coco pour copier son HTML, ses styles et son sélecteur, puis collez-le dans le chat de l'agent.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/design-mode.webp" type="image/webp"><img src="../assets/readme-features/design-mode.poster.jpg" alt="Picking a button in Coco's browser and sending it to the agent's chat" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### GitHub et Linear natifs

Vos tâches GitHub et Linear au même endroit ; démarrez un workspace pour chacune quand vous êtes prêt.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/github-linear-tasks.webp" type="image/webp"><img src="../assets/readme-features/github-linear-tasks.poster.jpg" alt="GitHub and Linear issues in Coco, with a workspace started from a Linear issue" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Coco CLI

Tout ce que vous faites dans Coco, vos agents peuvent le faire aussi : créer des worktrees, lancer des workers, piloter le navigateur et les apps de bureau, planifier des automatisations, le tout en ligne de commande.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orca-cli.webp" type="image/webp"><img src="../assets/readme-features/orca-cli.poster.jpg" alt="An agent running the CLI to create a worker in a new worktree" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Plugins

Thèmes, éditeurs, langues et panneaux de la communauté, installés en un clic.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/plugins.webp" type="image/webp"><img src="../assets/readme-features/plugins.poster.jpg" alt="Installing a theme from the plugin catalog" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Tout diviser

Placez agents, terminaux, navigateurs et diffs en panneaux fractionnés adaptés à la tâche.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/split-anything.webp" type="image/webp"><img src="../assets/readme-features/split-anything.poster.jpg" alt="Dragging tabs into split panes with an agent, browser, terminal, and diff" width="100%" /></picture>
</td>
</tr>
</table>

**Également inclus :**

- **Bot Schedules &amp; Triggers**: lancez un bot chaque jour ouvrable à 9 h, ou à l'ouverture d'une pull request, à l'échec d'une vérification ou au déclenchement d'un webhook.
- **Bot Memory in Markdown**: l'âme et la mémoire du bot sont des fichiers Markdown simples (`SOUL.md`, `MEMORY.md`) que vous pouvez lire et modifier.
- **Drag Files to Agents**: glissez des fichiers depuis l'explorateur ou des images depuis le bureau directement dans le prompt de l'agent.
- **Jump Anywhere**: un raccourci permet de sauter à n'importe quel workspace ou onglet de chaque dépôt et hôte.
- **Rich Previews**: ouvrez images, PDFs et Markdown dans le workspace, à côté de l'agent qui les a produits.
- **Mobile Emulator**: lancez un simulateur iOS ou un émulateur Android à côté de l'agent, et laissez-le toucher, saisir et vérifier son propre travail.
- **Dictation**: appuyez sur un raccourci et parlez ; Coco saisit vos paroles dans le prompt ou le terminal de l'agent.
- **Usage &amp; Accounts**: consultez votre consommation de limites et leur date de réinitialisation, et changez de compte sans vous déconnecter.
- **Automations**: programmez des prompts sur n'importe quel dépôt : mises à jour nocturnes de dépendances, triage hebdomadaire, nettoyage des tests instables.
- **Computer Use**: en l'absence de CLI ou d'API, les agents peuvent voir et piloter les apps de bureau et les navigateurs externes.
- **Release notes**: les changements propres à Coco figurent dans le [CHANGELOG](../../CHANGELOG.md).

---

## Agents pris en charge

**N'importe quel agent CLI** : s'il tourne dans un terminal, il tourne dans Coco.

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
  <kbd>+ tout agent CLI</kbd>
</p>

---

## Installation

### Bureau — macOS, Windows, Linux

Les versions compilées sont publiées sur la [page des Releases](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases) de ce dépôt.

---

## Communauté et soutien

- **Retours** : une fonctionnalité manque ? Ouvrez une [issue](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/issues) dans ce dépôt.
- **Soutien** : [Mettez une étoile](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench) à ce dépôt pour suivre les publications.

---

## Développement

Pour contribuer ou lancer le projet localement, consultez le guide [CONTRIBUTING.md](../../.github/CONTRIBUTING.md).

## License

Coco est une compilation personnalisée basée sur le projet amont [Orca](https://github.com/stablyai/orca), distribuée librement sous la [licence MIT](../../LICENSE). Les droits d'auteur du projet amont appartiennent à leurs auteurs d'origine.
