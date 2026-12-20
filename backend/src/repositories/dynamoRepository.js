import { awsConfig } from '../config/awsConfig.js'

/**
 * DynamoDB DocumentClient repository with conditional transactional writes
 * to prevent double booking under concurrent reservation requests.
 *
 * Uses dynamic imports so @aws-sdk packages are only required inside AWS
 * Lambda (or after installing backend/package.json dependencies).
 */
let cachedDocClient = null

export async function getDocClient() {
  if (cachedDocClient) return cachedDocClient
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb')
  const { DynamoDBDocumentClient } = await import('@aws-sdk/lib-dynamodb')
  const client = new DynamoDBClient({ region: awsConfig.region })
  cachedDocClient = DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true }
  })
  return cachedDocClient
}

async function getCommands() {
  return import('@aws-sdk/lib-dynamodb')
}

export function createDynamoRepository(clientProvider = getDocClient) {
  const { tables } = awsConfig

  return {
    async listLocations() {
      const client = await clientProvider()
      const { ScanCommand } = await getCommands()
      const items = []
      let ExclusiveStartKey
      do {
        const res = await client.send(
          new ScanCommand({ TableName: tables.locations, ExclusiveStartKey })
        )
        items.push(...(res.Items || []))
        ExclusiveStartKey = res.LastEvaluatedKey
      } while (ExclusiveStartKey)
      return items
    },

    async getLocationById(locationId) {
      const client = await clientProvider()
      const { GetCommand } = await getCommands()
      const res = await client.send(
        new GetCommand({
          TableName: tables.locations,
          Key: { locationId: String(locationId) }
        })
      )
      return res.Item || null
    },

    async listSlotsByLocation(locationId) {
      const client = await clientProvider()
      const { QueryCommand } = await getCommands()
      const items = []
      let ExclusiveStartKey
      do {
        const res = await client.send(
          new QueryCommand({
            TableName: tables.slots,
            KeyConditionExpression: 'locationId = :lid',
            ExpressionAttributeValues: { ':lid': String(locationId) },
            ExclusiveStartKey
          })
        )
        items.push(...(res.Items || []))
        ExclusiveStartKey = res.LastEvaluatedKey
      } while (ExclusiveStartKey)
      return items
    },

    /**
     * Atomic reservation write using DynamoDB TransactWriteCommand.
     * Prevents double booking even when multiple visitors submit simultaneously:
     * 1) Puts reservation only if bookingId does not already exist.
     * 2) Increments zone occupiedSlots only if status='open' AND occupiedSlots < totalSlots.
     * 3) If slotId specified, flips slot status -> 'reserved' only if current status='available'.
     * 4) Appends an activity event.
     */
    async createReservationTransaction({ booking, location, slotId, activityEvent }) {
      const client = await clientProvider()
      const { TransactWriteCommand } = await getCommands()
      const now = new Date().toISOString()

      const transactItems = [
        {
          Put: {
            TableName: tables.reservations,
            Item: booking,
            ConditionExpression: 'attribute_not_exists(bookingId)'
          }
        },
        {
          Update: {
            TableName: tables.locations,
            Key: { locationId: String(location.locationId) },
            UpdateExpression:
              'SET occupiedSlots = occupiedSlots + :one, reservedSlots = if_not_exists(reservedSlots, :zero) + :one, updatedAt = :now',
            ConditionExpression:
              '#status = :open AND occupiedSlots < totalSlots',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':one': 1,
              ':zero': 0,
              ':open': 'open',
              ':now': now
            }
          }
        },
        {
          Put: {
            TableName: tables.activity,
            Item: activityEvent
          }
        }
      ]

      if (slotId) {
        transactItems.push({
          Update: {
            TableName: tables.slots,
            Key: { locationId: String(location.locationId), slotId },
            UpdateExpression:
              'SET #status = :reserved, activeBookingId = :bid, updatedAt = :now',
            ConditionExpression:
              'attribute_exists(slotId) AND #status = :available',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':reserved': 'reserved',
              ':available': 'available',
              ':bid': booking.bookingId,
              ':now': now
            }
          }
        })
      }

      await client.send(new TransactWriteCommand({ TransactItems: transactItems }))
      return booking
    },

    /**
     * Atomic cancellation transaction:
     * 1) Marks booking Cancelled ONLY if currently Confirmed.
     * 2) Decrements zone occupiedSlots/reservedSlots safely.
     * 3) Releases slot back to 'available' ONLY if activeBookingId matches.
     * 4) Appends an activity event.
     */
    async cancelReservationTransaction({
      booking,
      reason,
      actor,
      activityEvent
    }) {
      const client = await clientProvider()
      const { TransactWriteCommand } = await getCommands()
      const now = new Date().toISOString()

      const transactItems = [
        {
          Update: {
            TableName: tables.reservations,
            Key: { bookingId: booking.bookingId },
            UpdateExpression:
              'SET #status = :cancelled, cancelledAt = :now, cancelledBy = :actor, cancellationReason = :reason, updatedAt = :now',
            ConditionExpression: '#status = :confirmed',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':cancelled': 'Cancelled',
              ':confirmed': 'Confirmed',
              ':now': now,
              ':actor': actor,
              ':reason': reason
            }
          }
        },
        {
          Update: {
            TableName: tables.locations,
            Key: { locationId: String(booking.locationId) },
            UpdateExpression:
              'SET occupiedSlots = occupiedSlots - :one, reservedSlots = reservedSlots - :one, updatedAt = :now',
            ConditionExpression: 'occupiedSlots > :zero AND reservedSlots > :zero',
            ExpressionAttributeValues: {
              ':one': 1,
              ':zero': 0,
              ':now': now
            }
          }
        },
        {
          Put: {
            TableName: tables.activity,
            Item: activityEvent
          }
        }
      ]

      if (booking.slotId) {
        transactItems.push({
          Update: {
            TableName: tables.slots,
            Key: {
              locationId: String(booking.locationId),
              slotId: booking.slotId
            },
            UpdateExpression:
              'SET #status = :available, updatedAt = :now REMOVE activeBookingId',
            ConditionExpression: 'activeBookingId = :bid',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':available': 'available',
              ':bid': booking.bookingId,
              ':now': now
            }
          }
        })
      }

      await client.send(new TransactWriteCommand({ TransactItems: transactItems }))
      return {
        ...booking,
        status: 'Cancelled',
        cancelledAt: now,
        cancelledBy: actor,
        cancellationReason: reason,
        updatedAt: now
      }
    },

    async getReservationById(bookingId) {
      const client = await clientProvider()
      const { GetCommand } = await getCommands()
      const res = await client.send(
        new GetCommand({
          TableName: tables.reservations,
          Key: { bookingId }
        })
      )
      return res.Item || null
    },

    async queryReservationsByVehicleDate(vehicleNumber, arrivalDate) {
      const client = await clientProvider()
      const { QueryCommand } = await getCommands()
      const items = []
      let ExclusiveStartKey
      do {
        const res = await client.send(
          new QueryCommand({
            TableName: tables.reservations,
            IndexName: 'VehicleDateIndex',
            KeyConditionExpression:
              'vehicleNumber = :vn AND arrivalDate = :ad',
            ExpressionAttributeValues: {
              ':vn': String(vehicleNumber).trim().toUpperCase(),
              ':ad': String(arrivalDate).trim()
            },
            ExclusiveStartKey
          })
        )
        items.push(...(res.Items || []))
        ExclusiveStartKey = res.LastEvaluatedKey
      } while (ExclusiveStartKey)
      return items
    },

    async listReservations(filters = {}) {
      const client = await clientProvider()
      const { ScanCommand, QueryCommand } = await getCommands()
      const items = []
      let ExclusiveStartKey
      if (filters.locationId) {
        do {
          const res = await client.send(
            new QueryCommand({
              TableName: tables.reservations,
              IndexName: 'LocationDateIndex',
              KeyConditionExpression: 'locationId = :lid',
              ExpressionAttributeValues: { ':lid': String(filters.locationId) },
              ExclusiveStartKey
            })
          )
          items.push(...(res.Items || []))
          ExclusiveStartKey = res.LastEvaluatedKey
        } while (ExclusiveStartKey)
        return items
      }
      do {
        const res = await client.send(
          new ScanCommand({ TableName: tables.reservations, ExclusiveStartKey })
        )
        items.push(...(res.Items || []))
        ExclusiveStartKey = res.LastEvaluatedKey
      } while (ExclusiveStartKey)
      return items
    },

    async upsertLocation(item) {
      const client = await clientProvider()
      const { PutCommand } = await getCommands()
      await client.send(new PutCommand({ TableName: tables.locations, Item: item }))
      return item
    },

    /**
     * Targeted UpdateCommand to avoid overwriting concurrent atomic counter
     * increments (occupiedSlots / reservedSlots) from TransactWriteCommand.
     */
    async updateLocationFields(locationId, updates = {}) {
      const client = await clientProvider()
      const { UpdateCommand } = await getCommands()
      const now = new Date().toISOString()
      const entries = Object.entries(updates).filter(
        ([key, val]) => key !== 'locationId' && key !== 'reservedSlots' && val !== undefined
      )

      const names = { '#updatedAt': 'updatedAt' }
      const values = { ':updatedAt': now }
      const setClauses = ['#updatedAt = :updatedAt']

      entries.forEach(([key, val], idx) => {
        names[`#f${idx}`] = key
        values[`:v${idx}`] = val
        setClauses.push(`#f${idx} = :v${idx}`)
      })

      const res = await client.send(
        new UpdateCommand({
          TableName: tables.locations,
          Key: { locationId: String(locationId) },
          UpdateExpression: `SET ${setClauses.join(', ')}`,
          ConditionExpression: 'attribute_exists(locationId)',
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
          ReturnValues: 'ALL_NEW'
        })
      )
      return res.Attributes || null
    },

    /**
     * Targeted optimistic-concurrency update for a single exit inside `exits`.
     * Never overwrites occupiedSlots, reservedSlots, or unrelated attributes.
     */
    async updateExitStatus(locationId, exitId, nextStatus, note = '') {
      const client = await clientProvider()
      const { GetCommand, UpdateCommand } = await getCommands()
      const maxAttempts = 3

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const currentRes = await client.send(
          new GetCommand({
            TableName: tables.locations,
            Key: { locationId: String(locationId) }
          })
        )
        const current = currentRes.Item
        if (!current) return null

        const expectedExits = Array.isArray(current.exits) ? current.exits : []
        const exitIndex = expectedExits.findIndex((exit) => exit.id === exitId)
        if (exitIndex === -1) return { notFoundExit: true }

        const nextExits = expectedExits.map((exit) =>
          exit.id === exitId
            ? {
                ...exit,
                status: nextStatus,
                congestionLevel:
                  nextStatus === 'blocked' ? 'Heavy' : exit.congestionLevel,
                note: note || exit.note
              }
            : exit
        )

        const now = new Date().toISOString()
        try {
          const res = await client.send(
            new UpdateCommand({
              TableName: tables.locations,
              Key: { locationId: String(locationId) },
              UpdateExpression: 'SET #exits = :nextExits, #updatedAt = :now',
              ConditionExpression:
                'attribute_exists(locationId) AND #exits = :expectedExits',
              ExpressionAttributeNames: {
                '#exits': 'exits',
                '#updatedAt': 'updatedAt'
              },
              ExpressionAttributeValues: {
                ':nextExits': nextExits,
                ':expectedExits': expectedExits,
                ':now': now
              },
              ReturnValues: 'ALL_NEW'
            })
          )
          return res.Attributes || null
        } catch (err) {
          if (err?.name === 'ConditionalCheckFailedException' && attempt < maxAttempts) {
            continue
          }
          throw err
        }
      }
      return null
    },

    async deleteLocation(locationId) {
      const client = await clientProvider()
      const { DeleteCommand } = await getCommands()
      await client.send(
        new DeleteCommand({
          TableName: tables.locations,
          Key: { locationId: String(locationId) }
        })
      )
      return { deletedId: String(locationId) }
    },

    async updateSlotStatus(locationId, slotId, status, activeBookingId = undefined) {
      const client = await clientProvider()
      const { UpdateCommand } = await getCommands()
      const now = new Date().toISOString()
      const expression = activeBookingId
        ? 'SET #status = :status, activeBookingId = :bid, updatedAt = :now'
        : 'SET #status = :status, updatedAt = :now REMOVE activeBookingId'
      const values = activeBookingId
        ? { ':status': status, ':bid': activeBookingId, ':now': now }
        : { ':status': status, ':now': now }

      const res = await client.send(
        new UpdateCommand({
          TableName: tables.slots,
          Key: { locationId: String(locationId), slotId },
          UpdateExpression: expression,
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: values,
          ReturnValues: 'ALL_NEW'
        })
      )
      return res.Attributes
    },

    async logActivity(entry) {
      const client = await clientProvider()
      const { PutCommand } = await getCommands()
      await client.send(new PutCommand({ TableName: tables.activity, Item: entry }))
      return entry
    },

    async listActivity(limit = 50) {
      const client = await clientProvider()
      const { QueryCommand } = await getCommands()
      const res = await client.send(
        new QueryCommand({
          TableName: tables.activity,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': 'ACTIVITY' },
          ScanIndexForward: false,
          Limit: limit
        })
      )
      return res.Items || []
    }
  }
}
