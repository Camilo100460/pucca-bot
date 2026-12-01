import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import rent from '../plugins/owner-one.js'

const originalDb = global.db

after(() => {
  global.db = originalDb
})

function setup(write = async () => {}) {
  const sent = []
  const conn = {
    groupMetadata: async () => ({ subject: 'Grupo' }),
    sendMessage: async (chat, content) => sent.push({ chat, content })
  }
  const m = {
    chat: '123@g.us',
    sender: '111@s.whatsapp.net',
    isGroup: true,
    key: { id: 'message-id' }
  }

  global.db = { data: {}, write }
  return { conn, m, sent }
}

test('rent infinito reacciona positivo al guardar y no envía audio', async () => {
  const { conn, m, sent } = setup()

  await rent(m, { conn, args: ['infinito'], isOwner: true })

  assert.equal(global.db.data.alquiler[m.chat].type, 'infinite')
  assert.deepEqual(sent, [{
    chat: m.chat,
    content: { react: { text: '👍', key: m.key } }
  }])
})

test('rent infinito reacciona negativo si falla el guardado', async () => {
  const { conn, m, sent } = setup(async () => {
    throw new Error('fallo de prueba')
  })
  const originalError = console.error
  console.error = () => {}

  try {
    await rent(m, { conn, args: ['infinito'], isOwner: true })
  } finally {
    console.error = originalError
  }

  assert.deepEqual(sent, [{
    chat: m.chat,
    content: { react: { text: '👎', key: m.key } }
  }])
})
