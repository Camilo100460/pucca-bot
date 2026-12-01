import { participantJids, senderJidCandidates, isBotParticipantAdmin, collectBotConnections } from './group-participant.js'
import { shouldSkipByModoSub } from '../plugins/modo-sub.js'

const recentEvents = new Map()
const removalsByGroup = new Map()
const REMOVAL_WINDOW_MS = 2 * 60 * 1000
const REMOVAL_LIMIT = 5

export function clearAntiDemoteHistory(groupId) {
  removalsByGroup.delete(groupId)
  for (const key of recentEvents.keys()) {
    if (key.startsWith(`${groupId}:`)) recentEvents.delete(key)
  }
}

function normalized(conn, values) {
  return [...new Set(values.filter(Boolean).map(value => conn.decodeJid(String(value))))]
}

function overlaps(a, b) {
  const ids = new Set(a)
  return b.some(id => ids.has(id))
}

export function senderIds(m, conn, participants) {
  const ids = normalized(conn, senderJidCandidates(m, conn))
  const participant = participants.find(p => overlaps(ids, normalized(conn, participantJids(p, conn))))
  return normalized(conn, [...ids, ...participantJids(participant, conn)])
}

export async function expandIds(conn, ids) {
  const result = normalized(conn, ids)
  const mapping = conn.signalRepository?.lidMapping
  for (const id of [...result]) {
    try {
      const mapped = id.endsWith('@lid')
        ? await mapping?.getPNForLID?.(id)
        : id.endsWith('@s.whatsapp.net')
          ? await mapping?.getLIDForPN?.(id)
          : null
      if (mapped) result.push(conn.decodeJid(mapped))
    } catch (error) {
      console.warn('[antidemote] No se pudo resolver el identificador alternativo:', error.message)
    }
  }
  return [...new Set(result)]
}

export async function handleAntiDemote(conn, update, metadata) {
  const id = update.id
  const config = global.db?.data?.antiDemote?.[id]
  if (!config?.enabled || !['demote', 'remove'].includes(update.action) || shouldSkipByModoSub(conn, id)) return

  const participants = metadata?.participants || []
  const authorIds = normalized(conn, [update.author, update.authorPn])
  const actor = participants.find(p => overlaps(authorIds, normalized(conn, participantJids(p, conn))))
  if (!authorIds.length || !actor) {
    console.warn('[antidemote] No se pudo identificar al administrador responsable en', id)
    if (update.action === 'demote' || authorIds.length) {
      await conn.sendMessage(id, { text: '⚠️ No pude identificar al administrador responsable; no sancioné a nadie.' })
    }
    return
  }
  const actorIds = await expandIds(conn, [...authorIds, ...participantJids(actor, conn)])
  const activatorIds = await expandIds(conn, config.activatorIds || [])
  const botIds = await expandIds(conn, collectBotConnections(conn).flatMap(bot => [
    bot.user?.id, bot.user?.jid, bot.user?.lid,
    bot.authState?.creds?.me?.id, bot.authState?.creds?.me?.lid
  ]))
  if (overlaps(actorIds, activatorIds) || overlaps(actorIds, botIds)) return
  const actorDomains = new Set(actorIds.map(value => value.split('@')[1]))
  if (!activatorIds.some(value => actorDomains.has(value.split('@')[1]))) {
    console.warn('[antidemote] No se pudo comparar la identidad del responsable con la del activador.')
    await conn.sendMessage(id, { text: '⚠️ No pude verificar si el responsable es quien activó la protección; no sancioné a nadie.' })
    return
  }

  const targets = (update.participants || []).map(p =>
    typeof p === 'string' ? p : participantJids(p, conn)[0])
  const targetIds = normalized(conn, targets)
  if (!targetIds.length || targetIds.every(target => actorIds.includes(target))) return

  const now = Date.now()
  let key
  let removalState
  if (update.action === 'remove') {
    if (actor.admin !== 'admin' && actor.admin !== 'superadmin') return
    for (const [group, actors] of removalsByGroup) {
      for (const [actorId, state] of actors) {
        for (const [target, time] of state.targets) {
          if (now - time >= REMOVAL_WINDOW_MS) state.targets.delete(target)
        }
        if (!state.targets.size) actors.delete(actorId)
      }
      if (!actors.size) removalsByGroup.delete(group)
    }
    let actors = removalsByGroup.get(id)
    if (!actors) removalsByGroup.set(id, actors = new Map())
    removalState = actors.get(actor.id)
    if (!removalState) actors.set(actor.id, removalState = { targets: new Map(), enforcing: false })
    for (const target of targetIds) {
      if (!actorIds.includes(target) && !removalState.targets.has(target)) removalState.targets.set(target, now)
    }
    if (removalState.targets.size < REMOVAL_LIMIT) return
    if (removalState.enforcing) return true
    removalState.enforcing = true
  } else {
    key = `${id}:${actor.id}:${[...targetIds].sort().join(',')}`
    for (const [event, time] of recentEvents) if (now - time > 10_000) recentEvents.delete(event)
    if (recentEvents.has(key)) return
    recentEvents.set(key, now)
  }

  if (actor.admin === 'superadmin') {
    await conn.sendMessage(id, { text: '⚠️ WhatsApp no permite quitarle el cargo al creador del grupo.' })
    return true
  }
  if (!isBotParticipantAdmin(participants, conn)) {
    await conn.sendMessage(id, { text: '⚠️ No pude sancionar al responsable porque el bot no es administrador.' })
    if (removalState) removalState.enforcing = false
    return true
  }
  if (actor.admin !== 'admin') {
    console.warn('[antidemote] El responsable ya no es administrador:', actor.id)
    return true
  }

  try {
    const result = await conn.groupParticipantsUpdate(id, [actor.id], 'demote')
    const status = result?.[0]?.status
    if (String(status) !== '200') throw new Error(`WhatsApp rechazó la acción (código ${status ?? 'desconocido'}).`)
    console.log('[antidemote] Se retiró el cargo al responsable en', id)
  } catch (error) {
    if (key) recentEvents.delete(key)
    if (removalState) removalState.enforcing = false
    console.error('[antidemote] No se pudo sancionar al responsable:', error)
    await conn.sendMessage(id, { text: `⚠️ No pude quitar el cargo al responsable: ${error.message}` })
  }
  return true
}
