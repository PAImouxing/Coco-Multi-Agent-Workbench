// Maintenance: rebrand localized README files from upstream Orca to Coco.
// Removes upstream social/store/package-manager/badge references, repoints
// repository links to the private Coco repo, and renames Orca -> Coco.
//
// Usage (from repo root):
//   node config/scripts/maintenance/brand-readme.mjs          # preview
//   node config/scripts/maintenance/brand-readme.mjs --write # apply
//
// Note: this is a one-off maintenance tool retained for reproducibility; it is
// not part of the product build pipeline.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const here = import.meta.dirname
const root = resolve(here, '../../../')
const docsDir = join(root, 'docs', 'readme')
const files = readdirSync(docsDir).filter((n) =>
  /^README\.(zh-CN|ja|ko|es|fr|pt|ru|tr)\.md$/.test(n)
)

const REPO = 'https://github.com/PAImouxing/Coco-Multi-Agent-Workbench'
const RELEASES = `${REPO}/releases`

// Lines dropped wholesale: upstream social / store / package-manager / badge /
// contributor-graph resources that have no Coco counterpart.
const DROP_LINE = [
  'discord.gg/fzjDKHxv8Q',
  'x.com/orca_build',
  'wechat-qr.jpg',
  'apps.apple.com',
  'play.google.com',
  'dev.orca.app',
  'orca.dev/download/android',
  'brew install',
  'brew upgrade',
  'yay -S',
  'stably-orca',
  'contrib.rocks',
  'star-history.png',
  'stablyai/orca/orca',
  'img.shields.io/github/stars',
  'readme-downloads.svg',
  'badgen.net/github/stars',
  'badgen.net/github/license'
]

function transform(text) {
  let dropped = 0,
    relinked = 0,
    delinked = 0,
    renamed = 0
  const lines = text.split(/\r?\n/)
  const out = []
  let inBashBlock = false
  let skipMobile = false // mobile install subsection: drop until --- or ##

  const isNavStub = (t) => {
    const s = t.trim()
    return /→$|->$/.test(s) && s.length <= 12
  }

  for (const line of lines) {
    const trim = line.trim()

    // Package-manager bash code block, dropped whole.
    if (/^```bash\s*$/.test(trim)) {
      inBashBlock = true
      dropped++
      continue
    }
    if (inBashBlock) {
      if (/^```\s*$/.test(trim)) {
        inBashBlock = false
        dropped++
      } else {
        dropped++
      }
      continue
    }

    // Mobile install subsection: heading mentions both iOS and Android.
    if (/^###\s/i.test(trim) && /iOS/i.test(trim) && /Android/i.test(trim)) {
      skipMobile = true
      dropped++
      continue
    }
    if (skipMobile) {
      if (/^---\s*$/.test(trim) || /^##\s/.test(trim)) {
        skipMobile = false
        out.push(line)
        continue
      }
      dropped++
      continue
    }

    // Italic package-manager aside sitting in front of the removed bash block.
    if (
      /^_.+_\s*$/.test(trim) &&
      /gestionnaire|package manager|пакет|paket|包管理|パッケージ|패키지|gerenciador|mensajero|gestor|менеджер/i.test(
        trim
      )
    ) {
      dropped++
      continue
    }

    // WeChat aside / privacy-telemetry line.
    if (/WeChat|微信|wechat/i.test(trim)) {
      dropped++
      continue
    }
    if (/telemetry|遥测|privacy|隐私|privacidad/i.test(trim) && !trim.startsWith('##')) {
      dropped++
      continue
    }

    if (DROP_LINE.some((k) => line.includes(k))) {
      dropped++
      continue
    }

    let l = line

    // 1. Delink upstream docs URLs (HTML <a> and MD []()), keep the text.
    l = l.replace(/<a href="https:\/\/orca\.dev\/[^"]*">([\s\S]*?)<\/a>/g, (m, t) => {
      delinked++
      return t
    })
    l = l.replace(/\[([^\]]*)\]\(https:\/\/orca\.dev\/[^)]*\)/g, (m, t) => {
      delinked++
      return t
    })

    // 2. Upstream GitHub release asset direct links -> Releases pointer.
    if (/stablyai\/orca\/releases\/latest\/download/.test(l)) {
      l = `- Or grab a build from the [Releases page](${RELEASES}).`
      relinked++
    }

    // 3. GitHub repository link repointing.
    l = l.replace(/https:\/\/github\.com\/stablyai\/orca\/graphs\/contributors/g, REPO)
    l = l.replace(/https:\/\/github\.com\/stablyai\/orca\/releases/g, RELEASES)
    l = l.replace(/https:\/\/github\.com\/stablyai\/orca\/issues/g, `${REPO}/issues`)
    l = l.replace(/https:\/\/github\.com\/stablyai\/orca/g, REPO)

    // 4. Remaining orca.dev links -> Releases.
    l = l.replace(/https:\/\/orca\.dev\/download\/android/g, RELEASES)
    l = l.replace(/https:\/\/orca\.dev\/download/g, RELEASES)
    l = l.replace(/https:\/\/orca\.dev/g, REPO)

    // 5. Leftover download anchor text still naming orca.dev.
    if (/orca\.dev/i.test(l) && !/github\.com/.test(l)) {
      dropped++
      continue
    }

    // 6. Orphaned navigation stub ("Docs →").
    if (isNavStub(l)) {
      dropped++
      continue
    }

    // 7. Product name Orca -> Coco (standalone capitalized word; lowercase CLI/URL untouched).
    l = l.replace(/\bOrca\b/g, () => {
      renamed++
      return 'Coco'
    })

    out.push(l)
  }

  return { text: out.join('\n'), dropped, relinked, delinked, renamed }
}

// Strip contributor <a> blocks that became empty after image removal.
function stripEmptyAnchors(text) {
  return text.replace(
    /<a href="https:\/\/github\.com\/PAImouxing\/Coco-Multi-Agent-Workbench">\s*<\/a>\n?/g,
    ''
  )
}

for (const f of files) {
  const p = join(docsDir, f)
  const src = readFileSync(p, 'utf8')
  const r = transform(src)
  r.text = stripEmptyAnchors(r.text)
  console.log(
    `${f}: drop=${r.dropped} relink=${r.relinked} delink=${r.delinked} rename=${r.renamed}`
  )
  if (process.argv.includes('--write')) {
    writeFileSync(p, r.text, 'utf8')
  }
}
