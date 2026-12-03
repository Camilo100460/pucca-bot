import assert from 'node:assert/strict'
import { test } from 'node:test'
import sharp from '../lib/sharp.js'
import ship from '../plugins/game_ship.js'

test('ship genera una tarjeta cuando no hay fotos de perfil', async () => {
  const sent = []
  const replies = []
  const conn = {
    user: { id: '999999@s.whatsapp.net' },
    chats: {},
    decodeJid: jid => jid,
    groupMetadata: async () => ({ participants: [] }),
    profilePictureUrl: async () => { throw new Error('sin foto') },
    getName: () => 'Amigo',
    sendMessage: async (chat, message) => sent.push(message)
  }
  const m = {
    chat: 'group@g.us', sender: '111111@s.whatsapp.net',
    isGroup: true, pushName: 'Persona', reply: async text => replies.push(text)
  }
  const participants = [
    { id: '111111@s.whatsapp.net' },
    { id: '222222@s.whatsapp.net' },
    { id: '999999@s.whatsapp.net' }
  ]
  await ship(m, { conn, participants })
  assert.deepEqual(replies, [])
  assert.equal(sent.length, 1)
  const metadata = await sharp(sent[0].image).metadata()
  assert.equal(metadata.width, 900)
  assert.equal(metadata.height, 600)
  assert.deepEqual(sent[0].mentions, ['111111@s.whatsapp.net', '222222@s.whatsapp.net'])
})
