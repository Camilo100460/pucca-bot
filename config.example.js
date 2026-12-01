/* By Sunkovv
   Copia este archivo como config.js y edítalo:
   cp config.example.js config.js
*/



import { watchFile, unwatchFile } from 'fs' 
import chalk from 'chalk'
import { fileURLToPath, pathToFileURL } from 'url'


// CAMBIA POR EL NUMERO QUE VA SER OWNER DEL BOT
global.owner = [
  ['tunumero', 'Sunkovv', true],
]

//  ACA PON EL LID DEL OWNER DEL BOT PARA QUE TE HAGA CASO COMO OWNER EL BOT, USA EL COMANDO /ID EN TU 
//PRIVADO PARA SACAR TU LID
global.ownerLid = [
  ['acaElLid', 'Sunkovv', true],
]

global.sessions = 'Sessions'
global.bot = 'Serbot' 
global.AFBots = true

global.namebot = 'PUCCA BOT'
global.packname = global.namebot
global.author = 'Sunkovv'
global.moneda = 'USD'


// Etiqueta de canal en mensajes (rcanal). Obtén el JID con: .canalid <link del canal>
global.canal = ''

// Enlace del grupo de soporte (opcional).
global.supportGroup = ''

// Canales que el bot y sub-bots siguen al conectar (JID @newsletter o link del canal)
global.ch = {
ch1: '',
}

// Canal para logs/anuncios de sub-bots (también se sigue al conectar junto con global.ch)
global.logssubbots = ''

// Botones/listas interactivas con @itsliaaa/baileys (conexión sigue con @whiskeysockets/baileys)
global.baileysInteractive = true

global.mods =   []
global.prems = []

// Usuarios autorizados para los comandos de resultados/administración del cuadrilátero.
// El registro de equipo con logo (.cuadricorp) está disponible para cualquier integrante del grupo.
global.cuadriUsers = []

global.multiplier = 69 
global.maxwarn = '2'

// APIS QUE USA EL BOT EN GLOBAL(NO BORRES)
global.APIs = {
vreden: { url: "https://api.vreden.web.id", key: null },
delirius: { url: "https://api.delirius.online", key: null },
zenzxz: { url: "https://api.zenzxz.my.id", key: null },
siputzx: { url: "https://api.siputzx.my.id", key: null },
hunt: { url: "https://api.huntapi.com", key: null, webhookUrl: null }
}

import { syncRcanalFromConfig } from './lib/newsletter-rcanal.js'
syncRcanalFromConfig()

const file = fileURLToPath(import.meta.url)
const reloadConfig = async () => {
  unwatchFile(file)
  console.log(chalk.redBright("Update 'config.js'"))
  try {
    await import(`${pathToFileURL(file).href}?update=${Date.now()}`)
  } catch (error) {
    console.error("No se pudo recargar 'config.js':", error)
    watchFile(file, reloadConfig)
  }
}
watchFile(file, reloadConfig)
