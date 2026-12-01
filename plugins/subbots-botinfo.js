import fs from 'fs'
import path, { join } from 'path'
import { fileURLToPath } from 'url'
import ws from 'ws'
import { isMainBotConn, cleanBotNum } from './modo-sub.js'
import { formatBotUptime } from '../lib/bot-uptime.js'
import { getBotName } from '../lib/bot-name.js'
import { MENU_IMAGE } from '../lib/menu-image.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = join(__dirname, '..')
function resolveBotImage(configPath, allowCustom) {
  let imgBot = MENU_IMAGE

  if (!allowCustom || !fs.existsSync(configPath)) return imgBot

  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
    if (config.img) {
      const custom = config.img
      const customAbs = path.isAbsolute(custom) ? custom : join(ROOT_DIR, custom)
      if (fs.existsSync(customAbs)) imgBot = customAbs
    }
  } catch {}

  return imgBot
}

let handler = async (m, { conn, usedPrefix }) => {
  const botActual = cleanBotNum(conn.user?.jid || conn.user?.id)
  const configPath = join(ROOT_DIR, 'Serbot', botActual, 'config.json')
  const isMain = isMainBotConn(conn)

  const nombreBot = getBotName(conn)
  let imgBot = resolveBotImage(configPath, !isMain)

  const tipo = isMain ? 'Principal' : 'Sub-Bot'
  const totalf = Object.values(global.plugins).filter(v => v.help && v.tags).length

  const botFormatUptime = formatBotUptime(conn)

  let subBotsActivos = 0
  if (global.conns && Array.isArray(global.conns)) {
    subBotsActivos = global.conns.filter(subConn =>
      subConn.user &&
      subConn.ws?.socket?.readyState !== ws.CLOSED
    ).length
  }

  let txt = `🤖 *${nombreBot}*\n`
  txt += `╭━━〔 ✨ _*INFO DEL BOT*_ 〕━━╮\n`
  txt += `┃ 👤 *Nombre:* ${nombreBot}\n`
  txt += `┃ 🧩 *Modalidad:* ${tipo}\n`
  txt += `┃ ⏱️ *Tiempo activo:* ${botFormatUptime}\n`
  txt += `┃ 🧰 *Comandos disponibles:* ${totalf}\n`
  txt += `┃ 🔑 *Prefijo:* ${usedPrefix}\n`
  txt += `╰━━━━━━━━━━━━━━━╯\n\n`

  txt += `🛒 *ADQUIERE TU PROPIO BOT*\n`
  txt += `🚀 Para obtener o comprar ${getBotName()}, escribe al +573146680977.`
  const supportGroup = String(global.supportGroup || '').trim()
  if (supportGroup) {
    txt += `\n\n🆘 *GRUPO DE SOPORTE*\n🔗 ${supportGroup}`
  }

  await conn.sendFile(m.chat, imgBot, 'thumbnail.jpg', txt.trim(), m, null, {
    contextInfo: {
      ...(global.rcanal?.contextInfo || {})
    }
  })
}

handler.help = ['info', 'infobot']
handler.tags = ['subbots']
handler.command = ['info', 'infobot', 'botinfo']

export default handler
