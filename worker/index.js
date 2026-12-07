// Serves the pre-built site and the same-origin YouTube captions endpoint.
function json(data, status = 200, origin = '*') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': origin,
      'vary': 'Origin',
    },
  })
}

function extractAssignedJson(html, marker) {
  const markerAt = html.indexOf(marker)
  if (markerAt < 0) return null
  const start = html.indexOf('{', markerAt + marker.length)
  if (start < 0) return null
  let depth = 0
  let quoted = false
  let escaped = false
  for (let i = start; i < html.length; i++) {
    const ch = html[i]
    if (quoted) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') quoted = false
      continue
    }
    if (ch === '"') quoted = true
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)) } catch { return null }
    }
  }
  return null
}

async function youtubeTranscript(url, origin) {
  const videoId = url.searchParams.get('videoId') || ''
  const language = url.searchParams.get('lang') || ''
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return json({ error: 'Enter a valid YouTube video ID.' }, 400, origin)

  try {
    const watch = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        'accept-language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(12000),
    })
    if (!watch.ok) return json({ error: 'YouTube could not provide this video page. It may be private, restricted or temporarily unavailable.' }, 502, origin)
    const html = await watch.text()
    if (html.length > 8_000_000) return json({ error: 'The YouTube response was unexpectedly large.' }, 502, origin)
    const player = extractAssignedJson(html, 'ytInitialPlayerResponse')
    const details = player?.videoDetails
    if (!details) return json({ error: 'YouTube did not return playable video metadata. This video may require sign-in or be restricted.' }, 422, origin)

    const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || []
    if (!tracks.length) return json({ error: 'No captions are available for this video.' }, 404, origin)
    const track = (language && tracks.find(t => t.languageCode === language)) || tracks[0]
    if (language && !tracks.some(t => t.languageCode === language)) return json({ error: 'The selected caption language is no longer available.' }, 404, origin)
    const captionUrl = new URL(track.baseUrl)
    if (captionUrl.hostname !== 'www.youtube.com' && captionUrl.hostname !== 'youtube.com') return json({ error: 'YouTube returned an unsupported caption URL.' }, 502, origin)
    captionUrl.searchParams.set('fmt', 'json3')
    const captions = await fetch(captionUrl.toString(), {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; TheToolbox/1.0)' },
      signal: AbortSignal.timeout(12000),
    })
    if (!captions.ok) return json({ error: 'YouTube could not return this caption track. Please try another language or video.' }, 502, origin)
    const body = await captions.json()
    const cues = (body.events || []).flatMap(event => {
      const text = (event.segs || []).map(seg => seg.utf8 || '').join('').replace(/\n/g, ' ').trim()
      return text ? [{ start: (event.tStartMs || 0) / 1000, duration: (event.dDurationMs || 0) / 1000, text }] : []
    })
    if (!cues.length) return json({ error: 'The selected caption track is empty.' }, 404, origin)
    return json({
      videoId,
      title: details.title || 'YouTube video',
      languageCode: track.languageCode,
      languageName: track.name?.simpleText || track.languageCode,
      tracks: tracks.map(t => ({ languageCode: t.languageCode, name: t.name?.simpleText || t.languageCode, kind: t.kind || 'manual' })),
      cues,
    }, 200, origin)
  } catch (error) {
    const message = error?.name === 'TimeoutError'
      ? 'YouTube took too long to respond. Please try again.'
      : 'Transcript retrieval failed. YouTube may be rate-limiting requests from this Worker, or the video may not expose captions.'
    return json({ error: message }, 502, origin)
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const canonical = env.CANONICAL_HOST
    // Preview deployments are isolated; production API calls are same-origin.
    const origin = request.headers.get('Origin') || `https://${canonical || url.hostname}`
    const allowedOrigin = origin === `https://${canonical}` || origin === `https://${url.hostname}` ? origin : `https://${canonical || url.hostname}`

    if (url.pathname === '/api/youtube-transcript') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { headers: {
          'access-control-allow-origin': allowedOrigin,
          'access-control-allow-methods': 'GET, OPTIONS',
          'access-control-allow-headers': 'content-type',
          'access-control-max-age': '86400',
          'vary': 'Origin',
        } })
      }
      if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, allowedOrigin)
      return youtubeTranscript(url, allowedOrigin)
    }

    // Redirect secondary production addresses, but leave versioned preview workers alone.
    const secondary = url.hostname === `www.${canonical}` || (url.hostname.startsWith('toolbox.') && url.hostname.endsWith('.workers.dev'))
    if (canonical && secondary) {
      url.protocol = 'https:'
      url.hostname = canonical
      url.port = ''
      return Response.redirect(url.toString(), 301)
    }
    return env.ASSETS.fetch(request)
  },
}
