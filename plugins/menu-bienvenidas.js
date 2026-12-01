import { getBotName } from '../lib/bot-name.js'

const handler = async (m, { conn, usedPrefix, isAdmin, isOwner }) => {
  if (!m.isGroup) return m.reply('Este menú solo funciona dentro de un grupo.')
  if (!isAdmin && !isOwner) return m.reply('Solo un administrador puede ver este menú.')
  const config = global.db?.data?.bienvenidas?.[m.chat]
  const enabled = key => typeof config?.[key] === 'boolean'
    ? config[key]
    : (key === 'welcomeEnabled' || key === 'goodbyeEnabled') && (config === true || config?.enabled === true)
  const text = [
    `╭━━〔 ❤️ *${getBotName(conn)}* 🖤 〕━━╮`,
    '┃ 👋 *BIENVENIDAS Y DESPEDIDAS*',
    `┃ Bienvenida: ${enabled('welcomeEnabled') ? 'activa' : 'inactiva'}`,
    `┃ Despedida: ${enabled('goodbyeEnabled') ? 'activa' : 'inactiva'}`,
    `┃ Audio de bienvenida: ${enabled('welcomeAudioEnabled') ? 'activo' : 'inactivo'}`,
    `┃ Audio de despedida: ${enabled('goodbyeAudioEnabled') ? 'activo' : 'inactivo'}`,
    '┣━━━━━━━━━━',
    `┃ ${usedPrefix}enable welcome / ${usedPrefix}disable welcome`,
    `┃ ${usedPrefix}enable bye / ${usedPrefix}disable bye`,
    `┃ ${usedPrefix}enable audwel / ${usedPrefix}disable audwel`,
    `┃ ${usedPrefix}enable audbye / ${usedPrefix}disable audbye`,
    `┃ ${usedPrefix}setwelcome <texto> / ${usedPrefix}setbye <texto>`,
    '┃ También puedes responder a una imagen, GIF o video.',
    `┃ ${usedPrefix}setaudwel / ${usedPrefix}setaudbye`,
    '┃ Responde a un audio para guardarlo.',
    '┃ Variables: @user, @group, @desc',
    '╰━━━━━━━━━━'
  ].join('\n')
  return conn.sendMessage(m.chat, { text }, { quoted: m })
}

handler.help = ['menubienvenida', 'menubienvenidas']
handler.tags = ['grupo']
handler.command = ['menubienvenida', 'menubienvenidas']
handler.group = true
handler.admin = true

export default handler
