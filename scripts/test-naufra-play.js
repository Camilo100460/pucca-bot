import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import axios from 'axios'
import yts from 'yt-search'
import handler from '../plugins/Download-play.js'
import kora from '../plugins/ia-kora.js'

const originalGet = axios.get
const originalPost = axios.post
const originalSearch = yts.search
const originalKey = process.env.NAUFRA_API_KEY
const originalKoraKey = process.env.KORA_API_KEY
const originalRcanal = global.rcanal
process.env.NAUFRA_API_KEY = 'test-key'
after(() => {
  axios.get = originalGet
  axios.post = originalPost
  yts.search = originalSearch
  global.rcanal = originalRcanal
  if (originalKey === undefined) delete process.env.NAUFRA_API_KEY
  else process.env.NAUFRA_API_KEY = originalKey
  if (originalKoraKey === undefined) delete process.env.KORA_API_KEY
  else process.env.KORA_API_KEY = originalKoraKey
})

test('play informa cuando falta la clave sin solicitar la descarga', async () => {
  const key = process.env.NAUFRA_API_KEY
  delete process.env.NAUFRA_API_KEY
  try {
    axios.get = async () => { throw new Error('No debe hacer una solicitud sin clave') }
    const { m, messages, args } = createContext('https://youtu.be/example')
    await handler(m, args)
    assert.match(messages.at(-1).text, /NAUFRA_API_KEY/)
  } finally {
    process.env.NAUFRA_API_KEY = key
  }
})

function createContext(text) {
  const messages = []
  const m = { chat: 'group', key: { id: 'message' } }
  const conn = { sendMessage: async (chat, content) => messages.push(content) }
  return { m, messages, args: { conn, text, usedPrefix: '.', command: 'play' } }
}

test('kora requiere una clave y la usa desde el entorno', async () => {
  const { m, messages, args } = createContext('hola')
  global.rcanal = { contextInfo: {} }
  delete process.env.KORA_API_KEY
  axios.post = async () => { throw new Error('No debe hacer una solicitud sin clave') }
  await kora(m, args)
  assert.match(messages.at(-1).text, /KORA_API_KEY/)
  process.env.KORA_API_KEY = 'test-key'
  axios.post = async (url, body, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test-key')
    return { status: 200, data: { response: 'Hola' } }
  }
  await kora(m, args)
  assert.equal(messages.at(-1).text, 'Hola')
})

test('play descarga el archivo directo y conserva los alias', async () => {
  axios.get = async (url, options) => {
    assert.equal(url, 'https://api.naufrabot.com/ytmp4')
    assert.equal(options.params.url, 'https://youtu.be/example')
    return { data: Buffer.alloc(20 * 1024), headers: { 'content-type': 'video/mp4' } }
  }
  const { m, messages, args } = createContext('https://youtu.be/example')
  await handler(m, args)
  assert.equal(messages[1].mimetype, 'audio/mp4')
  assert.equal(messages[1].audio.length, 20 * 1024)
  assert.equal(messages[2].react.text, '✅')
  assert.deepEqual(handler.command, ['play', 'ytmp3', 'playaudio', 'nplay', 'naufraplay'])
  assert.equal(handler.group, true)
})

test('play sigue el enlace JSON y limpia el nombre del archivo', async () => {
  axios.get = async url => url === 'https://api.naufrabot.com/ytmp4'
    ? { data: Buffer.from(JSON.stringify({ result: { title: 'tema/uno', download_url: 'https://example.com/audio' } })), headers: { 'content-type': 'application/json' } }
    : { data: Buffer.alloc(20 * 1024), headers: { 'content-type': 'video/mp4' } }
  const { m, messages, args } = createContext('https://youtu.be/example')
  await handler(m, args)
  assert.equal(messages[1].fileName, 'tema_uno.m4a')
  assert.equal(messages[2].react.text, '✅')
})

test('play informa cuando la respuesta de descarga es inválida', async () => {
  axios.get = async () => ({ data: Buffer.from('not json'), headers: { 'content-type': 'application/json' } })
  const context = createContext('https://youtu.be/example')
  await handler(context.m, context.args)
  assert.match(context.messages[2].text, /respuesta inválida/)
})

test('play busca luna y descarga el primer resultado', async () => {
  yts.search = async ({ query }) => {
    assert.equal(query, 'luna')
    return { videos: [{ title: 'Luna', url: 'https://youtu.be/luna', seconds: 200 }] }
  }
  axios.get = async (url, options) => {
    assert.equal(options.params.url, 'https://youtu.be/luna')
    return { data: Buffer.alloc(20 * 1024), headers: { 'content-type': 'video/mp4' } }
  }
  const { m, messages, args } = createContext('luna')
  await handler(m, args)
  assert.equal(messages[1].fileName, 'Luna.m4a')
  assert.equal(messages[2].react.text, '✅')
})

test('play usa el identificador si el resultado no incluye enlace', async () => {
  yts.search = async () => ({ videos: [{ title: 'Luna', videoId: 'luna', seconds: 200 }] })
  axios.get = async (url, options) => {
    assert.equal(url, 'https://api.naufrabot.com/ytmp4')
    assert.equal(options.params.url, 'https://youtu.be/luna')
    return { data: Buffer.alloc(20 * 1024), headers: { 'content-type': 'video/mp4' } }
  }
  const { m, messages, args } = createContext('luna')
  await handler(m, args)
  assert.equal(messages[1].fileName, 'Luna.m4a')
  assert.equal(messages[2].react.text, '✅')
})

test('play usa la búsqueda de respaldo si YouTube no devuelve resultados', async () => {
  yts.search = async () => ({ videos: [] })
  axios.get = async (url, options) => {
    if (url.includes('/search/ytsearch')) {
      assert.equal(options.params.q, 'luna')
      return { data: { status: true, data: [{ title: 'Luna', videoId: 'luna', duration: '3:20' }] } }
    }
    assert.equal(options.params.url, 'https://youtu.be/luna')
    return { data: Buffer.alloc(20 * 1024), headers: { 'content-type': 'video/mp4' } }
  }
  const { m, messages, args } = createContext('luna')
  await handler(m, args)
  assert.equal(messages[1].fileName, 'Luna.m4a')
})

test('play respeta el límite de duración del resultado de respaldo', async () => {
  yts.search = async () => { throw new Error('YouTube no disponible') }
  axios.get = async url => {
    assert.ok(url.includes('/search/ytsearch'))
    return { data: { status: true, data: [{ url: 'https://youtu.be/luna', duration: '16:01' }] } }
  }
  const { m, messages, args } = createContext('luna')
  await handler(m, args)
  assert.match(messages.at(-1).text, /más de 15 minutos/)
})

test('play rechaza enlaces de búsqueda que no son de YouTube', async () => {
  yts.search = async () => ({ videos: [{ url: 'https://example.com/audio', seconds: 200 }] })
  axios.get = async () => { throw new Error('No debe descargar un enlace inválido') }
  const { m, messages, args } = createContext('luna')
  await handler(m, args)
  assert.match(messages.at(-1).text, /enlace de YouTube inválido/)
})

test('play distingue una búsqueda sin resultados de un fallo de búsqueda', async () => {
  yts.search = async () => ({ videos: [] })
  axios.get = async () => ({ data: { status: true, data: [] } })
  let context = createContext('luna')
  await handler(context.m, context.args)
  assert.match(context.messages.at(-1).text, /No encontré esa canción/)

  yts.search = async () => { throw new Error('YouTube no disponible') }
  axios.get = async () => { throw new Error('Respaldo no disponible') }
  context = createContext('luna')
  await handler(context.m, context.args)
  assert.match(context.messages.at(-1).text, /No pude buscar en YouTube/)
})
