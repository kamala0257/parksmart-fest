/**
 * DynamoDB-compatible table schemas for ParkSmart Fest.
 * See docs/DYNAMODB_MODELS.md for full deployment notes and GSI definitions.
 */
export const dynamoSchemas = {
  users: {
    tableNameEnv: 'USERS_TABLE',
    defaultTableName: 'ParkSmartUsers',
    partitionKey: { name: 'userId', type: 'S' },
    attributes: [
      'userId',
      'email',
      'fullName',
      'phone',
      'role',
      'preferredLanguage',
      'createdAt',
      'updatedAt'
    ],
    globalSecondaryIndexes: [
      {
        indexName: 'EmailIndex',
        partitionKey: { name: 'email', type: 'S' }
      }
    ]
  },

  locations: {
    tableNameEnv: 'LOCATIONS_TABLE',
    defaultTableName: 'ParkSmartLocations',
    partitionKey: { name: 'locationId', type: 'S' },
    attributes: [
      'locationId',
      'name',
      'address',
      'totalSlots',
      'occupiedSlots',
      'reservedSlots',
      'distance',
      'distanceKm',
      'lat',
      'lng',
      'isDemoLocation',
      'coordinateNote',
      'status',
      'blockedReason',
      'congestionLevel',
      'nearestEntrance',
      'vehicleTypes',
      'accessible',
      'accessibleSlots',
      'familyDropOff',
      'familyDropOffSlots',
      'specialVehicles',
      'exits',
      'evChargingSlots',
      'queueLengthVehicles',
      'estimatedWaitMinutes',
      'cameras',
      'version',
      'updatedAt'
    ],
    globalSecondaryIndexes: [
      {
        indexName: 'StatusIndex',
        partitionKey: { name: 'status', type: 'S' },
        sortKey: { name: 'distanceKm', type: 'N' }
      }
    ]
  },

  slots: {
    tableNameEnv: 'SLOTS_TABLE',
    defaultTableName: 'ParkSmartSlots',
    partitionKey: { name: 'locationId', type: 'S' },
    sortKey: { name: 'slotId', type: 'S' },
    attributes: [
      'locationId',
      'slotId',
      'slotCategory',
      'compatibleVehicles',
      'isAccessible',
      'isFamilyDropOff',
      'status', // 'available' | 'occupied' | 'reserved' | 'blocked' | 'unknown' | 'out_of_service'
      'activeBookingId',
      'dataSource',
      'confidence',
      'version',
      'updatedAt'
    ],
    globalSecondaryIndexes: [
      {
        indexName: 'LocationStatusIndex',
        partitionKey: { name: 'locationId', type: 'S' },
        sortKey: { name: 'status', type: 'S' }
      }
    ]
  },

  reservations: {
    tableNameEnv: 'RESERVATIONS_TABLE',
    defaultTableName: 'ParkSmartReservations',
    partitionKey: { name: 'bookingId', type: 'S' },
    attributes: [
      'bookingId',
      'userId',
      'visitorName',
      'visitorPhone',
      'vehicleNumber',
      'vehicleType',
      'locationId',
      'locationName',
      'locationAddress',
      'slotId',
      'arrivalDate',
      'arrivalTime',
      'arrivalWindowMinutes',
      'expiresAtEpoch',
      'accessibilityRequested',
      'status',
      'checkedInAt',
      'checkedOutAt',
      'isWalkIn',
      'cancelledBy',
      'cancellationReason',
      'createdAt',
      'updatedAt'
    ],
    globalSecondaryIndexes: [
      {
        indexName: 'LocationDateIndex',
        partitionKey: { name: 'locationId', type: 'S' },
        sortKey: { name: 'arrivalDate', type: 'S' }
      },
      {
        indexName: 'VehicleDateIndex',
        partitionKey: { name: 'vehicleNumber', type: 'S' },
        sortKey: { name: 'arrivalDate', type: 'S' }
      },
      {
        indexName: 'StatusExpiryIndex',
        partitionKey: { name: 'status', type: 'S' },
        sortKey: { name: 'expiresAtEpoch', type: 'N' }
      }
    ]
  },

  activity: {
    tableNameEnv: 'ACTIVITY_TABLE',
    defaultTableName: 'ParkSmartActivity',
    partitionKey: { name: 'pk', type: 'S' },
    sortKey: { name: 'timestampId', type: 'S' },
    attributes: [
      'pk',
      'timestampId',
      'eventId',
      'type',
      'message',
      'actorId',
      'details',
      'timestamp',
      'ttlEpoch'
    ]
  },

  waitlist: {
    tableNameEnv: 'WAITLIST_TABLE',
    defaultTableName: 'ParkSmartWaitlist',
    partitionKey: { name: 'waitlistId', type: 'S' },
    attributes: [
      'waitlistId',
      'locationId',
      'locationName',
      'visitorName',
      'visitorPhone',
      'vehicleNumber',
      'vehicleType',
      'status',
      'bookingId',
      'notifiedAt',
      'createdAt',
      'updatedAt'
    ],
    globalSecondaryIndexes: [
      {
        indexName: 'LocationCreatedIndex',
        partitionKey: { name: 'locationId', type: 'S' },
        sortKey: { name: 'createdAt', type: 'S' }
      }
    ]
  },

  notifications: {
    tableNameEnv: 'NOTIFICATIONS_TABLE',
    defaultTableName: 'ParkSmartNotifications',
    partitionKey: { name: 'recipientKey', type: 'S' },
    sortKey: { name: 'createdAtId', type: 'S' },
    attributes: [
      'recipientKey',
      'createdAtId',
      'id',
      'type',
      'title',
      'message',
      'locationId',
      'bookingId',
      'read',
      'snsMessageId',
      'createdAt',
      'ttlEpoch'
    ]
  },

  safetyReports: {
    tableNameEnv: 'SAFETY_REPORTS_TABLE',
    defaultTableName: 'ParkSmartSafetyReports',
    partitionKey: { name: 'reportId', type: 'S' },
    attributes: [
      'reportId',
      'category',
      'locationId',
      'locationName',
      'exitId',
      'reporterName',
      'contactInfo',
      'description',
      'status',
      'resolutionNote',
      'createdAt',
      'updatedAt'
    ],
    globalSecondaryIndexes: [
      {
        indexName: 'StatusCreatedIndex',
        partitionKey: { name: 'status', type: 'S' },
        sortKey: { name: 'createdAt', type: 'S' }
      }
    ]
  },

  parkedVehicles: {
    tableNameEnv: 'PARKED_VEHICLES_TABLE',
    defaultTableName: 'ParkSmartParkedVehicles',
    partitionKey: { name: 'parkedId', type: 'S' },
    attributes: [
      'parkedId',
      'locationId',
      'locationName',
      'locationAddress',
      'slotId',
      'vehicleNumber',
      'vehicleType',
      'bookingId',
      'note',
      'status',
      'parkedAt',
      'retrievedAt',
      'gpsReference',
      'updatedAt'
    ],
    globalSecondaryIndexes: [
      {
        indexName: 'LocationStatusIndex',
        partitionKey: { name: 'locationId', type: 'S' },
        sortKey: { name: 'status', type: 'S' }
      }
    ]
  }
}
