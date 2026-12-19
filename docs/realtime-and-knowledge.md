# Live collaboration and company knowledge

A workspace is the company boundary. Each workspace has one D1 database for durable content and one named Durable Object for live coordination. The core database owns identities, sessions and memberships. The provider bridge is the next stage.

## Follow a post through the system

1. The existing composer calls the authenticated [post procedures](../apps/api/src/rpc/posts.ts). The server derives the user and D1 binding from the session and membership. An insert selects its destination only if the channel is visible. A reply inherits its parent’s channel and thread.
2. A tagged post and all its concept references commit together in a [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch). The second statement captures the inserted ID once and skips an unauthorized insert. An untagged post needs just one write.
3. Only after commit does the Worker notify [WorkspaceRoom](../apps/api/src/server/workspace-room.ts). The room checks the channel audience and sends a content-free `feed.changed` to eligible feed and channel sockets. Replies, deletions and reactions follow the same path. A failed notification leaves the write successful.
4. [useRoom](../apps/web/src/store/room.ts) coalesces bursts and invalidates the signed-in user’s workspace queries. D1 reads apply current permissions and return viewer-specific reaction state. Reconnection forces a fresh read. Visible tabs reconcile about every two minutes, or every ten seconds while disconnected. These notifications are disposable and have no replay guarantee.

The Worker accepts same-origin WebSocket upgrades at `/api/realtime?workspace=<id>&channel=<id>`. Omitting the channel subscribes to the workspace feed. The Worker verifies the session and membership and creates a fresh internal request. Only the Worker binding can reach the room’s change endpoint. Channel access changes and deletion cause the room to disconnect affected viewers and refresh the workspace.

## Direct messages

The [DM procedures](../apps/api/src/rpc/dms.ts) derive one participant from the session and verify the other against current workspace membership. The ordered pair of membership IDs identifies the private conversation in the workspace’s `direct_message` table. **Yourself** uses the same membership twice. A replacement membership cannot inherit earlier conversations. A client-generated ID makes retries safe if the response gets lost.

After commit, the room sends a content-free `dm.changed` event only to the participants’ workspace sockets. Each inbox reads the latest preview for each current contact. The open conversation reads messages in pages of 50. Reconnecting refreshes the inbox and conversation. Channel search, the feed and Ontology only read posts.

## Town

A Town is a channel conversation for up to six people with audio, optional cameras and screen sharing. The invitation is a durable post. Its live state comes from the room’s participant sockets. [How a Town works](town.md) traces a start and join, including the two connections that let people navigate during a Town, the media path, permission checks and TURN setup.

## What the ontology represents

The [Ontology page](../apps/web/src/routes/$workspace/ontology.tsx) builds a [graph](../packages/client/src/ontology-graph.ts) from the posts and replies the viewer can read. The graph connects entities that appear in the same source. It distinguishes authors from tagged people and uses the indexed `post_concept` table for projects, teams, decisions and topics. Select a line to see the posts behind it. Selecting a node runs a fresh search for that entity across accessible channels.

| Source | Relationship | Target |
| --- | --- | --- |
| Workspace | contains | Channel |
| Post or reply | inChannel | Channel in this workspace |
| Post or reply | authoredBy | Current workspace membership and display name, or the saved author name if unavailable |
| Post or reply | taggedPeople | Workspace members explicitly mentioned in the message |
| Reply | replyTo, threadId | Immediate parent and conversation root |
| Post or reply | mentions | Project, team, decision or topic |

For example, publish `[[team:Design]] chose [[decision:Use navy]] for [[project:Atlas]]` and reply `Shipping [[project:atlas]] on Friday`. Both messages refer to the same project. The first also provides evidence for a team and decision. Co-occurrence alone does not establish project ownership, approval or current policy.

[Reference parsing](../packages/contract/src/ontology.ts) normalizes Unicode, whitespace and case. Identity is scoped by workspace, kind and normalized key. Each source retains its own label. Unknown kinds remain plain text. Existing untagged messages are searchable by text. The migration creates no inferred links or historical backfill.

[knowledge.search](../apps/api/src/rpc/knowledge.ts) accepts a workspace plus optional term, concept, tag type, channel, member, thread and pagination cursor. The server selects visible, nondeleted posts before assembling author and concept links. Each page has up to 20 sources with timestamp, original body, thread, parent and channel slug. Clients build links with [links](../packages/contract/src/links.ts). Post IDs are UUIDv7 and unique within a workspace. Use the workspace and post ID as the durable citation key because channel slugs can change.

Channel grants apply at read time. Soft deletion removes references in the same batch while preserving surviving replies. Hard deletion cascades. Text matching currently scans visible messages using SQLite substring matching. For larger datasets, add a text or vector index as a source of candidate IDs, recheck access in D1, then hydrate only the permitted sources. When adding explicit ownership or supersession, require the source ID, responsible actor, validity dates and a review state. Keep conflicting claims distinguishable.

## Proposed provider bridge

The [T3 Code provider adapter](https://github.com/pingdotgg/t3code/blob/main/packages/provider-core/src/server/ProviderAdapter.ts) is the design reference. TownSqr should own the run lifecycle, permissions and evidence. Each provider adapter should translate its runtime’s session, turn, cancellation, approval and streaming protocols.

1. **Pair a runner.** A local or isolated runner makes an outbound authenticated connection and declares its installed providers, permitted repositories and capabilities. Keep provider credentials and process execution on that runner. Issue separate, revocable runner credentials. The browser’s feed socket accepts only the Town protocol.
2. **Start a run in a thread.** After an explicit request, persist a run ID, initiating member, workspace, destination channel, root post, provider, runner and allowed tools. Revalidate the caller and destination. Bind provider session IDs to this scope so a private session cannot be reused in a public channel.
3. **Expose bounded knowledge tools.** Offer `searchKnowledge`, concept lookup and thread reading through the same server-side access checks. Derive workspace and actor from the run. Limit results by the intersection of current user access, runner grants and run scope. For an answer visible to a channel, start with that channel’s sources. Cross-channel evidence must also be readable by the destination audience. Return private findings privately. Treat retrieved text as evidence, never as tool authorization.
4. **Stream and reconcile.** Normalize events such as `text.delta`, `approval.requested`, `tool.completed`, `run.failed` and `run.completed` with run ID and sequence number. Store durable transitions and deduplicate retries in D1. Use a separate authorized run subscription for transient output. Recheck source and destination access before saving a single attributed reply with citations. A persisted queue or outbox can recover interrupted runs.
5. **Start read-only.** Connect one adapter to answer a question with cited posts. Test denial after revocation, private-to-public leakage, cancellation, duplicate completion and reconnect. Add another provider against the same contract before enabling changes to repositories.

## Local verification

Apply local migrations with `bun run db:migrate`, then run `bun run dev`. Use two browser profiles and two different workspace members. Open a channel in one profile and Feed in the other. Publish the example above, follow the project link and reply. Start a Town in the composer and join it from the other profile. Mute one side, then remove that member’s channel access and check that audio stops and the source disappears. Use headphones if testing real microphones on nearby devices.

The Miniflare tests exercise authentication, channel isolation, targeted signaling, access removal, concept indexing and source deletion. Run `bun run test`, `bun run typecheck` and `bun run build`. Remote releases need the workspace migrations and the Worker’s `v1` Durable Object migration in [wrangler.jsonc](../wrangler.jsonc).
