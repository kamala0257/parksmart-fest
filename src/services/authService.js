import { appConfig, isApiMode, isCognitoConfigured } from '../config/appConfig.js'
import {
  setAuthTokenProvider,
  setOnUnauthorizedHandler
} from './apiClient.js'

/**
 * Frontend Amazon Cognito authentication service using amazon-cognito-identity-js.
 *
 * - Reads ONLY public identifiers from appConfig.cognito (VITE_COGNITO_*).
 * - Never hardcodes User Pool IDs, App Client IDs, or secrets.
 * - Uses dynamic import of amazon-cognito-identity-js so demo mode and pure Node
 *   unit tests never require the browser SDK.
 * - Always obtains Cognito ID tokens (required by API Gateway HTTP API v2 JWT
 *   authorizer checking `aud` and `cognito:groups`).
 */

const ADMIN_GROUP_NAME = 'Admins'
const authListeners = new Set()

let cachedUserPool = null
let pendingChallengeUser = null
let authProviderInitialized = false
let cognitoSdkPromise = null

let sdkLoaderOverride = null

export function __setCognitoSdkLoaderForTests(loaderFn) {
  sdkLoaderOverride = typeof loaderFn === 'function' ? loaderFn : null
  cognitoSdkPromise = null
  cachedUserPool = null
  pendingChallengeUser = null
}

async function loadCognitoSdk() {
  if (sdkLoaderOverride) {
    return sdkLoaderOverride()
  }
  if (!cognitoSdkPromise) {
    cognitoSdkPromise = import('amazon-cognito-identity-js').then((module) => {
      const sdk = module.default || module
      const resolved = {
        CognitoUserPool: sdk.CognitoUserPool || module.CognitoUserPool,
        CognitoUser: sdk.CognitoUser || module.CognitoUser,
        AuthenticationDetails:
          sdk.AuthenticationDetails || module.AuthenticationDetails
      }
      if (
        typeof resolved.CognitoUserPool !== 'function' ||
        typeof resolved.CognitoUser !== 'function' ||
        typeof resolved.AuthenticationDetails !== 'function'
      ) {
        cognitoSdkPromise = null
        throw new Error(
          'Incompatible amazon-cognito-identity-js build: expected v6 constructors (CognitoUserPool, CognitoUser, AuthenticationDetails).'
        )
      }
      return resolved
    })
  }
  return cognitoSdkPromise
}

function notifyAuthListeners(event = { reason: 'changed' }) {
  for (const listener of authListeners) {
    try {
      listener(event)
    } catch {
      // Ignore subscriber errors so auth transitions always finish cleanly.
    }
  }
}

export function subscribeAuthState(listener) {
  if (typeof listener !== 'function') return () => {}
  authListeners.add(listener)
  return () => authListeners.delete(listener)
}

export function decodeJwtPayload(token) {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const base64Url = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64Url.padEnd(
      base64Url.length + ((4 - (base64Url.length % 4)) % 4),
      '='
    )
    const jsonString =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8')
    const parsed = JSON.parse(jsonString)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function parseCognitoGroups(rawGroups) {
  if (Array.isArray(rawGroups)) {
    return rawGroups.map((g) => String(g).trim()).filter(Boolean)
  }
  if (typeof rawGroups === 'string') {
    return rawGroups
      .replace(/[[\]]/g, '')
      .split(/[,\s]+/)
      .map((g) => g.trim())
      .filter(Boolean)
  }
  return []
}

export function isTokenExpired(idToken, skewSeconds = 30, nowMs = Date.now()) {
  const payload = decodeJwtPayload(idToken)
  if (!payload || !Number.isFinite(payload.exp)) return true
  return payload.exp * 1000 <= nowMs + skewSeconds * 1000
}

export function extractUserFromIdToken(idToken) {
  const claims = decodeJwtPayload(idToken)
  if (!claims || !claims.sub) return null
  const groups = parseCognitoGroups(claims['cognito:groups'])
  return {
    userId: claims.sub,
    email: claims.email || claims['cognito:username'] || '',
    name:
      claims.name ||
      claims.email ||
      claims['cognito:username'] ||
      'Authenticated User',
    groups,
    isAdmin: groups.includes(ADMIN_GROUP_NAME),
    exp: claims.exp || null
  }
}

export function isAdminUser(user) {
  return Boolean(user?.groups?.includes(ADMIN_GROUP_NAME))
}

async function getUserPool() {
  if (!isCognitoConfigured()) return null
  if (cachedUserPool) return cachedUserPool
  const { CognitoUserPool } = await loadCognitoSdk()
  cachedUserPool = new CognitoUserPool({
    UserPoolId: appConfig.cognito.userPoolId,
    ClientId: appConfig.cognito.clientId
  })
  return cachedUserPool
}

function mapCognitoError(err) {
  const code = err?.code || 'AUTH_ERROR'
  if (code === 'NotAuthorizedException') {
    return 'Incorrect email/username or password, or your session has expired.'
  }
  if (code === 'UserNotFoundException') {
    return 'No account found for those credentials in the configured Cognito User Pool.'
  }
  if (code === 'UserNotConfirmedException') {
    return 'Your account is not confirmed yet. Confirm the user in Amazon Cognito first.'
  }
  if (code === 'PasswordResetRequiredException') {
    return 'A password reset is required before signing in.'
  }
  if (code === 'InvalidPasswordException') {
    return err?.message || 'New password does not meet the User Pool password policy.'
  }
  if (code === 'NetworkError') {
    return 'Network error while contacting Amazon Cognito.'
  }
  return err?.message || 'Authentication failed. Please try again.'
}

/**
 * Returns the active Cognito session, automatically refreshing the ID token
 * via the refresh token when expired. Clears local Cognito state if the
 * refresh fails or the session is invalid.
 */
export async function getCurrentCognitoSession() {
  if (!isCognitoConfigured()) return null
  const userPool = await getUserPool()
  if (!userPool) return null

  const cognitoUser = userPool.getCurrentUser()
  if (!cognitoUser) return null

  return new Promise((resolve) => {
    cognitoUser.getSession((err, session) => {
      if (err || !session || !session.isValid()) {
        try {
          cognitoUser.signOut()
        } catch {
          // Ignore cleanup errors.
        }
        notifyAuthListeners({ reason: 'expired' })
        resolve(null)
        return
      }
      const idToken = session.getIdToken()?.getJwtToken() || null
      if (!idToken || isTokenExpired(idToken, 0)) {
        try {
          cognitoUser.signOut()
        } catch {
          // Ignore cleanup errors.
        }
        notifyAuthListeners({ reason: 'expired' })
        resolve(null)
        return
      }
      const user = extractUserFromIdToken(idToken)
      if (!user) {
        resolve(null)
        return
      }
      resolve({ idToken, user, session })
    })
  })
}

export async function getCurrentAuthUser() {
  const active = await getCurrentCognitoSession()
  return active?.user || null
}

export async function getValidIdToken() {
  const active = await getCurrentCognitoSession()
  return active?.idToken || null
}

export async function signInWithCognito(username, password) {
  if (!isCognitoConfigured()) {
    return {
      ok: false,
      code: 'COGNITO_NOT_CONFIGURED',
      message:
        'Set VITE_COGNITO_REGION, VITE_COGNITO_USER_POOL_ID, and VITE_COGNITO_CLIENT_ID before signing in.'
    }
  }
  const cleanUser = String(username || '').trim()
  if (!cleanUser || !password) {
    return {
      ok: false,
      code: 'INVALID_CREDENTIALS',
      message: 'Enter both your email/username and password.'
    }
  }

  const { AuthenticationDetails, CognitoUser } = await loadCognitoSdk()
  const userPool = await getUserPool()
  const authDetails = new AuthenticationDetails({
    Username: cleanUser,
    Password: password
  })
  const cognitoUser = new CognitoUser({
    Username: cleanUser,
    Pool: userPool
  })

  return new Promise((resolve) => {
    cognitoUser.authenticateUser(authDetails, {
      onSuccess(session) {
        pendingChallengeUser = null
        const idToken = session.getIdToken()?.getJwtToken() || null
        const user = extractUserFromIdToken(idToken)
        if (!idToken || !user) {
          resolve({
            ok: false,
            code: 'INVALID_TOKEN',
            message: 'Cognito returned an invalid ID token.'
          })
          return
        }
        notifyAuthListeners({ reason: 'signed_in', user })
        resolve({ ok: true, idToken, user, challenge: null })
      },
      newPasswordRequired() {
        pendingChallengeUser = cognitoUser
        resolve({
          ok: false,
          code: 'NEW_PASSWORD_REQUIRED',
          challenge: 'NEW_PASSWORD_REQUIRED',
          message:
            'A new permanent password is required for this first-time Cognito sign-in.'
        })
      },
      onFailure(err) {
        pendingChallengeUser = null
        resolve({
          ok: false,
          code: err?.code || 'AUTH_FAILED',
          message: mapCognitoError(err)
        })
      }
    })
  })
}

export async function completeNewPasswordChallenge(newPassword) {
  if (!pendingChallengeUser) {
    return {
      ok: false,
      code: 'NO_PENDING_CHALLENGE',
      message: 'No pending password change challenge. Please sign in again.'
    }
  }
  if (!newPassword) {
    return {
      ok: false,
      code: 'INVALID_PASSWORD',
      message: 'Enter a new permanent password.'
    }
  }

  return new Promise((resolve) => {
    pendingChallengeUser.completeNewPasswordChallenge(
      newPassword,
      {},
      {
        onSuccess(session) {
          pendingChallengeUser = null
          const idToken = session.getIdToken()?.getJwtToken() || null
          const user = extractUserFromIdToken(idToken)
          if (!idToken || !user) {
            resolve({
              ok: false,
              code: 'INVALID_TOKEN',
              message: 'Cognito returned an invalid ID token.'
            })
            return
          }
          notifyAuthListeners({ reason: 'signed_in', user })
          resolve({ ok: true, idToken, user })
        },
        onFailure(err) {
          resolve({
            ok: false,
            code: err?.code || 'PASSWORD_CHANGE_FAILED',
            message: mapCognitoError(err)
          })
        }
      }
    )
  })
}

export async function signOutCognito(reason = 'signed_out') {
  pendingChallengeUser = null
  if (isCognitoConfigured()) {
    try {
      const userPool = await getUserPool()
      const cognitoUser = userPool?.getCurrentUser()
      if (cognitoUser) {
        cognitoUser.signOut()
      }
    } catch {
      // Ignore cleanup errors during sign-out.
    }
  }
  notifyAuthListeners({ reason })
}

export function clearPendingChallenge() {
  pendingChallengeUser = null
}

/**
 * Wires Cognito ID token retrieval and 401 session-expiry handling into
 * src/services/apiClient.js when running in API mode.
 */
export function initializeAuthProvider() {
  if (authProviderInitialized || !isApiMode()) return
  authProviderInitialized = true
  setAuthTokenProvider(() => getValidIdToken())
  setOnUnauthorizedHandler(() => {
    void signOutCognito('expired')
  })
}
