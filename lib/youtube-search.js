import axios from 'axios'
import yts from 'yt-search'

export async function searchYouTubeFirst(query) {
  let primaryFailed = false
  try {
    const result = await yts.search({ query, hl: 'es', gl: 'ES' })
    const video = result?.videos?.find(item => item?.url || item?.videoId)
    if (video) {
      return {
        title: video.title,
        url: video.url,
        videoId: video.videoId,
        duration: video.timestamp,
        seconds: video.seconds,
        views: video.views,
        image: video.thumbnail,
        author: { name: video.author?.name || video.author || 'Desconocido' }
      }
    }
  } catch (error) {
    primaryFailed = true
    console.warn('[youtube-search] Falló yt-search:', error?.message || error)
  }

  try {
    const response = await axios.get('https://api.delirius.online/search/ytsearch', {
      params: { q: query },
      timeout: 12_000
    })
    const data = response.data
    if (!data || typeof data !== 'object' || !Array.isArray(data.data)) {
      throw new Error('Respuesta de búsqueda inválida.')
    }
    const video = data.data.find(item => item?.url || item?.videoId)
    if (data.status && video) return video
    if (!primaryFailed && data.status && !video) return null
    throw new Error(data.msg || 'La búsqueda de respaldo no devolvió resultados.')
  } catch (error) {
    console.warn('[youtube-search] Falló la búsqueda de respaldo:', error?.message || error)
    throw new Error('No pude buscar en YouTube. Inténtalo de nuevo más tarde.')
  }
}
