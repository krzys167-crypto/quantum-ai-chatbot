import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_CLOCK_SKEW_MS = 30 * 1000;

const PROVIDERS_BY_ROUTE = {
  google: ['gmail', 'google_drive', 'google_docs', 'google_sheets', 'google_calendar'],
  microsoft: ['outlook', 'excel'],
};

function resolveSecret(secret) {
  const value = secret ?? process.env.OAUTH_STATE_SECRET;
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') < 32) {
    throw new Error('OAUTH_STATE_SECRET must contain at least 32 bytes.');
  }
  return value;
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left), 'utf8');
  const b = Buffer.from(String(right), 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function cookieName(route) {
  if (!Object.hasOwn(PROVIDERS_BY_ROUTE, route)) {
    throw new Error('Unsupported OAuth route.');
  }
  return `quantum_oauth_${route}_state`;
}

export function createOAuthState({ userId, provider, secret, now = Date.now() }) {
  const allowed = Object.values(PROVIDERS_BY_ROUTE).flat();
  if (typeof userId !== 'string' || !userId.trim() || userId.length > 200) {
    throw new Error('A valid userId is required for OAuth state.');
  }
  if (!allowed.includes(provider)) {
    throw new Error('Unsupported OAuth provider.');
  }
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new Error('Invalid OAuth state timestamp.');
  }

  const key = resolveSecret(secret);
  const nonce = randomBytes(32).toString('base64url');
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  const claims = {
    v: 1,
    userId,
    provider,
    nonce,
    codeChallenge,
    issuedAt: now,
    expiresAt: now + STATE_TTL_MS,
  };
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = createHmac('sha256', key).update(payload).digest('base64url');
  const cookieValue = Buffer.from(JSON.stringify({ nonce, codeVerifier }), 'utf8').toString('base64url');

  return {
    state: `${payload}.${signature}`,
    cookieValue,
    codeChallenge,
  };
}

export function verifyOAuthState({
  state,
  cookieValue,
  route,
  secret,
  now = Date.now(),
}) {
  const key = resolveSecret(secret);
  const allowedProviders = PROVIDERS_BY_ROUTE[route];
  if (!allowedProviders || typeof state !== 'string' || typeof cookieValue !== 'string') {
    return null;
  }

  const parts = state.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  const [payload, signature] = parts;
  const expectedSignature = createHmac('sha256', key).update(payload).digest('base64url');
  if (!safeEqual(signature, expectedSignature)) return null;

  let claims;
  let cookie;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    cookie = JSON.parse(Buffer.from(cookieValue, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (
    claims?.v !== 1 ||
    typeof claims.userId !== 'string' ||
    !claims.userId.trim() ||
    claims.userId.length > 200 ||
    !allowedProviders.includes(claims.provider) ||
    typeof claims.nonce !== 'string' ||
    typeof claims.codeChallenge !== 'string' ||
    !Number.isSafeInteger(claims.issuedAt) ||
    !Number.isSafeInteger(claims.expiresAt)
  ) {
    return null;
  }

  if (
    claims.issuedAt > now + MAX_CLOCK_SKEW_MS ||
    claims.expiresAt <= now ||
    claims.expiresAt <= claims.issuedAt ||
    claims.expiresAt - claims.issuedAt > STATE_TTL_MS
  ) {
    return null;
  }

  if (
    typeof cookie?.nonce !== 'string' ||
    typeof cookie?.codeVerifier !== 'string' ||
    cookie.codeVerifier.length < 43 ||
    cookie.codeVerifier.length > 128 ||
    !safeEqual(cookie.nonce, claims.nonce)
  ) {
    return null;
  }

  const actualChallenge = createHash('sha256')
    .update(cookie.codeVerifier)
    .digest('base64url');
  if (!safeEqual(actualChallenge, claims.codeChallenge)) return null;

  return {
    userId: claims.userId,
    provider: claims.provider,
    codeVerifier: cookie.codeVerifier,
  };
}

function shouldUseSecureCookie() {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
}

export function serializeOAuthStateCookie(route, value) {
  const secure = shouldUseSecureCookie() ? '; Secure' : '';
  return `${cookieName(route)}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(STATE_TTL_MS / 1000)}${secure}`;
}

export function clearOAuthStateCookie(route) {
  const secure = shouldUseSecureCookie() ? '; Secure' : '';
  return `${cookieName(route)}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`;
}

export function readOAuthStateCookie(req, route) {
  const name = cookieName(route);
  const parsed = req?.cookies?.[name];
  if (typeof parsed === 'string') {
    try {
      return decodeURIComponent(parsed);
    } catch {
      return null;
    }
  }

  const header = String(req?.headers?.cookie || '');
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0 || part.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}
