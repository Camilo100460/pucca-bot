import fs from 'node:fs/promises'
import { shouldSkipByModoSub } from '../plugins/modo-sub.js'
import { resolvePhoneNumber } from './resolve-phone.js'
import { getWelcomeConfig } from './welcome-config.js'

const DEFAULT_WELCOME = `> 🐬 ¡Welcome to \${group}! 🐬
◦ Usuario: \${participant} 🎀
◦ Date: \${date}

> 🌟 ¡Qué emoción! \${participant} 🫶 se ha sumado a nuestro grupo. ¡Bienvenida!`
const DEFAULT_GOODBYE = `> 🐬 ¡Hasta pronto, \${group}! 🐬
◦ Usuario: \${participant} 🎀
◦ Date: \${date}

> 💫 \${participant} ha salido de nuestro grupo. ¡Gracias por compartir este tiempo con nosotros!`

function replacePlaceholders(message, data) {
    const mention = `@${data.participant.split('@')[0]}`
    return message
        .replace(/\${user}/g, () => data.user)
        .replace(/\${participant}/g, () => mention)
        .replace(/\${group}/g, () => data.group)
        .replace(/\${description}/g, () => data.description)
        .replace(/\${memberCount}/g, () => String(data.memberCount))
        .replace(/\${date}/g, () => data.date)
        .replace(/\${time}/g, () => data.time)
        .replace(/@user\b/gi, () => mention)
        .replace(/@group\b/gi, () => data.group)
        .replace(/@desc\b/gi, () => data.description)
}

async function sendGreeting(conn, id, participant, metadata, config, type) {
    const now = new Date()
    const message = config[`${type}Msg`] || (type === 'welcome' ? DEFAULT_WELCOME : DEFAULT_GOODBYE)
    const caption = replacePlaceholders(message, {
        participant,
        user: await conn.getName(participant) || 'Usuario',
        group: metadata.subject || 'Grupo',
        description: metadata.desc || 'Sin descripción',
        memberCount: metadata.participants?.length || 0,
        date: `${now.getDate()} de ${now.toLocaleDateString('es-ES', { month: 'long' }).toLocaleUpperCase('es-ES')}`,
        time: now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
    })
    const media = config[`${type}Media`]
    const contextInfo = { mentionedJid: [participant] }
    if (media?.path) {
        const content = await fs.readFile(media.path)
        const payload = { caption, contextInfo, mimetype: media.mime }
        if (media.kind === 'video') {
            await conn.sendMessage(id, { video: content, gifPlayback: Boolean(media.gifPlayback), ...payload })
        } else {
            await conn.sendMessage(id, { image: content, ...payload })
        }
        return
    }

    const legacyPath = config[`${type}Img`]
    let image = null
    if (legacyPath) {
        try {
            image = await fs.readFile(legacyPath)
        } catch (error) {
            console.warn('[bienvenidas] No se pudo leer la imagen guardada:', error.message)
        }
    }
    if (!image && config[`${type}ImgUrl`]) image = { url: config[`${type}ImgUrl`] }
    if (!image) {
        const phone = await resolvePhoneNumber(participant, conn, null, null, {
            groupId: id, participants: metadata.participants || []
        })
        const profileJid = phone ? `${phone}@s.whatsapp.net` : participant
        const pp = await conn.profilePictureUrl(profileJid, 'image').catch(error => {
            console.warn('[bienvenidas] No se pudo obtener la foto de perfil:', error.message)
            return null
        })
        if (pp) {
            image = { url: pp }
        } else {
            const fallback = type === 'welcome' ? './imagenbienvenida.jpg' : './imagendespedida.jpg'
            try {
                await fs.access(fallback)
                image = { url: fallback }
            } catch (error) {
                if (error.code !== 'ENOENT') throw error
                console.warn('[bienvenidas] No existe la imagen de respaldo:', fallback)
            }
        }
    }
    if (image) await conn.sendMessage(id, { image, caption, contextInfo })
    else await conn.sendMessage(id, { text: caption, contextInfo })
}

async function sendGreetingAudio(conn, id, config, type) {
    const audio = config[`${type}Audio`]
    if (!audio?.path) throw new Error(`No hay audio de ${type === 'welcome' ? 'bienvenida' : 'despedida'} configurado.`)
    await conn.sendMessage(id, { audio: await fs.readFile(audio.path), mimetype: audio.mime, ptt: false })
}

export async function handleWelcomeGoodbye(conn, update) {
    if (!update.id || !['add', 'remove'].includes(update.action) || !global.db?.data) return
    const id = conn.decodeJid(update.id)
    if (!id?.endsWith('@g.us') || shouldSkipByModoSub(conn, id)) return
    const config = getWelcomeConfig(id)
    const type = update.action === 'add' ? 'welcome' : 'goodbye'
    if (!config[`${type}Enabled`] && !config[`${type}AudioEnabled`]) return

    let metadata
    try {
        metadata = await conn.groupMetadata(id)
    } catch (error) {
        console.error('[bienvenidas] No se pudo consultar el grupo:', error)
        return
    }
    for (const entry of update.participants || []) {
        const rawId = typeof entry === 'string' ? entry : entry?.id || entry?.jid || entry?.lid || entry?.phoneNumber
        if (!rawId) {
            console.warn('[bienvenidas] Participante sin identificador:', entry)
            continue
        }
        const participant = conn.decodeJid(rawId)
        if (config[`${type}Enabled`]) {
            try {
                await sendGreeting(conn, id, participant, metadata, config, type)
            } catch (error) {
                console.error(`[bienvenidas] No se pudo enviar ${type}:`, error)
            }
        }
        if (config[`${type}AudioEnabled`]) {
            try {
                await sendGreetingAudio(conn, id, config, type)
            } catch (error) {
                console.error(`[bienvenidas] No se pudo enviar el audio de ${type}:`, error)
            }
        }
    }
}
