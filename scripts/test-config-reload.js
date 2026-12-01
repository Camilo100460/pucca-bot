import assert from 'node:assert/strict'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { test } from 'node:test'

test('la configuración se recarga con una URL de archivo compatible con Windows', async () => {
  const originalWatch = fs.watchFile
  const originalUnwatch = fs.unwatchFile
  const originalName = global.namebot
  let reload
  let watches = 0
  fs.watchFile = (file, callback) => {
    reload = callback
    watches++
  }
  fs.unwatchFile = () => {}
  syncBuiltinESMExports()
  try {
    await import('../config.js')
    assert.equal(global.namebot, 'Pucca Bot')
    await import('../config.example.js')
    const configuredName = global.namebot
    assert.equal(configuredName, 'Pucca Bot')
    global.namebot = 'Nombre anterior'
    await reload()
    assert.equal(global.namebot, configuredName)
    assert.equal(watches, 3)
  } finally {
    fs.watchFile = originalWatch
    fs.unwatchFile = originalUnwatch
    syncBuiltinESMExports()
    global.namebot = originalName
  }
})
