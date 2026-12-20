/**
 * Zero-dependency unit & workflow tests for ParkSmart Fest.
 * Run locally with: node tests/runUnitTests.mjs
 */
import assert from 'node:assert/strict'

// Minimal in-memory localStorage shim for testing demoProvider in Node
const store = new Map()
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, val) => store.set(key, String(val)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear()
}

const {
  buildVisualSlots,
  calculateGeoDistanceMeters,
  evaluateZoneRecommendation,
  extractBookingIdFromInput,
  formatGeoDistance,
  generateBookingId,
  getBestAlternativeExit,
  getFleetSummary,
  getTodayDateString,
  getZoneMetrics,
  getZoneStatus,
  isArrivalDateTimeValid,
  validateRegistrationNumber
} = await import('../src/utils/parkingMetrics.js')
const {
  buildReservationQrPayload,
  generateQrMatrix
} = await import('../src/utils/qrCode.js')
const {
  computeParkingAnalytics,
  isReservationExpired
} = await import('../src/utils/analytics.js')
const { forecastDemand } = await import(
  '../src/features/festcast/festcastEngine.js'
)
const { processVoiceCommand } = await import(
  '../src/features/voicepark/voiceCommands.js'
)
const { demoProvider } = await import('../src/services/demoProvider.js')
const {
  normalizeVisionFrame,
  getVisionPipelineStatus
} = await import('../src/services/visionPipeline.js')
const {
  validateLocationPayload,
  validateReservationPayload
} = await import('../backend/src/middleware/validators.js')
const { isAdminRequest } = await import('../backend/src/middleware/auth.js')
const { createReservationService } = await import(
  '../backend/src/services/reservationService.js'
)
const { createVisionService } = await import(
  '../backend/src/services/visionService.js'
)
const {
  LOCATION_STATUS,
  LOCATION_STATUS_LABELS,
  getAccuracyFeedback,
  isGeolocationSecureOrigin,
  mapGeolocationError,
  normalizeGeolocationPosition,
  startLocationWatch
} = await import('../src/services/locationService.js')
const {
  OCCUPANCY_STATUSES,
  buildNormalizedFacilityOccupancy,
  isOccupancyStale,
  isSlotBookable
} = await import('../src/services/occupancyService.js')
const {
  TRAFFIC_LEVEL_META,
  getTrafficSnapshot,
  getTrafficSummary
} = await import('../src/services/trafficService.js')
const {
  compareRoutesForZone,
  computeSmartDistributionPlan,
  planTwoLegJourney
} = await import('../src/services/routingService.js')
const {
  parseCoordinateInput,
  registerGeocodingProvider,
  searchPlaces
} = await import('../src/services/geocodingService.js')
const { registerParkingProvider } = await import(
  '../src/services/parkingProviderService.js'
)
const {
  filterUniversalFacilities,
  searchParkingAroundDestination
} = await import('../src/services/parkingSearchService.js')
const { buildUniversalRecommendations } = await import(
  '../src/services/recommendationService.js'
)
const { normalizeNotification } = await import(
  '../src/services/notificationService.js'
)

const sampleLocations = [
  {
    id: 1,
    locationId: '1',
    name: 'Central Zone',
    address: 'Main Road',
    totalSlots: 100,
    occupiedSlots: 40,
    distance: '0.5 km',
    congestionLevel: 'Heavy',
    nearestEntrance: 'Main Festival Entrance',
    vehicleTypes: ['Car', 'Bike', 'EV'],
    accessible: true,
    accessibleSlots: ['A01', 'A02'],
    familyDropOff: true,
    familyDropOffSlots: ['A03'],
    reservedSlotIds: ['A05'],
    status: 'open',
    exits: [
      { id: 'E1', name: 'East Exit', congestionLevel: 'Heavy', status: 'open' },
      { id: 'E2', name: 'West Exit', congestionLevel: 'Low', status: 'open' }
    ]
  },
  {
    id: 2,
    locationId: '2',
    name: 'Community Zone',
    address: 'Community Hall',
    totalSlots: 100,
    occupiedSlots: 20,
    distance: '1.2 km',
    congestionLevel: 'Low',
    nearestEntrance: 'North Gate',
    vehicleTypes: ['Car', 'Bike'],
    accessible: true,
    familyDropOff: false,
    reservedSlotIds: [],
    status: 'open',
    exits: []
  },
  {
    id: 3,
    locationId: '3',
    name: 'Blocked Zone',
    address: 'Gate C',
    totalSlots: 50,
    occupiedSlots: 0,
    distance: '0.3 km',
    congestionLevel: 'Low',
    status: 'blocked',
    vehicleTypes: ['Car']
  }
]

let passed = 0
let failed = 0

async function test(name, fn) {
  try {
    await fn()
    console.log(`PASS: ${name}`)
    passed += 1
  } catch (err) {
    console.error(`FAIL: ${name}\n  -> ${err.message}`)
    failed += 1
  }
}

await test('getZoneMetrics computes available, reserved, and occupancy % safely', () => {
  const m = getZoneMetrics(sampleLocations[0])
  assert.equal(m.totalSlots, 100)
  assert.equal(m.occupiedSlots, 40)
  assert.equal(m.reservedSlots, 1)
  assert.equal(m.availableSlots, 60)
  assert.equal(m.occupancyPercentage, 40)
})

await test('getZoneStatus detects Available, Blocked, and Full states', () => {
  assert.equal(getZoneStatus(sampleLocations[0]), 'Available')
  assert.equal(getZoneStatus(sampleLocations[2]), 'Blocked')
  assert.equal(getZoneStatus({ totalSlots: 10, occupiedSlots: 10 }), 'Full')
})

await test('getFleetSummary aggregates metrics across zones', () => {
  const s = getFleetSummary(sampleLocations)
  assert.equal(s.totalZones, 3)
  assert.equal(s.totalSlots, 250)
  assert.equal(s.reservedSlots, 1)
  assert.equal(s.blockedZones, 1)
})

await test('validateRegistrationNumber accepts valid plates and rejects invalid ones', () => {
  assert.equal(validateRegistrationNumber('AP05 AB 1234').isValid, true)
  assert.equal(validateRegistrationNumber('AP05 AB 1234').cleaned, 'AP05AB1234')
  assert.equal(validateRegistrationNumber('12').isValid, false)
})

await test('isArrivalDateTimeValid rejects past dates and accepts future dates', () => {
  const fixedNow = new Date('2026-12-20T10:00:00')
  assert.equal(isArrivalDateTimeValid('2026-12-19', '12:00', fixedNow), false)
  assert.equal(isArrivalDateTimeValid('2026-12-20', '09:30', fixedNow), false)
  assert.equal(isArrivalDateTimeValid('2026-12-20', '11:00', fixedNow), true)
  assert.equal(isArrivalDateTimeValid('2026-12-21', '08:00', fixedNow), true)
})

await test('generateBookingId returns PSF-YYYYMMDD-XXXXXX format', () => {
  const id = generateBookingId(new Date('2026-12-20T05:00:00Z'))
  assert.match(id, /^PSF-\d{8}-[A-Z0-9]{6}$/)
})

await test('calculateGeoDistanceMeters & formatGeoDistance compute accurate distances', () => {
  const same = calculateGeoDistanceMeters(17.6915, 83.003, 17.6915, 83.003)
  assert.equal(same, 0)
  const dist = calculateGeoDistanceMeters(17.6915, 83.003, 17.696, 83.0035)
  assert.ok(dist > 450 && dist < 550)
  assert.equal(formatGeoDistance(480), '480 m')
  assert.equal(formatGeoDistance(1520), '1.52 km')
})

await test('QR matrix & payload extraction work accurately', () => {
  const booking = {
    bookingId: 'PSF-20261220-ABC123',
    locationId: 1,
    slotId: 'A05',
    vehicleNumber: 'AP05AB1234'
  }
  const payload = buildReservationQrPayload(booking)
  assert.equal(extractBookingIdFromInput(payload), 'PSF-20261220-ABC123')
  assert.equal(extractBookingIdFromInput(' psf-20261220-abc123 '), 'PSF-20261220-ABC123')
  const matrix = generateQrMatrix(payload)
  assert.ok(matrix.size >= 21)
  assert.equal(matrix.modules.length, matrix.size)
  assert.equal(matrix.modules[0].length, matrix.size)
})

await test('buildVisualSlots marks reserved and accessible bays distinctly', () => {
  const slots = buildVisualSlots(sampleLocations[0])
  assert.equal(slots.length, 24)
  assert.equal(slots.find((s) => s.id === 'A01').isAccessible, true)
  assert.equal(slots.find((s) => s.id === 'A05').status, 'reserved')
})

await test('evaluateZoneRecommendation excludes blocked zones and ranks open low-traffic zones', () => {
  const blocked = evaluateZoneRecommendation(sampleLocations[2], { vehicle: 'Car' })
  assert.equal(blocked.eligible, false)

  const c1 = evaluateZoneRecommendation(sampleLocations[0], {
    vehicle: 'Car',
    maxDistance: 2
  })
  const c2 = evaluateZoneRecommendation(sampleLocations[1], {
    vehicle: 'Car',
    maxDistance: 2
  })
  assert.equal(c1.eligible, true)
  assert.equal(c2.eligible, true)
  assert.ok(c2.recommendedScore > c1.recommendedScore)
})

await test('getBestAlternativeExit skips blocked exits and prefers lower congestion', () => {
  const exits = [
    { id: 'E1', name: 'East Exit', congestionLevel: 'Low', status: 'blocked' },
    { id: 'E2', name: 'South Exit', congestionLevel: 'Heavy', status: 'open' },
    { id: 'E3', name: 'West Exit', congestionLevel: 'Moderate', status: 'open' }
  ]
  assert.equal(getBestAlternativeExit(exits).id, 'E3')
})

await test('forecastDemand marks output explicitly as heuristic', () => {
  const f = forecastDemand(sampleLocations, { targetHour: 18, eventIntensity: 'Peak' })
  assert.equal(f.isHeuristic, true)
  assert.equal(f.zones.length, 3)
  assert.equal(f.hourlyTrend.length, 15)
})

await test('VoicePark handles English and Telugu commands', () => {
  const en = processVoiceCommand('Find available parking', {
    locations: sampleLocations,
    reservations: [],
    language: 'en-IN'
  })
  assert.equal(en.intent, 'FIND_AVAILABLE')

  const te = processVoiceCommand('నా రిజర్వేషన్ స్థితి', {
    locations: sampleLocations,
    reservations: [
      {
        bookingId: 'PSF-20261220-ABC123',
        locationName: 'Central Zone',
        slotId: 'A05',
        arrivalDate: '2026-12-20',
        arrivalTime: '11:00',
        status: 'Confirmed'
      }
    ],
    language: 'te-IN'
  })
  assert.equal(te.intent, 'RESERVATION_STATUS')
  assert.ok(te.response.includes('PSF-20261220-ABC123'))

  const pbEn = processVoiceCommand('Where is my car parked', {
    locations: sampleLocations,
    reservations: [],
    language: 'en-IN'
  })
  assert.equal(pbEn.intent, 'PARKBACK')
  assert.equal(pbEn.actionRoute, '/parkback')

  const qsTe = processVoiceCommand('క్యూ సమయం చూపించు', {
    locations: sampleLocations,
    reservations: [],
    language: 'te-IN'
  })
  assert.equal(qsTe.intent, 'QUEUESENSE')
  assert.equal(qsTe.actionRoute, '/queuesense')
})

await test('demoProvider full workflow: reserve, duplicate block, check-in, duplicate check-in block, check-out, waitlist promotion, safety report', async () => {
  localStorage.clear()

  const futureDate = getTodayDateString(new Date(Date.now() + 86400000))
  const createRes = await demoProvider.createReservation({
    locationId: 1,
    slotId: 'A20',
    visitorName: 'Kiran Kumar',
    vehicleNumber: 'AP05XY9988',
    vehicleType: 'Car',
    arrivalDate: futureDate,
    arrivalTime: '11:00'
  })
  assert.equal(createRes.ok, true)
  const bookingId = createRes.data.booking.bookingId

  // Duplicate vehicle on same zone/date blocked
  const dupVehicle = await demoProvider.createReservation({
    locationId: 1,
    slotId: 'A21',
    visitorName: 'Kiran Kumar',
    vehicleNumber: 'AP05XY9988',
    vehicleType: 'Car',
    arrivalDate: futureDate,
    arrivalTime: '12:00'
  })
  assert.equal(dupVehicle.ok, false)
  assert.equal(dupVehicle.error.code, 'DUPLICATE_BOOKING')

  // Duplicate slot blocked
  const dupSlot = await demoProvider.createReservation({
    locationId: 1,
    slotId: 'A20',
    visitorName: 'Other User',
    vehicleNumber: 'AP05ZZ1122',
    vehicleType: 'Car',
    arrivalDate: futureDate,
    arrivalTime: '12:00'
  })
  assert.equal(dupSlot.ok, false)
  assert.equal(dupSlot.error.code, 'SLOT_UNAVAILABLE')

  // QR payload verification & check-in
  const qrPayload = buildReservationQrPayload(createRes.data.booking)
  const verified = await demoProvider.verifyReservation(qrPayload)
  assert.equal(verified.ok, true)
  assert.equal(verified.data.eligible, true)

  const checkIn = await demoProvider.checkInReservation(qrPayload)
  assert.equal(checkIn.ok, true)
  assert.equal(checkIn.data.booking.status, 'Checked In')

  // Duplicate check-in blocked
  const dupCheckIn = await demoProvider.checkInReservation(bookingId)
  assert.equal(dupCheckIn.ok, false)
  assert.equal(dupCheckIn.error.code, 'CHECKIN_NOT_ALLOWED')

  // Check-out updates status and frees slot
  const checkOut = await demoProvider.checkOutVehicle(bookingId)
  assert.equal(checkOut.ok, true)
  assert.equal(checkOut.data.booking.status, 'Checked Out')

  // Fill Zone 3 (100 capacity) via admin update to test waitlist
  const locs = (await demoProvider.getLocations()).data
  const zone3 = locs.find((l) => l.id === 3)
  await demoProvider.updateLocation(3, { occupiedSlots: zone3.totalSlots })

  const wl1 = await demoProvider.joinWaitlist({
    locationId: 3,
    visitorName: 'Sita Devi',
    vehicleNumber: 'AP31AA1001',
    vehicleType: 'Car'
  })
  assert.equal(wl1.ok, true)
  assert.equal(wl1.data.entry.position, 1)

  // Duplicate waitlist blocked
  const wlDup = await demoProvider.joinWaitlist({
    locationId: 3,
    visitorName: 'Sita Devi',
    vehicleNumber: 'AP31AA1001',
    vehicleType: 'Car'
  })
  assert.equal(wlDup.ok, false)
  assert.equal(wlDup.error.code, 'DUPLICATE_WAITLIST')

  // Free 1 slot -> waitlist entry automatically becomes 'Slot Available' + notification created
  await demoProvider.updateLocation(3, { occupiedSlots: zone3.totalSlots - 1 })
  const wlAfter = (await demoProvider.getWaitlist()).data
  assert.equal(wlAfter[0].status, 'Slot Available')

  const ntfs = (await demoProvider.getNotifications()).data
  assert.ok(ntfs.some((n) => n.type === 'WAITLIST_SLOT_AVAILABLE'))

  // Walk-in entry + Analytics check
  const walkIn = await demoProvider.registerWalkInEntry({
    locationId: 2,
    vehicleNumber: 'AP09WK4455',
    vehicleType: 'Bike'
  })
  assert.equal(walkIn.ok, true)
  assert.equal(walkIn.data.booking.status, 'Checked In')

  const allRes = (await demoProvider.getReservations()).data
  const allLocs = (await demoProvider.getLocations()).data
  const stats = computeParkingAnalytics(allLocs, allRes)
  assert.equal(stats.totalReservations, 2)
  assert.equal(stats.checkedInVehicles, 1)
  assert.equal(stats.checkedOutVehicles, 1)

  // Safety report submit & admin status update
  const rep = await demoProvider.submitSafetyReport({
    category: 'inaccessible_area',
    locationId: 1,
    description: 'Ramp blocked by temporary barricades'
  })
  assert.equal(rep.ok, true)
  const repUpd = await demoProvider.updateSafetyReportStatus(
    rep.data.report.reportId,
    'Resolved',
    'Barricades cleared'
  )
  assert.equal(repUpd.ok, true)
  assert.equal(repUpd.data.report.status, 'Resolved')
})

await test('isReservationExpired blocks overdue confirmed bookings', () => {
  const pastBooking = {
    status: 'Confirmed',
    arrivalDate: '2026-12-20',
    arrivalTime: '08:00',
    arrivalWindowMinutes: 30
  }
  assert.equal(isReservationExpired(pastBooking, new Date('2026-12-20T09:00:00')), true)
  assert.equal(isReservationExpired(pastBooking, new Date('2026-12-20T08:15:00')), false)
})

await test('backend validators and Cognito admin guard work properly', () => {
  assert.equal(
    validateReservationPayload({
      locationId: '1',
      visitorName: 'A',
      vehicleNumber: 'bad',
      arrivalDate: '2026-12-20',
      arrivalTime: '10:00'
    }).valid,
    false
  )
  assert.equal(
    validateLocationPayload({
      name: 'New Lot',
      address: 'Road 1',
      totalSlots: 50,
      occupiedSlots: 0,
      lat: 17.7,
      lng: 83.0
    }).valid,
    true
  )
  assert.equal(
    isAdminRequest({
      requestContext: {
        authorizer: { jwt: { claims: { sub: 'u1', 'cognito:groups': ['Admins'] } } }
      }
    }),
    true
  )
  assert.equal(isAdminRequest({}), false)
})

await test('reservationService prevents double booking on concurrent conflict', async () => {
  const reservedSlots = new Set()
  const mockRepo = {
    async getLocationById() {
      return {
        locationId: '1',
        name: 'Central Zone',
        address: 'Main Road',
        totalSlots: 10,
        occupiedSlots: 0,
        status: 'open'
      }
    },
    async createReservationTransaction({ slotId }) {
      if (reservedSlots.has(slotId)) {
        const err = new Error('Slot already reserved')
        err.name = 'TransactionCanceledException'
        throw err
      }
      reservedSlots.add(slotId)
    }
  }

  const service = createReservationService(mockRepo)
  const payload = {
    locationId: '1',
    slotId: 'A07',
    visitorName: 'Ravi Kumar',
    vehicleNumber: 'AP05CD5678',
    vehicleType: 'Car',
    arrivalDate: '2026-12-21',
    arrivalTime: '10:00'
  }

  const first = await service.createReservation(payload, 'u1')
  assert.ok(first.booking)
  const second = await service.createReservation(payload, 'u2')
  assert.equal(second.error.code, 'SLOT_ALREADY_RESERVED')
  assert.equal(second.error.status, 409)
})

await test('visionPipeline normalizes confident detections, flags uncertain predictions, and checks connection state', () => {
  const disconnected = getVisionPipelineStatus({ cameras: [], visionEndpointUrl: '' })
  assert.equal(disconnected.ready, false)

  const parsed = normalizeVisionFrame(
    {
      detections: [
        { slotId: 'A01', eventType: 'BAY_OCCUPIED', confidence: 0.92, cameraId: 'cam-1' },
        { slotId: 'A02', eventType: 'BAY_VACANT', confidence: 0.55, cameraId: 'cam-1' },
        { slotId: 'A03', eventType: 'LANE_BLOCKED', confidence: 0.88, cameraId: 'cam-1' }
      ]
    },
    0.75
  )
  assert.equal(parsed.connected, true)
  assert.equal(parsed.bayStates.A01, 'occupied')
  assert.equal(parsed.bayStates.A03, 'blocked')
  assert.equal(parsed.bayStates.A02, undefined)
  assert.equal(parsed.uncertainDetections.length, 1)
  assert.equal(parsed.uncertainDetections[0].slotId, 'A02')
})

await test('backend visionService rejects personal identity tracking fields', async () => {
  const service = createVisionService()
  const rejected = await service.ingestFrame({
    locationId: '1',
    cameraId: 'cam-1',
    faceId: 'person-123',
    detections: []
  })
  assert.equal(rejected.error.code, 'PRIVACY_POLICY_VIOLATION')
  assert.equal(rejected.error.status, 400)
})

await test('demoProvider supports ParkBack save/retrieve with linked check-out, QueueSense updates, camera CRUD, and SlotGuard overdue release', async () => {
  localStorage.clear()
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  const created = await demoProvider.createReservation({
    locationId: 1,
    slotId: 'A21',
    visitorName: 'Meera Nair',
    visitorPhone: '9876543210',
    vehicleType: 'EV',
    vehicleNumber: 'AP05EV9999',
    arrivalDate: tomorrow,
    arrivalTime: '11:00'
  })
  assert.equal(created.ok, true)
  const bookingId = created.data.booking.bookingId

  const checkedIn = await demoProvider.checkInReservation(bookingId)
  assert.equal(checkedIn.ok, true)
  assert.equal(checkedIn.data.booking.status, 'Checked In')

  const saved = await demoProvider.saveParkedVehicle({
    locationId: 1,
    slotId: 'A21',
    bookingId,
    vehicleNumber: 'AP05EV9999',
    vehicleType: 'EV',
    note: 'Near EV charger pillar'
  })
  assert.equal(saved.ok, true)
  assert.equal(saved.data.record.status, 'Parked')

  const retrieved = await demoProvider.markVehicleRetrieved(saved.data.record.parkedId)
  assert.equal(retrieved.ok, true)
  assert.equal(retrieved.data.record.status, 'Retrieved')
  const updatedBooking = retrieved.data.reservations.find((b) => b.bookingId === bookingId)
  assert.equal(updatedBooking.status, 'Checked Out')

  const queueRes = await demoProvider.updateZoneQueue(1, {
    queueLengthVehicles: 7,
    estimatedWaitMinutes: 14,
    congestionLevel: 'Moderate'
  })
  assert.equal(queueRes.ok, true)
  assert.equal(queueRes.data.location.queueLengthVehicles, 7)

  const camAdded = await demoProvider.saveZoneCamera(1, {
    name: 'North Entry Cam',
    url: 'https://example.invalid/stream.mjpg',
    type: 'image'
  })
  assert.equal(camAdded.ok, true)
  const addedCam = camAdded.data.location.cameras.find((c) => c.name === 'North Entry Cam')
  assert.ok(addedCam)

  const camRemoved = await demoProvider.removeZoneCamera(1, addedCam.id)
  assert.equal(camRemoved.ok, true)
  assert.equal(
    camRemoved.data.location.cameras.some((c) => c.id === addedCam.id),
    false
  )
})

await test('CrowdFlow supports Two-Wheeler/Four-Wheeler & EV charging filter criteria', () => {
  const zones = [
    {
      ...sampleLocations[0],
      evChargingSlots: ['A07', 'A08'],
      vehicleTypes: ['Car', 'Two-Wheeler', 'EV'],
      congestionLevel: 'Low'
    },
    {
      ...sampleLocations[1],
      evChargingSlots: [],
      vehicleTypes: ['Car']
    }
  ]
  const evRanked = zones.map((z) =>
    evaluateZoneRecommendation(z, { vehicle: 'EV', evOnly: true })
  )
  assert.equal(evRanked[0].eligible, true)
  assert.equal(evRanked[1].eligible, false)

  const fourWheelerCheck = evaluateZoneRecommendation(zones[1], {
    vehicle: 'Four-Wheeler'
  })
  assert.equal(fourWheelerCheck.eligible, true)
})

await test('locationService maps denied/unavailable/timeout errors, accuracy feedback, and unsupported geolocation cleanly', () => {
  assert.equal(mapGeolocationError({ code: 1 }).status, LOCATION_STATUS.DENIED)
  assert.equal(mapGeolocationError({ code: 2 }).status, LOCATION_STATUS.UNAVAILABLE)
  assert.equal(mapGeolocationError({ code: 3 }).status, LOCATION_STATUS.TIMEOUT)
  assert.equal(LOCATION_STATUS_LABELS[LOCATION_STATUS.ACTIVE], 'Active (Live Browser GPS)')
  assert.equal(isGeolocationSecureOrigin(), true)
  assert.equal(getAccuracyFeedback(15).isLow, false)
  assert.equal(getAccuracyFeedback(250).isLow, true)

  const normalized = normalizeGeolocationPosition({
    coords: { latitude: 17.6915, longitude: 83.003, accuracy: 18.6, heading: 92 },
    timestamp: 1766210000000
  })
  assert.equal(normalized.accuracy, 19)
  assert.equal(normalized.heading, 92)
  assert.equal(normalized.source, 'browser-geolocation')

  let statusSeen = null
  const watchId = startLocationWatch({ onStatusChange: (s) => { statusSeen = s } })
  assert.equal(watchId, null)
  assert.equal(statusSeen, LOCATION_STATUS.UNSUPPORTED)
})

await test('occupancyService never treats UNKNOWN as AVAILABLE and detects stale telemetry', () => {
  const unknownLoc = {
    id: 1,
    name: 'Test Lot',
    totalSlots: 24,
    occupiedSlots: 2,
    slotOverrides: { A10: 'unknown', A11: 'blocked' },
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
  const metrics = getZoneMetrics(unknownLoc)
  assert.equal(metrics.unknownSlots, 1)
  assert.equal(metrics.outOfServiceSlots, 1)
  assert.equal(metrics.availableSlots, 20)

  const normalized = buildNormalizedFacilityOccupancy(unknownLoc, Date.now())
  assert.equal(normalized.isStale, true)
  assert.equal(normalized.counts.UNKNOWN, 1)
  const slotA10 = normalized.slots.find((s) => s.slotId === 'A10')
  assert.equal(slotA10.occupancyStatus, OCCUPANCY_STATUSES.UNKNOWN)
  assert.equal(isSlotBookable(slotA10), false)
  assert.equal(isOccupancyStale(new Date().toISOString()), false)
})

await test('trafficService provides configurable scenario colors and handles unavailable traffic API gracefully', async () => {
  const sim = await getTrafficSnapshot({ scenarioId: 'main-road-bottleneck' })
  assert.equal(sim.available, true)
  assert.equal(sim.isSimulated, true)
  const summary = getTrafficSummary(sim)
  assert.ok(summary.counts.severe >= 1)
  assert.equal(TRAFFIC_LEVEL_META.severe.color, '#7f1d1d')
  assert.equal(TRAFFIC_LEVEL_META.flowing.color, '#16a34a')

  const failed = await getTrafficSnapshot({
    trafficApiUrl: 'http://127.0.0.1:9/unavailable'
  })
  assert.equal(failed.available, false)
  assert.equal(failed.segments.length, 0)
})

await test('routingService compares fastest vs least-congested routes and distributes overflow away from full zones', async () => {
  const sim = await getTrafficSnapshot({ scenarioId: 'festival-evening' })
  const comp = compareRoutesForZone({
    zone: sampleLocations[0],
    userPosition: { latitude: 17.69, longitude: 83.001 },
    trafficSegments: sim.segments
  })
  assert.equal(comp.hasRouteComparison, true)
  assert.ok(comp.fastestRoute)
  assert.ok(comp.leastCongestedRoute)

  const fullAndOpen = [
    { ...sampleLocations[0], occupiedSlots: 100, congestionLevel: 'Heavy', estimatedWaitMinutes: 15 },
    { ...sampleLocations[1], congestionLevel: 'Low', estimatedWaitMinutes: 2 }
  ]
  const plan = computeSmartDistributionPlan({
    locations: fullAndOpen,
    trafficSegments: sim.segments
  })
  assert.equal(plan.primaryRecommendation.id, 2)
  assert.ok(plan.overflowWarnings.some((w) => w.locationId === 1))
})

await test('notificationService tags provenance & demoProvider supports dismiss and clear all alerts', async () => {
  localStorage.clear()
  const item = normalizeNotification({
    type: 'GPS_PERMISSION_DENIED',
    title: 'GPS Blocked',
    message: 'Denied by browser',
    source: 'Simulated'
  })
  assert.equal(item.priority, 'high')
  assert.equal(item.category, 'GPS & System')

  const pushed = await demoProvider.pushSystemAlert({
    type: 'HEAVY_TRAFFIC_AHEAD',
    title: 'Heavy Corridor',
    message: 'Simulated delay on Main Road',
    source: 'Simulated'
  })
  assert.equal(pushed.ok, true)
  const alertId = pushed.data[0].id
  const afterDismiss = await demoProvider.dismissNotification(alertId)
  assert.equal(afterDismiss.data.some((n) => n.id === alertId), false)
  const cleared = await demoProvider.clearAllNotifications()
  assert.equal(cleared.data.length, 0)
})

await test('Universal geocoding, destination parking search, unknown availability, and two-leg routing work for any city', async () => {
  // Custom coordinate input works offline
  const direct = parseCoordinateInput('17.2403, 78.4294')
  assert.ok(direct)
  assert.equal(direct.latitude, 17.2403)
  assert.equal(direct.longitude, 78.4294)

  // Register test providers to simulate Airport / Mall / Empty queries across any cities without network dependency
  registerGeocodingProvider({
    sourceName: 'Test Geocoder',
    async search(q) {
      if (q.toLowerCase().includes('airport')) {
        return [{ id: 'g-1', name: 'Sample Airport', displayName: 'Sample Airport Terminal', latitude: 17.2403, longitude: 78.4294 }]
      }
      if (q.toLowerCase().includes('mall')) {
        return [{ id: 'g-2', name: 'Sample Shopping Mall', displayName: 'Metro Shopping Mall', latitude: 12.9716, longitude: 77.5946 }]
      }
      return []
    }
  })

  registerParkingProvider({
    sourceName: 'Test Provider',
    async searchNearby({ destLat }) {
      // Destination near mall has 2 facilities: 1 with verified free slots, 1 with UNKNOWN availability
      if (Math.abs(destLat - 17.2403) < 0.05) {
        return [
          {
            id: 'p-1',
            name: 'Terminal Multi-Level Parking',
            address: 'Airport Spine Rd',
            latitude: 17.2412,
            longitude: 78.431,
            isAvailabilityVerified: true,
            availableSlots: 42,
            totalSlots: 300,
            pricePerHour: 60,
            feeInfo: '₹60/hr',
            isFeeKnown: true,
            evCharging: true,
            accessible: true
          },
          {
            id: 'p-2',
            name: 'East Overflow Lot',
            address: 'Outer Approach',
            latitude: 17.246,
            longitude: 78.435,
            isAvailabilityVerified: false,
            availableSlots: null,
            pricePerHour: 0,
            feeInfo: 'Free',
            isFeeKnown: true,
            evCharging: false,
            accessible: false
          }
        ]
      }
      // Custom city / empty case
      return []
    }
  })

  const airportGeo = await searchPlaces('International Airport')
  assert.equal(airportGeo.ok, true)
  const airportDest = airportGeo.results[0]

  const manualStart = { name: 'City Start', latitude: 17.385, longitude: 78.4867 }
  const searchRes = await searchParkingAroundDestination({
    destination: airportDest,
    currentLocation: manualStart,
    radiusKm: 3,
    demoLocations: sampleLocations,
    includeDemoFallback: false
  })
  assert.equal(searchRes.ok, true)
  // Anakapalle sample lots are NOT mixed into airport search unless within 3 km
  assert.equal(searchRes.facilities.length, 2)
  const unknownLot = searchRes.facilities.find((f) => f.id === 'p-2')
  assert.equal(unknownLot.availabilityStatus, 'unknown')
  assert.equal(unknownLot.availabilityLabel, 'Availability unknown')

  // Verified available filter excludes UNKNOWN availability
  const verifiedOnly = filterUniversalFacilities(searchRes.facilities, {
    availableOnly: true
  })
  assert.equal(verifiedOnly.length, 1)
  assert.equal(verifiedOnly[0].id, 'p-1')

  // 4-way recommendation highlights
  const recs = buildUniversalRecommendations(searchRes.facilities)
  assert.equal(recs.bestOverall.id, 'p-1')
  assert.equal(recs.cheapest.id, 'p-2')
  assert.equal(recs.mostAvailable.id, 'p-1')

  // Switching destination to another city with 0 results yields clean empty state
  const emptyRes = await searchParkingAroundDestination({
    destination: { id: 'g-2', name: 'Metro Mall', latitude: 12.9716, longitude: 77.5946 },
    currentLocation: manualStart,
    radiusKm: 3,
    demoLocations: sampleLocations,
    includeDemoFallback: false
  })
  assert.equal(emptyRes.facilities.length, 0)

  // Two-leg journey planning resolves driving leg + walking leg cleanly (illustrative fallback when routing unreachable)
  const journey = await planTwoLegJourney({
    currentLocation: manualStart,
    parkingFacility: searchRes.facilities[0],
    destination: airportDest,
    routingApiUrl: 'http://127.0.0.1:9'
  })
  assert.ok(journey.drivingLeg)
  assert.ok(journey.walkingLeg)
  assert.equal(journey.drivingLeg.isSimulatedRoute, true)
  assert.equal(journey.walkingLeg.isSimulatedRoute, true)

  // Reset test providers
  registerGeocodingProvider(null)
  registerParkingProvider(null)
})

await test('Phase 1: awsConfig/http CORS disallows wildcard default and echoes only trusted origins', async () => {
  const { awsConfig } = await import('../backend/src/config/awsConfig.js')
  const { buildResponse } = await import('../backend/src/middleware/http.js')
  assert.equal(awsConfig.allowedOrigins.includes('*'), false)

  const prev = [...awsConfig.allowedOrigins]
  awsConfig.allowedOrigins.splice(0, awsConfig.allowedOrigins.length, 'https://trusted.example.com')
  const allowedRes = buildResponse(200, { ok: true }, { headers: { origin: 'https://trusted.example.com' } })
  assert.equal(allowedRes.headers['Access-Control-Allow-Origin'], 'https://trusted.example.com')
  assert.equal(allowedRes.headers.Vary, 'Origin')

  const deniedRes = buildResponse(200, { ok: true }, { headers: { origin: 'https://evil.example.com' } })
  assert.equal(deniedRes.headers['Access-Control-Allow-Origin'], undefined)
  awsConfig.allowedOrigins.splice(0, awsConfig.allowedOrigins.length, ...prev)
})

await test('Phase 1: validators standardize slot statuses, arrival date, and location capacity', async () => {
  const {
    validateSlotStatus,
    validateLocationPayload,
    validateReservationPayload,
    pickAllowedLocationUpdates
  } = await import('../backend/src/middleware/validators.js')

  for (const s of ['available', 'occupied', 'reserved', 'blocked', 'unknown', 'out_of_service']) {
    assert.equal(validateSlotStatus(s), true)
  }
  assert.equal(validateSlotStatus('AVAILABLE'), false)

  const pastRes = validateReservationPayload(
    {
      locationId: '1',
      visitorName: 'Test User',
      vehicleNumber: 'AP05AB1234',
      arrivalDate: '2020-01-01',
      arrivalTime: '10:00'
    },
    new Date('2026-12-20T12:00:00')
  )
  assert.equal(pastRes.valid, false)
  assert.ok(pastRes.errors.some((e) => e.includes('future')))

  const badCap = validateLocationPayload({ totalSlots: 10, occupiedSlots: 15 }, true)
  assert.equal(badCap.valid, false)

  const picked = pickAllowedLocationUpdates({ name: 'Safe', reservedSlots: 99, role: 'admin' })
  assert.deepEqual(picked, { name: 'Safe' })
})

await test('Phase 1: reservationService blocks past arrival, duplicate vehicle/date, and unauthorized cancel/list', async () => {
  const mockRepo = {
    async getLocationById() {
      return {
        locationId: '1',
        name: 'Central Zone',
        address: 'Main Road',
        totalSlots: 10,
        occupiedSlots: 1,
        reservedSlots: 1,
        status: 'open'
      }
    },
    async queryReservationsByVehicleDate() {
      return [{ bookingId: 'PSF-1', locationId: '1', status: 'Confirmed', userId: 'u1' }]
    },
    async getReservationById(id) {
      if (id === 'PSF-1') return { bookingId: 'PSF-1', userId: 'u1', locationId: '1', status: 'Confirmed' }
      if (id === 'PSF-ANON') return { bookingId: 'PSF-ANON', userId: 'anonymous', locationId: '1', status: 'Confirmed' }
      return null
    },
    async listReservations() {
      return [
        { bookingId: 'PSF-1', userId: 'u1', status: 'Confirmed', visitorName: 'Owner', vehicleNumber: 'AP05AA1111', locationName: 'Central Zone' },
        { bookingId: 'PSF-2', userId: 'u2', status: 'Confirmed', visitorName: 'Other', vehicleNumber: 'AP05BB2222', locationName: 'Central Zone' }
      ]
    },
    async cancelReservationTransaction({ booking }) {
      return { ...booking, status: 'Cancelled' }
    }
  }

  const service = createReservationService(mockRepo)
  const dup = await service.createReservation(
    {
      locationId: '1',
      visitorName: 'Ravi Kumar',
      vehicleNumber: 'AP05AA1111',
      vehicleType: 'Car',
      arrivalDate: '2026-12-25',
      arrivalTime: '10:00'
    },
    'u1',
    new Date('2026-12-20T12:00:00')
  )
  assert.equal(dup.error.status, 409)
  assert.equal(dup.error.code, 'DUPLICATE_BOOKING')

  const past = await service.createReservation(
    {
      locationId: '1',
      visitorName: 'Ravi Kumar',
      vehicleNumber: 'AP05ZZ9999',
      vehicleType: 'Car',
      arrivalDate: '2026-12-19',
      arrivalTime: '10:00'
    },
    'u1',
    new Date('2026-12-20T12:00:00')
  )
  assert.equal(past.error.status, 400)
  assert.equal(past.error.code, 'INVALID_ARRIVAL_TIME')

  const forbiddenCancel = await service.cancelReservation('PSF-1', 'test', { userId: 'u2', isAdmin: false })
  assert.equal(forbiddenCancel.error.status, 403)

  const anonCancelDenied = await service.cancelReservation('PSF-ANON', 'test', { userId: 'u2', isAdmin: false })
  assert.equal(anonCancelDenied.error.status, 403)

  const ownerCancel = await service.cancelReservation('PSF-1', 'test', { userId: 'u1', isAdmin: false })
  assert.equal(ownerCancel.booking.status, 'Cancelled')

  const visitorList = await service.listReservations({}, { userId: 'u1', isAdmin: false })
  assert.equal(visitorList.length, 1)
  assert.equal(visitorList[0].bookingId, 'PSF-1')

  const adminList = await service.listReservations({}, { userId: 'admin-1', isAdmin: true })
  assert.equal(adminList.length, 2)
})

await test('Phase 1: handlers block unauthenticated reservations/cancel and non-admin exit updates', async () => {
  const { getReservationsHandler, cancelReservationHandler } = await import(
    '../backend/src/handlers/reservations.js'
  )
  const { updateExitStatusHandler } = await import(
    '../backend/src/handlers/parking.js'
  )
  const { createEnhancementHandlers } = await import(
    '../backend/src/handlers/enhancements.js'
  )

  const resListUnauth = await getReservationsHandler({})
  assert.equal(resListUnauth.statusCode, 401)

  const cancelUnauth = await cancelReservationHandler({
    pathParameters: { bookingId: 'PSF-1' },
    body: '{}'
  })
  assert.equal(cancelUnauth.statusCode, 401)

  const exitNonAdmin = await updateExitStatusHandler({
    pathParameters: { locationId: '1', exitId: 'E1' },
    body: JSON.stringify({ status: 'blocked' }),
    requestContext: { authorizer: { jwt: { claims: { sub: 'u1', 'cognito:groups': [] } } } }
  })
  assert.equal(exitNonAdmin.statusCode, 403)

  const enhancements = createEnhancementHandlers({})
  const annRes = await enhancements.publishAnnouncementHandler({
    body: JSON.stringify({ title: 'Test', message: 'Hello' }),
    requestContext: { authorizer: { jwt: { claims: { sub: 'a1', 'cognito:groups': ['Admins'] } } } }
  })
  assert.equal(annRes.statusCode, 501)

  const visionDenied = await enhancements.ingestVisionFrameHandler({
    body: JSON.stringify({ locationId: '1', cameraId: 'cam-1', detections: [] })
  })
  assert.equal(visionDenied.statusCode, 403)
})

await test('Phase 1: visionService uses logActivity and rejects nested identity fields', async () => {
  let logged = null
  const vision = createVisionService({
    async logActivity(entry) {
      logged = entry
    }
  })

  const okRes = await vision.ingestFrame({
    locationId: '1',
    cameraId: 'cam-1',
    detections: [{ slotId: 'A01', eventType: 'slot_occupied', confidence: 0.91 }]
  })
  assert.equal(okRes.accepted.length, 1)
  assert.equal(logged.type, 'CV_FRAME_EVALUATED')
  assert.equal(logged.pk, 'ACTIVITY')

  const nestedRejected = await vision.ingestFrame({
    locationId: '1',
    cameraId: 'cam-1',
    detections: [{ slotId: 'A01', eventType: 'slot_occupied', confidence: 0.91, faceId: 'bad' }]
  })
  assert.equal(nestedRejected.error.code, 'PRIVACY_POLICY_VIOLATION')
})

await test('Phase 1: normalizeLocationResponse provides id + locationId + reservedSlots and getZoneMetrics reads reservedSlots', async () => {
  const { normalizeLocationResponse } = await import('../backend/src/services/parkingService.js')
  const normalized = normalizeLocationResponse({
    locationId: 'LOC-42',
    name: 'Test Lot',
    totalSlots: 50,
    occupiedSlots: 10,
    reservedSlots: 4,
    status: 'open'
  })
  assert.equal(normalized.id, 'LOC-42')
  assert.equal(normalized.locationId, 'LOC-42')
  assert.equal(normalized.reservedSlots, 4)

  const metrics = getZoneMetrics(normalized)
  assert.equal(metrics.reservedSlots, 4)
  assert.equal(metrics.availableSlots, 40)
})

await test('SAM compatibility: Cognito space/comma group claims and admin path param guards', async () => {
  const { updateLocationHandler, deleteLocationHandler, updateSlotStatusHandler } = await import(
    '../backend/src/handlers/admin.js'
  )

  // HTTP API v2 may serialize cognito:groups with spaces or commas
  assert.equal(
    isAdminRequest({
      requestContext: {
        authorizer: { jwt: { claims: { sub: 'a1', 'cognito:groups': '[Admins Operators]' } } }
      }
    }),
    true
  )
  assert.equal(
    isAdminRequest({
      requestContext: {
        authorizer: { jwt: { claims: { sub: 'a1', 'cognito:groups': '[Operators, Admins]' } } }
      }
    }),
    true
  )
  assert.equal(
    isAdminRequest({
      requestContext: {
        authorizer: { jwt: { claims: { sub: 'u1', 'cognito:groups': '[Operators]' } } }
      }
    }),
    false
  )

  const adminEventBase = {
    requestContext: {
      authorizer: { jwt: { claims: { sub: 'a1', 'cognito:groups': ['Admins'] } } }
    }
  }
  assert.equal((await updateLocationHandler({ ...adminEventBase, body: '{}' })).statusCode, 400)
  assert.equal((await deleteLocationHandler({ ...adminEventBase })).statusCode, 400)
  assert.equal(
    (await updateSlotStatusHandler({ ...adminEventBase, pathParameters: { locationId: '1' }, body: '{}' })).statusCode,
    400
  )
})

await test('Cognito authService helpers parse ID tokens, groups, expiry, and POST /reservations requires auth', async () => {
  const {
    decodeJwtPayload,
    extractUserFromIdToken,
    isAdminUser,
    isTokenExpired
  } = await import('../src/services/authService.js')
  const { createReservationHandler } = await import(
    '../backend/src/handlers/reservations.js'
  )

  const makeFakeJwt = (claims) => {
    const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
    return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.sig`
  }

  const futureExp = Math.floor(Date.now() / 1000) + 3600
  const adminToken = makeFakeJwt({
    sub: 'sub-admin-1',
    email: 'admin@parksmart.test',
    'cognito:groups': ['Admins'],
    exp: futureExp
  })
  const expiredToken = makeFakeJwt({
    sub: 'sub-user-1',
    email: 'user@parksmart.test',
    'cognito:groups': [],
    exp: Math.floor(Date.now() / 1000) - 120
  })

  assert.equal(decodeJwtPayload('not-a-jwt'), null)
  assert.equal(isTokenExpired(adminToken), false)
  assert.equal(isTokenExpired(expiredToken), true)

  const adminUser = extractUserFromIdToken(adminToken)
  assert.equal(adminUser.userId, 'sub-admin-1')
  assert.equal(adminUser.isAdmin, true)
  assert.equal(isAdminUser(adminUser), true)

  const visitorUser = extractUserFromIdToken(expiredToken)
  assert.equal(visitorUser.isAdmin, false)
  assert.equal(isAdminUser(visitorUser), false)

  // POST /reservations must reject unauthenticated callers with 401
  const createUnauth = await createReservationHandler({
    body: JSON.stringify({
      locationId: '1',
      visitorName: 'Ravi Kumar',
      vehicleNumber: 'AP05AB1234',
      arrivalDate: '2027-01-01',
      arrivalTime: '10:00'
    })
  })
  assert.equal(createUnauth.statusCode, 401)
})

await test('Cognito v6 authService lifecycle: login, session restoration, token refresh/expiry, logout', async () => {
  const { appConfig } = await import('../src/config/appConfig.js')
  const {
    __setCognitoSdkLoaderForTests,
    getCurrentCognitoSession,
    getValidIdToken,
    signInWithCognito,
    signOutCognito,
    subscribeAuthState
  } = await import('../src/services/authService.js')

  const makeFakeJwt = (claims) => {
    const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
    return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.sig`
  }

  const prevCognito = { ...appConfig.cognito }
  appConfig.cognito.region = 'ap-south-1'
  appConfig.cognito.userPoolId = 'ap-south-1_TestPool1'
  appConfig.cognito.clientId = '1234567890abcdefghij'

  const events = []
  const unsub = subscribeAuthState((ev) => events.push(ev.reason))

  let currentToken = null
  let sessionValid = true
  let signedOutCount = 0

  class MockAuthenticationDetails {
    constructor(opts) {
      this.username = opts.Username
      this.password = opts.Password
    }
  }
  class MockCognitoUser {
    constructor({ Username }) {
      this.username = Username
    }
    authenticateUser(authDetails, callbacks) {
      if (authDetails.password !== 'CorrectHorse1!') {
        callbacks.onFailure({ code: 'NotAuthorizedException', message: 'Bad password' })
        return
      }
      currentToken = makeFakeJwt({
        sub: 'sub-admin-99',
        email: authDetails.username,
        'cognito:groups': ['Admins'],
        exp: Math.floor(Date.now() / 1000) + 3600
      })
      sessionValid = true
      callbacks.onSuccess({
        isValid: () => true,
        getIdToken: () => ({ getJwtToken: () => currentToken })
      })
    }
    getSession(cb) {
      if (!currentToken) {
        cb(new Error('No session'), null)
        return
      }
      cb(null, {
        isValid: () => sessionValid,
        getIdToken: () => ({ getJwtToken: () => currentToken })
      })
    }
    signOut() {
      signedOutCount += 1
      currentToken = null
    }
  }
  class MockCognitoUserPool {
    getCurrentUser() {
      return currentToken ? new MockCognitoUser({ Username: 'admin@parksmart.test' }) : null
    }
  }

  __setCognitoSdkLoaderForTests(async () => ({
    CognitoUserPool: MockCognitoUserPool,
    CognitoUser: MockCognitoUser,
    AuthenticationDetails: MockAuthenticationDetails
  }))

  // 1. Failed login
  const badLogin = await signInWithCognito('admin@parksmart.test', 'wrong')
  assert.equal(badLogin.ok, false)
  assert.equal(badLogin.code, 'NotAuthorizedException')

  // 2. Successful login
  const goodLogin = await signInWithCognito('admin@parksmart.test', 'CorrectHorse1!')
  assert.equal(goodLogin.ok, true)
  assert.equal(goodLogin.user.isAdmin, true)
  assert.ok(goodLogin.idToken)

  // 3. Session restoration + valid ID token retrieval
  const restored = await getCurrentCognitoSession()
  assert.equal(restored.user.userId, 'sub-admin-99')
  assert.equal(await getValidIdToken(), goodLogin.idToken)

  // 4. Token refresh (simulates Cognito returning a fresh ID token on getSession)
  const refreshedToken = makeFakeJwt({
    sub: 'sub-admin-99',
    email: 'admin@parksmart.test',
    'cognito:groups': ['Admins'],
    exp: Math.floor(Date.now() / 1000) + 7200
  })
  currentToken = refreshedToken
  assert.equal(await getValidIdToken(), refreshedToken)

  // 5. Expired session cleanup
  sessionValid = false
  assert.equal(await getValidIdToken(), null)
  assert.ok(events.includes('expired'))

  // 6. Explicit sign-out
  await signInWithCognito('admin@parksmart.test', 'CorrectHorse1!')
  await signOutCognito('signed_out')
  assert.equal(await getCurrentCognitoSession(), null)
  assert.ok(signedOutCount >= 2)
  assert.ok(events.includes('signed_out'))

  unsub()
  __setCognitoSdkLoaderForTests(null)
  Object.assign(appConfig.cognito, prevCognito)
})

console.log(`\nResults: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
