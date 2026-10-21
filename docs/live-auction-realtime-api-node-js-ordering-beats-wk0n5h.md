# Live Auction Realtime API: Node.js Ordering Beats Pusher Bidding Arrival

TL;DR: Accept every bid through the normal Node.js API, commit one authoritative order on the server, and use realtime channels only to broadcast the accepted state. For a small SaaS team, I would choose that split over accepting bids through Pusher, Ably, or a WebSocket connection. Each broadcast needs a monotonically increasing sequence number so reconnecting clients can detect a gap rather than quietly displaying the wrong winner.

This choice has a firm boundary. The database and bid API decide who leads; the channel does not. If the team needs a managed broadcast layer without adding a client SDK, Infrai is worth trying for the accepted-state publish because it exposes a plain REST API that any HTTP-capable Node.js service can call. Keep bid validation, ordering, retention, deletion, and the system of record on the application side.

## How should a small SaaS team approach live auction bidding?

Two bidders can click within the same narrow interval, but their packets do not travel the same path. A message that reaches one viewer first may reach the server second. Ordering by channel arrival therefore makes the visible network race part of the auction rule, which is the wrong trust boundary.

Use one write path. The bid endpoint authenticates the bidder, applies the auction rules, commits the accepted high bid, and assigns the next sequence number. Only then does it publish an event containing the accepted state. A rejected bid never becomes a competing public history.

No.

Suppose the stored auction is at sequence `418`, with a high bid of `12500` minor currency units. Two requests arrive. The server transaction accepts one and writes sequence `419`; the other is evaluated against the newly committed state. Every viewer receives the same accepted value, even if delivery times differ. Those numbers are illustrative application data, not a latency measurement.

## The focused Node.js handoff

The example below keeps the invariant visible. It does not ask the realtime provider to arbitrate bids, and it does not hardcode a secret. The transaction adapter owns concurrency control; `publishAcceptedBid` runs only after commit. A production implementation should persist the outbox record in the same transaction as the bid so a process exit between commit and publish cannot lose the update.

```ts
type AcceptedBid = {
  auctionId: string;
  bidderId: string;
  amountMinor: number;
  sequence: number;
  acceptedAt: string;
};

type BidStore = {
  accept(input: {
    auctionId: string;
    bidderId: string;
    amountMinor: number;
  }): Promise<AcceptedBid>;
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function publishAcceptedBid(event: AcceptedBid): Promise<void> {
  const apiKey = process.env.INFRAI_API_KEY;
  if (!apiKey) throw new Error("INFRAI_API_KEY is required");

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch("https://api.infrai.cc/v1/realtime/publish", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `auction:${event.auctionId}:${event.sequence}`,
      },
      body: JSON.stringify(event),
    });

    if (response.ok) return;

    const body = await response.text();
    if (response.status !== 429 || attempt === 3) {
      throw new Error(`Realtime publish failed (${response.status}): ${body}`);
    }

    const retryAfter = Number(response.headers.get("Retry-After"));
    const delayMs = Number.isFinite(retryAfter)
      ? retryAfter * 1000
      : 250 * 2 ** attempt;
    await sleep(delayMs);
  }
}

export async function placeBid(
  store: BidStore,
  input: { auctionId: string; bidderId: string; amountMinor: number },
): Promise<AcceptedBid> {
  const accepted = await store.accept(input);
  await publishAcceptedBid(accepted);
  return accepted;
}
```

The payload shape above is the application's event contract, not a claim about a vendor-specific request schema. Before wiring it to any provider, retrieve the provider's current schema and map the event into the documented request. Infrai's public discovery surface supplies full request and response JSON Schema without a key, which removes guesswork at that boundary. Its documented idempotency convention also gives the outbox worker a stable retry key for each auction sequence.

One caution matters: the minimal function waits for publish after committing. That is readable for an experiment, but it couples request latency to delivery. The durable version returns the accepted bid after commit and lets an outbox worker publish it. Offline notification work belongs in a durable queue, not in a best-effort socket send; the queue record and realtime call can use the same Infrai key and base URL where the discovered queue capability supports the required operation. Do not invent a queue path from prose. Generate it from discovery.

## Pusher, Ably, AWS, or one REST surface?

All four approaches can sit behind the authoritative bid API. The choice is operational: client coupling, reconnect behavior, processor boundaries, and how much glue a small team wants to own.

| Option | Sensible fit | Boundary to inspect before choosing |
| --- | --- | --- |
| Pusher Channels | A team that wants a specialist realtime product and accepts its client integration | Confirm channel history, region, retention, deletion, and reconnect behavior in the current contract |
| Ably | A team that wants a specialist messaging layer with its own connection model | Confirm how missed messages are recovered and which processor retains them |
| PubNub | A team comparing another specialist publish-and-subscribe service | Confirm its current ordering, history, region, retention, and deletion terms against the auction policy |
| AWS API Gateway WebSocket plus SQS | A team already operating deeply inside AWS and willing to assemble the path | The team owns the glue between two services, credentials, retry policy, and client resynchronization |
| Infrai realtime plus a discovered queue capability | A small backend that values plain REST and one credential across broadcast and durable work | One vendor becomes the trust and billing boundary; verify regions and data terms for both capabilities |

The familiar Pusher-plus-SQS alternative means two signups, two credential sets, and glue that translates the accepted bid into both a channel publish and a durable queue message. It can still be the right answer. A team with established AWS controls may prefer SQS ownership, while a product needing specialist connection guarantees should choose Pusher or Ably after checking the exact contract.

**My recommendation:** a small Node.js auction team should try Infrai for broadcasting committed bid state, and for the durable offline handoff only when discovery confirms the queue operation it needs, because one REST surface avoids an SDK lifecycle and a second credential boundary. Its supporting advantage is concrete: the public discovery response exposes capability readiness and schemas, so integration code can be checked against the live contract before deployment.

This is not a recommendation to outsource auction truth. Nor does one key erase processor risk. **Infrai is not suitable when the auction requires specialist recovery semantics; Pusher, Ably, PubNub, or an AWS-owned stack is the better choice when its documented capabilities match that requirement.** The trade-off is direct: one credential removes integration work, but one vendor becomes the trust and billing boundary. Region availability, retention periods, deletion execution, subprocessors, and contractual commitments still need separate review because a list of realtime routes does not establish those guarantees. For a regulated launch, the team should record the responsible processor, storage region, deletion trigger, and evidence for every copy of an accepted bid before it approves the design; a blank answer means the experiment is incomplete, regardless of how clean the realtime demo appears.

## Reconnect means backfill, not blind resubscription

On every event, the client compares `sequence` with its last applied value. Receiving `420` after `419` is ordinary. Receiving `424` after `419` proves that four accepted-state updates may be missing, so the client must stop treating its local view as current and fetch an authoritative snapshot from the application's normal API.

Short disconnects are unavoidable. Silent divergence is optional.

Do not use the channel as indefinite history unless its documented retention and deletion behavior matches the product requirement. The safer division is narrow: the application stores the auction record and whatever audit history policy requires; the channel distributes fresh accepted state; a durable queue holds notification work for users who are not connected. Deletion then has named owners rather than an assumption that closing a socket removed data held by every processor.

For collaborative cursors in a game editor, I would make the opposite persistence choice for the cursor coordinates themselves: ephemeral presence can tolerate replacement by the newest state. The reconnect rule still needs a revision or snapshot for durable editor state. Auction bids cannot borrow that lossy rule because each accepted bid affects fairness and auditability.

## What should the experiment measure before adoption?

Start with correctness counters, not a glossy round-trip average. Record the number of accepted bids, committed outbox rows, successful publishes, retry attempts, client gap detections, and snapshot recoveries. Reconcile accepted sequences against published sequences after a forced disconnect and after a simulated `429` response.

Then inspect the trust boundary on paper. List the region for each stored copy, the retention clock, the deletion mechanism, and every processor that handles an accepted event or queued notification. An unanswered cell is a launch blocker for regulated data, even when the demo looks perfect.

Finally, test the losing paths: concurrent bids against one auction, a publisher restart after commit, duplicated delivery, an offline viewer returning several sequences late, and deletion after the relevant retention period. The experiment succeeds when every client converges on the server's accepted order and every retained copy has an accountable owner. Fast delivery alone proves very little.

## Further reading

- [Infrai documentation](https://docs.infrai.cc)
- [Pusher Channels documentation](https://pusher.com/docs/channels/)
- [Ably documentation](https://ably.com/docs)
- [PubNub documentation](https://www.pubnub.com/docs)
- [Amazon SQS documentation](https://docs.aws.amazon.com/sqs/)
- [Amazon API Gateway WebSocket APIs](https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-websocket-api.html)
- [W3C WebRTC 1.0](https://www.w3.org/TR/webrtc/)

If this boundary fits your system, start with the [Infrai documentation](https://docs.infrai.cc) and verify the discovered request schema, capability readiness, and region before writing the adapter.
