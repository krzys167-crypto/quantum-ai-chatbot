import { MS_PROVIDER_SCOPES, getMicrosoftConfig, buildMicrosoftAuthUrl } from '../lib/microsoft.js';
import { getUserFromAuthHeader } from '../lib/supabaseAdmin.js';
import { createOAuthState, serializeOAuthStateCookie } from '../lib/oauthState.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const user = await getUserFromAuthHeader(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const provider = (req.query?.provider || 'outlook').toString();
    if (!MS_PROVIDER_SCOPES[provider]) {
      return res.status(400).json({ error: `Unknown Microsoft provider: ${provider}` });
    }

    const { clientId, clientSecret, appUrl, tenant } = getMicrosoftConfig();
    if (!clientId || !clientSecret || !appUrl) {
      return res.status(500).json({
        error: 'Microsoft connector is not configured. Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET (and APP_URL) in Vercel env.',
      });
    }

    const redirectUri = `${appUrl}/api/connectors/microsoft-callback`;
    const oauthState = createOAuthState({ userId: user.id, provider });
    res.setHeader('Set-Cookie', serializeOAuthStateCookie('microsoft', oauthState.cookieValue));

    const url = buildMicrosoftAuthUrl({
      clientId,
      redirectUri,
      scopes: MS_PROVIDER_SCOPES[provider],
      state: oauthState.state,
      codeChallenge: oauthState.codeChallenge,
      tenant,
    });

    return res.status(200).json({ url });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Failed to start Microsoft OAuth' });
  }
}
