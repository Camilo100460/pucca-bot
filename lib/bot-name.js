import fs from 'node:fs'
import path from 'node:path'
import { cleanBotNum, isMainBotConn } from '../plugins/modo-sub.js'

export function getBotName(conn) {
  const defaultName = typeof global.namebot === 'string' && global.namebot.trim()
    ? global.namebot.trim()
    : 'PUCCA BOT'
  if (!conn || isMainBotConn(conn)) return defaultName

  const number = cleanBotNum(conn.user?.jid || conn.user?.id)
  if (!number) return defaultName
  const configPath = path.join('Serbot', number, 'config.json')
  if (!fs.existsSync(configPath)) return defaultName
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
    return typeof config.name === 'string' && config.name.trim() ? config.name.trim() : defaultName
  } catch (error) {
    console.error('[bot-name] No se pudo leer el nombre del sub-bot:', error.message)
    return defaultName
  }
}
