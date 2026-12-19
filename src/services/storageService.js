
import { initialParkingLocations } from '../data/parkingData'

const STORAGE_KEY = 'parksmart-parking-locations'

export function loadParkingLocations() {
  try {
    const savedData = localStorage.getItem(STORAGE_KEY)

    if (savedData) {
      const parsedData = JSON.parse(savedData)

      if (Array.isArray(parsedData)) {
        return parsedData.map((location) => ({
          ...location,
          accessible:
            location.accessible ?? [1, 3].includes(location.id)
        }))
      }
    }
  } catch (error) {
    console.error('Unable to load parking data:', error)
  }

  return initialParkingLocations.map((location) => ({
    ...location,
    accessible: [1, 3].includes(location.id)
  }))
}

export function saveParkingLocations(locations) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(locations))
  } catch (error) {
    console.error('Unable to save parking data:', error)
  }
}
