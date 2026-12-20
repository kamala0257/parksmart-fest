/**
 * Default simulated parking dataset for local demo mode.
 *
 * All coordinates, boundaries, capacities, congestion levels, and landmarks
 * below are simulated demo locations around Anakapalle and are NOT verified
 * physical parking lots.
 */
export const DATA_SCHEMA_VERSION = 3

export const VEHICLE_CATEGORIES = [
  'Car',
  'Bike',
  'Scooter',
  'EV',
  'Van',
  'Other'
]

export const FESTIVAL_ENTRANCES = [
  'Main Festival Entrance',
  'North Gate',
  'South Gate',
  'Any nearby entrance'
]

export const SIMULATED_FESTIVAL_LANDMARKS = [
  {
    id: 'LM-1',
    name: 'Main Festival Grounds (Demo)',
    type: 'Festival Venue',
    lat: 17.6918,
    lng: 83.0052
  },
  {
    id: 'LM-2',
    name: 'North Gate Plaza (Demo)',
    type: 'Entrance Gate',
    lat: 17.6952,
    lng: 83.0044
  },
  {
    id: 'LM-3',
    name: 'South Gate Transit Stop (Demo)',
    type: 'Shuttle Point',
    lat: 17.6868,
    lng: 83.0005
  }
]

export const initialParkingLocations = [
  {
    id: 1,
    name: 'Central Festival Parking',
    address: 'Main Road, Anakapalle (Simulated Demo Location)',
    totalSlots: 200,
    occupiedSlots: 120,
    distance: '0.5 km',
    distanceKm: 0.5,
    lat: 17.6915,
    lng: 83.003,
    isDemoLocation: true,
    coordinateNote:
      'Simulated demo location near Anakapalle (not a verified physical lot).',
    boundary: [
      [17.6922, 83.0021],
      [17.6922, 83.0039],
      [17.6908, 83.0039],
      [17.6908, 83.0021]
    ],
    entrancePoint: {
      name: 'Main Road Entry Gate',
      lat: 17.6909,
      lng: 83.003
    },
    surroundingRoads: ['Main Festival Road', 'Central Bazaar Avenue'],
    nearbyLandmarks: ['Main Festival Grounds (350m)', 'Clock Tower Junction (450m)'],
    cameras: [],
    status: 'open',
    blockedReason: '',
    congestionLevel: 'Heavy',
    nearestEntrance: 'Main Festival Entrance',
    vehicleTypes: ['Car', 'Bike', 'Scooter', 'EV', 'Van', 'Other'],
    accessible: true,
    accessibleSlots: ['A01', 'A02', 'A03'],
    evChargingSlots: ['A07', 'A08'],
    familyDropOff: true,
    familyDropOffSlots: ['A04', 'A05'],
    specialVehicles: ['EV-ready bay (demo)', 'Oversized van bay (demo)'],
    queueLengthVehicles: 14,
    estimatedWaitMinutes: 12,
    pricePerHour: 40,
    pricingNote: '₹40/hr (Simulated Demo Rate)',
    openingHours: '06:00 AM – 11:30 PM',
    isOpeningVerified: false,
    isAvailabilityVerified: false,
    alternativeEntrances: [
      {
        id: 'ALT-1B',
        name: 'Bazaar Side Gate B',
        lat: 17.6915,
        lng: 83.0021,
        note: 'Verified demo secondary approach road'
      }
    ],
    emergencyAssemblyPoint: {
      id: 'ASM-1',
      name: 'Central North Open Grounds Assembly',
      lat: 17.6924,
      lng: 83.0031,
      distanceMeters: 85
    },
    reservedSlotIds: [],
    slotOverrides: {},
    exits: [
      {
        id: 'EX-1A',
        name: 'East Main Road Exit',
        direction: 'East toward Main Road',
        congestionLevel: 'Heavy',
        status: 'open',
        lat: 17.6916,
        lng: 83.0039,
        note: 'Simulated peak-hour queue near main stage dispersal.'
      },
      {
        id: 'EX-1B',
        name: 'Service Lane Exit',
        direction: 'West toward Bypass Link',
        congestionLevel: 'Low',
        status: 'open',
        lat: 17.6915,
        lng: 83.0021,
        note: 'Simulated alternative exit with lighter outflow.'
      }
    ],
    updatedAt: '2026-12-20T03:30:00.000Z'
  },
  {
    id: 2,
    name: 'North Gate Parking',
    address: 'Near Festival North Gate (Simulated Demo Location)',
    totalSlots: 150,
    occupiedSlots: 125,
    distance: '0.8 km',
    distanceKm: 0.8,
    lat: 17.696,
    lng: 83.0035,
    isDemoLocation: true,
    coordinateNote:
      'Simulated demo location near Anakapalle (not a verified physical lot).',
    boundary: [
      [17.6967, 83.0027],
      [17.6967, 83.0043],
      [17.6954, 83.0043],
      [17.6954, 83.0027]
    ],
    entrancePoint: {
      name: 'North Gate Entry Arch',
      lat: 17.6954,
      lng: 83.0035
    },
    surroundingRoads: ['North Ring Connector', 'Highway Service Road'],
    nearbyLandmarks: ['North Gate Plaza (200m)', 'Shuttle Bay North (300m)'],
    cameras: [],
    status: 'open',
    blockedReason: '',
    congestionLevel: 'Moderate',
    nearestEntrance: 'North Gate',
    vehicleTypes: ['Car', 'Bike', 'Scooter', 'Other'],
    accessible: false,
    accessibleSlots: [],
    evChargingSlots: [],
    familyDropOff: true,
    familyDropOffSlots: ['A04'],
    specialVehicles: [],
    queueLengthVehicles: 6,
    estimatedWaitMinutes: 5,
    pricePerHour: 30,
    pricingNote: '₹30/hr (Simulated Demo Rate)',
    openingHours: '06:00 AM – 11:30 PM',
    isOpeningVerified: false,
    isAvailabilityVerified: false,
    alternativeEntrances: [],
    emergencyAssemblyPoint: {
      id: 'ASM-2',
      name: 'North Gate Plaza Assembly Lawn',
      lat: 17.6968,
      lng: 83.0036,
      distanceMeters: 70
    },
    reservedSlotIds: [],
    slotOverrides: {},
    exits: [
      {
        id: 'EX-2A',
        name: 'North Avenue Exit',
        direction: 'North toward Highway Connector',
        congestionLevel: 'Moderate',
        status: 'open',
        lat: 17.6967,
        lng: 83.0035,
        note: 'Simulated moderate flow during evening hours.'
      },
      {
        id: 'EX-2B',
        name: 'Canal Side Exit',
        direction: 'Northeast toward Ring Road',
        congestionLevel: 'Low',
        status: 'open',
        lat: 17.6962,
        lng: 83.0043,
        note: 'Simulated lower-volume exit suitable for two-wheelers and cars.'
      }
    ],
    updatedAt: '2026-12-20T03:30:00.000Z'
  },
  {
    id: 3,
    name: 'Community Parking Zone',
    address: 'Near Community Hall (Simulated Demo Location)',
    totalSlots: 100,
    occupiedSlots: 40,
    distance: '1.2 km',
    distanceKm: 1.2,
    lat: 17.688,
    lng: 83.008,
    isDemoLocation: true,
    coordinateNote:
      'Simulated demo location near Anakapalle (not a verified physical lot).',
    boundary: [
      [17.6886, 83.0072],
      [17.6886, 83.0088],
      [17.6874, 83.0088],
      [17.6874, 83.0072]
    ],
    entrancePoint: {
      name: 'Community Hall Main Gate',
      lat: 17.6875,
      lng: 83.008
    },
    surroundingRoads: ['Station Road', 'Community Hall Lane'],
    nearbyLandmarks: ['Community Hall (100m)', 'Medical Aid Tent (250m)'],
    cameras: [],
    status: 'open',
    blockedReason: '',
    congestionLevel: 'Low',
    nearestEntrance: 'Main Festival Entrance',
    vehicleTypes: ['Car', 'Bike', 'Scooter', 'EV', 'Van', 'Other'],
    accessible: true,
    accessibleSlots: ['A01', 'A02', 'A03', 'A06'],
    evChargingSlots: ['A07', 'A08', 'A09'],
    familyDropOff: true,
    familyDropOffSlots: ['A04', 'A05'],
    specialVehicles: ['Step-free drop-off bay (demo)', 'Family shuttle stop (demo)'],
    queueLengthVehicles: 2,
    estimatedWaitMinutes: 2,
    pricePerHour: 0,
    pricingNote: 'Free Festival Shuttle Hub (Demo)',
    openingHours: '06:00 AM – 11:30 PM',
    isOpeningVerified: false,
    isAvailabilityVerified: false,
    alternativeEntrances: [
      {
        id: 'ALT-3B',
        name: 'Community Hall Rear Service Gate',
        lat: 17.6886,
        lng: 83.0087,
        note: 'Step-free alternative entry (demo)'
      }
    ],
    emergencyAssemblyPoint: {
      id: 'ASM-3',
      name: 'Medical Tent Courtyard Assembly',
      lat: 17.6887,
      lng: 83.0079,
      distanceMeters: 60
    },
    reservedSlotIds: [],
    slotOverrides: {},
    exits: [
      {
        id: 'EX-3A',
        name: 'Community Hall East Exit',
        direction: 'East toward Station Road',
        congestionLevel: 'Low',
        status: 'open',
        lat: 17.6881,
        lng: 83.0088,
        note: 'Simulated clear outflow with wide turning radius.'
      },
      {
        id: 'EX-3B',
        name: 'Market Link Exit',
        direction: 'South toward Market Junction',
        congestionLevel: 'Moderate',
        status: 'open',
        lat: 17.6874,
        lng: 83.0082,
        note: 'Simulated moderate pedestrian crossing near exit.'
      }
    ],
    updatedAt: '2026-12-20T03:30:00.000Z'
  },
  {
    id: 4,
    name: 'South Street Parking',
    address: 'South Street, Anakapalle (Simulated Demo Location)',
    totalSlots: 120,
    occupiedSlots: 115,
    distance: '1.5 km',
    distanceKm: 1.5,
    lat: 17.686,
    lng: 82.999,
    isDemoLocation: true,
    coordinateNote:
      'Simulated demo location near Anakapalle (not a verified physical lot).',
    boundary: [
      [17.6866, 82.9982],
      [17.6866, 82.9998],
      [17.6854, 82.9998],
      [17.6854, 82.9982]
    ],
    entrancePoint: {
      name: 'South Street Gate',
      lat: 17.6865,
      lng: 82.999
    },
    surroundingRoads: ['South Street', 'Feeder Market Road'],
    nearbyLandmarks: ['South Gate Transit Stop (220m)', 'South Temple Square (400m)'],
    cameras: [],
    status: 'open',
    blockedReason: '',
    congestionLevel: 'Heavy',
    nearestEntrance: 'South Gate',
    vehicleTypes: ['Bike', 'Scooter', 'Car'],
    accessible: false,
    accessibleSlots: [],
    evChargingSlots: [],
    familyDropOff: false,
    familyDropOffSlots: [],
    specialVehicles: [],
    queueLengthVehicles: 11,
    estimatedWaitMinutes: 9,
    pricePerHour: 20,
    pricingNote: '₹20/hr (Simulated Demo Rate)',
    openingHours: '06:30 AM – 11:00 PM',
    isOpeningVerified: false,
    isAvailabilityVerified: false,
    alternativeEntrances: [],
    emergencyAssemblyPoint: {
      id: 'ASM-4',
      name: 'South Transit Square Assembly',
      lat: 17.6867,
      lng: 82.9997,
      distanceMeters: 90
    },
    reservedSlotIds: [],
    slotOverrides: {},
    exits: [
      {
        id: 'EX-4A',
        name: 'South Street Main Exit',
        direction: 'South toward Town Junction',
        congestionLevel: 'Heavy',
        status: 'open',
        lat: 17.6854,
        lng: 82.999,
        note: 'Simulated narrow exit prone to festival congestion.'
      },
      {
        id: 'EX-4B',
        name: 'West Alley Exit',
        direction: 'West toward Feeder Road',
        congestionLevel: 'Moderate',
        status: 'open',
        lat: 17.686,
        lng: 82.9982,
        note: 'Simulated alternative exit for small cars and two-wheelers.'
      }
    ],
    updatedAt: '2026-12-20T03:30:00.000Z'
  }
]
