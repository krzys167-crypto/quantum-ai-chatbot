import {
  exchangeCode,
  getGoogleConfig,
  getGoogleEmail,
  PROVIDER_SCOPES,
} from '../lib/google.js';
import { getAdminClient } from '../lib/supabaseAdmin.js';
import {
  clearOAuthStateCookie,
  readOAuthStateCookie,
  verifyOAuthState,
} from '../lib/oauthState.js';

function queryString(value) {
  return typeof value === 'string' ? value : '';
}

function redirectHome(res, home, params) {
  const query = new URLSearchParams(params).toString();
  const base = home || '/';
  return res.redirect(`${base}${base.includes('?') ? '&' : '?'}${query}`);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).send('Method not allowed');

  const cookieValue = readOAuthStateCookie(req, 'google');
  res.setHeader('Set-Cookie', clearOAuthStateCookie('google'));

  const { clientId, clientSecret, appUrl } = getGoogleConfig();
  const home = appUrl || '/';

  if (queryString(req.query?.error)) {
    return redirectHome(res, home, { connector_error: 'google_oauth_cancelled' });
  }

  const code = queryString(req.query?.code);
  const state = queryString(req.query?.state);
  if (!code || !state) {
    return redirectHome(res, home, { connector_error: 'google_oauth_callback_invalid' });
  }

  if (!clientId || !clientSecret || !appUrl) {
    return redirectHome(res, home, { connector_error: 'google_oauth_not_configured' });
  }

  try {
    const verified = verifyOAuthState({
      state,
      cookieValue,
      route: 'google',
    });
    if (!verified || !PROVIDER_SCOPES[verified.provider]) {
      return redirectHome(res, home, { connector_error: 'google_oauth_state_invalid' });
    }

    const provider = verified.provider;
    const redirectUri = `${appUrl}/api/connectors/google-callback`;
    const tokens = await exchangeCode({
      clientId,
      clientSecret,
      code,
      redirectUri,
      codeVerifier: verified.codeVerifier,
    });
    const accountEmail = await getGoogleEmail(tokens.access_token);
    if (!accountEmail) throw new Error('Google did not return an account email.');

    const admin = getAdminClient();
    const { data: existing, error: existingError } = await admin
      .from('connectors')
      .select('refresh_token')
      .eq('user_id', verified.userId)
      .eq('provider', provider)
      .maybeSingle();
    if (existingError) throw existingError;

    const refreshToken = tokens.refresh_token || existing?.refresh_token || null;
    if (!refreshToken) {
      throw new Error('Refresh token missing. Reconnect the Google account and approve offline access.');
    }

    const scopes = queryString(tokens.scope)
      .split(' ')
      .filter(Boolean);
    const { error: saveError } = await admin.from('connectors').upsert({
      user_id: verified.userId,
      provider,
      account_email: accountEmail,
      access_token: tokens.access_token,
      refresh_token: refreshToken,
      token_expires_at: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString(),
      scopes: scopes.length ? scopes : PROVIDER_SCOPES[provider],
      status: 'connected',
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,provider' });
    if (saveError) throw saveError;

    return redirectHome(res, home, { connected: provider });
  } catch (error) {
    console.error('Google OAuth callback failed:', error?.message || 'unknown error');
    return redirectHome(res, home, { connector_error: 'google_oauth_failed' });
  }
}
