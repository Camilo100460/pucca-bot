export function getWelcomeConfig(chatId) {
  global.db.data.bienvenidas ||= {}
  let config = global.db.data.bienvenidas[chatId]
  if (!config || typeof config !== 'object') {
    const enabled = config === true
    config = global.db.data.bienvenidas[chatId] = {
      formatVersion: 2, enabled, welcomeEnabled: enabled, goodbyeEnabled: enabled,
      welcomeMsg: '', goodbyeMsg: ''
    }
  }
  if (typeof config.welcomeEnabled !== 'boolean') config.welcomeEnabled = config.enabled === true
  if (typeof config.goodbyeEnabled !== 'boolean') config.goodbyeEnabled = config.enabled === true
  if (typeof config.welcomeAudioEnabled !== 'boolean') config.welcomeAudioEnabled = false
  if (typeof config.goodbyeAudioEnabled !== 'boolean') config.goodbyeAudioEnabled = false
  config.formatVersion = 2
  return config
}

export function updateWelcomeEnabled(config) {
  config.enabled = config.welcomeEnabled || config.goodbyeEnabled ||
    config.welcomeAudioEnabled || config.goodbyeAudioEnabled
}
