import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOAuthState,
  verifyOAuthState,
} from '../api/lib/oauthState.js';

const secret = 'test-secret-that-is-at-least-thirty-two-bytes-long';
const now = 1_798_500_000_000;

function create(provider = 'gmail', route = 'google') {
  const issued = createOAuthState({ userId: 'user-123', provider, secret, now });
  return { ...issued, route };
}

test('accepts a signed state bound to the browser cookie and PKCE verifier', () => {
  const issued = create('gmail');
  const verified = verifyOAuthState({
    state: issued.state,
    cookieValue: issued.cookieValue,
    route: issued.route,
    secret,
    now: now + 1000,
  });

  assert.equal(verified.userId, 'user-123');
  assert.equal(verified.provider, 'gmail');
  assert.ok(verified.codeVerifier);
});

test('rejects a tampered state payload', () => {
  const issued = create('gmail');
  const tampered = issued.state.replace(/.$/, issued.state.endsWith('A') ? 'B' : 'A');
  assert.equal(verifyOAuthState({
    state: tampered,
    cookieValue: issued.cookieValue,
    route: issued.route,
    secret,
    now: now + 1000,
  }), null);
});

test('rejects a state for a different OAuth route/provider', () => {
  const issued = create('gmail');
  assert.equal(verifyOAuthState({
    state: issued.state,
    cookieValue: issued.cookieValue,
    route: 'microsoft',
    secret,
    now: now + 1000,
  }), null);
});

test('rejects missing or mismatched browser cookies', () => {
  const issued = create('gmail');
  assert.equal(verifyOAuthState({
    state: issued.state,
    cookieValue: '',
    route: issued.route,
    secret,
    now: now + 1000,
  }), null);
});

test('rejects expired state', () => {
  const issued = create('gmail');
  assert.equal(verifyOAuthState({
    state: issued.state,
    cookieValue: issued.cookieValue,
    route: issued.route,
    secret,
    now: now + 10 * 60 * 1000 + 1,
  }), null);
});

test('rejects a state signed with a different secret', () => {
  const issued = create('gmail');
  assert.equal(verifyOAuthState({
    state: issued.state,
    cookieValue: issued.cookieValue,
    route: issued.route,
    secret: 'different-secret-that-is-also-long-enough',
    now: now + 1000,
  }), null);
});

test('rejects an unsupported provider at issuance', () => {
  assert.throws(() => createOAuthState({
    userId: 'user-123',
    provider: 'unknown',
    secret,
    now,
  }));
});
