import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { proto } from '@whiskeysockets/baileys'

const originalCwd = process.cwd()
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'pucca-test-sticker-'))
process.chdir(temp)
const { instalarStickerSonido, audioDeSticker, extraerAudioOgg } = await import('../lib/sticker-sonido.js')
const { default: sticker } = await import('../plugins/stickers.js')
const { default: delmeta } = await import('../plugins/stickers-delmeta.js')
const { default: sharp } = await import('../lib/sharp.js')
let receivedHash
let receivedAudio

after(async () => {
  await new Promise(resolve => setTimeout(resolve, 3200))
  process.chdir(originalCwd)
  await fs.rm(temp, { recursive: true, force: true })
})

function createVideo(name, audio) {
  const file = path.join(temp, name)
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:r=10']
  if (audio) args.push('-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000')
  args.push('-t', '1', '-c:v', 'mpeg4')
  if (audio) args.push('-c:a', 'aac')
  args.push(file)
  execFileSync('ffmpeg', args)
  return fs.readFile(file)
}

function createConnection() {
  const relayed = []
  const files = []
  const replies = []
  return {
    relayed, files, replies,
    waUploadToServer: async () => ({ mediaUrl: 'https://example.com/media', directPath: '/media' }),
    relayMessage: async (jid, message) => {
      const bytes = proto.Message.encode(message).finish()
      relayed.push(proto.Message.decode(bytes))
    },
    sendFile: async (...args) => files.push(args),
    reply: async (chat, text) => replies.push(text)
  }
}

test('convierte un video con audio, conserva el audio al cambiar metadatos y respeta videos mudos', async () => {
  instalarStickerSonido()
  instalarStickerSonido()
  const conn = createConnection()
  const video = await createVideo('audio.mp4', true)
  const silent = await createVideo('silent.mp4', false)
  const audio = await extraerAudioOgg(video, 7)
  assert.ok(audio.buffer.subarray(0, 4).equals(Buffer.from('OggS')))
  assert.ok(audio.seconds > 0 && audio.seconds <= 7)
  assert.equal(await extraerAudioOgg(silent, 7), null)

  const message = {
    chat: 'group@g.us', sender: 'one@s.whatsapp.net', pushName: 'Prueba',
    key: { id: 'one', remoteJid: 'group@g.us' },
    quoted: { msg: { mimetype: 'video/mp4', seconds: 1 }, download: async () => video },
    reply: async text => conn.replies.push(text)
  }
  await sticker(message, { conn, args: [], usedPrefix: '.', command: 's' })
  assert.deepEqual(conn.replies, [])
  assert.equal(conn.relayed.length, 1)
  const sent = conn.relayed[0].stickerMessage
  assert.ok(sent?.isAnimated)
  const savedAudio = audioDeSticker(sent.fileSha256)
  assert.ok(savedAudio?.length)

  const webp = await sharp({ create: { width: 16, height: 16, channels: 4, background: '#ff0000' } }).webp().toBuffer()
  message.quoted = { msg: { mimetype: 'image/webp', fileSha256: sent.fileSha256 }, download: async () => webp }
  await delmeta(message, { conn, text: 'Pack|Autor', usedPrefix: '.', command: 'take' })
  assert.deepEqual(conn.replies, [])
  assert.equal(conn.relayed.length, 2)
  assert.deepEqual(audioDeSticker(conn.relayed[1].stickerMessage.fileSha256), savedAudio)

  message.sender = 'two@s.whatsapp.net'
  message.quoted = { msg: { mimetype: 'video/mp4', seconds: 1 }, download: async () => silent }
  await sticker(message, { conn, args: [], usedPrefix: '.', command: 's' })
  assert.deepEqual(conn.replies, [])
  assert.equal(conn.files.length, 1)
  assert.equal(conn.relayed.length, 2)

  message.quoted = { msg: { mimetype: 'image/webp', fileSha256: Buffer.alloc(32, 2) }, download: async () => webp }
  await delmeta(message, { conn, text: 'Pack|Autor', usedPrefix: '.', command: 'take' })
  assert.deepEqual(conn.replies, [])
  assert.equal(conn.files.length, 2)
  assert.equal(conn.relayed.length, 2)
})

test('comprime un video detallado a menos de 500 KB incluyendo metadatos', async () => {
  const file = path.join(temp, 'detailed.mp4')
  execFileSync('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=512x512:rate=15',
    '-vf', 'noise=alls=20:allf=t', '-t', '4', '-c:v', 'mpeg4', '-q:v', '3', file
  ])
  const video = await fs.readFile(file)
  const conn = createConnection()
  const message = {
    chat: 'group@g.us', sender: 'three@s.whatsapp.net', pushName: 'Prueba',
    key: { id: 'three', remoteJid: 'group@g.us' },
    quoted: { msg: { mimetype: 'video/mp4', seconds: 4 }, download: async () => video },
    reply: async text => conn.replies.push(text)
  }
  await sticker(message, { conn, args: [], usedPrefix: '.', command: 's' })
  assert.deepEqual(conn.replies, [])
  assert.equal(conn.files.length, 1)
  assert.ok(conn.files[0][1].length <= 500 * 1024)
})

test('recupera audio de un sticker recibido y lo conserva tras reiniciar', async () => {
  receivedHash = Buffer.alloc(32, 7)
  receivedAudio = Buffer.from('audio-protobuf')
  const stickerBytes = proto.Message.StickerMessage.encode({ fileSha256: receivedHash })
    .uint32((26 << 3) | 2).bytes(receivedAudio).finish()
  const inner = proto.Message.encode({}).uint32((26 << 3) | 2).bytes(stickerBytes).finish()
  const container = proto.Message.encode({}).uint32((1 << 3) | 2).bytes(inner).finish()
  const bytes = proto.Message.encode({}).uint32((134 << 3) | 2).bytes(container).finish()
  const decoded = proto.Message.decode(bytes)
  assert.deepEqual(Buffer.from(decoded.stickerMessage.fileSha256), receivedHash)
  assert.deepEqual(audioDeSticker(receivedHash), receivedAudio)

  const normal = proto.Message.decode(proto.Message.encode({ conversation: 'hola' }).finish())
  assert.equal(normal.conversation, 'hola')
  await new Promise(resolve => setTimeout(resolve, 3200))
  const moduleUrl = pathToFileURL(path.join(originalCwd, 'lib', 'sticker-sonido.js')).href
  const script = `const lib = await import(${JSON.stringify(moduleUrl)}); lib.instalarStickerSonido(); console.log(lib.audioDeSticker(${JSON.stringify(receivedHash.toString('base64'))})?.toString())`
  const restored = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: temp, encoding: 'utf8' })
  assert.equal(restored.trim(), receivedAudio.toString())
})
