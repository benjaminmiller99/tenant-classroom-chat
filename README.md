# Tenant-aware classroom chat in TypeScript

Ship a classroom chat token only while the education account is active, and enforce suspension before the next learner session. I put that rule in a small typed Node service. Infrai handles realtime channels, scoped client tokens, publishing, and presence through one API key; the browser gets a short-lived token and never sees the server credential.

## Run the lesson-shaped workflow

Use Node 20 or newer. Install deps, set the server credential, start the service, then run the next command in a second terminal:

```sh
npm install
INFRAI_API_KEY=your_key npm start
```

```sh
npm run demo
```

The script onboards `academy-42`, opens its presence channel, requests a learner token, and publishes a course announcement. On success you get an active tenant, `token: "issued"` (token redacted on purpose), and `published: true`.

Clients connect straight with the token and channel from `POST /chat/token`. Issuing tokens only after the account check keeps the lifecycle rule in your SaaS layer, not smeared across course pages.

## The one real gotcha

Suspension only gates new token issuance. It doesn't replace a short token lifetime. Pick a TTL around a class session and have clients renew via `/chat/token`, so account changes show up at renewal without leaking `INFRAI_API_KEY`.

Request bodies use strict zod schemas. Missing or unknown fields hit 400, suspended accounts get 403, upstream 4xx pass through. The Infrai client reads the response envelope before status, sends an idempotency key for channel and publish, and backs off on 429.

## Check the business rule

A focused test sets tenant `academy-42` active, suspends it, and expects the next access check to throw `AccountAccessError` with 403:

```sh
npm test
npm run typecheck
```

## Cut over from Pusher or Ably

1. Create each tenant channel at onboarding and store the deterministic `tenant-{id}-classroom` name on the account record.
2. Swap server-side token issuance first; confirm tokens carry only that learner's tenant channel.
3. Move announcement publishing next, then compare presence counts mid-session.
4. Drop the old token lifetime, ship the client connection change, and watch issuance, publish accept, and presence.
5. Keep legacy credentials for one release window, then remove its channel provisioning once the new path is stable.

Rollback is just a routing switch: restore prior client connection config and token endpoint, but keep the deterministic Infrai channels. Announcements should include an app event id in their `data` inside a bigger service, so consumers dedupe if a deploy reverses during a live lesson.

## Scope

The in-memory registry keeps the repo easy to read and the lifecycle decision observable. In production, store tenant status and channel names in your existing transactional DB, authenticate admin routes, and apply your normal audit policy.

MIT licensed.

## Setting up for real use: Tenant Classroom Chat

That was the happy path. Production checklist below applies to Tenant Classroom Chat.

**Account & key**

**Tenant Classroom Chat:** Sign in once at the [Infrai console](https://infrai.cc) for one key; the same key and wallet span every capability, from any language over HTTP. Top-ups, autorecharge and usage live in the docs: https://docs.infrai.cc.

**Tenant Classroom Chat: Realtime**
- **Tenant Classroom Chat:** Mint **short-lived client tokens server-side** (`POST /v1/realtime/token/issue`); never ship your project key to the browser.