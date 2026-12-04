import sharp from '../lib/sharp.js'

const MAX_SIDE = 4096
const MAX_SCALE = 4

function isImageMedia(mime = '', mtype = '') {
  return /image|webp|sticker/i.test(mime) || /imageMessage|stickerMessage/i.test(mtype)
}

function resolveMediaTarget(m) {
  if (m.quoted) {
    const mime = (m.quoted.msg || m.quoted).mimetype || m.quoted.mediaType || ''
    const mtype = m.quoted.mtype || ''
    if (isImageMedia(mime, mtype) && m.quoted.download) return m.quoted
  }

  const mime = (m.msg || m).mimetype || m.mediaType || ''
  const mtype = m.mtype || ''
  if (isImageMedia(mime, mtype) && m.download) return m

  return null
}

function clampScale(value) {
  return Math.min(MAX_SCALE, Math.max(1, value))
}

function autoScale(origW, origH) {
  const maxSide = Math.max(origW || 1, origH || 1)

  if (maxSide >= 2200) return 1.25
  if (maxSide >= 1600) return 1.5
  if (maxSide >= 1000) return 1.75
  if (maxSide < 500) return 2.5
  return 2
}

function parseScale(args) {
  const input = (args.join(' ') || '').trim().toLowerCase()
  const match = input.match(/^x(\d+(?:\.\d)?)$/) || input.match(/^(\d+(?:\.\d)?)x?$/)
  return match ? clampScale(Number(match[1])) : null
}

function calcOutputDims(origW, origH, scale) {
  let width = Math.round((origW || 1) * scale)
  let height = Math.round((origH || 1) * scale)

  if (width > MAX_SIDE || height > MAX_SIDE) {
    const ratio = Math.min(MAX_SIDE / width, MAX_SIDE / height)
    width = Math.round(width * ratio)
    height = Math.round(height * ratio)
  }

  return { width, height, scale }
}

async function loadImageBuffer(media, mime) {
  if (/webp|image\//i.test(mime)) {
    return sharp(media).rotate().toBuffer()
  }

  throw new Error('Formato no compatible')
}

async function enhanceToHd(buffer, dims, strength, smallImage) {
  const level = Math.max(2, strength) - 2
  let pipeline = sharp(buffer).rotate()
  if (!smallImage) pipeline = pipeline.normalize()

  const out = await pipeline
    .modulate({ brightness: smallImage ? 1.04 : 1.03, saturation: smallImage ? 1.03 : 1.05 })
    .linear(smallImage ? 1.12 + level * 0.04 : 1.3 + level * 0.08, smallImage ? -4 - level * 2 : -10 - level * 5)
    .resize(dims.width, dims.height, {
      kernel: sharp.kernel.lanczos3,
      fit: 'fill',
      withoutEnlargement: false
    })
    .sharpen(smallImage
      ? { sigma: 1 + level * 0.1, m1: 0.6 + level * 0.15, m2: 1.1 + level * 0.25, y2: 15 + level * 3, y3: 25 + level * 4 }
      : { sigma: 1.35 + level * 0.15, m1: 1.5 + level * 0.35, m2: 2.4 + level * 0.4, y2: 25 + level * 5, y3: 45 + level * 5 })
    .jpeg({ quality: 96, chromaSubsampling: '4:4:4' })
    .toBuffer()

  const meta = await sharp(out).metadata()
  return { buffer: out, width: meta.width, height: meta.height }
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

let handler = async (m, { conn, args, usedPrefix, command }) => {
  try {
    const target = resolveMediaTarget(m)

    if (!target) {
      return conn.sendMessage(m.chat, {
        text: `*[❗] Enviá una *imagen* o *sticker* con el comando, o respondé a uno con ${usedPrefix + command}*\n\nEjemplos:\n> ${usedPrefix + command}\n> ${usedPrefix + command} x2\n> ${usedPrefix + command} x3\n> ${usedPrefix + command} x4`,
        contextInfo: { ...rcanal.contextInfo }
      }, { quoted: m })
    }

    const mime = (target.msg || target).mimetype || target.mediaType || ''
    const media = await target.download()
    if (!media?.length) throw new Error('No se pudo descargar la imagen')

    const source = await loadImageBuffer(media, mime)
    const sourceMeta = await sharp(source).metadata()
    const requestedScale = parseScale(args)
    const scale = requestedScale ?? autoScale(sourceMeta.width, sourceMeta.height)
    const strength = Math.max(2, requestedScale ?? 2)
    const dims = calcOutputDims(sourceMeta.width, sourceMeta.height, scale)
    const smallImage = Math.max(sourceMeta.width, sourceMeta.height) < 500
    const { buffer, width, height } = await enhanceToHd(source, dims, strength, smallImage)

    const actualScale = width / sourceMeta.width
    const caption = `*[✓] Imagen mejorada localmente*\n> Original: ${sourceMeta.width}×${sourceMeta.height} (${formatSize(media.length)})\n> Mejorada: ${width}×${height} (${formatSize(buffer.length)})\n> Escala: ×${actualScale.toFixed(2).replace(/\.00$/, '')}\n> Intensidad: x${strength}`

    await conn.sendMessage(m.chat, {
      image: buffer,
      caption,
      contextInfo: { ...rcanal.contextInfo }
    }, { quoted: m })
  } catch (e) {
    console.error('[hd] Error:', e)
    await conn.sendMessage(m.chat, {
      text: `*[❌] Error al mejorar la imagen: ${e.message || 'desconocido'}*`,
      contextInfo: { ...rcanal.contextInfo }
    }, { quoted: m })
  }
}

handler.help = ['#hd + {imagen/sticker con caption o respondiendo} → mejora nitidez y calidad']
handler.tags = ['herramientas']
handler.command = ['hd', 'mejorar', 'nitidez', 'enhd', 'calidad', 'upscale']

export default handler
