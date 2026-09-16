# Tenant-aware classroom chat in TypeScript

The decision is simple: issue a classroom chat token only while the education customer account is active, and make suspension take effect before another learner session begins. This example puts that decision in a small typed Node service, while Infrai supplies realtime channels, scoped client tokens, publishing, and presence through one API key; the browser receives the short-lived token, never the server credential.

## Run the lesson-shaped workflow

Use Node 20 or newer. Install dependencies, provide the server-side credential, start the service, then run the second command in another terminal:

```sh
npm install
INFRAI_API_KEY=your_key npm start
```

```sh
npm run demo
```

The demo onboards `academy-42`, creates its presence channel, asks for a learner token, and publishes a course announcement. Its successful output has an active tenant, `token: "issued"` (the demo deliberately redacts the token), and `published: true`.

Client applications connect directly with the issued token and channel returned by `POST /chat/token`. Keeping token issuance behind the account check means the lifecycle rule remains in the SaaS service instead of being scattered across course pages.

## The one real gotcha

Suspension controls new token issuance; it does not replace your normal short token lifetime. Choose a TTL that matches a class session, and have clients renew through `/chat/token`, so an account change is observed at the next renewal without exposing `INFRAI_API_KEY`.

Request bodies are strict zod schemas. Unknown or missing fields receive a 400 response, suspended accounts receive 403, and ordinary upstream rejections retain their 4xx status. The Infrai client decodes the response envelope before interpreting status, sends an idempotency key for channel creation and publishing, and backs off on 429 responses.

## Check the business rule

The focused test starts with input tenant `academy-42` in the active state, suspends it, and expects the next access decision to raise `AccountAccessError` with status 403:

```sh
npm test
npm run typecheck
```

## Cut over from Pusher or Ably

1. Create each tenant channel during onboarding and keep the deterministic `tenant-{id}-classroom` name in your account record.
2. Replace server-side token issuance first; verify that tokens contain only the tenant channel required by that learner.
3. Move announcement publishing, then compare presence counts during a class session.
4. Lower the incumbent token lifetime, deploy the client connection change, and watch token issuance, publish acceptance, and presence.
5. Keep the incumbent credentials available for one release window, then remove its channel provisioning after the new path is stable.

Rollback is a routing change: restore the previous client connection configuration and token endpoint, while leaving the deterministic Infrai channels in place. Announcements should carry an application event identifier in their `data` in a larger service so consumers can deduplicate messages if a deployment is reversed during a live lesson.

## Scope

The in-memory registry keeps this repository readable and makes the lifecycle decision observable. A deployed SaaS service should store tenant status and channel names in its existing transactional database, authenticate admin routes, and apply its usual audit policy.

MIT licensed.

## Setting up for real use: Tenant Classroom Chat

Above is the happy path. The production checklist: The details below apply to Tenant Classroom Chat.

**Account & key**

**Tenant Classroom Chat:** Sign in once at the [Infrai console](https://infrai.cc) for a key; the same key and wallet span every capability, from any language over HTTP. Top-ups, autorecharge and usage live in the docs: https://docs.infrai.cc.

**Tenant Classroom Chat: Realtime**
- **Tenant Classroom Chat:** Mint **short-lived client tokens server-side** (`POST /v1/realtime/token/issue`); never ship your project key to the browser.

## Further reading

- [Typing Indicators Over a Channel vs Skipping Them: Chatter Trade-offs](docs/typing-indicators-over-a-channel-vs-skipping-them-gw2bcz.md)
