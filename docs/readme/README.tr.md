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

<p align="center"><em>Bu sayfa otomatik çevrilmiştir ve ana dilde gözden geçirme gerekebilir.</em></p>

<h2 align="center">Acente IDE'nizde Botlar.</h2>

<p align="center">
Coco, yukarı akış <a href="https://github.com/stablyai/orca">Orca</a> kod tabanından özelleştirilmiş ve yeniden markalanmış özel bir çoklu acente çalışma tezgâhıdır. Kendi Claude Code veya Codex'inizi, yerel veya uzak makinelerinizi ve araçlarınızı getirin. Slack veya telefondan görev verin; müdahaleniz gerektiğinde acente bir sekme uzağınızda.
</p>

<h3 align="center"><a href="https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases"><ins>Coco'yu İndir</ins></a></h3>

<p align="center">
  <img src="../assets/readme-hero.jpg" alt="Coco desktop app with a coordinator agent running worker agents in parallel workspaces, and the Coco mobile app in the corner" width="960" />
</p>

## Özellikler

<table>
<tr>
<td width="50%" valign="middle">

### Coco Botları

Slack, Linear veya GitHub'da bir bottan hata düzeltmesini isteyin, test edilmiş bir pull request ile dönün. Kendi Claude Code veya Codex'iniz üzerinde çalışır. İncelemek veya devralmak için Coco'da worktree'ini açın.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/bots.webp" type="image/webp"><img src="../assets/readme-features/bots.poster.jpg" alt="A bot in Coco that fixed a checkout bug with two workers, linked the pull request, and is waiting on a question under Needs you" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Sohbet veya Terminal

Herhangi bir acenteyi sohbet arayüzünde veya ham CLI olarak çalıştırın, bağlamı kaybetmeden ikisi arasında taşıyın.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/chat-or-terminal.webp" type="image/webp"><img src="../assets/readme-features/chat-or-terminal.poster.jpg" alt="The same agent conversation in Chat UI and in the terminal, side by side" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Acente Düzenleme

Büyük bir görevi bir acenteye verin. İşi böler, kendi çalışma alanlarında çalışan acenteler başlatır ve sonuçları size getirir.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orchestration.webp" type="image/webp"><img src="../assets/readme-features/orchestration.poster.jpg" alt="A coordinator agent splitting a task between two worker agents and reporting their results" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Her Yerde Çalıştır

Uzak bir Coco sunucusu eşleyin, herhangi bir SSH ana bilgisayarında çalışın veya bir worktree'e kendi bulut VM'sini atayın. Dizüstü bilgisayar uyurken acenteler çalışmaya devam eder.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/remote.webp" type="image/webp"><img src="../assets/readme-features/remote.poster.jpg" alt="Choosing which machine a new worktree runs on, from this computer to an SSH host or a per-workspace environment" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Mobil Uygulama

Coco'yu mobil uygulamayla eşleyin; bir acente size ihtiyaç duyduğunda bildirim alın, sohbetten yanıt verin ve masadan uzakken makinelerinizde işi ilerletin.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/mobile-companion.webp" type="image/webp"><img src="../assets/readme-features/mobile-companion.poster.jpg" alt="The Coco mobile app getting a notification that Claude needs input, opening the session, and replying so the agent opens the PR" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### AI Çıktısını İncele

Diff'leri inceleyin, değişen satırlara not bırakın ve odaklı geri bildirimi acenteye geri gönderin.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/annotate-ai-diffs.webp" type="image/webp"><img src="../assets/readme-features/annotate-ai-diffs.poster.jpg" alt="A note on a changed diff line sent back to the agent" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Git Entegrasyonu

Diff'ten commit mesajları ve pull request'ler hazırlayın; başarısız kontrolleri veya PR inceleme yorumlarını acenteye düzeltmesi için geri gönderin.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/git-integration.webp" type="image/webp"><img src="../assets/readme-features/git-integration.poster.jpg" alt="Drafting a commit and pull request, then sending a review comment back to the agent" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Paralel Worktree'ler

Görevleri hızla izole ortamlara bölün ki birden çok acente yan yana çalışıp birbirine karışmasın.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/parallel-worktrees.webp" type="image/webp"><img src="../assets/readme-features/parallel-worktrees.poster.jpg" alt="Creating a new worktree with its own agent next to other running worktrees" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Tasarım Modu

Coco tarayıcısında bir öğeye tıklayıp HTML, stil ve seçiciyi kopyalayın, acente sohbetine yapıştırın.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/design-mode.webp" type="image/webp"><img src="../assets/readme-features/design-mode.poster.jpg" alt="Picking a button in Coco's browser and sending it to the agent's chat" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### GitHub ve Linear Yerleşik

GitHub ve Linear görevlerinizi tek yerde görün, hazır olduğunuzda her biri için bir çalışma alanı başlatın.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/github-linear-tasks.webp" type="image/webp"><img src="../assets/readme-features/github-linear-tasks.poster.jpg" alt="GitHub and Linear issues in Coco, with a workspace started from a Linear issue" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Coco CLI

Coco'da yapabildiğiniz her şeyi acenteler de yapar: worktree oluşturma, çalışan başlatma, tarayıcı ve masaüstü uygulamalarını sürme, otomasyon planlama — hepsi komut satırından.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/orca-cli.webp" type="image/webp"><img src="../assets/readme-features/orca-cli.poster.jpg" alt="An agent running the CLI to create a worker in a new worktree" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Eklentiler

Topluluk temaları, düzenleyicileri, dilleri ve panelleri tek tıkla kurulur.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/plugins.webp" type="image/webp"><img src="../assets/readme-features/plugins.poster.jpg" alt="Installing a theme from the plugin catalog" width="100%" /></picture>
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### Her Şeyi Böl

Acenteleri, terminalleri, tarayıcıları ve diff'leri göreve göre bölmeli panellere yerleştirin.

</td>
<td width="50%">
  <picture><source srcset="../assets/readme-features/split-anything.webp" type="image/webp"><img src="../assets/readme-features/split-anything.poster.jpg" alt="Dragging tabs into split panes with an agent, browser, terminal, and diff" width="100%" /></picture>
</td>
</tr>
</table>

**Ayrıca dahildir:**

- **Bot Schedules &amp; Triggers**: her iş günü saat 9'da bir bot çalıştırın; ya da pull request açıldığında, kontrol başarısız olduğunda veya webhook tetiklendiğinde çalıştırın.
- **Bot Memory in Markdown**: botun ruhu ve belleği, okuyup düzenleyebileceğiniz düz Markdown dosyalarıdır (`SOUL.md`, `MEMORY.md`).
- **Drag Files to Agents**: dosyaları gezginden, görselleri masaüstünden doğrudan acentenin istemine sürükleyin.
- **Jump Anywhere**: tek bir kısayolla her depo ve ana bilgisayardaki her çalışma alanına veya sekmeye atlayın.
- **Rich Previews**: görselleri, PDF'leri ve Markdown'ı çalışma alanında, onları oluşturan acentenin yanında açın.
- **Mobile Emulator**: iOS Simulator veya Android emülatörünü acentenin yanında çalıştırıp kendi işine dokunmasını, yazmasını ve bakmasını sağlayın.
- **Dictation**: bir kısayola basıp konuşun; Coco söylediklerinizi acentenin istemine veya terminaline yazar.
- **Usage &amp; Accounts**: acente limitlerinizin ne kadarını kullandığınızı ve ne zaman sıfırlandığını görün, çıkış yapmadan hesap değiştirin.
- **Automations**: istemleri her depoda zamanlayın: gece bağımlılık güncellemeleri, haftalık triyaj, kararsız test temizliği.
- **Computer Use**: CLI veya API olmadığında acenteler masaüstü uygulamalarını ve harici tarayıcıları görebilir ve sürer.
- **Release notes**: Coco'ya özgü değişiklikler [CHANGELOG](../../CHANGELOG.md) dosyasındadır.

---

## Desteklenen acenteler

**Herhangi bir CLI acentesi** desteklenir: bir terminalde çalışıyorsa Coco'da da çalışır.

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
  <kbd>+ herhangi bir CLI acentesi</kbd>
</p>

---

## Kurulum

### Masaüstü — macOS, Windows, Linux

Derlenen sürümler bu deponun [Releases sayfasında](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/releases) yayınlanır.

---

## Topluluk ve destek

- **Geri bildirim:** bir özellik mi eksik? Bu depoda bir [issue açın](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench/issues).
- **Destek:** sürümleri takip etmek için depoya [Star](https://github.com/PAImouxing/Coco-Multi-Agent-Workbench) verin.

---

## Geliştirme

Katkı yapmak veya yerelde çalıştırmak için [CONTRIBUTING.md](../../.github/CONTRIBUTING.md) kılavuzuna bakın.

## License

Coco, yukarı akış [Orca](https://github.com/stablyai/orca) projesine dayalı özel bir derlemedir ve [MIT lisansı](../../LICENSE) altında özgür yazılımdır. Yukarı akış projesinin telif hakları orijinal yazarlarına aittir.
