import assert from 'node:assert/strict'
import { fetchWaVersion } from '../lib/wa-version.js'

const originalFetch = globalThis.fetch
const originalWarn = console.warn
const defaults = '\n\n\n\n\n\nconst version = [2, 3000, 123456]'

try {
  console.warn = () => {}
  let urls = []
  globalThis.fetch = async (url) => {
    urls.push(url)
    return new Response('{"client_revision":987654}')
  }
  assert.deepEqual(await fetchWaVersion(), [2, 3000, 987654])
  assert.equal(urls.length, 1)

  urls = []
  globalThis.fetch = async (url) => {
    urls.push(url)
    return new Response(url.includes('sw.js') ? 'missing revision' : defaults)
  }
  assert.deepEqual(await fetchWaVersion(), [2, 3000, 123456])
  assert.equal(urls.length, 2)

  globalThis.fetch = async () => { throw new Error('network unavailable') }
  await assert.rejects(fetchWaVersion(), /No se pudo obtener una versión actual/)
  console.log('Pruebas de versión de WhatsApp correctas.')
} finally {
  globalThis.fetch = originalFetch
  console.warn = originalWarn
}
