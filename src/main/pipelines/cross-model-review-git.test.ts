import { it, expect } from 'vitest'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { beginReviewTurn, collectReviewDiff } from './cross-model-review-git'

it('只收本轮的净变更，隔离旧内容、密钥、二进制、超限与未知范围', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'coco-review-test-'))
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, windowsHide: true })
  const save = (name: string, text: string) => writeFile(join(dir, name), text)
  try {
    expect((await collectReviewDiff(dir)).coverage.scope).toBe('范围未知')
    git('init', '-q')
    for (const name of ['混合.ts', 'index.ts', 'working.ts']) {
      await save(name, 'initial\n')
    }
    git('add', '.')
    git(
      '-c',
      'user.name=CocoTest',
      '-c',
      'user.email=test@example.invalid',
      '-c',
      'commit.gpgSign=false',
      'commit',
      '-qm',
      'fixture'
    )
    await save('混合.ts', 'prior-change\ninitial\n')
    await save('prior.ts', 'prior-change')
    const baseline = await beginReviewTurn(dir)
    await save('混合.ts', 'prior-change\nstaged\n')
    await save('index.ts', 'index-only\n')
    git('add', '混合.ts', 'index.ts')
    await save('混合.ts', 'prior-change\nnet-change\n')
    await save('working.ts', 'unstaged-only\n')
    await save('new file.ts', 'fresh\n')
    await save('.env.local', 'never-include')
    await save('bad.ts', 'password=test-only')
    await save('blob.txt', 'binary\0data')
    await save('huge.txt', 'a'.repeat(9000))
    const { text, coverage } = await collectReviewDiff(dir, baseline)
    expect(coverage.included).toHaveLength(4)
    for (const kind of ['未暂存', '已暂存', '新增', '混合']) {
      expect(coverage.included.join()).toContain(kind)
    }
    expect(text).toContain('net-change')
    expect(text).not.toMatch(/prior-change|test-only|never-include|binary|aaaaaa/)
    expect(coverage.excluded.join()).toMatch(/敏感路径/)
    expect(coverage.excluded.join()).toMatch(/超限/)
    expect((await collectReviewDiff(dir, 'expired')).text).toBe('')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
