import { fetchLatestBaileysVersion, fetchLatestWaWebVersion } from '@whiskeysockets/baileys'

export async function fetchWaVersion() {
  try {
    const result = await fetchLatestWaWebVersion()
    if (!result.isLatest) throw result.error || new Error('No se pudo obtener la versión de WhatsApp Web')
    return result.version
  } catch (error) {
    console.warn('[WhatsApp] No se pudo obtener la versión web; usando la versión de Baileys:', error?.message || error)
  }

  const result = await fetchLatestBaileysVersion()
  if (!result.isLatest) {
    throw new Error('No se pudo obtener una versión actual de Baileys', { cause: result.error })
  }
  return result.version
}
