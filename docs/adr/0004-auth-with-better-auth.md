# Better Auth for Accounts

Email and password, username login via the username plugin, email verification and password reset, with an httpOnly session cookie, Drizzle adapter, mounted in NestJS on Fastify. OAuth is deferred. Mailpit catches mail in development; production SMTP is configuration. Sign-up requires an 18+ confirmation.

## Notes from implementation
Better Auth is mounted under `/api/auth/*`, and `AUTH_PUBLIC_URL` carries the `/api` prefix. A production start requires an https `AUTH_PUBLIC_URL` and refuses development placeholders. Passwords use Argon2id through Better Auth's `password.hash`/`verify` hooks. The session cookie is HttpOnly and `SameSite=Lax` (Lax because emailed links are cross-site navigations), `Secure` with the `__Secure-` prefix over https.
