import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import fs from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import welcome from '../plugins/welcome-group.js'
import antiDemote from '../plugins/anti-demote.js'
import demote from '../plugins/group-demote.js'
import kick from '../plugins/group-kick.js'
import warn from '../plugins/group-warn.js'
import { handleWelcomeGoodbye } from '../lib/welcome-goodbye.js'
import { handleAntiDemote } from '../lib/anti-demote.js'
import store from '../lib/store.js'

const originalDb = global.db
const originalConns = global.conns
const originalOwner = global.owner
const originalOwnerLid = global.ownerLid
const originalRcanal = global.rcanal
const savedFiles = []
after(async () => {
  for (const file of savedFiles) await fs.unlink(file).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  global.db = originalDb
  global.conns = originalConns
  global.owner = originalOwner
  global.ownerLid = originalOwnerLid
  global.rcanal = originalRcanal
})

const group = 'group@g.us'
const people = [
  { id: '100001@lid', phoneNumber: '100001@s.whatsapp.net', admin: 'admin' },
  { id: '200002@lid', phoneNumber: '200002@s.whatsapp.net', admin: 'admin' },
  { id: '300003@lid', phoneNumber: '300003@s.whatsapp.net', admin: 'admin' },
  { id: '400004@lid', phoneNumber: '400004@s.whatsapp.net', admin: null }
]

function setup() {
  const sent = []
  const actions = []
  global.db = { data: { bienvenidas: {}, modoSub: {} }, write: async () => {} }
  const conn = {
    decodeJid: id => id,
    user: { id: '300003@s.whatsapp.net', lid: '300003@lid' },
    getName: async () => 'Persona',
    groupMetadata: async () => ({ subject: 'Grupo prueba', desc: 'Descripción', participants: people }),
    profilePictureUrl: async () => 'https://example.com/image.jpg',
    sendMessage: async (id, payload) => sent.push(payload),
    groupParticipantsUpdate: async (id, targets, action) => {
      actions.push({ id, targets, action })
      return [{ status: '200' }]
    }
  }
  const m = {
    chat: group, isGroup: true, sender: '100001@lid',
    key: { participantAlt: '100001@s.whatsapp.net' },
    reply: async text => sent.push({ text })
  }
  return { conn, m, sent, actions }
}

test('bienvenida y despedida se configuran independientemente con variables', async () => {
  const { conn, m, sent } = setup()
  const base = { conn, isAdmin: true, isOwner: false, usedPrefix: '.', args: [], text: '' }
  await welcome(m, { ...base, command: 'setwelcome', text: 'Hola @user en @group: @desc' })
  await welcome(m, { ...base, command: 'enable', args: ['welcome'] })
  await welcome(m, { ...base, command: 'enable', args: ['bye'] })
  await welcome(m, { ...base, command: 'disable', args: ['bye'] })
  const config = global.db.data.bienvenidas[group]
  assert.equal(config.welcomeEnabled, true)
  assert.equal(config.goodbyeEnabled, false)
  await handleWelcomeGoodbye(conn, { id: group, action: 'add', participants: [people[3]] })
  const greeting = sent.find(item => item.caption)
  assert.equal(greeting.caption, 'Hola @400004 en Grupo prueba: Descripción')
  assert.deepEqual(greeting.contextInfo.mentionedJid, ['400004@lid'])
  const before = sent.length
  await handleWelcomeGoodbye(conn, { id: group, action: 'remove', participants: [people[3]] })
  assert.equal(sent.length, before)
})

test('archivos y audio se guardan y envían sin activar el texto', async () => {
  const { conn, m, sent } = setup()
  const base = { conn, isAdmin: true, isOwner: false, usedPrefix: '.', args: [], text: '' }
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
  m.quoted = { msg: { mimetype: 'image/png' }, download: async () => png }
  await welcome(m, { ...base, command: 'setbye', text: 'Adiós @user' })
  const config = global.db.data.bienvenidas[group]
  savedFiles.push(config.goodbyeMedia.path)
  assert.equal(config.goodbyeEnabled, false)
  const wav = Buffer.alloc(48)
  wav.write('RIFF', 0); wav.writeUInt32LE(40, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(4, 40)
  m.quoted = { msg: { mimetype: 'audio/wav' }, download: async () => wav }
  await welcome(m, { ...base, command: 'setaudbye' })
  savedFiles.push(config.goodbyeAudio.path)
  await welcome(m, { ...base, command: 'enable', args: ['audbye'] })
  await handleWelcomeGoodbye(conn, { id: group, action: 'remove', participants: [people[3]] })
  assert.equal(sent.filter(item => item.audio).length, 1)
  assert.equal(sent.filter(item => item.caption).length, 0)
  await welcome(m, { ...base, command: 'enable', args: ['bye'] })
  await handleWelcomeGoodbye(conn, { id: group, action: 'remove', participants: [people[3]] })
  assert.equal(sent.find(item => item.image)?.caption, 'Adiós @400004')
})

test('solo administradores configuran bienvenidas', async () => {
  const { m, sent, conn } = setup()
  await welcome(m, { conn, isAdmin: false, isOwner: false, command: 'enable', args: ['welcome'], usedPrefix: '.' })
  assert.match(sent[0].text, /Solo un administrador/)
  assert.equal(global.db.data.bienvenidas[group], undefined)
})

test('si falta foto y respaldo, envía el texto de bienvenida', async () => {
  const { conn, m, sent } = setup()
  conn.profilePictureUrl = async () => { throw new Error('sin foto') }
  const base = { conn, isAdmin: true, isOwner: false, usedPrefix: '.', args: [], text: '' }
  await welcome(m, { ...base, command: 'setwelcome', text: 'Hola @user' })
  await welcome(m, { ...base, command: 'enable', args: ['welcome'] })
  await handleWelcomeGoodbye(conn, { id: group, action: 'add', participants: [people[3]] })
  assert.equal(sent.at(-1).text, 'Hola @400004')
})

test('convierte un GIF citado y lo envía como video animado', { skip: spawnSync('ffmpeg', ['-version']).status !== 0 }, async () => {
  const { conn, m, sent } = setup()
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
  m.quoted = { msg: { mimetype: 'image/gif' }, download: async () => gif }
  const base = { conn, isAdmin: true, isOwner: false, usedPrefix: '.', args: [], text: '' }
  await welcome(m, { ...base, command: 'setwelcome', text: 'Hola @user' })
  const media = global.db.data.bienvenidas[group].welcomeMedia
  assert.ok(media, sent.at(-1)?.text)
  savedFiles.push(media.path)
  assert.equal(media.kind, 'video')
  assert.equal(media.gifPlayback, true)
  await welcome(m, { ...base, command: 'enable', args: ['welcome'] })
  await handleWelcomeGoodbye(conn, { id: group, action: 'add', participants: [people[3]] })
  assert.equal(sent.find(item => item.video)?.gifPlayback, true)
})

test('protección sanciona al responsable, excepto al activador, y limita la desactivación', async () => {
  const { conn, m, sent, actions } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  const config = global.db.data.antiDemote[group]
  assert.equal(config.enabled, true)
  assert.deepEqual(sent[0], { react: { text: '✅', key: m.key } })
  const metadata = await conn.groupMetadata(group)
  await handleAntiDemote(conn, { id: group, action: 'demote', author: '100001@s.whatsapp.net', participants: [people[3]] }, metadata)
  assert.equal(actions.length, 0)
  await handleAntiDemote(conn, { id: group, action: 'demote', author: '200002@lid', participants: [people[3]] }, metadata)
  assert.deepEqual(actions, [{ id: group, targets: ['200002@lid'], action: 'demote' }])
  const other = { ...m, sender: '200002@lid', key: {} }
  await antiDemote(other, { ...base, args: ['off'] })
  assert.equal(config.enabled, true)
  assert.match(sent.at(-1).text, /Solo quien activó/)
  await antiDemote(m, { ...base, isAdmin: false, args: ['off'] })
  assert.equal(global.db.data.antiDemote[group], undefined)
  assert.deepEqual(sent.at(-1), { react: { text: '✅', key: m.key } })
})

test('cinco expulsiones distintas en dos minutos sancionan al responsable, no al activador', async () => {
  const { conn, m, actions } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  const metadata = await conn.groupMetadata(group)
  const event = (author, target) => ({ id: group, action: 'remove', author, participants: [target] })
  for (let i = 0; i < 6; i++) {
    await handleAntiDemote(conn, event('100001@lid', `${500000 + i}@lid`), metadata)
  }
  assert.equal(actions.length, 0)
  for (let i = 0; i < 4; i++) {
    await handleAntiDemote(conn, event('200002@lid', `${500000 + i}@lid`), metadata)
  }
  await handleAntiDemote(conn, event('200002@lid', '500000@lid'), metadata)
  assert.equal(actions.length, 0)
  await handleAntiDemote(conn, event('200002@lid', '500004@lid'), metadata)
  await handleAntiDemote(conn, event('200002@lid', '500005@lid'), metadata)
  assert.deepEqual(actions, [{ id: group, targets: ['200002@lid'], action: 'demote' }])
})

test('expulsiones antiguas no cuentan y un evento puede incluir varias personas', async () => {
  const { conn, m, actions } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  const metadata = await conn.groupMetadata(group)
  const realNow = Date.now
  let now = realNow()
  Date.now = () => now
  try {
    const event = targets => ({ id: group, action: 'remove', author: '200002@lid', participants: targets })
    await handleAntiDemote(conn, event(['500001@lid', '500002@lid', '500003@lid', '500004@lid']), metadata)
    now += 120000
    await handleAntiDemote(conn, event(['500005@lid']), metadata)
    assert.equal(actions.length, 0)
    await handleAntiDemote(conn, event(['500006@lid', '500007@lid', '500008@lid', '500009@lid']), metadata)
    assert.equal(actions.length, 1)
  } finally {
    Date.now = realNow
  }
})

test('desactivar limpia el contador y evita sanciones con la protección apagada', async () => {
  const { conn, m, actions } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  const metadata = await conn.groupMetadata(group)
  const event = targets => ({ id: group, action: 'remove', author: '200002@lid', participants: targets })
  await antiDemote(m, { ...base, args: ['on'] })
  await handleAntiDemote(conn, event(['500001@lid', '500002@lid', '500003@lid', '500004@lid']), metadata)
  await antiDemote(m, { ...base, args: ['off'] })
  await handleAntiDemote(conn, event(['500005@lid', '500006@lid', '500007@lid', '500008@lid', '500009@lid']), metadata)
  await antiDemote(m, { ...base, args: ['on'] })
  await handleAntiDemote(conn, event(['500005@lid']), metadata)
  assert.equal(actions.length, 0)
})

test('eventos simultáneos no sancionan dos veces y un error de WhatsApp se comunica', async () => {
  const { conn, m, actions, sent } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  const metadata = await conn.groupMetadata(group)
  await Promise.all(Array.from({ length: 7 }, (_, i) =>
    handleAntiDemote(conn, {
      id: group, action: 'remove', author: '200002@lid', participants: [`${500000 + i}@lid`]
    }, metadata)))
  assert.equal(actions.length, 1)

  await antiDemote(m, { ...base, args: ['off'] })
  await antiDemote(m, { ...base, args: ['on'] })
  conn.groupParticipantsUpdate = async () => [{ status: '403' }]
  await handleAntiDemote(conn, {
    id: group, action: 'remove', author: '200002@lid',
    participants: ['600001@lid', '600002@lid', '600003@lid', '600004@lid', '600005@lid']
  }, metadata)
  assert.match(sent.at(-1).text, /No pude quitar el cargo.*403/)
})

test('el listener procesa expulsiones masivas sin tratar salidas voluntarias como ataques', async () => {
  const { conn, m, actions, sent } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  conn.ev = new EventEmitter()
  conn.chats = {}
  store.bind(conn)
  const listener = conn.ev.listeners('group-participants.update')[0]
  await listener({ id: group, action: 'remove', participants: ['500000@lid'] })
  assert.equal(sent.length, 1)
  await listener({ id: group, action: 'remove', author: '200002@lid', participants: ['500001@lid', '500002@lid', '500003@lid', '500004@lid', '500005@lid'] })
  assert.equal(actions[0].targets[0], '200002@lid')
})

test('kick y warn cuentan expulsiones atribuidas al administrador que usa el bot', async () => {
  const { conn, m, actions } = setup()
  const victims = Array.from({ length: 5 }, (_, i) => ({ id: `${500000 + i}@lid`, admin: null }))
  const members = [...people.slice(0, 3), ...victims]
  conn.groupMetadata = async () => ({ subject: 'Grupo', participants: members })
  conn.chats = { [group]: { metadata: await conn.groupMetadata(group) } }
  conn.user.jid = conn.user.id
  global.owner = []
  global.ownerLid = []
  global.rcanal = { contextInfo: {} }
  global.db.data.users = {}
  const base = { conn, participants: members, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  const actor = { ...m, sender: '200002@lid', key: {} }
  for (const victim of victims.slice(0, 4)) {
    await kick({ ...actor, mentionedJid: [victim.id] }, { ...base, command: 'kick', args: [] })
  }
  global.db.data.warnings = { [group]: { [victims[4].id]: { count: 2, warnings: [] } } }
  await warn({ ...actor, mentionedJid: [victims[4].id] }, { ...base, command: 'warn', args: [victims[4].id] })
  assert.equal(actions.filter(action => action.action === 'remove').length, 5)
  assert.deepEqual(actions.at(-1), { id: group, targets: ['200002@lid'], action: 'demote' })
})

test('el comando demote también sanciona al administrador que lo usa', async () => {
  const { conn, m, actions } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  global.owner = []
  global.ownerLid = []
  global.rcanal = { contextInfo: {} }
  conn.chats = { [group]: { metadata: await conn.groupMetadata(group) } }
  conn.user.jid = conn.user.id
  const other = { ...m, sender: '200002@lid', key: {}, mentionedJid: ['100001@lid'] }
  await demote(other, { ...base, command: 'demote' })
  assert.deepEqual(actions.map(action => action.targets[0]), ['100001@lid', '200002@lid'])
})

test('no sanciona a otro bot conectado por sus propios eventos', async () => {
  const { conn, m, actions } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  global.conns = [{ user: { id: '200002@s.whatsapp.net' }, sendMessage: async () => {} }]
  await handleAntiDemote(conn, { id: group, action: 'demote', author: '200002@lid', participants: [people[3]] }, await conn.groupMetadata(group))
  assert.equal(actions.length, 0)
  global.conns = originalConns
})

test('el listener procesa el autor del evento recibido de WhatsApp', async () => {
  const { conn, m, actions } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  conn.ev = new EventEmitter()
  conn.chats = {}
  store.bind(conn)
  const listener = conn.ev.listeners('group-participants.update')[0]
  await listener({ id: group, action: 'demote', author: '200002@lid', participants: [people[0]] })
  assert.equal(actions[0].targets[0], '200002@lid')
})

test('no sanciona si no se puede identificar al responsable o al activador', async () => {
  const { conn, m, sent, actions } = setup()
  const base = { conn, participants: people, isAdmin: true, isOwner: false, isBotAdmin: true, usedPrefix: '.', command: 'antidemote' }
  await antiDemote(m, { ...base, args: ['on'] })
  await handleAntiDemote(conn, { id: group, action: 'demote', participants: [people[3]] }, await conn.groupMetadata(group))
  assert.equal(actions.length, 0)
  assert.match(sent.at(-1).text, /No pude identificar/)
  global.db.data.antiDemote[group].activatorIds = ['999999@s.whatsapp.net']
  const metadata = { participants: [{ id: '200002@lid', admin: 'admin' }, people[2]] }
  await handleAntiDemote(conn, { id: group, action: 'demote', author: '200002@lid', participants: [people[3]] }, metadata)
  assert.equal(actions.length, 0)
  assert.match(sent.at(-1).text, /No pude verificar/)
})
