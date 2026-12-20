/**
 * Simulated road-corridor traffic dataset for local development & demo mode.
 *
 * IMPORTANT:
 * - Coordinates and delays are simulated demonstration corridors around Anakapalle.
 * - Road congestion conditions are explicitly configurable via presets rather than
 *   randomly generated, and NEVER claimed to be live traffic telemetry.
 * - Accident / roadwork / closure warnings are empty (`verifiedIncident: null`)
 *   unless explicitly supplied by a verified traffic provider.
 */

export const TRAFFIC_SCENARIOS = [
  {
    id: 'festival-evening',
    label: 'Festival Evening Flow (Default Demo)',
    description:
      'Main Road carries heavy approach queues; Ring Road and Community Bypass remain lighter.'
  },
  {
    id: 'main-road-bottleneck',
    label: 'Main Festival Road Bottleneck (Simulated)',
    description:
      'Severe bottleneck near Main Stage Clock Tower; recommends detouring via Bypass Link.'
  },
  {
    id: 'normal-offpeak',
    label: 'Off-Peak Morning Dispersal (Simulated)',
    description:
      'Lighter flowing conditions across most festival access corridors.'
  }
]

export const BASE_CORRIDOR_SEGMENTS = [
  {
    id: 'SEG-MAIN-CENTRAL',
    name: 'Main Festival Road → Central Zone Gate',
    roadName: 'Main Festival Road',
    direction: 'Westbound toward Clock Tower Junction',
    servesLocationIds: [1],
    coordinates: [
      [17.6918, 83.0052],
      [17.6915, 83.0041],
      [17.691, 83.003]
    ],
    baseTravelMinutes: 4,
    distanceKm: 0.55
  },
  {
    id: 'SEG-NORTH-RING',
    name: 'North Ring Connector → North Gate Arch',
    roadName: 'North Ring Connector',
    direction: 'Northbound toward Highway Service Road',
    servesLocationIds: [2],
    coordinates: [
      [17.6952, 83.0044],
      [17.6955, 83.0039],
      [17.6954, 83.0035]
    ],
    baseTravelMinutes: 4,
    distanceKm: 0.8
  },
  {
    id: 'SEG-STATION-COMMUNITY',
    name: 'Station Road → Community Parking Zone',
    roadName: 'Station Road Bypass',
    direction: 'Eastbound toward Community Hall',
    servesLocationIds: [3],
    coordinates: [
      [17.6918, 83.0052],
      [17.6895, 83.0068],
      [17.6875, 83.008]
    ],
    baseTravelMinutes: 5,
    distanceKm: 1.2
  },
  {
    id: 'SEG-SOUTH-FEEDER',
    name: 'South Feeder Link → South Street Gate',
    roadName: 'South Street & Feeder Market Road',
    direction: 'Southwestbound toward South Transit Stop',
    servesLocationIds: [4],
    coordinates: [
      [17.6868, 83.0005],
      [17.6866, 82.9997],
      [17.6865, 82.999]
    ],
    baseTravelMinutes: 6,
    distanceKm: 1.5
  },
  {
    id: 'SEG-BYPASS-CENTRAL',
    name: 'Bypass West Loop → Central Gate B',
    roadName: 'Central Bazaar Bypass',
    direction: 'Northbound detour avoiding Clock Tower',
    servesLocationIds: [1, 3],
    coordinates: [
      [17.688, 83.0012],
      [17.6898, 83.0018],
      [17.6915, 83.0021]
    ],
    baseTravelMinutes: 5,
    distanceKm: 0.9
  }
]

export const SCENARIO_CONDITIONS = {
  'festival-evening': {
    'SEG-MAIN-CENTRAL': { congestionLevel: 'heavy', delayMinutes: 9 },
    'SEG-NORTH-RING': { congestionLevel: 'moderate', delayMinutes: 4 },
    'SEG-STATION-COMMUNITY': { congestionLevel: 'flowing', delayMinutes: 1 },
    'SEG-SOUTH-FEEDER': { congestionLevel: 'heavy', delayMinutes: 8 },
    'SEG-BYPASS-CENTRAL': { congestionLevel: 'flowing', delayMinutes: 1 }
  },
  'main-road-bottleneck': {
    'SEG-MAIN-CENTRAL': { congestionLevel: 'severe', delayMinutes: 18 },
    'SEG-NORTH-RING': { congestionLevel: 'heavy', delayMinutes: 9 },
    'SEG-STATION-COMMUNITY': { congestionLevel: 'moderate', delayMinutes: 3 },
    'SEG-SOUTH-FEEDER': { congestionLevel: 'severe', delayMinutes: 15 },
    'SEG-BYPASS-CENTRAL': { congestionLevel: 'moderate', delayMinutes: 3 }
  },
  'normal-offpeak': {
    'SEG-MAIN-CENTRAL': { congestionLevel: 'flowing', delayMinutes: 1 },
    'SEG-NORTH-RING': { congestionLevel: 'flowing', delayMinutes: 1 },
    'SEG-STATION-COMMUNITY': { congestionLevel: 'flowing', delayMinutes: 0 },
    'SEG-SOUTH-FEEDER': { congestionLevel: 'moderate', delayMinutes: 2 },
    'SEG-BYPASS-CENTRAL': { congestionLevel: 'flowing', delayMinutes: 0 }
  }
}
