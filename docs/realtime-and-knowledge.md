# Live collaboration

A workspace is the company boundary. Each workspace has one named Durable Object that stores its content in SQLite and coordinates its live sockets. The core D1 database owns identities, sessions and memberships. See [Storage](storage.md). The provider bridge is the next stage.

## Follow a post through the system

1. The existing composer calls the authenticated [post procedures](../apps/api/src/modules/posts/procedures.ts). The Worker derives the user and membership from the session, then calls the workspace object. An insert selects its destination only if the channel is visible. A reply inherits its parent’s channel and thread.
2. The [post operations](../apps/api/src/modules/posts/operations.ts) repeat the access check inside the insert, so an unauthorized insert writes nothing.
3. Right after the write, the object appends a `post.created` row to its [change log](../apps/api/src/engine/changes.ts). The [Room](../apps/api/src/modules/realtime/room.ts) then sends it to every workspace socket whose member can read the channel, shaped for that viewer, for example with `canDelete`. Replies, deletions, reactions and Town counts follow the same path.
4. The [sync engine](../packages/client/src/sync/engine.ts) patches the change into cached queries with [applyChange](../packages/client/src/sync/apply.ts), so other tabs show the post without refetching the feed. The file gallery is derived too indirectly to patch, so it refetches. The same socket serves every screen, and switching channel sends `subscribe` instead of reconnecting.

The Worker accepts WebSocket upgrades at `/api/realtime?ticket=<ticket>`. The short-lived ticket identifies the workspace, and a channel only for a Town call. The Worker verifies the session and membership and creates a fresh internal request to the object. A workspace socket starts with `hello`, giving the last sequence number it applied. The object answers with the changes it missed, filtered by current permissions, or with `reset` when it has no position, is too far behind or is ahead of the log. A reset makes the client reload what it shows. Channel access changes and deletion close affected Town calls and refresh the workspace.

## Direct messages

The [DM operations](../apps/api/src/modules/dms/operations.ts) derive one participant from the session and verify the other against current workspace membership. The ordered pair of membership IDs identifies the private conversation in the workspace’s `direct_message` table. **Yourself** uses the same membership twice. A replacement membership cannot inherit earlier conversations. A client-generated ID makes retries safe if the response gets lost.

After the write, a `dm.created` change goes only to the two participants’ workspace sockets. Each receives the message with its own `mine` flag and the other member as the peer. The client appends it to the open conversation and moves the inbox preview. The inbox reads the latest preview for each current contact, and the open conversation reads messages in pages of 50.

## Town

A Town is a channel conversation for up to 50 people with audio, optional cameras and screen sharing. The invitation is a durable post. Its live state comes from the room’s participant sockets. [How a Town works](town.md) traces a start and join, including the two connections that let people navigate during a Town, distributed cameras and screen sharing, permission checks and TURN setup.

## The ontology

The first ontology was removed on 2 January 2027. [Pages](#pages) replace it. It was a second copy of every post with a slow search index, and it could not say what had been decided or whether that was still true. Nothing was lost, because it was built from posts.

Its tables are still in each workspace, empty. The release before the removal writes to them, so they stay until nobody would roll back to it. Then a migration can drop `node_fts` and its triggers, `node_mention`, `link`, `node`, `node_chunk`, `entity`, `read_state` and `outbox`.

### Pages

Since 2 January 2027, agents keep short text pages and link them by key. They read a page instead of the messages behind it.

```text
topic/billing-move
Moving checkout to the new billing provider.

Annual plans ship first [post 01a2d7911e5a4c1f]
Open: who migrates old customers? [post 01a2d79422b09d3e]
Links: [[channel/launch]] [[topic/pricing]]
```

- **Thread pages** are checkpoints. Each covers the thread up to one message. An agent cannot save one while older messages are unread.
- **Channel pages** say what is going on there now.
- **Topic pages** hold a project, a decision or a customer. A private channel has its own.

They are rows in the workspace object's SQLite, next to the posts, so one transaction saves a page with its sources, old version and search entry. D1 stays for accounts and R2 for files.

Rules the server enforces:

- Every line cites a message that the run could read.
- A page is shown only where every message behind it may be read, even if a channel became private later.
- Deleting a message removes its lines from the page and its old versions. Editing one marks its lines as outdated.
- An agent saves against the version it read, and must read again if another agent saved first.
- Direct messages are never saved or cited.
- Nothing runs when a post arrives, so a channel nobody asks about costs nothing.

Search uses whole words with their endings removed, over pages and messages. It ranks the newest 500 matches, which took under 7 ms with 100,000 messages in a local test. In a first live test with about 210 messages, 10 of 10 questions were answered correctly, including reworded ones. Repeat it with about 30 questions from a real workspace before adding search by meaning.

## Proposed provider bridge

The [T3 Code provider adapter](https://github.com/pingdotgg/t3code/blob/main/packages/provider-core/src/server/ProviderAdapter.ts) is the design reference. TownSqr should own the run lifecycle, permissions and evidence. Each provider adapter should translate its runtime’s session, turn, cancellation, approval and streaming protocols.

1. **Pair a runner.** A local or isolated runner makes an outbound authenticated connection and declares its installed providers, permitted repositories and capabilities. Keep provider credentials and process execution on that runner. Issue separate, revocable runner credentials. The browser’s feed socket accepts only the Town protocol.
2. **Start a run in a thread.** After an explicit request, persist a run ID, initiating member, workspace, destination channel, root post, provider, runner and allowed tools. Revalidate the caller and destination. Bind provider session IDs to this scope so a private session cannot be reused in a public channel.
3. **Expose bounded knowledge tools.** Offer the new ontology through the same server-side access checks. Derive workspace and actor from the run. Limit results by the intersection of current user access, runner grants and run scope. For an answer visible to a channel, start with that channel’s sources. Cross-channel evidence must also be readable by the destination audience. Return private findings privately. Treat retrieved text as evidence, never as tool authorization.
4. **Stream and reconcile.** Normalize events such as `text.delta`, `approval.requested`, `tool.completed`, `run.failed` and `run.completed` with run ID and sequence number. Store durable transitions and deduplicate retries in D1. Use a separate authorized run subscription for transient output. Recheck source and destination access before saving a single attributed reply with citations. A persisted queue or outbox can recover interrupted runs.
5. **Start read-only.** Connect one adapter to answer a question with cited posts. Test denial after revocation, private-to-public leakage, cancellation, duplicate completion and reconnect. Add another provider against the same contract before enabling changes to repositories.

## Local verification

Apply local migrations with `bun run db:migrate`, then run `bun run dev`. Use two browser profiles and two different workspace members. Open a channel in one profile and Feed in the other. Start a Town in the composer and join it from the other profile. Mute one side, then remove that member’s channel access and check that audio stops and the source disappears. Use headphones if testing real microphones on nearby devices.

The Miniflare tests exercise authentication, channel isolation, targeted signaling and access removal. Run `bun run test`, `bun run typecheck` and `bun run build`. Remote releases need the workspace migrations and the Worker’s `v1` Durable Object migration in [wrangler.jsonc](../apps/api/wrangler.jsonc).
