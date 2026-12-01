import { clearAntiDemoteHistory, expandIds, senderIds } from '../lib/anti-demote.js'

const handler = async (m, { conn, args, isAdmin, isOwner, isBotAdmin, participants, usedPrefix, command }) => {
  if (!m.isGroup) return m.reply('Este comando solo funciona en grupos.')
  const action = String(args[0] || '').toLowerCase()
  if (!['on', 'off'].includes(action)) return m.reply(`Uso: ${usedPrefix}${command} on | off`)

  global.db.data.antiDemote ||= {}
  const current = global.db.data.antiDemote[m.chat]
  const ids = await expandIds(conn, senderIds(m, conn, participants))
  if (action === 'on') {
    if (!isAdmin && !isOwner) return m.reply('Solo un administrador puede activar esta protección.')
    if (current?.enabled) return m.reply('La protección ya está activa; solo quien la activó o el dueño puede desactivarla.')
    if (!isBotAdmin) return m.reply('El bot debe ser administrador para activar esta protección.')
    if (!ids.length) return m.reply('No pude identificarte para activar la protección.')
    global.db.data.antiDemote[m.chat] = { enabled: true, activatorIds: ids }
    try {
      await global.db.write()
    } catch (error) {
      if (current) global.db.data.antiDemote[m.chat] = current
      else delete global.db.data.antiDemote[m.chat]
      throw error
    }
    clearAntiDemoteHistory(m.chat)
    return conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })
  }

  if (!current?.enabled) return conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })
  const activatorIds = await expandIds(conn, current.activatorIds || [])
  if (!isOwner && !ids.some(id => activatorIds.includes(id))) {
    return m.reply('Solo quien activó la protección o el dueño del bot puede desactivarla.')
  }
  delete global.db.data.antiDemote[m.chat]
  try {
    await global.db.write()
  } catch (error) {
    global.db.data.antiDemote[m.chat] = current
    throw error
  }
  clearAntiDemoteHistory(m.chat)
  return conn.sendMessage(m.chat, { react: { text: '✅', key: m.key } })
}

handler.help = ['antidemote on|off']
handler.command = ['antidemote']
handler.tags = ['grupo']
handler.group = true

export default handler
