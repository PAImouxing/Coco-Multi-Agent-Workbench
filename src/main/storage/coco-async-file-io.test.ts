import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { atomicWriteFile, enqueuePathWrite, pathExists } from './coco-async-file-io'

const tempDirs: string[] = []

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'coco-async-file-io-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

describe('coco-async-file-io', () => {
  it('checks path existence without throwing', async () => {
    const dir = await createTempDir()
    const file = join(dir, 'sample.txt')
    expect(await pathExists(file)).toBe(false)
    await atomicWriteFile(file, 'hello')
    expect(await pathExists(file)).toBe(true)
    expect(await readFile(file, 'utf8')).toBe('hello')
  })

  it('serializes concurrent read-modify-write tasks on the same path without temp leaks', async () => {
    const dir = await createTempDir()
    const file = join(dir, 'nested', 'counter.json')

    await Promise.all(
      Array.from({ length: 12 }, (_, idx) =>
        enqueuePathWrite(file, async () => {
          const parsed: unknown = (await pathExists(file))
            ? JSON.parse(await readFile(file, 'utf8'))
            : []
          const current: number[] = Array.isArray(parsed)
            ? parsed.filter((v): v is number => typeof v === 'number')
            : []
          await new Promise((resolve) => setTimeout(resolve, idx % 3 === 0 ? 5 : 1))
          current.push(idx)
          await atomicWriteFile(file, JSON.stringify(current))
        })
      )
    )

    const rawValues: unknown = JSON.parse(await readFile(file, 'utf8'))
    const values: number[] = Array.isArray(rawValues)
      ? rawValues.filter((v): v is number => typeof v === 'number')
      : []
    expect(values).toHaveLength(12)
    expect(new Set(values).size).toBe(12)

    const entries = await readdir(join(dir, 'nested'))
    expect(entries).toEqual(['counter.json'])
  })

  it('continues processing subsequent queued writes after a failed task', async () => {
    const dir = await createTempDir()
    const file = join(dir, 'recovery.txt')

    const failing = enqueuePathWrite(file, async () => {
      throw new Error('boom')
    })
    const succeeding = enqueuePathWrite(file, async () => {
      await atomicWriteFile(file, 'recovered')
      return 'ok'
    })

    await expect(failing).rejects.toThrow('boom')
    expect(await succeeding).toBe('ok')
    expect(await readFile(file, 'utf8')).toBe('recovered')
  })
})
