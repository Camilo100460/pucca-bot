import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import axios from 'axios'
import { getBotName } from '../lib/bot-name.js'
import { buildBombaBoardSvg, buildBombaInviteSvg } from '../lib/bomba-board.js'
import { buildMinerBoardSvg, buildMinerInviteSvg } from '../lib/miner-board.js'
import { buildMichiBoardSvg, buildMichiInviteSvg } from '../lib/michi-board.js'
import menu from '../plugins/main-menu2.js'
import ai from '../plugins/ia-chatgpt.js'
import listNotes from '../plugins/group-vernotas.js'
import deleteNote from '../plugins/group-delnota.js'
import subMessage from '../plugins/owner-subme.js'
import tagAll from '../plugins/todos.js'

const original = {
  name: global.namebot, conn: global.conn, db: global.db, rcanal: global.rcanal, conns: global.conns,
  existsSync: fs.existsSync, readFileSync: fs.readFileSync, axiosGet: axios.get
}
after(() => {
  global.namebot = original.name
  global.conn = original.conn
  global.db = original.db
  global.rcanal = original.rcanal
  global.conns = original.conns
  fs.existsSync = original.existsSync
  fs.readFileSync = original.readFileSync
  axios.get = original.axiosGet
})

test('notas y mensajes a sub-bots usan el nombre configurado', async () => {
  const sent = []
  const conn = {
    user: { id: '111111@s.whatsapp.net' },
    groupMetadata: async () => ({ subject: 'Grupo' }),
    sendMessage: async (chat, content) => sent.push(content)
  }
  global.conn = conn
  global.namebot = 'Pucca Bot'
  global.rcanal = { contextInfo: {} }
  global.conns = [{ user: { jid: '222222@s.whatsapp.net' }, ws: { socket: { readyState: 1 } } }]
  global.db = { data: { notes: { group: [] } } }
  const m = { chat: 'group', sender: '123@s.whatsapp.net', isGroup: true }
  const context = { conn, args: [], usedPrefix: '.', command: 'vernotas' }

  await listNotes(m, context)
  await listNotes({ ...m, mentionedJid: [m.sender] }, context)
  global.db.data.notes.group.push({ author: m.sender, content: 'nota', expiresAt: Date.now() + 60000 })
  await listNotes(m, context)
  await listNotes({ ...m, mentionedJid: [m.sender] }, context)
  await deleteNote(m, { ...context, args: ['1'] })
  await subMessage(m, { ...context, text: 'hola', isOwner: true })
  await tagAll(m, { ...context, isAdmin: true, participants: [{ id: m.sender }] })

  assert.equal(sent.length, 8)
  for (const message of sent) {
    assert.match(message.text, /Pucca Bot/)
    assert.doesNotMatch(message.text, /PAIN COMMUNITY/i)
  }
})

test('el nombre principal cambia en tiempo de ejecución y respeta los sub-bots personalizados', async () => {
  const main = { user: { id: '111111@s.whatsapp.net' } }
  const sub = { user: { id: '222222@s.whatsapp.net' } }
  const other = { user: { id: '333333@s.whatsapp.net' } }
  global.conn = main
  global.namebot = 'Nombre nuevo'
  const subPath = path.join('Serbot', '222222', 'config.json')
  fs.existsSync = file => file === subPath || original.existsSync(file)
  fs.readFileSync = (file, ...args) => file === subPath
    ? JSON.stringify({ name: 'Mi sub-bot' })
    : original.readFileSync(file, ...args)
  try {
    assert.equal(getBotName(main), 'Nombre nuevo')
    assert.equal(getBotName(sub), 'Mi sub-bot')
    assert.equal(getBotName(other), 'Nombre nuevo')
    global.namebot = 'Otro nombre'
    assert.equal(getBotName(main), 'Otro nombre')
    assert.equal(getBotName(sub), 'Mi sub-bot')
    assert.equal(getBotName(other), 'Otro nombre')

    const sent = []
    sub.sendMessage = async (chat, content) => sent.push(content)
    await menu({ chat: 'group', sender: '123@s.whatsapp.net' }, { conn: sub, args: [] })
    assert.match(sent[0].caption, /\*Mi sub-bot\*/)
  } finally {
    fs.existsSync = original.existsSync
    fs.readFileSync = original.readFileSync
  }
})

test('los tableros e invitaciones usan el nombre y escapan caracteres SVG', () => {
  global.namebot = 'Luna & <Bot>'
  global.db = { data: { users: {} } }
  const game = { player1: '111111@s.whatsapp.net', player2: '222222@s.whatsapp.net', currentPlayer: '111111@s.whatsapp.net', cells: [], bet: 1 }
  const invites = { challengerName: 'Uno', opponentName: 'Dos', bet: 1 }
  for (const svg of [
    buildBombaBoardSvg(game), buildBombaInviteSvg(invites),
    buildMinerBoardSvg(game), buildMinerInviteSvg(invites),
    buildMichiBoardSvg(game), buildMichiInviteSvg(invites)
  ]) {
    assert.match(svg, /Luna &amp; &lt;Bot&gt;/)
    assert.doesNotMatch(svg, /MAY-BOT/)
  }
})

test('la IA responde al nombre configurado y lo incluye en las instrucciones', async () => {
  const urls = []
  axios.get = async url => {
    urls.push(new URL(url))
    return { status: 200, data: { status: true, data: { result: 'Respuesta.' } } }
  }
  const sent = []
  const conn = { user: { id: '111111@s.whatsapp.net' }, prefix: '.', sendMessage: async (chat, content) => sent.push(content) }
  global.conn = conn
  global.namebot = 'Sol + Bot'
  await ai.all({ chat: 'a', text: 'hola Sol + Bot, ¿cómo estás?' }, { conn })
  assert.equal(sent.length, 1)
  assert.equal(urls[0].pathname, '/ia/gptprompt')
  assert.match(urls[0].searchParams.get('prompt'), /Sol \+ Bot/)
  assert.equal(urls[0].searchParams.get('text'), 'hola , ¿cómo estás')
  await ai.all({ chat: 'b', text: 'hola Solll Bot' }, { conn })
  assert.equal(sent.length, 1)
  global.namebot = 'Pucca Bot'
  await ai.all({ chat: 'pucca', text: 'pucca bot hola' }, { conn })
  assert.equal(sent.length, 2)
  assert.match(urls.at(-1).searchParams.get('prompt'), /Pucca Bot/)
  global.namebot = 'Mini Bot'
  await ai.all({ chat: 'c', text: 'mini hola' }, { conn })
  assert.equal(sent.length, 3)
})
