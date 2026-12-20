import { awsConfig } from '../config/awsConfig.js'
import { logger } from '../middleware/logger.js'

/**
 * Notification service abstraction prepared for future AWS SNS integration.
 * In local/unconfigured environments, external publishing is skipped cleanly
 * and notifications remain stored in DynamoDB / local in-app storage only.
 */
export function createNotificationService(repo) {
  return {
    async publishEvent({ type, title, message, locationId = null, bookingId = null }) {
      const createdAt = new Date().toISOString()
      const id = `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
      let snsMessageId = null

      if (awsConfig.snsTopicArn) {
        try {
          const { SNSClient, PublishCommand } = await import('@aws-sdk/client-sns')
          const sns = new SNSClient({ region: awsConfig.region })
          const res = await sns.send(
            new PublishCommand({
              TopicArn: awsConfig.snsTopicArn,
              Subject: title.slice(0, 100),
              Message: JSON.stringify({ id, type, title, message, locationId, bookingId, createdAt })
            })
          )
          snsMessageId = res.MessageId || null
        } catch (err) {
          logger.warn('SNS publish skipped or failed; in-app record preserved', {
            error: err.message
          })
        }
      }

      const item = {
        recipientKey: 'GLOBAL',
        createdAtId: `${createdAt}#${id}`,
        id,
        type,
        title,
        message,
        locationId,
        bookingId,
        read: false,
        snsMessageId,
        createdAt,
        ttlEpoch: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30
      }

      if (repo?.putNotification) {
        await repo.putNotification(item)
      }
      return item
    }
  }
}
