# Quantum AI Chatbot

A Vite/React application with a server-side Anthropic chat API and opt-in Google/Microsoft data connectors.

## Current capability and safety status

The app can search and read connected data and can create drafts and selected workspace content. This repository is **not yet production-approved**: deployment configuration, database grants and the CI result must be verified before release.

| Connector | Current supported capability |
|---|---|
| Gmail | Search/read, reversible single-message labels and archive actions, create drafts |
| Google Drive | Search and read files only |
| Google Docs | Read and create/update documents |
| Google Sheets | Read and create/update spreadsheets |
| Google Calendar | Read and create events without attendees |
| Outlook | Read mail |
| Excel / OneDrive | Read files |

The following external actions are deliberately blocked on the server until a separate, server-verified, single-use approval UI exists: sending/replying/forwarding email, bulk archive, moving mail to Trash, and calendar invitations. A model-generated `user_confirmed` boolean is not considered proof of human approval. The assistant must not claim any blocked action was completed.

## Security model

- Google and Microsoft OAuth use a signed, short-lived `state`, a browser-bound HttpOnly/SameSite cookie and PKCE.
- Set `OAUTH_STATE_SECRET` to a random secret of at least 32 bytes. Generate one with `openssl rand -hex 32`. The app fails closed when it is missing or too short.
- The `connectors` table stores OAuth access and refresh tokens for server-side connector calls. Browser roles are granted access only to non-secret metadata columns; row-level security continues to limit rows to the authenticated user. Server routes use the service-role client.
- Application-level envelope encryption of OAuth tokens is **not implemented**. Do not describe the tokens as application-encrypted.
- The tracked local `.env` file has been removed. Use `.env.example` as a template. Values prefixed with `VITE_` are browser-visible and must never contain service credentials.

The SQL privilege statements at the end of `supabase/connectors.sql` must be applied to the Supabase project before deploying this security change. This repository change does not execute SQL against a live database.

## Environment

Copy `.env.example` to `.env` for local development and supply values through the hosting provider in production.

Server-only variables:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ANTHROPIC_API_KEY`
- `APP_URL`
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
- `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET`
- `OAUTH_STATE_SECRET`

Browser-visible variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Register these exact redirect URIs with the OAuth providers:

- `${APP_URL}/api/connectors/google-callback`
- `${APP_URL}/api/connectors/microsoft-callback`

After narrowing OAuth scopes, users who previously granted broader scopes should revoke the old application grant at the provider and reconnect. Removing a scope from the request does not retroactively revoke a token already issued.

## Development

Requires Node.js 22 or later.

```bash
npm ci
npm run dev
npm test
npm run build
```

The `prebuild` script inflates the compressed source snapshot into `src/App.tsx` before Vite builds the client. Do not remove `src/App.tsx.zlib.b64` or its companion inputs unless the build process is intentionally redesigned.

## Database

Apply `supabase/connectors.sql` to the Supabase project. The connector token columns are intended for server-side access only. Browser reads should select only the approved metadata columns; direct `select(*)` must not reveal OAuth credentials.

## Release gate

Do not deploy until all of the following are true:

1. `OAUTH_STATE_SECRET` is configured in local and production environments.
2. The connector-column GRANT/REVOKE SQL has been applied and verified against the live database.
3. `npm test` and `npm run build` pass on the exact candidate commit.
4. OAuth callbacks have been exercised against both Google and Microsoft test applications.
5. The remaining limitation—no independent approval flow for outbound external actions—is accepted and documented.
