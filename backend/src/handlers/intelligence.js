import { createDynamoRepository } from '../repositories/dynamoRepository.js'
import { createIntelligenceService } from '../services/intelligenceService.js'
import { ok, fail, parseJsonBody } from '../middleware/http.js'
import { logger } from '../middleware/logger.js'

const service = createIntelligenceService(createDynamoRepository())

export async function getRecommendationsHandler(event) {
  try {
    const parsed = parseJsonBody(event)
    if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
    const data = await service.getRecommendations(parsed.value)
    return ok(data, {}, 200, event)
  } catch (err) {
    logger.error('getRecommendations failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to compute recommendations.', null, event)
  }
}

export async function getDemandPredictionsHandler(event) {
  try {
    const qs = event?.queryStringParameters || {}
    const data = await service.getDemandPredictions({
      targetHour: qs.targetHour,
      eventIntensity: qs.eventIntensity
    })
    return ok(data, {}, 200, event)
  } catch (err) {
    logger.error('getDemandPredictions failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to compute demand predictions.', null, event)
  }
}
