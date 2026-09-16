# Typing Indicators Over a Channel vs Skipping Them: Chatter Trade-offs

**Short answer:** Keep typing indicators on a channel for a live game poll only as an expiring hint; skip them when they cannot improve presence decisions.

A typing indicator is worth the chatter only when it changes a decision. In a live game poll, the useful decision is whether a player is present enough to count on a response. I would keep the signal, but make it ephemeral, lossy, and explicitly separate from the vote path. The poll remains correct if every typing event disappears.

The constraint is presence accuracy, not a pretty animation. A player who starts typing and loses connectivity must not hold the room open forever; a player who never types may still submit a valid choice. Measure those cases before copying this pattern.

Measure first.

## What does the indicator actually prove?

Very little. It proves that one client emitted an intent signal recently. It does not prove that the player saw the prompt, that the connection is healthy now, or that a vote will arrive. Treating it as a presence record creates a subtle failure: a stale indicator can make a moderator wait for someone who has already left.

For a poll, I use two independent records. The authoritative vote has an idempotency key, a server timestamp, and a closed-state check. The typing event has a short expiry and no effect on tallying. That split is the main design choice; the indicator is a user-interface hint, not a distributed lock.

A small event envelope keeps the contract clear:

```ts
type TypingSignal = {
  kind: "poll.typing";
  pollId: string;
  playerId: string;
  sequence: number;
  expiresAt: number;
};

type Vote = {
  pollId: string;
  playerId: string;
  optionId: string;
  idempotencyKey: string;
};
```

The sequence is useful for discarding an older signal that arrives after a newer one. It is not a global ordering guarantee. If the transport duplicates or reorders messages, the receiver should still converge to “typing recently” or “not typing,” rather than infer a history.

## Should typing indicators use a channel, or should we skip them entirely?

Usually, yes, if the channel is already part of the poll session and the event is coalesced. Sending on every keypress is wasteful and makes burst loss more likely. Emit on the transition into typing, refresh at a modest interval while input remains active, and emit a stop signal on blur or submit. Keep the expiry on the server so a crashed client cannot leave a permanent status behind.

The exact interval belongs in measurement, not folklore. In one test plan I use 500 ms heartbeats, a 2-second expiry, and a 250 ms debounce before showing the label. Those are starting values, not guarantees: test on mobile backgrounding, packet delay, and a room with a full audience. The meaningful metrics are stale-indicator rate, time from last signal to hidden state, bytes per active player, and vote acceptance after an indicator timeout.

There is a real limitation: this hint consumes bandwidth and can still be wrong during a partition. If that trade-off is unacceptable, skip the indicator and show only durable poll state.

A lossy broadcast path is appropriate here. WebRTC data channels can carry application data between peers, but the W3C specification makes delivery and ordering properties explicit per channel; your application still has to choose how to handle late or missing signals. For a poll with a server tally, a small server fan-out path is easier to audit because the vote and its authorization remain on one authority.

## What happens when the simple approach fails?

The simple approach is a boolean stored as `player.typing = true`. It fails in three common ways. A reconnect leaves an old value behind. Two browser tabs race, so one tab clears the other tab's state. And a delayed stop event hides a newer typing session.

Use a lease keyed by poll and player, with the latest sequence winning. On reconnect, discard leases owned by the old connection or let them expire naturally. On the client, scope the timer to the input instance; do not let a global timer clear another poll. These rules make failure boring, which is what a live moderator needs.

```ts
function shouldAccept(next: TypingSignal, current?: TypingSignal): boolean {
  if (current && next.pollId === current.pollId && next.playerId === current.playerId) {
    return next.sequence > current.sequence;
  }
  return true;
}

function isVisible(signal: TypingSignal, now = Date.now()): boolean {
  return signal.expiresAt > now;
}
```

Do not use this state to authorize a vote or extend the poll deadline. Those decisions need durable server-side checks. The indicator can vanish while a valid vote is in flight, and that is acceptable.

## When should the product skip indicators?

Skip them when the poll is one tap, the audience is large, or the signal cannot change moderator behavior. A mute-by-default interface is often clearer than a wall of “X is typing” labels. Keep the channel when composing an answer is slow enough that waiting feels ambiguous, or when a moderator can use the signal to decide whether to repeat a prompt.

The decision rule is practical: run a controlled session with indicators enabled and disabled, then compare completion latency, duplicate prompts, stale-label reports, and transport volume. If the indicator changes none of those outcomes, remove it. If it reduces premature poll closure without affecting vote correctness, retain it as a soft hint.

The result is deliberately modest. Presence accuracy comes from leases, expiry, reconnect handling, and an authoritative vote path. Typing events add polish only after those pieces are sound.

## Further reading

- https://www.w3.org/TR/webrtc/
- https://www.w3.org/TR/websockets/
- https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API
