import assert from 'node:assert/strict'
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'

test('carga las claves locales sin reemplazar variables existentes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pucca-env-test-'))
  const file = join(dir, '.env')
  try {
    writeFileSync(file, 'NAUFRA_API_KEY=local-test\nKORA_API_KEY=local-kora\n')
    const loader = new URL('../lib/load-env.js', import.meta.url).href
    const script = `await import(${JSON.stringify(loader)}); console.log(JSON.stringify([process.env.NAUFRA_API_KEY, process.env.KORA_API_KEY]))`
    const env = { ...process.env, NAUFRA_API_KEY: 'entorno-test' }
    delete env.KORA_API_KEY
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: dir,
      encoding: 'utf8',
      env
    })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout), ['entorno-test', 'local-kora'])
  } finally {
    unlinkSync(file)
    rmdirSync(dir)
  }
})
