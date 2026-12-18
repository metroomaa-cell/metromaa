# Server upgrade notes

Keep application changes in the tracked source files in this repository. Do not edit `dist/`, generated Vite assets, or a live release directory by hand; regenerate build output from source during deployment. Persistent store data and runtime secrets must stay outside Git.

## Authenticated inbound mail

The mail pipe and Node API must receive the same `MAIL_INBOUND_TOKEN` environment variable. Use a randomly generated value with at least 32 characters, store it in the process manager's protected environment (not in Git, frontend code, or a committed `.env`), and pass it to both the API service and the Postfix `inbound_pipe.js` process. The pipe signs the exact JSON body with HMAC-SHA256. If the variable is missing, the API rejects the request; the pipe keeps the existing direct-to-persistent-store fallback, but HR auto-processing remains disabled.

When adding another inbound provider, verify its signature at that provider's boundary and set `senderAuthenticated` only after validating a trusted DKIM/SPF/DMARC result. A user-supplied `From` header or an unsigned `Authentication-Results` header is not proof of identity. Until that verification exists, mail is stored for a person to review and Saika must not auto-reply or alter HR records from it.

## Admin UI and Saika

Keep email sanitization in `web/src/emailSecurity.ts` and reuse it anywhere untrusted mail HTML is rendered or printed. Saika chat is read-only; state-changing controls must keep a separate review/confirmation step and matching server-side role checks.
