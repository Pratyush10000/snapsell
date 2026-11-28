import { OAuth2Client } from 'google-auth-library'

export function createGoogleVerifier(clientId) {
  if (!clientId) throw new Error('A Google client ID is needed')
  const client = new OAuth2Client()
  return async (credential) => {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId })
    return ticket.getPayload()
  }
}
