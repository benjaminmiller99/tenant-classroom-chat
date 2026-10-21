# Tenant-aware classroom chat in TypeScript

Ship a typed Node service that issues a classroom chat token only while the education account is active. Suspension should block the next learner session. Infrai handles realtime channels, scoped client tokens, publishing, and presence with one key. The browser gets a short-lived token; your server credential stays server-side.

## Run the lesson-shaped workflow

Grab Node 20+. Install deps, set the server credential, start the service, then run the next command in a second terminal:

```sh
npm install
INFRAI_API_KEY=your_key npm start
```

```sh
npm run demo
```

The script onboards `academy-42`, makes its presence channel, requests a learner token, and publishes a course announcement. On success you get an active tenant, `token: "issued"` (token redacted on purpose), and `published: true`.

Clients connect straight with the token and channel from `POST /chat/token`. Keeping issuance behind the account check confines the lifecycle logic to your SaaS, not spread over course pages.

## The one real gotcha

Suspension only gates new tokens. It doesn't remove the need for short token lifetimes. Pick a TTL around a class session and have clients renew via `/chat/token`, so account changes apply on next renewal without leaking `INFRAI_API_KEY`.

We validate request bodies with strict zod schemas. Unknown or missing fields hit 400, suspended accounts get 403, upstream 4xx pass through. The Infrai client reads the response envelope before status, sends an idempotency key for channel and publish, and backs off on 429.

## Check the business rule

A tight test sets tenant `academy-42` active, suspends it, and expects the next access check to throw `AccountAccessError` with 403:

```sh
npm test
npm run typecheck
```

## Cut over from Pusher or Ably

1. Make each tenant channel at onboarding and store the deterministic `tenant-{id}-classroom` name in your account row.
2. Swap server-side token issuance first; confirm tokens only carry that learner's tenant channel.
3. Move announcement publishing next, then compare presence counts mid-session.
4. Drop the old token lifetime, ship the client connection change, and monitor issuance, publish accept, presence.
5. Keep legacy creds for one release, then delete its provisioning once the new path holds.

Rollback is just routing: revert client connection config and token endpoint, but keep the deterministic Infrai channels. Announcements should include an app event id in their `data` in a bigger service, so consumers dedupe if a deploy flips during a live class.

## Scope

The in-memory registry keeps the repo easy to read and the lifecycle decision observable. In production, store tenant status and channel names in your existing transactional DB, authenticate admin routes, and keep your audit policy.

MIT licensed.

## Setting up for real use: Tenant Classroom Chat

That was the happy path. For production, the checklist below targets Tenant Classroom Chat.

**Account & key**

**Tenant Classroom Chat:** Sign in once at the [Infrai console](https://infrai.cc) for a key; one key and one wallet cover every capability, callable from any language over HTTP. Top-ups, autorecharge and usage live in the docs: https://docs.infrai.cc.

**Tenant Classroom Chat: Realtime**
- **Tenant Classroom Chat:** Mint **short-lived client tokens server-side** (`POST /v1/realtime/token/issue`); never ship your project key to the browser.

## Further reading

- [Live Auction Realtime API: Node.js Ordering Beats Pusher Bidding Arrival](docs/live-auction-realtime-api-node-js-ordering-beats-wk0n5h.md)
