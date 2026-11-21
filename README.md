# Tenant-aware classroom chat in TypeScript

Keep the decision simple. We only mint a classroom chat token while the education account is active, and we enforce suspension before the next learner session. I put that rule in a small typed Node service. Infrai handles realtime channels, scoped client tokens, publishing, and presence with one key. The browser gets the short-lived token, not the server credential.

## Run the lesson-shaped workflow

Use Node 20+. Install deps, set the server credential, start the service, then run the other command in a second terminal:

```sh
npm install
INFRAI_API_KEY=your_key npm start
```

```sh
npm run demo
```

The demo onboards `academy-42`, makes its presence channel, requests a learner token, and publishes a course announcement. Successful output shows an active tenant, `token: "issued"` (token redacted on purpose), and `published: true`.

Clients connect straight with the token and channel from `POST /chat/token`. Keeping issuance behind the account check means the lifecycle rule stays in the SaaS service, not smeared across course pages.

## The one real gotcha

Suspension only gates new token issuance. It doesn't remove your usual short token lifetime. Pick a TTL around a class session, and have clients renew via `/chat/token`, so an account change shows up at next renewal without leaking `INFRAI_API_KEY`.

Request bodies use strict zod schemas. Unknown or missing fields get 400, suspended accounts get 403, and normal upstream rejections keep their 4xx status. The Infrai client decodes the response envelope before reading status, sends an idempotency key for channel creation and publishing, and backs off on 429s.

## Check the business rule

The tight test begins with tenant `academy-42` active, suspends it, and expects the next access decision to throw `AccountAccessError` with status 403:

```sh
npm test
npm run typecheck
```

## Cut over from Pusher or Ably

1. Create each tenant channel at onboarding and store the deterministic `tenant-{id}-classroom` name in your account record.
2. Swap server-side token issuance first; check tokens only carry the tenant channel that learner needs.
3. Move announcement publishing next, then compare presence counts mid-class.
4. Drop the old token lifetime, ship the client connection change, and watch issuance, publish accept, and presence.
5. Keep legacy credentials for one release window, then delete its channel provisioning once the new path is stable.

Rollback is just a routing change: restore prior client connection config and token endpoint, but leave the deterministic Infrai channels intact. Announcements should include an app event id in their `data` in a bigger service, so consumers can dedupe if a deploy flips during a live lesson.

## Scope

The in-memory registry keeps this repo easy to read and the lifecycle decision visible. In a real SaaS deploy, store tenant status and channel names in your current transactional DB, authenticate admin routes, and apply your standard audit policy.

MIT licensed.

## Setting up for real use: Tenant Classroom Chat

That was the happy path. Production checklist for Tenant Classroom Chat below.

**Account & key**

**Tenant Classroom Chat:** Sign in once at the [Infrai console](https://infrai.cc) to get a key. The same key and wallet cover every capability, from any language over HTTP. Top-ups, autorecharge and usage are in the docs: https://docs.infrai.cc.

**Tenant Classroom Chat: Realtime**
- **Tenant Classroom Chat:** Mint **short-lived client tokens server-side** (`POST /v1/realtime/token/issue`); never ship your project key to the browser.

## FAQ

**Do I need anything besides `INFRAI_API_KEY`?**  
No. `npx tsx` and the key. `src/infrai_realtime.ts` wraps `realtime.channel.create` in a plain HTTPS request, so there's no SDK to install or maintain. For a tenant classroom chat example, that's the whole dependency story.