# Live collaboration and company knowledge

A workspace is the company boundary. Each workspace has one D1 database for durable content and one named Durable Object for live coordination. The core database owns identities, sessions and memberships. The provider bridge is the next stage.

## Follow a post through the system

1. The existing composer calls the authenticated [feed handler](../src/lib/feed.ts). The server derives the user and D1 binding from the session and membership. An insert selects its destination only if the channel is visible. A reply inherits its parent’s channel and thread.
2. A tagged post and all its concept references commit together in a [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch). The second statement captures the inserted ID once and skips an unauthorized insert. An untagged post needs just one write.
3. Only after commit does the Worker notify [WorkspaceRoom](../src/server/workspace-room.ts). The room checks the channel audience and sends a content-free `feed.changed` to eligible feed and channel sockets. Replies, deletions and reactions follow the same path. A failed notification leaves the write successful.
4. [useRoom](../src/hooks/use-room.ts) coalesces bursts and invalidates the signed-in user’s workspace queries. D1 reads apply current permissions and return viewer-specific reaction state. Reconnection forces a fresh read. Visible tabs reconcile about every two minutes, or every ten seconds while disconnected. These notifications are disposable and have no replay guarantee.

The Worker accepts same-origin WebSocket upgrades at `/api/realtime?workspace=<id>&channel=<id>`. Omitting the channel subscribes to the workspace feed. The Worker verifies the session and membership and creates a fresh internal request. Only the Worker binding can reach the room’s change endpoint. Channel access changes and deletion cause the room to disconnect affected viewers and refresh the workspace.

## Audio huddles

A channel has one small audio call with at most six participants. A tab requests microphone access only on an explicit start or join. The room checks the live session, membership, database identity and channel access before joining and rechecks active participants every minute. It allows one participant per member per channel. Observers see the count. Participants also see display names and mute state.

The room uses [hibernating WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/). Peer IDs and mute state are socket attachments. Each pair picks one offerer by comparing peer IDs. The room forwards [WebRTC negotiation messages](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Signaling_and_video_calling) only to the specified participant in the same call. Browsers exchange audio directly. Mute disables the local track. Leaving the channel, losing the socket or leaving the call closes peer connections and stops capture. A reconnect requires an explicit rejoin.

Use localhost or HTTPS. This prototype uses [Cloudflare’s public STUN service](https://developers.cloudflare.com/realtime/turn/). Direct peers can learn each other’s network addresses. Restrictive networks may require a [TURN relay](https://developers.cloudflare.com/realtime/turn/what-is-turn/). Add short-lived, server-issued TURN credentials before a wider rollout. A media forwarding service would reduce the number of streams per participant for larger rooms. TownSqr stores no audio, transcripts, SDP or ICE candidates in D1.

## What the ontology represents

The graph uses existing domain records and an indexed `post_concept` table. Queries return relationships together with their source. Follow a project across teams by opening a reference in the feed or filtering **Knowledge** by a concept, then opening the original discussion.

| Source | Relationship | Target |
| --- | --- | --- |
| Workspace | contains | Channel |
| Post or reply | inChannel | Channel in this workspace |
| Post or reply | authoredBy | Current workspace membership and display name, or the saved author name if unavailable |
| Reply | replyTo, threadId | Immediate parent and conversation root |
| Post or reply | mentions | Project, team, decision or topic |

For example, publish `[[team:Design]] chose [[decision:Use navy]] for [[project:Atlas]]` and reply `Shipping [[project:atlas]] on Friday`. Both messages refer to the same project. The first also provides evidence for a team and decision. Co-occurrence alone does not establish project ownership, approval or current policy.

[Reference parsing](../src/lib/ontology.ts) normalizes Unicode, whitespace and case. Identity is scoped by workspace, kind and normalized key. Each source retains its own label. Unknown kinds remain plain text. Existing untagged messages are searchable by text. The migration creates no inferred links or historical backfill.

[searchKnowledge](../src/lib/knowledge.ts) accepts a workspace plus optional term, concept, channel, thread and pagination cursor. The server selects visible, nondeleted posts before assembling author and concept links. Each page has up to 20 sources with timestamp, original body, thread, parent and a URL including a comment anchor when applicable. Post IDs are workspace-local. Use the workspace and post ID as the durable citation key because channel slugs can change.

Channel grants apply at read time. Soft deletion removes references in the same batch while preserving surviving replies. Hard deletion cascades. Text matching currently scans visible messages using SQLite substring matching. For larger datasets, add a text or vector index as a source of candidate IDs, recheck access in D1, then hydrate only the permitted sources. When adding explicit ownership or supersession, require the source ID, responsible actor, validity dates and a review state. Keep conflicting claims distinguishable.

## Proposed provider bridge

The [T3 Code provider adapter](https://github.com/pingdotgg/t3code/blob/main/packages/provider-core/src/server/ProviderAdapter.ts) is the design reference. TownSqr should own the run lifecycle, permissions and evidence. Each provider adapter should translate its runtime’s session, turn, cancellation, approval and streaming protocols.

1. **Pair a runner.** A local or isolated runner makes an outbound authenticated connection and declares its installed providers, permitted repositories and capabilities. Keep provider credentials and process execution on that runner. Issue separate, revocable runner credentials. The browser’s feed socket accepts only the huddle protocol.
2. **Start a run in a thread.** After an explicit request, persist a run ID, initiating member, workspace, destination channel, root post, provider, runner and allowed tools. Revalidate the caller and destination. Bind provider session IDs to this scope so a private session cannot be reused in a public channel.
3. **Expose bounded knowledge tools.** Offer `searchKnowledge`, concept lookup and thread reading through the same server-side access checks. Derive workspace and actor from the run. Limit results by the intersection of current user access, runner grants and run scope. For an answer visible to a channel, start with that channel’s sources. Cross-channel evidence must also be readable by the destination audience. Return private findings privately. Treat retrieved text as evidence, never as tool authorization.
4. **Stream and reconcile.** Normalize events such as `text.delta`, `approval.requested`, `tool.completed`, `run.failed` and `run.completed` with run ID and sequence number. Store durable transitions and deduplicate retries in D1. Use a separate authorized run subscription for transient output. Recheck source and destination access before saving a single attributed reply with citations. A persisted queue or outbox can recover interrupted runs.
5. **Start read-only.** Connect one adapter to answer a question with cited posts. Test denial after revocation, private-to-public leakage, cancellation, duplicate completion and reconnect. Add another provider against the same contract before enabling changes to repositories.

## Local verification

Apply local migrations with `bun run db:migrate`, then run `bun run dev`. Use two browser profiles and two different workspace members. Open a channel in one profile and Feed in the other. Publish the example above, follow the project link and reply. Join the same channel huddle in both profiles. Mute one side, then remove that member’s channel access and check that audio stops and the source disappears. Use headphones if testing real microphones on nearby devices.

The Miniflare tests exercise authentication, channel isolation, targeted signaling, access removal, concept indexing and source deletion. Run `bun run test`, `bun run typecheck` and `bun run build`. Remote releases need the workspace migrations and the Worker’s `v1` Durable Object migration in [wrangler.jsonc](../wrangler.jsonc).
