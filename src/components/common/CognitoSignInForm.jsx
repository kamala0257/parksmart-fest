import { useState } from 'react'
import { isCognitoConfigured } from '../../config/appConfig'
import {
  clearPendingChallenge,
  completeNewPasswordChallenge,
  signInWithCognito
} from '../../services/authService'
import StatusBanner from './StatusBanner'

/**
 * Reusable Amazon Cognito SRP sign-in form (supports first-time
 * NEW_PASSWORD_REQUIRED challenge). Reads Cognito configuration exclusively
 * from VITE_COGNITO_* public environment variables.
 */
function CognitoSignInForm({
  submitLabel = 'Sign In with AWS Cognito',
  onSuccess,
  initialNotice = null
}) {
  const cognitoReady = isCognitoConfigured()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [needsNewPassword, setNeedsNewPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(initialNotice)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setNotice(null)
    setSubmitting(true)

    const result = await signInWithCognito(username, password)
    setSubmitting(false)

    if (result.ok) {
      setPassword('')
      onSuccess?.(result)
      return
    }
    if (result.challenge === 'NEW_PASSWORD_REQUIRED') {
      setNeedsNewPassword(true)
      setNotice({ variant: 'info', message: result.message })
      return
    }
    setError(result.message || 'Sign-in failed.')
  }

  const handleNewPasswordSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    const result = await completeNewPasswordChallenge(newPassword)
    setSubmitting(false)

    if (result.ok) {
      setNeedsNewPassword(false)
      setPassword('')
      setNewPassword('')
      onSuccess?.(result)
      return
    }
    setError(result.message || 'Unable to set new password.')
  }

  const handleCancelChallenge = () => {
    clearPendingChallenge()
    setNeedsNewPassword(false)
    setNewPassword('')
    setError('')
    setNotice(null)
  }

  if (!cognitoReady) {
    return (
      <p className="admin-api-blocked">
        Amazon Cognito is not configured yet. Set{' '}
        <code>VITE_COGNITO_REGION</code>,{' '}
        <code>VITE_COGNITO_USER_POOL_ID</code>, and{' '}
        <code>VITE_COGNITO_CLIENT_ID</code> in <code>.env.local</code> (or
        Amplify Hosting environment variables).
      </p>
    )
  }

  return (
    <div>
      {notice && (
        <StatusBanner
          variant={notice.variant || 'info'}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}
      {error && (
        <StatusBanner
          variant="error"
          message={error}
          onDismiss={() => setError('')}
        />
      )}

      {!needsNewPassword ? (
        <form className="admin-auth-form" onSubmit={handleSubmit}>
          <label>
            Email or username
            <input
              type="text"
              autoComplete="username"
              placeholder="name@example.com"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={submitting}
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Enter Cognito password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={submitting}
              required
            />
          </label>

          <button
            type="submit"
            className="add-location-button"
            disabled={submitting}
          >
            {submitting ? 'Signing in...' : submitLabel}
          </button>
        </form>
      ) : (
        <form className="admin-auth-form" onSubmit={handleNewPasswordSubmit}>
          <label>
            New permanent password
            <input
              type="password"
              autoComplete="new-password"
              placeholder="Enter new permanent password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              disabled={submitting}
              required
            />
          </label>

          <button
            type="submit"
            className="add-location-button"
            disabled={submitting}
          >
            {submitting ? 'Updating password...' : 'Set Password & Sign In'}
          </button>

          <button
            type="button"
            className="admin-signout-btn"
            onClick={handleCancelChallenge}
            disabled={submitting}
          >
            Cancel
          </button>
        </form>
      )}
    </div>
  )
}

export default CognitoSignInForm
