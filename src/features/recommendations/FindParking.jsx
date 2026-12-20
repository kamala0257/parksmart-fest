import { useEffect, useMemo, useState } from 'react'
import { appConfig } from '../../config/appConfig'
import {
  FESTIVAL_ENTRANCES,
  SIMULATED_FESTIVAL_LANDMARKS,
  VEHICLE_CATEGORIES
} from '../../data/parkingData'
import {
  calculateGeoDistanceMeters,
  evaluateZoneRecommendation,
  formatGeoDistance,
  getBestAlternativeExit,
  getZoneMetrics,
  getZoneStatus
} from '../../utils/parkingMetrics'
import { LOCATION_STATUS } from '../../services/locationService'
import { useLiveGps } from '../../hooks/useLiveGps'
import { searchPlaces } from '../../services/geocodingService'
import { searchParkingAroundDestination } from '../../services/parkingSearchService'
import { buildUniversalRecommendations } from '../../services/recommendationService'
import {
  compareRoutesForZone,
  computeSmartDistributionPlan,
  planTwoLegJourney
} from '../../services/routingService'
import { getTrafficSnapshot } from '../../services/trafficService'
import ParkingMap from '../../components/map/ParkingMap'
import DataModeBadge from '../../components/common/DataModeBadge'
import './FindParking.css'

const DESTINATION_QUICK_CATEGORIES = [
  'Airport',
  'Railway Station',
  'Shopping Mall',
  'Hospital'
]

function FindParking({
  locations = [],
  initialZoneId = null,
  liveGps = null,
  onReserve,
  onOpenSmartParking,
  onTriggerAlert
}) {
  const [explorerMode, setExplorerMode] = useState(
    initialZoneId ? 'demo' : 'universal'
  )

  // Shared live browser GPS controller
  const localGps = useLiveGps({ onErrorAlert: onTriggerAlert })
  const gps = liveGps || localGps
  const gpsPosition = gps.position
  const gpsStatus = gps.status
  const gpsError = gps.error
  const recenterTrigger = gps.recenterTrigger
  const gpsLoading = gpsStatus === LOCATION_STATUS.REQUESTING

  // ---------- SECTION A: Independent Current / Starting Location ----------
  const [startMode, setStartMode] = useState('gps') // 'gps' | 'manual'
  const [manualStartQuery, setManualStartQuery] = useState('')
  const [manualStartResults, setManualStartResults] = useState([])
  const [manualStartPoint, setManualStartPoint] = useState(null)
  const [manualStartError, setManualStartError] = useState('')
  const [manualSearching, setManualSearching] = useState(false)

  // ---------- SECTION B: Independent Destination Search ----------
  const [destQuery, setDestQuery] = useState('')
  const [destSuggestions, setDestSuggestions] = useState([])
  const [destSearching, setDestSearching] = useState(false)
  const [destError, setDestError] = useState('')
  const [selectedDestination, setSelectedDestination] = useState(null)

  // ---------- Universal Parking Search & Recommendations ----------
  const [radiusKm, setRadiusKm] = useState('3')
  const [univAvailableOnly, setUnivAvailableOnly] = useState(false)
  const [univEvOnly, setUnivEvOnly] = useState(false)
  const [univAccessibleOnly, setUnivAccessibleOnly] = useState(false)
  const [univPriceFilter, setUnivPriceFilter] = useState('any')
  const [univSortBy, setUnivSortBy] = useState('recommended')
  const [includeDemoNearby, setIncludeDemoNearby] = useState(false)

  const [parkingSearching, setParkingSearching] = useState(false)
  const [parkingSearchError, setParkingSearchError] = useState('')
  const [parkingProviderSource, setParkingProviderSource] = useState('')
  const [rawDiscoveredFacilities, setRawDiscoveredFacilities] = useState([])
  const [selectedFacilityId, setSelectedFacilityId] = useState(null)
  const [journeyRoutes, setJourneyRoutes] = useState({
    drivingLeg: null,
    walkingLeg: null
  })
  const [journeyLoading, setJourneyLoading] = useState(false)
  const [fitTrigger, setFitTrigger] = useState('')
  const [activeSearchOrigin, setActiveSearchOrigin] = useState('NONE') // 'NONE' | 'CURRENT_LOCATION' | 'DESTINATION'
  const [searchOriginCoords, setSearchOriginCoords] = useState(null)
  const [mapViewCenter, setMapViewCenter] = useState(null)

  // ---------- Real Traffic Check (no fabricated live telemetry) ----------
  const [trafficSnapshot, setTrafficSnapshot] = useState(null)

  useEffect(() => {
    let active = true
    if (explorerMode === 'universal') {
      if (appConfig.trafficApiUrl) {
        getTrafficSnapshot({ trafficApiUrl: appConfig.trafficApiUrl }).then(
          (snap) => active && setTrafficSnapshot(snap)
        )
      } else {
        setTrafficSnapshot({
          available: false,
          isSimulated: false,
          sourceLabel: 'No External Traffic Provider Connected',
          segments: [],
          verifiedIncidents: [],
          error:
            'Real-time traffic requires a backend traffic API (VITE_TRAFFIC_API_URL). Distance and OSRM travel time estimates work without it.'
        })
      }
    } else {
      getTrafficSnapshot({ trafficApiUrl: appConfig.trafficApiUrl }).then(
        (snap) => active && setTrafficSnapshot(snap)
      )
    }
    return () => {
      active = false
    }
  }, [explorerMode])

  const currentLocationSource = useMemo(() => {
    if (
      startMode === 'gps' &&
      gpsPosition &&
      Number.isFinite(gpsPosition.latitude)
    ) {
      return 'GPS'
    }
    if (
      startMode === 'manual' &&
      manualStartPoint &&
      Number.isFinite(manualStartPoint.latitude)
    ) {
      return 'MANUAL'
    }
    return 'NONE'
  }, [startMode, gpsPosition, manualStartPoint])

  const effectiveStartPoint = useMemo(() => {
    if (currentLocationSource === 'GPS' && gpsPosition) {
      return {
        name: 'Current Device GPS',
        latitude: gpsPosition.latitude,
        longitude: gpsPosition.longitude,
        isGps: true
      }
    }
    if (currentLocationSource === 'MANUAL' && manualStartPoint) {
      return {
        name: `${manualStartPoint.name} (Manually Entered)`,
        latitude: manualStartPoint.latitude,
        longitude: manualStartPoint.longitude,
        isGps: false
      }
    }
    return null
  }, [currentLocationSource, gpsPosition, manualStartPoint])

  const handleUseCurrentLocation = () => {
    setStartMode('gps')
    setManualStartError('')
    if (gpsPosition) {
      gps.recenterMap()
    } else {
      gps.startTracking()
    }
  }

  const handleManualStartSearch = async (e) => {
    e.preventDefault()
    if (!manualStartQuery.trim()) return
    setManualSearching(true)
    setManualStartError('')
    const res = await searchPlaces(manualStartQuery, {
      biasPosition: gpsPosition
    })
    setManualSearching(false)
    if (!res.ok) {
      setManualStartError(res.error || 'Unable to find starting location.')
      setManualStartResults([])
      return
    }
    if (res.results.length === 0) {
      setManualStartError(
        'No matching starting place found. Try city name or "lat, lng" coordinates.'
      )
      setManualStartResults([])
      return
    }
    setManualStartResults(res.results)
    const picked = res.results[0]
    setManualStartPoint(picked)
    setStartMode('manual')
    if (!selectedDestination) {
      setFitTrigger(
        `manual-${picked.latitude.toFixed(4)}-${picked.longitude.toFixed(4)}-${Date.now()}`
      )
    }
  }

  const runUniversalParkingSearch = async (
    targetOriginObj,
    originKind = 'DESTINATION',
    radiusVal = radiusKm,
    withDemo = includeDemoNearby
  ) => {
    if (!targetOriginObj) return
    setParkingSearching(true)
    setParkingSearchError('')
    setActiveSearchOrigin(originKind)
    setSearchOriginCoords({
      name: targetOriginObj.name,
      latitude: targetOriginObj.latitude,
      longitude: targetOriginObj.longitude
    })
    const res = await searchParkingAroundDestination({
      destination: targetOriginObj,
      currentLocation: effectiveStartPoint,
      radiusKm: Number(radiusVal),
      demoLocations: locations,
      includeDemoFallback: withDemo
    })
    setParkingSearching(false)
    setParkingProviderSource(res.source)
    setRawDiscoveredFacilities(res.allDiscovered)
    if (!res.ok && res.error) {
      setParkingSearchError(res.error)
    }
    const first = res.allDiscovered[0] || null
    setSelectedFacilityId(first ? first.id : null)
    setFitTrigger(
      `${originKind}-${targetOriginObj.latitude.toFixed(4)}-${targetOriginObj.longitude.toFixed(4)}-${radiusVal}-${res.allDiscovered.length}-${Date.now()}`
    )
  }

  const handleSearchNearbyCurrent = async () => {
    if (!effectiveStartPoint) return
    // Keep destinationLocation completely separate from currentLocation
    await runUniversalParkingSearch(
      effectiveStartPoint,
      'CURRENT_LOCATION',
      radiusKm,
      includeDemoNearby
    )
  }

  const handleSearchDestination = async (e) => {
    e?.preventDefault()
    if (destQuery.trim().length < 2) {
      setDestError('Enter a destination place, landmark, or address (min 2 chars).')
      return
    }
    setDestSearching(true)
    setDestError('')
    const res = await searchPlaces(destQuery, {
      biasPosition: effectiveStartPoint || gpsPosition
    })
    setDestSearching(false)
    if (!res.ok) {
      setDestError(res.error || 'Unable to geocode destination.')
      setDestSuggestions([])
      return
    }
    if (res.results.length === 0) {
      setDestError(
        'No destination matched your search. Try adding city/country or coordinates (e.g. "lat, lng").'
      )
      setDestSuggestions([])
      return
    }
    setDestSuggestions(res.results)
    const top = res.results[0]
    setSelectedDestination(top)
    await runUniversalParkingSearch(top, 'DESTINATION', radiusKm, includeDemoNearby)
  }

  const handlePickDestination = async (place) => {
    setSelectedDestination(place)
    setDestQuery(place.displayName || place.name)
    setDestSuggestions([])
    setDestError('')
    await runUniversalParkingSearch(place, 'DESTINATION', radiusKm, includeDemoNearby)
  }

  const handleRadiusChange = async (nextRadius) => {
    setRadiusKm(nextRadius)
    if (activeSearchOrigin === 'DESTINATION' && selectedDestination) {
      await runUniversalParkingSearch(
        selectedDestination,
        'DESTINATION',
        nextRadius,
        includeDemoNearby
      )
    } else if (activeSearchOrigin === 'CURRENT_LOCATION' && effectiveStartPoint) {
      await runUniversalParkingSearch(
        effectiveStartPoint,
        'CURRENT_LOCATION',
        nextRadius,
        includeDemoNearby
      )
    }
  }

  const handleToggleDemoFallback = async (checked) => {
    setIncludeDemoNearby(checked)
    if (activeSearchOrigin === 'DESTINATION' && selectedDestination) {
      await runUniversalParkingSearch(
        selectedDestination,
        'DESTINATION',
        radiusKm,
        checked
      )
    } else if (activeSearchOrigin === 'CURRENT_LOCATION' && effectiveStartPoint) {
      await runUniversalParkingSearch(
        effectiveStartPoint,
        'CURRENT_LOCATION',
        radiusKm,
        checked
      )
    }
  }

  // Compute updated driving distance from effectiveStartPoint dynamically when GPS updates
  const enrichedDiscovered = useMemo(() => {
    return rawDiscoveredFacilities.map((fac) => {
      if (!effectiveStartPoint) return fac
      const driveM = calculateGeoDistanceMeters(
        effectiveStartPoint.latitude,
        effectiveStartPoint.longitude,
        fac.latitude,
        fac.longitude
      )
      return {
        ...fac,
        drivingDistanceMeters: driveM,
        drivingDistanceText: formatGeoDistance(driveM)
      }
    })
  }, [rawDiscoveredFacilities, effectiveStartPoint])

  const filteredUniversalFacilities = useMemo(() => {
    return enrichedDiscovered.filter((f) => {
      if (univAvailableOnly) {
        const verifiedFree = f.isAvailabilityVerified && Number(f.availableSlots) > 0
        const simulatedFree = f.isSimulated && Number(f.availableSlots) > 0
        if (!verifiedFree && !simulatedFree) return false
      }
      if (univEvOnly && f.evCharging !== true) return false
      if (univAccessibleOnly && f.accessible !== true) return false
      if (univPriceFilter === 'free' && f.pricePerHour !== 0) return false
      if (univPriceFilter === 'known' && !f.isFeeKnown) return false
      return true
    })
  }, [
    enrichedDiscovered,
    univAvailableOnly,
    univEvOnly,
    univAccessibleOnly,
    univPriceFilter
  ])

  const recommendationsResult = useMemo(
    () =>
      buildUniversalRecommendations(filteredUniversalFacilities, {
        evOnly: univEvOnly,
        accessibleOnly: univAccessibleOnly
      }),
    [filteredUniversalFacilities, univEvOnly, univAccessibleOnly]
  )

  const displayedUniversalFacilities = useMemo(() => {
    const list = [...recommendationsResult.ranked]
    if (univSortBy === 'dest_distance') {
      return list.sort(
        (a, b) =>
          (a.destinationDistanceMeters ?? 9999999) -
          (b.destinationDistanceMeters ?? 9999999)
      )
    }
    if (univSortBy === 'user_distance') {
      return list.sort(
        (a, b) =>
          (a.drivingDistanceMeters ?? 9999999) -
          (b.drivingDistanceMeters ?? 9999999)
      )
    }
    if (univSortBy === 'price') {
      return list.sort((a, b) => {
        const pa = a.isFeeKnown && a.pricePerHour !== null ? a.pricePerHour : 999999
        const pb = b.isFeeKnown && b.pricePerHour !== null ? b.pricePerHour : 999999
        return pa - pb
      })
    }
    return list
  }, [recommendationsResult.ranked, univSortBy])

  const selectedFacility = useMemo(() => {
    if (!displayedUniversalFacilities.length) return null
    return (
      displayedUniversalFacilities.find(
        (f) => String(f.id) === String(selectedFacilityId)
      ) || displayedUniversalFacilities[0]
    )
  }, [displayedUniversalFacilities, selectedFacilityId])

  // Two-leg routing (Leg A: Current/Start -> Parking Facility, Leg B: Facility -> Destination)
  useEffect(() => {
    if (
      explorerMode !== 'universal' ||
      !selectedFacility ||
      (!selectedDestination && !effectiveStartPoint)
    ) {
      setJourneyRoutes({ drivingLeg: null, walkingLeg: null })
      return undefined
    }
    const controller = new AbortController()
    setJourneyLoading(true)

    planTwoLegJourney({
      currentLocation: effectiveStartPoint,
      parkingFacility: selectedFacility,
      destination: selectedDestination,
      routingApiUrl: appConfig.routingApiUrl,
      signal: controller.signal
    }).then((routes) => {
      if (!controller.signal.aborted) {
        setJourneyRoutes(routes)
        setJourneyLoading(false)
      }
    })

    return () => controller.abort()
  }, [explorerMode, selectedFacility, selectedDestination, effectiveStartPoint])

  // ---------- SIMULATED ANAKAPALLE DEMO MODE STATES (Preserved) ----------
  const [destinationGate, setDestinationGate] = useState(FESTIVAL_ENTRANCES[0])
  const [vehicle, setVehicle] = useState('Car')
  const [maxDistance, setMaxDistance] = useState('5')
  const [demoAccessibleOnly, setDemoAccessibleOnly] = useState(false)
  const [demoEvOnly, setDemoEvOnly] = useState(false)
  const [demoFamilyOnly, setDemoFamilyOnly] = useState(false)
  const [demoSpecialOnly, setDemoSpecialOnly] = useState(false)
  const [selectedZoneId, setSelectedZoneId] = useState(
    initialZoneId ?? locations[0]?.id ?? null
  )

  useEffect(() => {
    if (initialZoneId !== null && initialZoneId !== undefined) {
      setSelectedZoneId(initialZoneId)
      setExplorerMode('demo')
    }
  }, [initialZoneId])

  const trafficSegments = useMemo(
    () => (trafficSnapshot?.available ? trafficSnapshot.segments : []),
    [trafficSnapshot]
  )

  const demoEvaluated = useMemo(() => {
    return locations.map((location) =>
      evaluateZoneRecommendation(location, {
        destination: destinationGate,
        vehicle,
        maxDistance: Number(maxDistance),
        accessibleOnly: demoAccessibleOnly,
        evOnly: demoEvOnly,
        familyOnly: demoFamilyOnly,
        specialVehicleOnly: demoSpecialOnly
      })
    )
  }, [
    locations,
    destinationGate,
    vehicle,
    maxDistance,
    demoAccessibleOnly,
    demoEvOnly,
    demoFamilyOnly,
    demoSpecialOnly
  ])

  const demoRecommendations = useMemo(
    () =>
      demoEvaluated
        .filter((l) => l.eligible)
        .sort((a, b) => b.recommendedScore - a.recommendedScore),
    [demoEvaluated]
  )

  const demoDistribution = useMemo(
    () =>
      computeSmartDistributionPlan({
        locations,
        trafficSegments,
        userPosition: gpsPosition,
        criteria: {
          destination: destinationGate,
          vehicle,
          maxDistance: Number(maxDistance),
          accessibleOnly: demoAccessibleOnly,
          evOnly: demoEvOnly,
          familyOnly: demoFamilyOnly,
          specialVehicleOnly: demoSpecialOnly
        }
      }),
    [
      locations,
      trafficSegments,
      gpsPosition,
      destinationGate,
      vehicle,
      maxDistance,
      demoAccessibleOnly,
      demoEvOnly,
      demoFamilyOnly,
      demoSpecialOnly
    ]
  )

  const selectedDemoZone = useMemo(() => {
    if (!locations.length) return null
    return (
      locations.find((loc) => String(loc.id) === String(selectedZoneId)) ||
      demoRecommendations[0] ||
      locations[0]
    )
  }, [locations, selectedZoneId, demoRecommendations])

  const selectedDemoMetrics = selectedDemoZone
    ? getZoneMetrics(selectedDemoZone)
    : null
  const selectedDemoStatus = selectedDemoZone
    ? getZoneStatus(selectedDemoZone)
    : 'Unknown'
  const selectedDemoBestExit = selectedDemoZone
    ? getBestAlternativeExit(selectedDemoZone.exits || [])
    : null
  const demoRouteComp = useMemo(
    () =>
      compareRoutesForZone({
        zone: selectedDemoZone,
        userPosition: gpsPosition,
        trafficSegments
      }),
    [selectedDemoZone, gpsPosition, trafficSegments]
  )

  const switchToDemoDestination = () => {
    setExplorerMode('demo')
    setSelectedZoneId(locations[0]?.id ?? 1)
  }

  return (
    <div className="find-parking-page">
      <header className="find-header">
        <div className="find-header-top">
          <div>
            <span className="find-eyebrow">
              UNIVERSAL DESTINATION PARKING DISCOVERY &amp; NAVIGATION
            </span>
            <h1>Explore Parking Anywhere</h1>
            <p>
              Set your starting location (via live GPS or manual entry), search
              any destination worldwide, discover nearby parking facilities, and
              navigate from your vehicle to your destination.
            </p>
          </div>
          <DataModeBadge />
        </div>

        <div className="explorer-mode-tabs" role="tablist" aria-label="Explorer mode">
          <button
            type="button"
            role="tab"
            aria-selected={explorerMode === 'universal'}
            className={explorerMode === 'universal' ? 'active' : ''}
            onClick={() => setExplorerMode('universal')}
          >
            🌍 Universal Destination Search
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={explorerMode === 'demo'}
            className={explorerMode === 'demo' ? 'active' : ''}
            onClick={switchToDemoDestination}
          >
            🅿️ Anakapalle Festival Demo Lots ({locations.length})
          </button>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* UNIVERSAL DESTINATION DISCOVERY MODE                                  */}
      {/* ===================================================================== */}
      {explorerMode === 'universal' && (
        <>
          <div className="dual-location-grid">
            {/* 1. CURRENT / STARTING LOCATION CARD */}
            <section className="location-input-card" aria-label="Starting location configuration">
              <div className="loc-card-head">
                <div>
                  <span className="find-eyebrow">1 · CURRENT / STARTING LOCATION</span>
                  <h2>Where are you starting from?</h2>
                </div>
                <span className={`gps-pill ${gpsStatus === LOCATION_STATUS.ACTIVE ? 'pill-live' : ''}`}>
                  {startMode === 'gps' ? gps.statusLabel : 'Manual Start Set'}
                </span>
              </div>

              <div className="explore-gps-actions" style={{ marginBottom: 12 }}>
                <button
                  type="button"
                  className="nearme-primary-btn"
                  disabled={gpsLoading}
                  onClick={handleUseCurrentLocation}
                >
                  {gpsLoading
                    ? 'Locating...'
                    : gpsPosition
                      ? '📍 Recenter on My GPS'
                      : '📍 Use My Current Location'}
                </button>
                {gpsStatus === LOCATION_STATUS.ACTIVE && (
                  <button
                    type="button"
                    className="gps-stop-btn"
                    onClick={gps.stopTracking}
                  >
                    Stop GPS
                  </button>
                )}
                {effectiveStartPoint && (
                  <button
                    type="button"
                    className="explore-gps-btn"
                    disabled={parkingSearching}
                    onClick={handleSearchNearbyCurrent}
                  >
                    🔍 Search Near Start Location
                  </button>
                )}
              </div>

              {gpsPosition && (
                <div className="gps-mini-readout">
                  <span>
                    GPS: <strong>{gpsPosition.latitude.toFixed(5)}, {gpsPosition.longitude.toFixed(5)}</strong> ·{' '}
                    {gps.accuracyInfo.label} · {new Date(gpsPosition.timestamp).toLocaleTimeString()}
                  </span>
                  {gps.accuracyInfo.isLow && (
                    <small className="low-acc-text">{gps.accuracyInfo.note}</small>
                  )}
                </div>
              )}

              {gpsError && (
                <div className="explore-gps-error" role="alert">
                  <p style={{ margin: '0 0 8px' }}>{gpsError}</p>
                  <button
                    type="button"
                    className="explore-gps-btn"
                    onClick={gps.startTracking}
                  >
                    ↻ Retry GPS
                  </button>
                </div>
              )}

              <form className="manual-place-form" onSubmit={handleManualStartSearch}>
                <label>
                  Or enter / edit starting city, address, or lat/lng manually
                  <div className="inline-input-row">
                    <input
                      type="text"
                      placeholder="Enter starting city, landmark, or coordinates (lat, lng)"
                      value={manualStartQuery}
                      onChange={(e) => setManualStartQuery(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="explore-gps-btn"
                      disabled={manualSearching}
                    >
                      {manualSearching ? 'Finding...' : 'Set Start'}
                    </button>
                  </div>
                </label>
              </form>

              {manualStartResults.length > 1 && (
                <div className="place-suggestion-list">
                  {manualStartResults.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      className="place-suggestion-item"
                      onClick={() => {
                        setManualStartPoint(item)
                        setStartMode('manual')
                        setManualStartResults([])
                        setManualStartQuery(item.name)
                        if (!selectedDestination) {
                          setFitTrigger(
                            `manual-${item.latitude.toFixed(4)}-${item.longitude.toFixed(4)}-${Date.now()}`
                          )
                        }
                      }}
                    >
                      <strong>{item.name}</strong>
                      <small>{item.displayName}</small>
                    </button>
                  ))}
                </div>
              )}

              {manualStartPoint && startMode === 'manual' && (
                <p className="active-point-chip">
                  Active Manual Start: <strong>{manualStartPoint.name}</strong> (
                  {manualStartPoint.latitude.toFixed(4)},{' '}
                  {manualStartPoint.longitude.toFixed(4)})
                </p>
              )}
              {manualStartError && (
                <p className="explore-gps-error">{manualStartError}</p>
              )}
            </section>

            {/* 2. DESTINATION SEARCH CARD */}
            <section className="location-input-card" aria-label="Destination search">
              <div className="loc-card-head">
                <div>
                  <span className="find-eyebrow">2 · PARKING DESTINATION</span>
                  <h2>Where do you want to park near?</h2>
                </div>
                {selectedDestination && (
                  <span className="gps-pill pill-dest">Destination Set</span>
                )}
              </div>

              <form className="manual-place-form" onSubmit={handleSearchDestination}>
                <label>
                  Destination address, mall, airport, hospital, station, or lat/lng
                  <div className="inline-input-row">
                    <input
                      type="text"
                      placeholder="Search any destination worldwide..."
                      value={destQuery}
                      onChange={(e) => setDestQuery(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="nearme-primary-btn"
                      disabled={destSearching || parkingSearching}
                    >
                      {destSearching
                        ? 'Geocoding...'
                        : parkingSearching
                          ? 'Searching...'
                          : 'Find Parking'}
                    </button>
                  </div>
                </label>
              </form>

              <div className="dest-category-hints">
                <span>Quick append:</span>
                {DESTINATION_QUICK_CATEGORIES.map((tag) => (
                  <button
                    type="button"
                    key={tag}
                    className="hint-chip"
                    onClick={() =>
                      setDestQuery((prev) =>
                        prev.toLowerCase().includes(tag.toLowerCase())
                          ? prev
                          : prev.trim()
                            ? `${prev.trim()} ${tag}`
                            : tag
                      )
                    }
                  >
                    + {tag}
                  </button>
                ))}
                <button
                  type="button"
                  className="hint-chip demo-chip"
                  onClick={switchToDemoDestination}
                >
                  Open Anakapalle Demo Lot
                </button>
              </div>

              {destSuggestions.length > 0 && (
                <div className="place-suggestion-list" role="listbox" aria-label="Destination suggestions">
                  {destSuggestions.map((place) => {
                    const isPicked = selectedDestination?.id === place.id
                    return (
                      <button
                        type="button"
                        key={place.id}
                        className={`place-suggestion-item ${isPicked ? 'is-picked' : ''}`}
                        onClick={() => handlePickDestination(place)}
                      >
                        <strong>{place.name}</strong>
                        <small>{place.displayName}</small>
                      </button>
                    )
                  })}
                </div>
              )}

              {selectedDestination && (
                <p className="active-point-chip dest-chip">
                  Destination: <strong>{selectedDestination.name}</strong> (
                  {selectedDestination.latitude.toFixed(4)},{' '}
                  {selectedDestination.longitude.toFixed(4)}) ·{' '}
                  {selectedDestination.source}
                </p>
              )}

              {destError && (
                <p className="explore-gps-error" role="alert">
                  {destError}
                </p>
              )}
            </section>
          </div>

          {/* Search Filters & Radius Bar */}
          <section className="parking-search-panel">
            <div className="parking-search-grid parking-search-four">
              <label>
                Search radius around destination
                <select
                  value={radiusKm}
                  onChange={(e) => handleRadiusChange(e.target.value)}
                >
                  <option value="1">1 km around destination</option>
                  <option value="3">3 km around destination</option>
                  <option value="5">5 km around destination</option>
                  <option value="10">10 km around destination</option>
                </select>
              </label>

              <label>
                Price preference
                <select
                  value={univPriceFilter}
                  onChange={(e) => setUnivPriceFilter(e.target.value)}
                >
                  <option value="any">All facilities (incl. unknown price)</option>
                  <option value="free">Free facilities only (OSM tagged)</option>
                  <option value="known">Facilities with known pricing</option>
                </select>
              </label>

              <label>
                Sort parking results
                <select
                  value={univSortBy}
                  onChange={(e) => setUnivSortBy(e.target.value)}
                >
                  <option value="recommended">Recommended Overall</option>
                  <option value="dest_distance">Closest to Destination</option>
                  <option value="user_distance">Closest to Current Location</option>
                  <option value="price">Cheapest Known Rate</option>
                </select>
              </label>

              <label className="accessible-option" style={{ paddingBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={includeDemoNearby}
                  onChange={(e) => handleToggleDemoFallback(e.target.checked)}
                />
                Include Simulated Demo Facilities
              </label>
            </div>

            <div className="accesspark-filters">
              <span className="accesspark-label">FACILITY FILTERS</span>
              <div className="accesspark-checks">
                <label className="accessible-option">
                  <input
                    type="checkbox"
                    checked={univAvailableOnly}
                    onChange={(e) => setUnivAvailableOnly(e.target.checked)}
                  />
                  Verified / Simulated open spaces only (excludes Unknown)
                </label>
                <label className="accessible-option">
                  <input
                    type="checkbox"
                    checked={univEvOnly}
                    onChange={(e) => setUnivEvOnly(e.target.checked)}
                  />
                  ⚡ EV charging noted
                </label>
                <label className="accessible-option">
                  <input
                    type="checkbox"
                    checked={univAccessibleOnly}
                    onChange={(e) => setUnivAccessibleOnly(e.target.checked)}
                  />
                  ♿ Accessible parking noted
                </label>
              </div>
            </div>
          </section>

          {/* Intelligent 4-Way Recommendation Highlights */}
          {selectedDestination && (
            <section className="univ-highlights-grid" aria-label="Parking recommendations summary">
              <div className="univ-rec-card">
                <span>🏆 BEST OVERALL</span>
                <strong>
                  {recommendationsResult.bestOverall
                    ? recommendationsResult.bestOverall.name
                    : 'No facility found'}
                </strong>
                <small>
                  {recommendationsResult.bestOverall
                    ? recommendationsResult.bestOverall.recommendationReasons.join(' · ')
                    : 'Search a destination to compare facilities.'}
                </small>
              </div>

              <div className="univ-rec-card">
                <span>🚶 CLOSEST TO DESTINATION</span>
                <strong>
                  {recommendationsResult.closest
                    ? `${recommendationsResult.closest.name} (${recommendationsResult.closest.destinationDistanceText})`
                    : 'No facility found'}
                </strong>
                <small>
                  {recommendationsResult.closest
                    ? `~${recommendationsResult.closest.walkingMinutes} min walk · ${recommendationsResult.closest.availabilityLabel}`
                    : '—'}
                </small>
              </div>

              <div className="univ-rec-card">
                <span>💳 CHEAPEST KNOWN PRICE</span>
                <strong>
                  {recommendationsResult.cheapest
                    ? recommendationsResult.cheapest.name
                    : 'No verified price data'}
                </strong>
                <small>{recommendationsResult.cheapestNote}</small>
              </div>

              <div className="univ-rec-card">
                <span>🅿️ MOST VERIFIED AVAILABILITY</span>
                <strong>
                  {recommendationsResult.mostAvailable
                    ? `${recommendationsResult.mostAvailable.name} (${recommendationsResult.mostAvailable.availableSlots} free)`
                    : 'Availability unknown'}
                </strong>
                <small>{recommendationsResult.mostAvailableNote}</small>
              </div>
            </section>
          )}

          {/* Universal Interactive Map + Two-Section Route Planner */}
          <section className="explore-workspace" aria-label="Universal parking map and two-leg navigation">
            <div className="explore-map-pane">
              <div className="explore-map-toolbar">
                <div>
                  <strong>
                    {selectedDestination
                      ? `Parking Near ${selectedDestination.name}`
                      : 'Global Parking Discovery Map'}
                  </strong>
                  <small>
                    {parkingProviderSource
                      ? `Facility Source: ${parkingProviderSource} · Real OSM map tiles`
                      : 'Enter any destination above or click Use My Current Location'}
                  </small>
                </div>
              </div>

              <div className="explore-map-legend">
                <span>🔵 Your Live GPS</span>
                <span>🟣 Manual Start</span>
                <span>★ Destination</span>
                <span>⚫ Availability Unknown</span>
                <span>🟢 Verified Open</span>
                <span>━ Driving Route</span>
                <span>┄ Walking Route</span>
              </div>

              <ParkingMap
                locations={[]}
                userPosition={startMode === 'gps' ? gpsPosition : null}
                userTrail={gps.trail}
                showUserTrail={gps.showTrail}
                recenterTrigger={recenterTrigger}
                destinationPoint={selectedDestination}
                manualStartPoint={startMode === 'manual' ? manualStartPoint : null}
                discoveredFacilities={displayedUniversalFacilities}
                selectedFacilityId={selectedFacility?.id ?? null}
                drivingRoutePolyline={journeyRoutes.drivingLeg?.polyline || null}
                walkingRoutePolyline={journeyRoutes.walkingLeg?.polyline || null}
                fitTrigger={fitTrigger}
                onMapViewChange={setMapViewCenter}
                height="460px"
                onSelectFacility={(fac) => setSelectedFacilityId(fac.id)}
              />

              {/* Diagnostic Output for GPS, Location Sources & Map Center Verification */}
              <div className="location-diagnostics-box" aria-label="GPS and search origin diagnostics">
                <strong>Location &amp; GPS Diagnostics</strong>
                <div className="diagnostics-grid">
                  <span>
                    GPS permission: <b>{gps.permissionState}</b> ({gps.status})
                  </span>
                  <span>
                    Browser GPS returned:{' '}
                    <b>
                      {gpsPosition
                        ? `${gpsPosition.latitude.toFixed(6)}, ${gpsPosition.longitude.toFixed(6)} (±${gpsPosition.accuracy}m)`
                        : 'None returned'}
                    </b>
                  </span>
                  <span>
                    Current location source: <b>{currentLocationSource}</b>
                  </span>
                  <span>
                    Map center:{' '}
                    <b>
                      {mapViewCenter
                        ? `${mapViewCenter.latitude.toFixed(5)}, ${mapViewCenter.longitude.toFixed(5)} (z${mapViewCenter.zoom})`
                        : '—'}
                    </b>
                  </span>
                  <span>
                    Parking search origin:{' '}
                    <b>
                      {activeSearchOrigin}
                      {searchOriginCoords
                        ? ` (${searchOriginCoords.latitude.toFixed(4)}, ${searchOriginCoords.longitude.toFixed(4)})`
                        : ''}
                    </b>
                  </span>
                  <span>
                    Destination coords:{' '}
                    <b>
                      {selectedDestination
                        ? `${selectedDestination.latitude.toFixed(5)}, ${selectedDestination.longitude.toFixed(5)}`
                        : 'None'}
                    </b>
                  </span>
                </div>
              </div>
            </div>

            <aside className="explore-detail-card">
              <div className="explore-detail-top">
                <div>
                  <span className="find-eyebrow">TWO-PART JOURNEY NAVIGATION</span>
                  <h2>
                    {selectedFacility
                      ? selectedFacility.name
                      : 'Select a Parking Facility'}
                  </h2>
                  {selectedFacility && (
                    <p className="recommendation-address">
                      📍 {selectedFacility.address}
                    </p>
                  )}
                </div>
              </div>

              {trafficSnapshot && !trafficSnapshot.available && (
                <div className="univ-traffic-notice" role="status">
                  <strong>Traffic Status: Unavailable</strong> —{' '}
                  {trafficSnapshot.error}
                </div>
              )}

              {selectedFacility ? (
                <>
                  {/* Journey A: Starting Location -> Parking Facility */}
                  <div className="journey-leg-box leg-drive">
                    <span className="leg-label">A · DRIVE: START → PARKING FACILITY</span>
                    {effectiveStartPoint ? (
                      journeyLoading ? (
                        <p>Calculating driving route...</p>
                      ) : journeyRoutes.drivingLeg ? (
                        <>
                          <strong>
                            {journeyRoutes.drivingLeg.distanceText} ·{' '}
                            {journeyRoutes.drivingLeg.durationText}
                          </strong>
                          <small>
                            From {effectiveStartPoint.name} ·{' '}
                            {journeyRoutes.drivingLeg.sourceLabel}
                          </small>
                        </>
                      ) : (
                        <p>Driving route unavailable.</p>
                      )
                    ) : (
                      <p>
                        Enable <strong>Use My Current Location</strong> or set a{' '}
                        <strong>Manual Start</strong> to calculate driving distance.
                      </p>
                    )}
                  </div>

                  {/* Journey B: Parking Facility -> Destination */}
                  <div className="journey-leg-box leg-walk">
                    <span className="leg-label">B · WALK: PARKING FACILITY → DESTINATION</span>
                    {journeyLoading ? (
                      <p>Calculating walking route...</p>
                    ) : journeyRoutes.walkingLeg ? (
                      <>
                        <strong>
                          {journeyRoutes.walkingLeg.distanceText} ·{' '}
                          {journeyRoutes.walkingLeg.durationText}
                        </strong>
                        <small>
                          To {selectedDestination?.name} ·{' '}
                          {journeyRoutes.walkingLeg.sourceLabel}
                        </small>
                      </>
                    ) : (
                      <p>
                        Est. {selectedFacility.walkingDistanceText} (~
                        {selectedFacility.walkingMinutes} min walk)
                      </p>
                    )}
                  </div>

                  <div className="explore-meta-list" style={{ marginTop: 14 }}>
                    <div>
                      <strong>Availability &amp; Occupancy</strong>
                      <p>{selectedFacility.availabilityLabel}</p>
                    </div>
                    <div>
                      <strong>Price &amp; Operating Hours</strong>
                      <p>
                        {selectedFacility.feeInfo} ·{' '}
                        {selectedFacility.operatingHours || 'Hours unverified'}
                      </p>
                    </div>
                    <div>
                      <strong>Suitability &amp; Source</strong>
                      <p>
                        EV:{' '}
                        {selectedFacility.evCharging === true
                          ? 'Yes'
                          : selectedFacility.evCharging === false
                            ? 'No'
                            : 'Unknown'}{' '}
                        · Accessible:{' '}
                        {selectedFacility.accessible === true
                          ? 'Yes'
                          : selectedFacility.accessible === false
                            ? 'No'
                            : 'Unknown'}{' '}
                        · {selectedFacility.dataSource}
                      </p>
                    </div>
                  </div>

                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${selectedFacility.latitude},${selectedFacility.longitude}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="map-directions-link"
                  >
                    Open Parking Turn-by-Turn in Google Maps ↗
                  </a>

                  {selectedFacility.isSimulated && onOpenSmartParking && (
                    <div className="recommendation-actions" style={{ marginTop: 12 }}>
                      <button
                        type="button"
                        className="recommendation-button"
                        onClick={() =>
                          onOpenSmartParking({
                            id: selectedFacility.demoLocationId
                          })
                        }
                      >
                        Open Simulated Bay Layout →
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <p className="traffic-muted">
                  Enter a destination above and search to see parking facilities
                  and two-leg navigation here.
                </p>
              )}
            </aside>
          </section>

          {/* Discovered Parking Facilities List */}
          <section className="recommendation-section">
            <div className="recommendation-heading">
              <div>
                <span className="find-eyebrow">NEARBY PARKING FACILITIES</span>
                <h2>
                  {selectedDestination
                    ? `Facilities within ${radiusKm} km of ${selectedDestination.name}`
                    : 'Enter a Destination to Discover Nearby Parking'}
                </h2>
                <p>
                  Showing honest availability — facilities without live sensors are
                  explicitly labeled &ldquo;Availability unknown&rdquo;.
                </p>
              </div>
              <span className="result-count">
                {displayedUniversalFacilities.length} facilit
                {displayedUniversalFacilities.length === 1 ? 'y' : 'ies'}
              </span>
            </div>

            {parkingSearchError && (
              <div className="explore-gps-error" role="alert">
                {parkingSearchError}
              </div>
            )}

            {displayedUniversalFacilities.length > 0 ? (
              <div className="recommendation-grid">
                {displayedUniversalFacilities.map((fac) => {
                  const isSelected = selectedFacility?.id === fac.id
                  return (
                    <article
                      key={fac.id}
                      className={`recommendation-card ${isSelected ? 'rec-selected' : ''}`}
                    >
                      <div className="recommendation-card-top">
                        <div className="rec-rank-group">
                          <span className="recommendation-icon" aria-hidden="true">
                            🅿️
                          </span>
                          <span className="rec-score-pill">
                            Score: {fac.recommendationScore}
                          </span>
                        </div>
                        <span className="best-choice">
                          {fac.isSimulated ? 'Simulated Demo' : fac.dataSource}
                        </span>
                      </div>

                      <h3>{fac.name}</h3>
                      <p className="recommendation-address">📍 {fac.address}</p>

                      <div className="recommendation-metrics">
                        <div>
                          <strong>{fac.destinationDistanceText}</strong>
                          <span>To destination</span>
                        </div>
                        <div>
                          <strong>{fac.drivingDistanceText}</strong>
                          <span>From your start</span>
                        </div>
                        <div>
                          <strong>
                            {fac.walkingMinutes ? `~${fac.walkingMinutes}m` : '—'}
                          </strong>
                          <span>Est. walk</span>
                        </div>
                      </div>

                      <div className="univ-fac-facts">
                        <p>
                          <strong>Availability:</strong> {fac.availabilityLabel}
                        </p>
                        <p>
                          <strong>Price:</strong> {fac.feeInfo} ·{' '}
                          <strong>Hours:</strong>{' '}
                          {fac.operatingHours || 'Unverified'}
                        </p>
                        <p>
                          <strong>EV:</strong>{' '}
                          {fac.evCharging === true
                            ? 'Available'
                            : fac.evCharging === false
                              ? 'No'
                              : 'Unknown'}{' '}
                          · <strong>Accessible:</strong>{' '}
                          {fac.accessible === true
                            ? 'Yes'
                            : fac.accessible === false
                              ? 'No'
                              : 'Unknown'}
                        </p>
                        <small>
                          Updated:{' '}
                          {fac.lastUpdated
                            ? new Date(fac.lastUpdated).toLocaleTimeString()
                            : 'Static map record'}
                        </small>
                      </div>

                      <div className="recommendation-actions">
                        <button
                          type="button"
                          className="recommendation-button"
                          onClick={() => {
                            setSelectedFacilityId(fac.id)
                            window.scrollTo({ top: 320, behavior: 'smooth' })
                          }}
                        >
                          {isSelected ? 'Selected on Map ✓' : 'Select & View Route'}
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : (
              selectedDestination && (
                <div className="no-recommendations">
                  <h3>No parking facilities found for current criteria.</h3>
                  <p>
                    Try increasing the search radius above, clearing EV/Availability
                    filters, or enabling Simulated Demo Facilities for offline testing.
                  </p>
                  <button
                    type="button"
                    className="recommendation-reset-btn"
                    onClick={() => {
                      setUnivAvailableOnly(false)
                      setUnivEvOnly(false)
                      setUnivAccessibleOnly(false)
                      setUnivPriceFilter('any')
                      handleRadiusChange('5')
                    }}
                  >
                    Expand to 5 km &amp; Clear Filters
                  </button>
                </div>
              )
            )}
          </section>
        </>
      )}

      {/* ===================================================================== */}
      {/* PRESERVED ANAKAPALLE SIMULATED DEMO EXPLORER MODE                     */}
      {/* ===================================================================== */}
      {explorerMode === 'demo' && (
        <>
          <section className="parking-search-panel">
            <div className="explore-filter-head">
              <h2>Simulated Demo Zone Filters (Anakapalle Showcase)</h2>
              <span className="demo-label">SIMULATED DEMO FACILITY</span>
            </div>

            <div className="parking-search-grid">
              <label>
                Festival entrance gate
                <select
                  value={destinationGate}
                  onChange={(e) => setDestinationGate(e.target.value)}
                >
                  {FESTIVAL_ENTRANCES.map((ent) => (
                    <option key={ent} value={ent}>
                      {ent}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Vehicle type
                <select
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value)}
                >
                  <option value="Two-Wheeler">Two-Wheeler</option>
                  <option value="Four-Wheeler">Four-Wheeler</option>
                  {VEHICLE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Demo walking radius
                <select
                  value={maxDistance}
                  onChange={(e) => setMaxDistance(e.target.value)}
                >
                  <option value="0.5">0.5 km</option>
                  <option value="1">1 km</option>
                  <option value="2">2 km</option>
                  <option value="5">5 km</option>
                </select>
              </label>
            </div>

            <div className="accesspark-filters">
              <span className="accesspark-label">EV FINDER &amp; ACCESSPARK</span>
              <div className="accesspark-checks">
                <label className="accessible-option">
                  <input
                    type="checkbox"
                    checked={demoEvOnly}
                    onChange={(e) => setDemoEvOnly(e.target.checked)}
                  />
                  ⚡ EV charging
                </label>
                <label className="accessible-option">
                  <input
                    type="checkbox"
                    checked={demoAccessibleOnly}
                    onChange={(e) => setDemoAccessibleOnly(e.target.checked)}
                  />
                  ♿ Accessible bays
                </label>
                <label className="accessible-option">
                  <input
                    type="checkbox"
                    checked={demoFamilyOnly}
                    onChange={(e) => setDemoFamilyOnly(e.target.checked)}
                  />
                  👨‍👩‍👧 Family drop-off
                </label>
                <label className="accessible-option">
                  <input
                    type="checkbox"
                    checked={demoSpecialOnly}
                    onChange={(e) => setDemoSpecialOnly(e.target.checked)}
                  />
                  Special vehicles
                </label>
              </div>
            </div>
          </section>

          {demoDistribution.overflowWarnings.length > 0 && (
            <section className="distribution-alert-box">
              <strong>Demo Overflow Advisory:</strong>
              <ul>
                {demoDistribution.overflowWarnings.map((w) => (
                  <li key={w.locationId}>
                    {w.locationName}: {w.issue} → Suggested: {w.redirectZoneName}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {selectedDemoZone && (
            <section className="explore-workspace">
              <div className="explore-map-pane">
                <div className="explore-map-toolbar">
                  <div>
                    <strong>{selectedDemoZone.name} — Simulated Layout Map</strong>
                    <small>Demo coordinates around Anakapalle (not a universal facility).</small>
                  </div>
                  <select
                    value={selectedDemoZone.id}
                    onChange={(e) => setSelectedZoneId(e.target.value)}
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <ParkingMap
                  locations={locations}
                  selectedLocationId={selectedDemoZone.id}
                  landmarks={SIMULATED_FESTIVAL_LANDMARKS}
                  trafficSegments={trafficSegments}
                  showTrafficOverlay={true}
                  userPosition={gpsPosition}
                  userTrail={gps.trail}
                  recenterTrigger={recenterTrigger}
                  showFacilityOverlays={true}
                  height="430px"
                  onSelectLocation={(loc) => setSelectedZoneId(loc.id)}
                  onOpenSmartParking={onOpenSmartParking}
                  onReserve={onReserve}
                />
              </div>

              <aside className="explore-detail-card">
                <div className="explore-detail-top">
                  <div>
                    <span className="find-eyebrow">DEMO FACILITY</span>
                    <h2>{selectedDemoZone.name}</h2>
                    <p className="recommendation-address">📍 {selectedDemoZone.address}</p>
                  </div>
                  <span className={`status ${selectedDemoStatus.toLowerCase()}`}>
                    {selectedDemoStatus}
                  </span>
                </div>

                <div className="explore-capacity-grid">
                  <div>
                    <span>Free (Sim)</span>
                    <strong className="green-text">
                      {selectedDemoMetrics.availableSlots}
                    </strong>
                  </div>
                  <div>
                    <span>Occupied</span>
                    <strong className="orange-text">
                      {selectedDemoMetrics.occupiedSlots}
                    </strong>
                  </div>
                  <div>
                    <span>Reserved</span>
                    <strong className="blue-text">
                      {selectedDemoMetrics.reservedSlots}
                    </strong>
                  </div>
                  <div>
                    <span>Total</span>
                    <strong>{selectedDemoMetrics.totalSlots}</strong>
                  </div>
                </div>

                {demoRouteComp?.hasRouteComparison && (
                  <div className="explore-route-compare">
                    <strong>Simulated Corridor Comparison</strong>
                    <p>
                      Fastest: {demoRouteComp.fastestRoute.roadName} (~
                      {demoRouteComp.fastestRoute.totalApproachMinutes}m)
                    </p>
                    <p>
                      Calmest: {demoRouteComp.leastCongestedRoute.roadName}
                    </p>
                  </div>
                )}

                <p className="traffic-muted" style={{ marginBottom: 12 }}>
                  Recommended exit:{' '}
                  {selectedDemoBestExit ? selectedDemoBestExit.name : 'Check SafeExit'}
                </p>

                <div className="recommendation-actions">
                  {onOpenSmartParking && (
                    <button
                      type="button"
                      className="recommendation-secondary"
                      onClick={() => onOpenSmartParking(selectedDemoZone)}
                    >
                      Open Smart Parking View →
                    </button>
                  )}
                  {onReserve && (
                    <button
                      type="button"
                      className="recommendation-button"
                      onClick={() => onReserve(selectedDemoZone)}
                    >
                      Reserve Slot (Demo)
                    </button>
                  )}
                </div>
              </aside>
            </section>
          )}
        </>
      )}

      <p className="demo-disclaimer">
        Universal destination geocoding and mapped parking discovery use
        configured providers or keyless OpenStreetMap APIs. Availability without
        connected bay sensors is reported honestly as &ldquo;Availability
        unknown&rdquo;.
      </p>
    </div>
  )
}

export default FindParking
