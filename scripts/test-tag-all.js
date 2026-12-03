import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import tagAll from '../plugins/tag-all.js'

const originalOwner = global.owner
const originalOwnerLid = global.ownerLid
after(() => {
  global.owner = originalOwner
  global.ownerLid = originalOwnerLid
})

async function notify(message, command, quoted) {
  global.owner = []
  global.ownerLid = []
  const participants = [{ id: 'user@s.whatsapp.net', admin: 'admin' }]
  let sent
  const conn = {
    chats: { 'group@g.us': { metadata: { participants } } },
    user: { id: 'bot@s.whatsapp.net', jid: 'bot@s.whatsapp.net' },
    decodeJid: id => id,
    cMod: (chat, message, text, sender, options) => {
      sent = { text, mentions: options.mentions }
      return { message: {}, key: {} }
    },
    relayMessage: async () => {}
  }
  const m = {
    chat: 'group@g.us',
    isGroup: true,
    sender: 'user@s.whatsapp.net',
    text: message,
    quoted,
    getQuotedObj: async () => null
  }
  const text = message.trim().split(/\s+/).slice(1).join(' ')
  await tagAll(m, { conn, text, participants, isAdmin: true, command })
  return sent
}

test('notificaciones preservan espacios y saltos de línea del mensaje', async () => {
  const original = 'SCRIMS  MIXTAS\n\n  B1: 2PM\n\nB2: 4PM  '
  for (const command of ['.n', 'n', 'notify']) {
    const sent = await notify(`${command} ${original}`, command)
    assert.equal(sent.text, original)
    assert.deepEqual(sent.mentions, ['user@s.whatsapp.net'])
  }
  assert.equal((await notify('.n\r\n\r\nAviso', '.n')).text, '\r\nAviso')
})

test('notificaciones usan el texto citado o el mensaje predeterminado si no hay texto', async () => {
  assert.equal((await notify('.n', '.n', { text: 'Primera\n\nSegunda' })).text, 'Primera\n\nSegunda')
  assert.equal((await notify('.n   \n', '.n')).text, '🔔 Notificación para todos')
})

test('el alias + mantiene su comportamiento anterior', async () => {
  assert.equal((await notify('+2 Hola\n\nGrupo', '+2')).text, '+2 Hola\n\nGrupo')
})
