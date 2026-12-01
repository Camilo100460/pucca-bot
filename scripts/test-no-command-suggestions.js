import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { handleAntiSystems } from '../lib/antiHandlers.js'

const original = { db: global.db, prefix: global.prefix, plugins: global.plugins }
after(() => Object.assign(global, original))

test('un comando desconocido no genera avisos ni sugerencias', async () => {
  global.db = { data: {} }
  global.prefix = /^\./
  global.plugins = { info: { command: ['info'] } }
  const sent = []
  const conn = { user: { id: 'bot@s.whatsapp.net' }, sendMessage: async (...args) => sent.push(args) }
  const m = { isGroup: true, chat: 'group@g.us', sender: 'user@s.whatsapp.net', text: '.enviarinfo', key: {} }
  assert.equal(await handleAntiSystems(m, conn, false, false, false, false, false), false)
  assert.equal(sent.length, 0)
})

test('las protecciones existentes siguen funcionando', async () => {
  global.db = { data: { antiLink: { 'group@g.us': true } } }
  global.prefix = /^\./
  const sent = []
  const removed = []
  const conn = {
    user: { id: 'bot@s.whatsapp.net' },
    sendMessage: async (chat, message) => sent.push(message),
    groupParticipantsUpdate: async (...args) => removed.push(args)
  }
  const m = { isGroup: true, chat: 'group@g.us', sender: 'user@s.whatsapp.net', text: 'https://example.com', key: {} }
  await handleAntiSystems(m, conn, false, false, false, false, false)
  assert.equal(sent.length, 2)
  assert.equal(removed.length, 1)
})
