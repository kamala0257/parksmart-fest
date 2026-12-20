/**
 * Universal Geocoding Service.
 *
 * Resolves any city, landmark, airport, hospital, mall, station, or custom
 * address worldwide into coordinates without hardcoding any specific city.
 *
 * Provider resolution order:
 * 1. Direct "lat, lng" coordinate input (offline, zero external calls)
 * 2. Custom registered JS provider (`registerGeocodingProvider`)
 * 3. Configured backend proxy (`VITE_GEOCODING_API_URL` / AWS API Gateway)
 * 4. OpenStreetMap Nominatim keyless public geocoder
 */
import { appConfig } from '../config/appConfig.js'

let externalGeocodingProvider = null

export function registerGeocodingProvider(provider) {
  externalGeocodingProvider = provider || null
}

/**
 * Parses direct coordinate strings such as "17.2403, 78.4294".
 */
export function parseCoordinateInput(rawQuery) {
  const match = String(rawQuery || '')
    .trim()
    .match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/)
  if (!match) return null
  const latitude = Number(match[1])
  const longitude = Number(match[2])
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null
  }
  return {
    id: `coord-${latitude.toFixed(5)}-${longitude.toFixed(5)}`,
    name: `Coordinates (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
    displayName: `Custom coordinates: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
    category: 'Custom Coordinates',
    latitude,
    longitude,
    source: 'Direct Coordinate Input'
  }
}

function normalizeNominatimItem(item) {
  const lat = Number(item?.lat)
  const lng = Number(item?.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const parts = String(item?.display_name || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)

  return {
    id: `osm-${item.place_id || `${lat}-${lng}`}`,
    name: item?.name || parts[0] || item.display_name,
    displayName: item.display_name,
    category: item?.type || item?.class || 'Place',
    latitude: lat,
    longitude: lng,
    source: 'OpenStreetMap Nominatim'
  }
}

export async function searchPlaces(
  rawQuery,
  { biasPosition = null, limit = 6, signal } = {}
) {
  const query = String(rawQuery || '').trim()
  if (query.length < 2) {
    return { ok: true, results: [], error: null, source: 'none' }
  }

  // 1. Direct coordinates work completely offline
  const directCoord = parseCoordinateInput(query)
  if (directCoord) {
    return {
      ok: true,
      results: [directCoord],
      error: null,
      source: directCoord.source
    }
  }

  // 2. Custom provider override
  if (
    externalGeocodingProvider &&
    typeof externalGeocodingProvider.search === 'function'
  ) {
    try {
      const results = await externalGeocodingProvider.search(query, {
        biasPosition,
        limit,
        signal
      })
      return {
        ok: true,
        results: Array.isArray(results) ? results : [],
        error: null,
        source: externalGeocodingProvider.sourceName || 'Custom Geocoder'
      }
    } catch (err) {
      return {
        ok: false,
        results: [],
        error: err?.message || 'Custom geocoding provider failed.',
        source: externalGeocodingProvider.sourceName || 'Custom Geocoder'
      }
    }
  }

  // 3. Configured AWS / backend geocoding proxy
  if (appConfig.geocodingApiUrl) {
    try {
      const params = new URLSearchParams({ q: query, limit: String(limit) })
      if (biasPosition && Number.isFinite(biasPosition.latitude)) {
        params.set('lat', String(biasPosition.latitude))
        params.set('lng', String(biasPosition.longitude))
      }
      const res = await fetch(`${appConfig.geocodingApiUrl}?${params.toString()}`, {
        signal
      })
      if (!res.ok) throw new Error(`Geocoding API returned HTTP ${res.status}`)
      const json = await res.json()
      const items = json?.data?.results || json?.results || json?.data || []
      return {
        ok: true,
        results: Array.isArray(items) ? items : [],
        error: null,
        source: 'Backend Geocoding API'
      }
    } catch (err) {
      return {
        ok: false,
        results: [],
        error: err?.message || 'Backend geocoding service unavailable.',
        source: 'Backend Geocoding API'
      }
    }
  }

  // 4. OpenStreetMap Nominatim (keyless global open geocoder)
  try {
    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      addressdetails: '1',
      limit: String(limit)
    })
    if (biasPosition && Number.isFinite(biasPosition.latitude)) {
      const dLat = 0.25
      const dLng = 0.25
      params.set(
        'viewbox',
        `${biasPosition.longitude - dLng},${biasPosition.latitude + dLat},${biasPosition.longitude + dLng},${biasPosition.latitude - dLat}`
      )
    }

    const controller = signal ? null : new AbortController()
    const timer = controller
      ? setTimeout(() => controller.abort(), 9000)
      : null

    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        headers: { Accept: 'application/json' },
        signal: signal || controller?.signal
      }
    )
    if (timer) clearTimeout(timer)

    if (!response.ok) {
      throw new Error(`Nominatim returned HTTP ${response.status}`)
    }
    const rawItems = await response.json()
    const results = (Array.isArray(rawItems) ? rawItems : [])
      .map(normalizeNominatimItem)
      .filter(Boolean)

    return {
      ok: true,
      results,
      error: null,
      source: 'OpenStreetMap Nominatim'
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { ok: false, results: [], error: 'Search cancelled.', source: 'OpenStreetMap Nominatim' }
    }
    return {
      ok: false,
      results: [],
      error:
        'Geocoding service unreachable. Check internet connectivity or enter coordinates directly (e.g. "lat, lng").',
      source: 'OpenStreetMap Nominatim'
    }
  }
}
