import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileTypeFromBuffer } from 'file-type'
import { getWelcomeConfig, updateWelcomeEnabled } from '../lib/welcome-config.js'

const MEDIA_DIR = path.join(process.cwd(), 'storage', 'welcome-media')
const MAX_BYTES = 16 * 1024 * 1024
const SETTINGS = {
  welcome: 'welcomeEnabled',
  bye: 'goodbyeEnabled',
  audwel: 'welcomeAudioEnabled',
  audbye: 'goodbyeAudioEnabled'
}

function getTarget(m, audio) {
  for (const target of [m.quoted, m].filter(Boolean)) {
    const message = target.msg || target
    const mime = String(message.mimetype || target.mimetype || '').toLowerCase()
    if (typeof target.download === 'function' &&
        (audio ? mime.startsWith('audio/') : /^(image|video)\//.test(mime))) return target
  }
  return null
}

function convertGif(buffer) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', [
      '-loglevel', 'error', '-i', 'pipe:0', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
      '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1'
    ], { windowsHide: true })
    const chunks = []
    let length = 0
    let stderr = ''
    let tooLarge = false
    child.stdout.on('data', chunk => {
      length += chunk.length
      if (length > MAX_BYTES) {
        tooLarge = true
        child.kill()
      } else chunks.push(chunk)
    })
    child.stderr.on('data', chunk => { stderr += chunk.toString().slice(0, 1000) })
    child.stdin.on('error', error => {
      if (error.code !== 'EPIPE') console.error('[bienvenidas] Error enviando GIF a ffmpeg:', error)
    })
    child.once('error', reject)
    child.once('close', code => {
      if (tooLarge) return reject(new Error('El GIF convertido supera los 16 MB.'))
      if (code !== 0) return reject(new Error(`No se pudo convertir el GIF: ${stderr.trim() || `ffmpeg terminó con código ${code}`}`))
      resolve(Buffer.concat(chunks))
    })
    child.stdin.end(buffer)
  })
}

async function saveMedia(chatId, type, target, audio) {
  let buffer = await target.download()
  if (!buffer?.length || buffer.length > MAX_BYTES) throw new Error('El archivo debe pesar como máximo 16 MB.')
  let detected = await fileTypeFromBuffer(buffer)
  if (!detected || (audio ? !detected.mime.startsWith('audio/') : !/^(image|video)\//.test(detected.mime))) {
    throw new Error(`El archivo no es ${audio ? 'un audio' : 'una imagen, GIF o video'} válido.`)
  }
  const isGif = detected.mime === 'image/gif' || Boolean((target.msg || target).gifPlayback)
  if (detected.mime === 'image/gif') {
    buffer = await convertGif(buffer)
    detected = { ext: 'mp4', mime: 'video/mp4' }
  }
  await fs.mkdir(MEDIA_DIR, { recursive: true })
  const key = crypto.createHash('sha256').update(`${chatId}:${type}`).digest('hex')
  const file = path.join(MEDIA_DIR, `${key}-${crypto.randomUUID()}.${detected.ext}`)
  await fs.writeFile(file, buffer)
  return {
    path: file,
    kind: audio ? 'audio' : detected.mime.startsWith('video/') ? 'video' : 'image',
    mime: detected.mime === 'audio/x-m4a' ? 'audio/mp4' : detected.mime,
    gifPlayback: isGif
  }
}

async function removeStoredMedia(media) {
  if (!media?.path || path.dirname(path.resolve(media.path)) !== path.resolve(MEDIA_DIR)) return
  try {
    await fs.unlink(media.path)
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('[bienvenidas] No se pudo borrar el archivo anterior:', error)
  }
}

const handler = async (m, { args, text, usedPrefix, command, isAdmin, isOwner }) => {
  if (!m.isGroup) return m.reply('Este comando solo funciona en grupos.')
  if (!isAdmin && !isOwner) return m.reply('Solo un administrador puede configurar las bienvenidas.')
  const config = getWelcomeConfig(m.chat)

  if (command === 'enable' || command === 'disable') {
    const key = SETTINGS[String(args[0] || '').toLowerCase()]
    if (!key) return m.reply(`Uso: ${usedPrefix}${command} welcome | bye | audwel | audbye`)
    const previous = config[key]
    const previousEnabled = config.enabled
    config[key] = command === 'enable'
    updateWelcomeEnabled(config)
    try {
      await global.db.write()
    } catch (error) {
      config[key] = previous
      config.enabled = previousEnabled
      throw error
    }
    const audio = key === 'welcomeAudioEnabled' ? config.welcomeAudio : key === 'goodbyeAudioEnabled' ? config.goodbyeAudio : null
    return m.reply(`✅ ${args[0]} ${config[key] ? 'activado' : 'desactivado'}.${config[key] && key.includes('Audio') && !audio ? ' Configura un audio antes de usarlo.' : ''}`)
  }

  const isWelcome = command === 'setwelcome' || command === 'setaudwel'
  const isAudio = command === 'setaudwel' || command === 'setaudbye'
  const type = isWelcome ? 'welcome' : 'goodbye'
  const target = getTarget(m, isAudio)
  const message = String(text || '').trim()
  if (isAudio && !target) return m.reply(`Responde a un audio con ${usedPrefix}${command}.`)
  if (!isAudio && !target && !message) return m.reply(`Uso: ${usedPrefix}${command} <texto> o responde a una imagen, GIF o video.`)

  const mediaKey = `${type}${isAudio ? 'Audio' : 'Media'}`
  const previous = config[mediaKey]
  let media
  if (target) {
    try {
      media = await saveMedia(m.chat, mediaKey, target, isAudio)
    } catch (error) {
      console.error(`[${command}] No se pudo guardar el archivo:`, error)
      return m.reply(`❌ No se pudo guardar el archivo: ${error.message}`)
    }
  }
  const previousMessage = config[`${type}Msg`]
  if (media) config[mediaKey] = media
  if (!isAudio && message) config[`${type}Msg`] = message
  try {
    await global.db.write()
  } catch (error) {
    config[mediaKey] = previous
    config[`${type}Msg`] = previousMessage
    await removeStoredMedia(media)
    throw error
  }
  if (media) await removeStoredMedia(previous)
  return m.reply(`✅ ${isAudio ? 'Audio' : 'Mensaje o archivo'} de ${isWelcome ? 'bienvenida' : 'despedida'} guardado.`)
}

handler.help = ['enable welcome|bye|audwel|audbye', 'disable welcome|bye|audwel|audbye', 'setwelcome <texto>', 'setbye <texto>', 'setaudwel', 'setaudbye']
handler.tags = ['grupo']
handler.command = ['enable', 'disable', 'setwelcome', 'setbye', 'setaudwel', 'setaudbye']
handler.group = true
handler.admin = true

export default handler
