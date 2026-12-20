import { awsConfig } from '../config/awsConfig.js'

/**
 * Extracts verified AWS Cognito JWT claims attached by API Gateway HTTP API
 * JWT Authorizer (event.requestContext.authorizer.jwt.claims).
 */
export function getAuthClaims(event) {
  const claims = event?.requestContext?.authorizer?.jwt?.claims
  if (!claims || typeof claims !== 'object') return null

  const rawGroups = claims['cognito:groups']
  const groups = Array.isArray(rawGroups)
    ? rawGroups.map((g) => String(g).trim()).filter(Boolean)
    : typeof rawGroups === 'string'
      ? rawGroups
          .replace(/[[\]]/g, '')
          .split(/[,\s]+/)
          .map((g) => g.trim())
          .filter(Boolean)
      : []

  return {
    userId: claims.sub || null,
    email: claims.email || null,
    groups
  }
}

export function isAdminRequest(event) {
  const claims = getAuthClaims(event)
  if (!claims) return false
  return claims.groups.includes(awsConfig.adminGroupName)
}
