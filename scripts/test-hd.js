import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import sharp from '../lib/sharp.js'
import hd from '../plugins/img-hd.js'

const originalRcanal = global.rcanal
after(() => { global.rcanal = originalRcanal })

test('hd amplía la imagen conservando detalles pequeños', async () => {
  global.rcanal = { contextInfo: {} }
  const pixels = Buffer.alloc(64 * 64 * 3, 255)
  for (let y = 1; y < 64; y += 4) {
    for (let x = 1; x < 64; x += 4) {
      pixels.fill(0, (y * 64 + x) * 3, (y * 64 + x) * 3 + 3)
    }
  }
  const input = await sharp(pixels, { raw: { width: 64, height: 64, channels: 3 } }).png().toBuffer()
  let output
  const conn = {
    sendMessage: async (chat, message) => {
      if (message.image) {
        output = {
          ...message,
          image: Buffer.isBuffer(message.image) ? message.image : await readFile(message.image.url)
        }
      } else {
        throw new Error(message.text)
      }
    }
  }
  const m = {
    chat: 'group@g.us',
    quoted: { mtype: 'imageMessage', msg: { mimetype: 'image/png' }, download: async () => input }
  }
  await hd(m, { conn, args: [], usedPrefix: '.', command: 'hd' })
  const metadata = await sharp(output.image).metadata()
  assert.equal(metadata.width, 160)
  assert.equal(metadata.height, 160)
  const stats = await sharp(output.image).stats()
  assert.ok(stats.channels[0].stdev > 62, 'Los detalles finos deben conservar suficiente contraste')
  assert.match(output.caption, /sin IA/)
})

test('hd procesa un sticker WebP localmente', async () => {
  global.rcanal = { contextInfo: {} }
  const input = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#4488cc' } }).webp().toBuffer()
  const sent = []
  const conn = { sendMessage: async (chat, message) => sent.push(message) }
  const m = {
    chat: 'group@g.us',
    quoted: { mtype: 'stickerMessage', msg: { mimetype: 'image/webp' }, download: async () => input }
  }
  await hd(m, { conn, args: ['2x'], usedPrefix: '.', command: 'hd' })
  const metadata = await sharp(sent[0].image).metadata()
  assert.equal(metadata.width, 80)
  assert.equal(metadata.height, 60)
})
