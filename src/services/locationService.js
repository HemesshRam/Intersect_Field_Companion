export function getCurrentLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'))
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords

        resolve({
          latitude,
          longitude,
          accuracy,
          capturedAt: new Date(position.timestamp).toISOString(),
        })
      },
      (error) => {
        const messages = {
          1: 'Location permission denied. Please allow location access.',
          2: 'Your current location is unavailable. Try again.',
          3: 'Location request timed out. Please try again.',
        }

        reject(
          new Error(
            messages[error.code] || 'Unable to retrieve your location.'
          )
        )
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    )
  })
}

export function distanceInMeters(latitudeA, longitudeA, latitudeB, longitudeB) {
  const radians = (degrees) => (degrees * Math.PI) / 180
  const earthRadiusMeters = 6_371_000
  const latitudeDelta = radians(latitudeB - latitudeA)
  const longitudeDelta = radians(longitudeB - longitudeA)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(latitudeA)) *
      Math.cos(radians(latitudeB)) *
      Math.sin(longitudeDelta / 2) ** 2

  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

/**
 * Compare captured GPS with the outlet pin. This is proximity evidence only;
 * it never marks a visit as verified because nearby counters may share GPS area.
 */
export function evaluateOutletProximity(location, outlet, assignedOutlets = []) {
  const latitude = Number(outlet?.latitude)
  const longitude = Number(outlet?.longitude)

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { distanceMeters: null, status: 'OUTLET_COORDINATES_MISSING' }
  }

  if (location.accuracy > 50) {
    return { distanceMeters: null, status: 'LOW_GPS_ACCURACY' }
  }

  const distanceMeters = distanceInMeters(
    location.latitude,
    location.longitude,
    latitude,
    longitude,
  )

  const competitors = assignedOutlets
    .filter((item) => item.outlet_code !== outlet?.outlet_code)
    .map((item) => ({
      outletCode: item.outlet_code,
      distanceMeters: distanceInMeters(
        location.latitude,
        location.longitude,
        Number(item.latitude),
        Number(item.longitude),
      ),
    }))
    .filter((item) => Number.isFinite(item.distanceMeters))
    .sort((a, b) => a.distanceMeters - b.distanceMeters)

  const nearestCompetitor = competitors[0]
  const marginMeters = nearestCompetitor
    ? Math.round(nearestCompetitor.distanceMeters - distanceMeters)
    : null
  const ambiguous =
    nearestCompetitor && Math.abs(marginMeters) <= location.accuracy * 2

  return {
    distanceMeters: Math.round(distanceMeters),
    nearestOutletCode: nearestCompetitor?.outletCode || null,
    nearestOutletMarginMeters: marginMeters,
    status: ambiguous
      ? 'AMBIGUOUS_NEARBY_OUTLET'
      : distanceMeters <= 100
        ? 'WITHIN_OUTLET_RADIUS'
        : 'OUTSIDE_OUTLET_RADIUS',
  }
}
