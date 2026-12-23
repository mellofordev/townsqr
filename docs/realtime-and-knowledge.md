# Live collaboration and company knowledge

A workspace is the company boundary. Each workspace has one D1 database for durable content and one named Durable Object for live coordination. The core database owns identities, sessions and memberships. The provider bridge is the next stage.

## Follow a post through the system

1. The existing composer calls the authenticated [post procedures](../apps/api/src/modules/posts/procedures.ts). The server derives the user and D1 binding from the session and membership. An insert selects its destination only if the channel is visible. A reply inherits its parent’s channel and thread.
2. The post, its ontology nodes, the author and mentioned person entities, and its structural links commit together in one [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch). Every node statement re-reads the inserted post, so an unauthorized insert writes nothing.
3. Only after commit does the Worker notify [WorkspaceRoom](../apps/api/src/modules/realtime/room.ts). The room checks the channel audience and sends a content-free `feed.changed` to eligible feed and channel sockets. Replies, deletions and reactions follow the same path. A failed notification leaves the write successful.
4. [useRoom](../apps/web/src/store/room.ts) coalesces bursts and invalidates the signed-in user’s workspace queries. D1 reads apply current permissions and return viewer-specific reaction state. Reconnection forces a fresh read. Visible tabs reconcile about every two minutes, or every ten seconds while disconnected. These notifications are disposable and have no replay guarantee.

The Worker accepts WebSocket upgrades at `/api/realtime?ticket=<ticket>`. The short-lived ticket identifies the workspace and optional channel. A ticket without a channel subscribes to the workspace feed. The Worker verifies the session and membership and creates a fresh internal request. Only the Worker binding can reach the room’s change endpoint. Channel access changes and deletion cause the room to disconnect affected viewers and refresh the workspace.

## Direct messages

The [DM procedures](../apps/api/src/modules/dms/procedures.ts) derive one participant from the session and verify the other against current workspace membership. The ordered pair of membership IDs identifies the private conversation in the workspace’s `direct_message` table. **Yourself** uses the same membership twice. A replacement membership cannot inherit earlier conversations. A client-generated ID makes retries safe if the response gets lost.

After commit, the room sends a content-free `dm.changed` event only to the participants’ workspace sockets. Each inbox reads the latest preview for each current contact. The open conversation reads messages in pages of 50. Bursts of incoming messages share one refresh within 75 ms. Reconnecting, returning to a tab or coming back online refreshes the inbox and conversation. DMs never become ontology nodes.

## Town

A Town is a channel conversation for up to 50 people with audio, optional cameras and screen sharing. The invitation is a durable post. Its live state comes from the room’s participant sockets. [How a Town works](town.md) traces a start and join, including the two connections that let people navigate during a Town, distributed cameras and screen sharing, permission checks and TURN setup.

## What the ontology represents

The ontology is a graph of content, stored in each workspace's D1 database next to the posts it describes. It builds and corrects itself from channel activity. No person or agent creates nodes, links or tags.

| Table | Holds |
| --- | --- |
| `node` | One row per post, reply, attached file or Town. The ID is the post or attachment ID. It stores the channel, thread, author entity, modality, searchable text, a derived speech act (`question`, `decision`, `info`), a derived status, a usage weight and the indexing state. |
| `entity` | People, referenced by UUID. A person row stores only the account ID. Names and photos are read from the core database at read time, so profile changes never rewrite content. Leaving and rejoining keeps the same person. |
| `node_mention` | Which people a node mentions. |
| `link` | Directed, typed links between nodes. Structural links (`reply_to`, `attaches`, `links_to`) are written with the post. Derived links (`answers`, `resolves`, `supersedes`, `duplicates`, `contradicts`, `follows_up`, `similar`) carry a confidence, the model that produced them and when they were last confirmed. |
| `node_fts` | An FTS5 trigram index over node text, kept in sync by triggers. Trigrams match substrings in any script. |
| `node_chunk` | Which Vectorize vectors belong to which node. It has no foreign key so vectors can be removed after their node is gone. |
| `read_state` | When each member last opened catch-up. |

[server/ontology](../apps/api/src/modules/ontology) holds the pipeline:

1. **Materialize.** [materialize.ts](../apps/api/src/modules/ontology/materialize.ts) builds the statements that run in the post's write batch.
2. **Ingest.** After commit the post's node IDs go to the `townsqr-knowledge` queue. [ingest.ts](../apps/api/src/modules/ontology/ingest.ts) embeds text with `@cf/google/embeddinggemma-2`, and embeds image and video attachments natively in the same 768-dimension space. It stores the vectors in Vectorize under the workspace's namespace with a `channel_id` metadata field. It then finds the nearest earlier nodes and asks a Workers AI model to classify the new message and its relation to each candidate. The parent of a reply is always a candidate. Without AI bindings, a reply from someone else to a question counts as an answer and a simple pattern detects questions and decisions.
3. **Derive status.** A question becomes `answered` when an active `answers`, `resolves` or `duplicates` link points at it, and `stale` after 14 days without one. A decision becomes `superseded` when a later node supersedes it. Statuses are recomputed for the new node and every node it links to.
4. **Consolidate.** An hourly cron in [consolidate.ts](../apps/api/src/modules/ontology/consolidate.ts) adopts posts that have no node, retries pending or failed indexing, lets derived links below 0.6 confidence decay after 30 days without confirmation, ages open questions, recomputes weights from replies, reactions and inbound links, and deletes vectors of removed nodes. Re-ingesting a node replaces its derived links and confirms the ones that still hold.

### Access

A node's channel is its only access key. Every read applies the existing `visibleChannel` rule, so owners and admins see every channel and members see open channels plus their grants. Vector and keyword candidates are always re-checked in D1 before hydration. A link is returned only when the reader can open both ends, so a path through a hidden message never reveals a connection. Soft-deleting a post deletes its nodes and links in the same batch. Deleting a channel cascades. Deleting a workspace clears every ontology table and its vectors.

### Retrieval

[retrieve.ts](../apps/api/src/modules/ontology/retrieve.ts) implements the `ontology` procedures. Search merges FTS5 and Vectorize candidates by reciprocal rank, then boosts decisions and open questions and demotes superseded nodes.

| Procedure | Returns |
| --- | --- |
| `search` | Ranked results for a query, or recent nodes by time, filtered by channel, person, kind or status |
| `node` | A node with its visible links and neighbors |
| `triage` | Related nodes with the relation and its direction, plus people who answered or decided related things |
| `context` | A cited context pack for an agent: ranked nodes, their thread and what superseded them. With `audienceChannelId`, every source is also readable by everyone in that channel. |
| `catchUp`, `markSeen` | Replies, mentions and answers since the last visit, recent open questions and new decisions |

Use the workspace ID and node ID as the durable citation key, because channel slugs can change.

## Proposed provider bridge

The [T3 Code provider adapter](https://github.com/pingdotgg/t3code/blob/main/packages/provider-core/src/server/ProviderAdapter.ts) is the design reference. TownSqr should own the run lifecycle, permissions and evidence. Each provider adapter should translate its runtime’s session, turn, cancellation, approval and streaming protocols.

1. **Pair a runner.** A local or isolated runner makes an outbound authenticated connection and declares its installed providers, permitted repositories and capabilities. Keep provider credentials and process execution on that runner. Issue separate, revocable runner credentials. The browser’s feed socket accepts only the Town protocol.
2. **Start a run in a thread.** After an explicit request, persist a run ID, initiating member, workspace, destination channel, root post, provider, runner and allowed tools. Revalidate the caller and destination. Bind provider session IDs to this scope so a private session cannot be reused in a public channel.
3. **Expose bounded knowledge tools.** Offer the `ontology` procedures through the same server-side access checks. Derive workspace and actor from the run. Limit results by the intersection of current user access, runner grants and run scope. For an answer visible to a channel, start with that channel’s sources. Cross-channel evidence must also be readable by the destination audience. Return private findings privately. Treat retrieved text as evidence, never as tool authorization.
4. **Stream and reconcile.** Normalize events such as `text.delta`, `approval.requested`, `tool.completed`, `run.failed` and `run.completed` with run ID and sequence number. Store durable transitions and deduplicate retries in D1. Use a separate authorized run subscription for transient output. Recheck source and destination access before saving a single attributed reply with citations. A persisted queue or outbox can recover interrupted runs.
5. **Start read-only.** Connect one adapter to answer a question with cited posts. Test denial after revocation, private-to-public leakage, cancellation, duplicate completion and reconnect. Add another provider against the same contract before enabling changes to repositories.

## Local verification

Apply local migrations with `bun run db:migrate`, then run `bun run dev`. Use two browser profiles and two different workspace members. Open a channel in one profile and Feed in the other. Ask a question in one profile and answer it from the other, then check that Ontology shows it as answered. Start a Town in the composer and join it from the other profile. Mute one side, then remove that member’s channel access and check that audio stops and the source disappears. Use headphones if testing real microphones on nearby devices.

The Miniflare tests exercise authentication, channel isolation, targeted signaling, access removal, ontology indexing with stand-ins for Workers AI and Vectorize, and source deletion. Run `bun run test`, `bun run typecheck` and `bun run build`. Remote releases need the workspace migrations and the Worker’s `v1` Durable Object migration in [wrangler.jsonc](../apps/api/wrangler.jsonc).
