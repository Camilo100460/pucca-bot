import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { MENU_IMAGE } from '../lib/menu-image.js'
import { resolveMenuContext } from '../lib/menu-categories.js'
import menu from '../plugins/main-menu2.js'
import categories from '../plugins/menu-categorias.js'
import botInfo from '../plugins/subbots-botinfo.js'
import freefire from '../plugins/freefire-menu.js'
import welcomeMenu from '../plugins/menu-bienvenidas.js'

const original = {
  conn: global.conn, owner: global.owner, ownerLid: global.ownerLid,
  mods: global.mods, plugins: global.plugins, namebot: global.namebot, db: global.db
}
after(() => {
  Object.assign(global, original)
})

test('los menús principal y de categorías usan la misma imagen', async () => {
  const sent = []
  const conn = {
    user: { id: '111111@s.whatsapp.net' },
    decodeJid: jid => jid,
    sendMessage: async (chat, content) => sent.push(content),
    sendFile: async (chat, file) => sent.push({ file })
  }
  global.conn = conn
  global.owner = []
  global.ownerLid = []
  global.mods = []
  global.plugins = {}
  global.namebot = 'Pucca Bot'
  global.db = { data: { bienvenidas: {} } }
  const m = { chat: 'group', sender: '222222@s.whatsapp.net', isGroup: false }

  await menu(m, { conn, args: [] })
  await categories(m, { conn })
  await botInfo(m, { conn, usedPrefix: '.' })
  await freefire(m, { conn, usedPrefix: '.' })
  await welcomeMenu({ ...m, isGroup: true }, { conn, usedPrefix: '.', isAdmin: true })
  const context = await resolveMenuContext(m, conn, '.')

  assert.equal(sent[0].image.url, MENU_IMAGE)
  assert.deepEqual(sent[1].image, readFileSync(MENU_IMAGE))
  assert.equal(sent[2].file, MENU_IMAGE)
  assert.deepEqual(sent[3].image, readFileSync(MENU_IMAGE))
  assert.equal(context.mainImg, MENU_IMAGE)
  for (const text of [sent[0].caption, sent[1].caption, sent[3].caption, sent[4].text]) {
    assert.match(text, /Pucca Bot/)
    assert.doesNotMatch(text, /RADIADOR SPRINGS|Piston Cup|KACHOW|PAIN[\s_-]*BOT/i)
    assert.doesNotMatch(text, /\.(?:kicktodos|expulsartodos)\b/i)
  }
  assert.match(sent[0].caption, /\.menubienvenidas/)
  assert.match(sent[3].caption, /\.freefire|\.cuadrilatero/)
})
