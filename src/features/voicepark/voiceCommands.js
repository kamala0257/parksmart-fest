import {
  getFleetSummary,
  getZoneMetrics,
  getZoneStatus,
  parseDistanceKm
} from '../../utils/parkingMetrics.js'

/**
 * Pure Telugu + English command parser for VoicePark.
 * Handles both English and Telugu Unicode / transliterated phrases.
 */
export function processVoiceCommand(rawText, context = {}) {
  const { locations = [], reservations = [], language = 'en-IN' } = context
  const text = String(rawText || '').trim().toLowerCase()
  const isTelugu = language === 'te-IN'

  if (!text) {
    return {
      intent: 'EMPTY',
      response: isTelugu
        ? 'దయచేసి పార్కింగ్ ప్రశ్న అడగండి లేదా క్రింది బటన్‌లను ఎంచుకోండి.'
        : 'Please ask a parking question or choose one of the quick commands below.',
      actionRoute: null
    }
  }

  const openZones = locations.filter((loc) => {
    const status = getZoneStatus(loc)
    return (
      status !== 'Blocked' &&
      status !== 'Maintenance' &&
      getZoneMetrics(loc).availableSlots > 0
    )
  })

  // Intent 1: Check reservation status
  if (
    text.includes('reservation') ||
    text.includes('booking') ||
    text.includes('status') ||
    text.includes('booked') ||
    text.includes('బుకింగ్') ||
    text.includes('రిజర్వేషన్') ||
    text.includes('స్థితి')
  ) {
    const active = reservations.filter((item) => item.status === 'Confirmed')
    if (active.length === 0) {
      return {
        intent: 'RESERVATION_STATUS',
        response: isTelugu
          ? 'ప్రస్తుతం మీకు యాక్టివ్ పార్కింగ్ రిజర్వేషన్లు లేవు.'
          : 'You have no active parking reservations right now.',
        actionRoute: '/reservations',
        actionLabel: isTelugu ? 'బుకింగ్స్ చూడండి' : 'Open My Bookings'
      }
    }

    const latest = active[0]
    return {
      intent: 'RESERVATION_STATUS',
      response: isTelugu
        ? `మీకు ${active.length} యాక్టివ్ రిజర్వేషన్(లు) ఉన్నాయి. తాజా బుకింగ్: ${latest.bookingId}, ${latest.locationName}${latest.slotId ? `, స్లాట్ ${latest.slotId}` : ''}, సమయం ${latest.arrivalDate} ${latest.arrivalTime}.`
        : `You have ${active.length} active reservation(s). Latest: ${latest.bookingId} at ${latest.locationName}${latest.slotId ? ` (slot ${latest.slotId})` : ''} for ${latest.arrivalDate} at ${latest.arrivalTime}.`,
      actionRoute: '/reservations',
      actionLabel: isTelugu ? 'బుకింగ్స్ చూడండి' : 'View My Bookings'
    }
  }

  // Intent 2: Explain how to reserve a slot
  if (
    text.includes('how') ||
    text.includes('guide') ||
    text.includes('help') ||
    text.includes('explain') ||
    text.includes('ఎలా') ||
    text.includes('సహాయం') ||
    text.includes('బుక్ చేయడం')
  ) {
    return {
      intent: 'HOW_TO_RESERVE',
      response: isTelugu
        ? 'స్లాట్ రిజర్వ్ చేయడానికి: 1) "Find My Parking" తెరిచి జోన్ ఎంచుకోండి, 2) కావాలంటే Smart View లో స్లాట్ ఎంచుకోండి, 3) మీ పేరు, వాహన నంబర్, సమయం నమోదు చేసి "Confirm Reservation" క్లిక్ చేయండి.'
        : 'To reserve a slot: 1) Open "Find My Parking" and pick a zone, 2) optionally choose a free bay in Smart View, 3) enter your name, vehicle plate, date and time, and click "Confirm Reservation".',
      actionRoute: '/find',
      actionLabel: isTelugu ? 'పార్కింగ్ వెతకండి' : 'Go to Find Parking'
    }
  }

  // Intent 3: Show nearby parking
  if (
    text.includes('near') ||
    text.includes('closest') ||
    text.includes('distance') ||
    text.includes('దగ్గర') ||
    text.includes('సమీప') ||
    text.includes('daggara')
  ) {
    const sorted = [...openZones].sort((a, b) => {
      const distA = parseDistanceKm(a.distance) ?? 99
      const distB = parseDistanceKm(b.distance) ?? 99
      return distA - distB
    })

    if (sorted.length === 0) {
      return {
        intent: 'NEARBY_PARKING',
        response: isTelugu
          ? 'ప్రస్తుతం ఖాళీగా ఉన్న సమీప పార్కింగ్ జోన్లు లేవు.'
          : 'No open nearby parking zones are currently available in demo data.',
        actionRoute: '/find',
        actionLabel: isTelugu ? 'సిఫార్సులు చూడండి' : 'Check CrowdFlow'
      }
    }

    const nearest = sorted[0]
    const metrics = getZoneMetrics(nearest)
    return {
      intent: 'NEARBY_PARKING',
      response: isTelugu
        ? `దగ్గరలో ఉన్న ఖాళీ జోన్ (డెమో): ${nearest.name}, దూరం ${nearest.distance}, ${metrics.availableSlots} ఖాళీ స్లాట్లు.`
        : `Nearest open demo zone is ${nearest.name} (${nearest.distance}) with ${metrics.availableSlots} free slots.`,
      actionRoute: `/smart-parking/${nearest.id}`,
      actionLabel: isTelugu ? 'స్మార్ట్ వ్యూ తెరవండి' : 'Open Smart View'
    }
  }

  // Intent 4: Find available parking
  if (
    text.includes('available') ||
    text.includes('find') ||
    text.includes('free') ||
    text.includes('open') ||
    text.includes('slot') ||
    text.includes('ఖాళీ') ||
    text.includes('పార్కింగ్') ||
    text.includes('అందుబాటు') ||
    text.includes('khali')
  ) {
    const summary = getFleetSummary(locations)
    const topZone = [...openZones].sort(
      (a, b) =>
        getZoneMetrics(b).availableSlots - getZoneMetrics(a).availableSlots
    )[0]

    return {
      intent: 'FIND_AVAILABLE',
      response: isTelugu
        ? `మొత్తం ${summary.availableSlots} ఖాళీ స్లాట్లు (${openZones.length} జోన్లలో, డెమో డేటా).${topZone ? ` అత్యధిక ఖాళీలు: ${topZone.name} (${getZoneMetrics(topZone).availableSlots}).` : ''}`
        : `There are ${summary.availableSlots} available demo slots across ${openZones.length} open zone(s).${topZone ? ` Most open: ${topZone.name} (${getZoneMetrics(topZone).availableSlots} free).` : ''}`,
      actionRoute: '/find',
      actionLabel: isTelugu ? 'పార్కింగ్ సిఫార్సులు' : 'Find My Parking'
    }
  }

  // Intent 5: Exit / SafeExit
  if (
    text.includes('exit') ||
    text.includes('traffic') ||
    text.includes('congestion') ||
    text.includes('బయటకు') ||
    text.includes('ట్రాఫిక్') ||
    text.includes('ఎగ్జిట్')
  ) {
    return {
      intent: 'SAFE_EXIT',
      response: isTelugu
        ? 'సేఫ్ ఎగ్జిట్ పేజీలో సిమ్యులేటెడ్ ఎగ్జిట్ ట్రాఫిక్ మరియు ప్రత్యామ్నాయ మార్గాలను చూడవచ్చు.'
        : 'You can inspect simulated exit congestion and alternative exits in SafeExit.',
      actionRoute: '/safe-exit',
      actionLabel: isTelugu ? 'సేఫ్ ఎగ్జిట్ తెరవండి' : 'Open SafeExit'
    }
  }

  // Intent 6: ParkBack / Find Parked Vehicle
  if (
    text.includes('parked') ||
    text.includes('where is my car') ||
    text.includes('find my car') ||
    text.includes('parkback') ||
    text.includes('నా కారు') ||
    text.includes('వాహనం ఎక్కడ')
  ) {
    return {
      intent: 'PARKBACK',
      response: isTelugu
        ? 'ParkBack లో మీరు పార్క్ చేసిన బే నంబర్ మరియు తిరిగి వెళ్లే నడక మార్గాన్ని చూడవచ్చు.'
        : 'Open ParkBack to view your saved parking bay, layout diagram, and walking directions back to your vehicle.',
      actionRoute: '/parkback',
      actionLabel: isTelugu ? 'ParkBack తెరవండి' : 'Open ParkBack'
    }
  }

  // Intent 7: QueueSense / Entrance Waiting Time
  if (
    text.includes('queue') ||
    text.includes('wait') ||
    text.includes('క్యూ') ||
    text.includes('వేచి')
  ) {
    return {
      intent: 'QUEUESENSE',
      response: isTelugu
        ? 'QueueSense లో వివిధ ప్రవేశ ద్వారాల క్యూ పొడవు మరియు అంచనా నిరీక్షణ సమయాన్ని పోల్చండి.'
        : 'Open QueueSense to compare entrance queue lengths and estimated waiting times across zones.',
      actionRoute: '/queuesense',
      actionLabel: isTelugu ? 'QueueSense తెరవండి' : 'Open QueueSense'
    }
  }

  // Intent 8: Demand forecast / FestCast
  if (
    text.includes('predict') ||
    text.includes('forecast') ||
    text.includes('crowd') ||
    text.includes('demand') ||
    text.includes('అంచనా') ||
    text.includes('రద్దీ')
  ) {
    return {
      intent: 'FESTCAST',
      response: isTelugu
        ? 'FestCast లో బేస్‌లైన్ అంచనాలను మరియు తక్కువ రద్దీ ఉండే రాక సమయాలను చూడండి.'
        : 'Open FestCast to view heuristic occupancy estimates and suggested quieter arrival times.',
      actionRoute: '/festcast',
      actionLabel: isTelugu ? 'FestCast తెరవండి' : 'Open FestCast'
    }
  }

  return {
    intent: 'FALLBACK',
    response: isTelugu
      ? 'నేను ఖాళీ పార్కింగ్, సమీప పార్కింగ్, బుకింగ్ స్థితి, ParkBack, QueueSense, మరియు SafeExit పై సహాయం చేయగలను.'
      : 'I can help with: available parking, nearby parking, booking status, how to reserve, ParkBack, QueueSense wait times, SafeExit, and FestCast estimates.',
    actionRoute: null
  }
}

export function getQuickCommands(language = 'en-IN') {
  if (language === 'te-IN') {
    return [
      { label: 'ఖాళీ పార్కింగ్', command: 'ఖాళీ పార్కింగ్ చూపించు' },
      { label: 'దగ్గర పార్కింగ్', command: 'దగ్గరలో ఉన్న పార్కింగ్' },
      { label: 'బుకింగ్ స్థితి', command: 'నా రిజర్వేషన్ స్థితి' },
      { label: 'క్యూ సమయం', command: 'క్యూ సమయం చూపించు' },
      { label: 'నా కారు ఎక్కడ', command: 'నా కారు ఎక్కడ పార్క్ చేశాను' }
    ]
  }
  return [
    { label: 'Find available', command: 'Find available parking' },
    { label: 'Nearby parking', command: 'Show nearby parking' },
    { label: 'Booking status', command: 'Check reservation status' },
    { label: 'Entry queues', command: 'Check queue wait times' },
    { label: 'Find my car', command: 'Where is my car parked' }
  ]
}
