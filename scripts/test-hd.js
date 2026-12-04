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
  assert.doesNotMatch(output.caption, /sin IA/i)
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

test('hd aumenta el contraste y la nitidez de una captura oscura', async () => {
  global.rcanal = { contextInfo: {} }
  let strokes = ''
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 30; i++) {
      const x = 20 + i * 9
      const y = 34 + row * 55
      strokes += `<rect x="${x}" y="${y}" width="2" height="16"/><rect x="${x}" y="${y}" width="6" height="2"/><rect x="${x}" y="${y + 7}" width="5" height="2"/>`
    }
  }
  const svg = `<svg width="320" height="160" xmlns="http://www.w3.org/2000/svg"><rect width="320" height="160" fill="#29242f"/><rect width="320" height="4" fill="#eee"/><g fill="#a49c93">${strokes}</g><path d="M0 80H320" stroke="#111" stroke-width="2"/></svg>`
  const input = await sharp(Buffer.from(svg)).blur(0.7).png().toBuffer()
  const sent = []
  const conn = { sendMessage: async (chat, message) => sent.push(message) }
  const m = {
    chat: 'group@g.us',
    quoted: { mtype: 'imageMessage', msg: { mimetype: 'image/png' }, download: async () => input }
  }
  for (const arg of ['x2', 'x3', 'x4', 'x9']) {
    await hd(m, { conn, args: [arg], usedPrefix: '.', command: 'hd' })
  }
  for (const [index, scale] of [2, 3, 4, 4].entries()) {
    assert.ok(sent[index].image, sent[index].text)
    const metadata = await sharp(sent[index].image).metadata()
    assert.equal(metadata.width, 320 * scale)
    assert.equal(metadata.height, 160 * scale)
    assert.match(sent[index].caption, new RegExp(`Intensidad: x${scale}`))
  }
  assert.deepEqual(sent[2].image, sent[3].image)
  const baseline = await sharp(input).resize(640, 320).jpeg({ quality: 96, chromaSubsampling: '4:4:4' }).toBuffer()
  const previous = await sharp(input)
    .normalize()
    .modulate({ brightness: 1.03, saturation: 1.1 })
    .linear(1.8, -25)
    .resize(640, 320, { kernel: sharp.kernel.lanczos3, fit: 'fill', withoutEnlargement: false })
    .sharpen({ sigma: 2, m1: 4, m2: 6, y2: 50, y3: 100 })
    .jpeg({ quality: 96, chromaSubsampling: '4:4:4' })
    .toBuffer()
  const contrast = async buffer => (await sharp(buffer).greyscale().stats()).channels[0].stdev
  const edgeStrength = async buffer => {
    const { data, info } = await sharp(buffer).greyscale().raw().toBuffer({ resolveWithObject: true })
    let total = 0
    for (let y = 10; y < info.height; y++) {
      for (let x = 1; x < info.width; x++) {
        const index = y * info.width + x
        total += Math.abs(data[index] - data[index - 1])
      }
    }
    return total / ((info.height - 10) * (info.width - 1))
  }
  assert.ok(await contrast(sent[0].image) > (await contrast(baseline)) * 1.2)
  assert.ok(await edgeStrength(sent[0].image) > (await edgeStrength(baseline)) * 1.5)
  assert.ok(await contrast(sent[0].image) < (await contrast(previous)) * 0.95, 'El contraste debe ser más suave que antes')
  assert.ok(await edgeStrength(sent[0].image) < (await edgeStrength(previous)) * 0.9, 'La nitidez debe ser más suave que antes')
  const sameSize = await Promise.all(sent.slice(0, 3).map(({ image }) => sharp(image).resize(640, 320).png().toBuffer()))
  const contrasts = await Promise.all(sameSize.map(contrast))
  const edges = await Promise.all(sameSize.map(edgeStrength))
  assert.ok(contrasts[2] > contrasts[0], `Contrastes: ${contrasts}`)
  const baselineEdges = await edgeStrength(baseline)
  assert.ok(edges.every(edge => edge > baselineEdges * 1.5), `Nitidez: ${edges}`)

  const previousMax = await sharp(input)
    .normalize()
    .modulate({ brightness: 1.03, saturation: 1.1 })
    .linear(2.6, -85)
    .resize(1280, 640, { kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 3, m1: 8, m2: 10, y2: 70, y3: 140 })
    .jpeg({ quality: 96, chromaSubsampling: '4:4:4' })
    .toBuffer()
  const clipped = async buffer => {
    const data = await sharp(buffer).greyscale().raw().toBuffer()
    return data.reduce((count, value) => count + (value <= 5 || value >= 250 ? 1 : 0), 0)
  }
  assert.ok(await clipped(sent[2].image) < await clipped(previousMax), 'La intensidad máxima debe recortar menos luces y sombras')
})

test('hd x4 respeta el límite de dimensiones sin reducir la intensidad', async () => {
  global.rcanal = { contextInfo: {} }
  const input = await sharp({ create: { width: 1100, height: 20, channels: 3, background: '#4488cc' } }).png().toBuffer()
  const sent = []
  const conn = { sendMessage: async (chat, message) => sent.push(message) }
  const m = {
    chat: 'group@g.us',
    quoted: { mtype: 'imageMessage', msg: { mimetype: 'image/png' }, download: async () => input }
  }
  await hd(m, { conn, args: ['x4'], usedPrefix: '.', command: 'hd' })
  assert.ok(sent[0].image, sent[0].text)
  const metadata = await sharp(sent[0].image).metadata()
  assert.equal(metadata.width, 4096)
  assert.match(sent[0].caption, /Intensidad: x4/)
})
