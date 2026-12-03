// Maintenance: post-cleanup for localized READMEs after branding:
// removes leftover package-manager italic asides and empty <p> containers,
// then normalizes blank lines.
//
// Usage (from repo root):
//   node config/scripts/maintenance/post-clean-readme.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const here = import.meta.dirname
const root = resolve(here, '../../../')
const docsDir = join(root, 'docs', 'readme')
const files = readdirSync(docsDir).filter((n) =>
  /^README\.(zh-CN|ja|ko|es|fr|pt|ru|tr)\.md$/.test(n)
)

for (const f of files) {
  const p = join(docsDir, f)
  let t = readFileSync(p, 'utf8')

  // Drop empty centered <p> containers.
  t = t.replace(/<p align="center">\s*<\/p>\n?/g, '')

  // Drop standalone italic package-manager aside lines (no link/image).
  t = t
    .split(/\r?\n/)
    .filter((line) => {
      const s = line.trim()
      if (/^_.+_\s*$/.test(s) && !/https?:|<img|<a /.test(s)) {
        return false
      }
      return true
    })
    .join('\n')

  // Collapse runs of blank lines.
  t = t.replace(/(\r?\n){3,}/g, '\n\n')

  writeFileSync(p, t, 'utf8')
  console.log(`${f} cleaned`)
}
