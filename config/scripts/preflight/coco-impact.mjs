import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import ts from 'typescript-api'
import {
  buildUnitDependencyGraph,
  unitConsumers
} from '../ci/unit-selection/dependency-graph/ci-unit-dependency-graph.mjs'
import { discoverSiblingTests } from './coco-silent-gate.mjs'
import { discoverImpactTests } from './coco-gate-risk-map.mjs'

const testFile = /\.(test|spec)\.[cm]?[jt]sx?$/
const slash = (s) => s.replaceAll('\\', '/')
const code = /^(src|resources\/gemini-web|config|native|tests)\/[\w./@-]+\.[cm]?[jt]sx?$/
const asset =
  /^(?:(?:native|config|resources)\/[\w./@-]+\.(?:cs|csproj|rs|toml|json|ya?ml|ps1)|package\.json)$/
function usable(root, rel) {
  if (!code.test(rel) || rel.split('/').includes('..') || rel.includes('/node_modules/')) {
    return false
  }
  const p = path.join(root, rel)
  return (
    fs.existsSync(p) &&
    !path.relative(root, fs.realpathSync(p)).startsWith('..') &&
    fs.statSync(p).size < 500000
  )
}
function search(root, terms, build = false) {
  const dirs = (
    build
      ? ['config', 'native', 'resources', 'package.json']
      : ['src', 'resources/gemini-web', 'tests']
  ).filter((d) => fs.existsSync(path.join(root, d)))
  if (!terms.length || !dirs.length) {
    return []
  }
  const res = spawnSync(
    'rg',
    [
      '--files-with-matches',
      '--fixed-strings',
      '--threads',
      '2',
      ...(build ? ['--ignore-case'] : []),
      '-g',
      build
        ? '*.{ts,js,cjs,mjs,json,yml,yaml,cs,csproj,rs,toml,ps1}'
        : '*.{ts,tsx,js,jsx,cjs,mjs,cts,mts}',
      ...terms.flatMap((t) => ['-e', t]),
      '--',
      ...dirs
    ],
    { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 3500 }
  )
  if (res.status !== 0 && res.status !== 1) {
    throw new Error(res.error?.code || 'rg failed')
  }
  return res.stdout.split(/\r?\n/).map(slash).filter(Boolean).sort()
}
function hierarchy(root, sources, files, symbol) {
  const relative = (f) => slash(path.relative(root, path.resolve(root, f)))
  const opts = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
    noLib: true,
    noResolve: true,
    allowJs: true,
    jsx: ts.JsxEmit.Preserve,
    baseUrl: root,
    paths: { '@/*': ['src/renderer/src/*'], '@renderer/*': ['src/renderer/src/*'] }
  }
  const ls = ts.createLanguageService({
    getCompilationSettings: () => opts,
    getScriptFileNames: () => [...sources.keys()],
    getCurrentDirectory: () => root,
    getDefaultLibFileName: () => '',
    getScriptVersion: () => '1',
    getScriptSnapshot: (f) => {
      const s = sources.get(relative(f))
      return s === undefined ? undefined : ts.ScriptSnapshot.fromString(s)
    },
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory
  })
  const calls = new Set()
  try {
    const program = ls.getProgram()
    for (const file of files) {
      const source = program.getSourceFile(file)
      if (!source) {
        continue
      }
      const targets = []
      function visit(node) {
        if (
          node.name &&
          ts.isIdentifier(node.name) &&
          (ts.isFunctionDeclaration(node) ||
            ts.isMethodDeclaration(node) ||
            ts.isVariableDeclaration(node)) &&
          (symbol
            ? node.name.text === symbol
            : (ts.isFunctionDeclaration(node) &&
                node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) ||
              ts.isMethodDeclaration(node))
        ) {
          targets.push(node.name)
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
      const seen = new Set()
      function walk(fn, pos, label, depth) {
        const key = `${fn}:${pos}`
        if (seen.has(key) || calls.size >= 14) {
          return
        }
        seen.add(key)
        for (const { from, fromSpans } of ls.provideCallHierarchyIncomingCalls(fn, pos)) {
          const parent = relative(from.file)
          if (!sources.has(parent) || !fromSpans.length) {
            continue
          }
          const line =
            program.getSourceFile(from.file).getLineAndCharacterOfPosition(fromSpans[0].start)
              .line + 1
          const name = path.basename(slash(from.name))
          calls.add(`${parent}:${line} ${name} → ${label}`)
          if (depth > 1 && !testFile.test(parent) && from.selectionSpan) {
            walk(from.file, from.selectionSpan.start, name, depth - 1)
          }
          if (calls.size >= 14) {
            break
          }
        }
      }
      for (const node of targets.slice(0, 10)) {
        const pos = node.getStart(source)
        walk(file, pos, node.text, 2)
        if (symbol) {
          for (const { to } of ls.provideCallHierarchyOutgoingCalls(file, pos).slice(0, 6)) {
            if (sources.has(relative(to.file))) {
              calls.add(`${node.text} → ${relative(to.file)} ${to.name}`)
            }
          }
        }
      }
    }
  } finally {
    ls.dispose()
  }
  return [...calls].sort(
    (a, b) => Number(/\.(test|spec)\./.test(a)) - Number(/\.(test|spec)\./.test(b))
  )
}

function importPaths(root, file, body) {
  const imports = ts.preProcessFile(body, true, true).importedFiles
  const result = new Set()
  for (const { fileName } of imports) {
    if (!fileName.startsWith('.')) {
      continue
    }
    const base = path.posix.join(path.posix.dirname(file), fileName)
    const stem = base.replace(/\.[cm]?jsx?$/, '')
    const resolved = [
      base,
      ...['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'mts', 'cts'].flatMap((ext) => [
        `${stem}.${ext}`,
        `${stem}/index.${ext}`
      ])
    ].find((f) => usable(root, f))
    if (resolved) {
      result.add(resolved)
    }
  }
  return [...result]
}

function messageKeys(body, symbol) {
  const keys = new Set()
  function collect(text) {
    const pattern =
      /(?:requestPayload\(\s*\w+\s*,|case\b|(?:invoke|handle|send|on|once|handleOnce)\s*\()\s*['"]([A-Z][A-Z_0-9]{4,}|[\w.-]+:[\w:.-]+)['"]/g
    for (const m of text.matchAll(pattern)) {
      keys.add(m[1])
    }
  }
  if (symbol && body.includes(symbol)) {
    const tree = ts.createSourceFile('input.ts', body, ts.ScriptTarget.Latest)
    function visit(node) {
      if (node.name && ts.isIdentifier(node.name) && node.name.text === symbol) {
        collect(node.getText(tree))
      } else {
        ts.forEachChild(node, visit)
      }
    }
    visit(tree)
  }
  if (!keys.size) {
    collect(body)
  }
  return [...keys]
}

function buildTerms(paths) {
  const counts = new Map()
  for (const file of paths) {
    const stem = path
      .basename(file)
      .replace(/\.(?:test|spec)\./, '.')
      .replace(/\.[^.]+$/, '')
      .replace(/^(build-|verify-packaged-)/, '')
    const normalized = stem.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()
    const name = normalized.match(/^(.+?-(?:bridge|helper|host|worker))(?:-|$)/)?.[1] || normalized
    if (name.length < 5 || !/^[\w-]+$/.test(name)) {
      continue
    }
    counts.set(name, (counts.get(name) || 0) + 1)
  }
  return [...counts.keys()]
    .sort((a, b) => counts.get(b) - counts.get(a))
    .slice(0, 8)
    .flatMap((name) => [name, name.replace(/[-_]/g, '')])
}

export function analyze(
  root,
  inputs,
  symbol = '',
  { related = [], retire = false, expand = false } = {}
) {
  root = fs.realpathSync(root)
  const requested = [
    ...new Set(
      inputs
        .map(slash)
        .filter((f) => (code.test(f) || asset.test(f)) && !f.split('/').includes('..'))
    )
  ]
  if (!requested.length) {
    throw new Error('no supported source')
  }
  const existing = requested.filter((f) => usable(root, f))
  const missing = requested.filter((f) => !fs.existsSync(path.join(root, f)))
  const testOnly = requested.every((f) => testFile.test(f))
  const hints =
    testOnly && missing.length
      ? [
          ...new Set([
            ...related.map(slash),
            ...discoverImpactTests(requested, root),
            ...requested.map((f) => f.replace(/\.(test|spec)\./, '.'))
          ])
        ]
          .filter((f) => usable(root, f) && !requested.includes(f))
          .slice(0, 8)
      : []
  const seeds = existing.filter((f) => !testFile.test(f))
  if (!seeds.length) {
    seeds.push(...existing, ...hints)
  }
  if (
    !seeds.length &&
    !retire &&
    !testOnly &&
    !requested.some((f) => asset.test(f) || f.includes('-bridge-'))
  ) {
    throw new Error('no supported source')
  }
  const src = new Map()
  let partial = false
  function add(paths) {
    for (const file of paths) {
      if (src.has(file)) {
        continue
      }
      if (src.size >= 80) {
        partial = true
        break
      }
      if (usable(root, file)) {
        src.set(file, fs.readFileSync(path.join(root, file), 'utf8'))
      }
    }
  }
  add(seeds)
  const links = []
  const imports = new Set()
  let layer = [...src.keys()]
  for (let depth = 1; depth <= 2; depth++) {
    const fresh = new Set()
    for (const file of layer) {
      for (const target of importPaths(root, file, src.get(file))) {
        if (!src.has(target)) {
          fresh.add(target)
        }
        if (!seeds.includes(target)) {
          imports.add(target)
        }
        links.push([file, target, depth])
      }
    }
    add(fresh)
    layer = [...fresh].filter((f) => src.has(f))
  }
  const names = (files) =>
    files.map((f) => `/${path.basename(f).replace(/\.[^.]+$/, '')}`).filter((t) => t.length > 4)
  const keys = [...new Set(seeds.flatMap((f) => messageKeys(src.get(f) || '', symbol)))].slice(
    0,
    10
  )
  let searchIssue
  const visited = new Set()
  function find(terms) {
    const fresh = [...new Set(terms)].filter((t) => !visited.has(t))
    fresh.forEach((t) => visited.add(t))
    try {
      add(search(root, fresh))
    } catch (e) {
      partial = true
      searchIssue = e.message
    }
  }
  const packaging = []
  if (
    retire ||
    requested.some(
      (f) =>
        asset.test(f) ||
        f.startsWith('native/') ||
        f.includes('-bridge-') ||
        f.startsWith('config/')
    )
  ) {
    try {
      const matches = search(root, buildTerms(requested), true).filter(
        (f) => !requested.includes(f) && !f.includes('..') && (asset.test(f) || code.test(f))
      )
      if (matches.length > 18) {
        partial = true
      }
      packaging.push(
        ...matches
          .sort(
            (a, b) =>
              Number(!a.startsWith('config/')) - Number(!b.startsWith('config/')) ||
              Number(a.includes('/preflight/')) - Number(b.includes('/preflight/'))
          )
          .slice(0, 18)
      )
    } catch (e) {
      partial = true
      searchIssue = e.message
    }
  }
  find([...names([...seeds, ...missing]), ...keys])
  const first = buildUnitDependencyGraph(src)
  const next = [...unitConsumers(seeds, first.reverse)].filter(
    (f) => !seeds.includes(f) && !testFile.test(f)
  )
  if (next.length > 12) {
    partial = true
  }
  if (!searchIssue && src.size < 80 && (symbol || seeds.length < 5)) {
    find(names(next.slice(0, 12)))
  } else if (next.length) {
    partial = true
  }
  const graph = buildUnitDependencyGraph(src)
  const affected = [...unitConsumers(seeds, graph.reverse)].filter((f) => !seeds.includes(f))
  const messages = []
  for (const key of keys) {
    for (const [f, body] of src) {
      if (!seeds.includes(f) && body.includes(key)) {
        messages.push(`${key} ⇢ ${f}`)
      }
    }
  }
  const required = discoverSiblingTests(
    inputs.filter((f) => usable(root, slash(f))),
    root,
    []
  )
  const siblings = affected
    .filter((f) => !testFile.test(f))
    .flatMap((f) => ['ts', 'tsx', 'mjs'].map((ext) => f.replace(/\.[^.]+$/, `.test.${ext}`)))
    .filter((f) => usable(root, f))
  const recommended = [
    ...new Set([
      ...affected.filter((f) => testFile.test(f)),
      ...siblings,
      ...discoverImpactTests(inputs, root)
    ])
  ].filter((f) => !required.includes(f))
  const calls = seeds.length ? hierarchy(root, src, seeds, symbol) : []
  const covered = new Set(
    [...related, ...recommended, ...required].map((f) => f.replace(/\.(test|spec)\./, '.'))
  )
  const dependencies = [...imports]
    .filter((f) => src.has(f))
    .sort((a, b) => Number(covered.has(b)) - Number(covered.has(a)))
  const rank = (line) =>
    /⇢ (resources\/gemini-web\/extension|src\/(?:main\/ipc|preload))\//.test(line) &&
    !/\.(test|spec)\./.test(line)
      ? 0
      : 1
  messages.sort((a, b) => rank(a) - rank(b))
  const candidates = [...src.keys()].filter((f) => !seeds.includes(f) && !testFile.test(f))
  const origins = testOnly
    ? [...new Set([...dependencies, ...hints, ...candidates])].slice(0, 10)
    : []
  return {
    files: requested,
    missing,
    origins,
    imports: dependencies,
    packaging,
    ...(expand ? { links: links.filter(([, target]) => src.has(target)), hints } : {}),
    examined: src.size,
    searchIssue,
    partial,
    calls,
    consumers: affected.filter((f) => !testFile.test(f)),
    messages,
    required,
    recommended,
    sources: [...src.keys()]
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2)
  const [files, symbol] = args.filter((arg) => !arg.startsWith('--'))
  try {
    const related =
      args
        .find((v) => v.startsWith('--tests='))
        ?.slice(8)
        .split(',') || []
    const result = analyze(process.cwd(), (files || '').split(','), symbol, {
      related,
      retire: args.includes('--retire'),
      expand: args.includes('--expand')
    })
    if (process.env.COCO_IMPACT_INTERNAL !== '1') {
      delete result.sources
    }
    console.log(JSON.stringify(result))
  } catch (e) {
    console.error(`影响分析不可用，请用 agy-dart 搜索核对：${e.message}`)
    process.exitCode = 1
  }
}
