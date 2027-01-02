# Workspace engine and sync

**Decision · 24 December 2026. Phases 0, 1, 2 and 3 are done, and Phase 5 has its first part (in-app notifications, see below).** Each workspace's data lives in that workspace's Durable Object, in its built-in SQLite database. The same object writes every change, keeps an ordered change log, holds the workspace's WebSockets, runs Town signaling and produces notifications. The shared `CORE_DB` stays in D1 for everything that spans workspaces. This replaces the earlier plan of one D1 database per workspace. [Storage](storage.md) describes the current layout.

**Update · 2 January 2027.** The ontology was [removed](realtime-and-knowledge.md#the-ontology) for a redesign. The outbox went with it, because indexing was its only user. Push notifications and the new ontology will need one again. The passages below on the outbox, ingest and consolidation describe what was there.

## Why

Before Phase 1 the Durable Object only relayed. Writes went from the Worker to a per-workspace D1 database, and then the Worker sent the room a hint so clients refetched.

```
client ─oRPC─► Worker ─► D1 (WORKSPACE_DB_n)
                  └──notify()──► WorkspaceRoom ──"feed.changed"──► every socket ──► refetch everything
```

This causes several problems:

- **Events carry no data.** Every post makes every viewer refetch the feed, ontology and files. A missed event is only repaired by `sync()`, which invalidates everything and also runs on a 2-minute timer, on tab focus and on every reconnect.
- **There is no order and no cursor.** A client that was offline for 30 seconds can't ask "what did I miss?". It can only refetch.
- **Each tab reopens its socket on every channel switch,** because the channel is part of the connection.
- **Workspace databases come from a pool.** That needs a capacity job, spare databases, a redeploy to add bindings, and a `WORKSPACE_UNAVAILABLE` error when the pool runs out.
- **Unread state, notifications and read cursors have nowhere natural to live,** because the process that sees each write (the DO) doesn't own the data.

The `WorkspaceRoom` class is already declared in `new_sqlite_classes`, so every workspace object already has a private SQLite database that nothing uses.

## Target architecture

```
client ─oRPC──► Worker (auth, session, membership from CORE_DB)
   │                 └─ stub.<method>(caller, input) ─► Workspace DO
   │                                                     ├─ SQLite: channels, posts, DMs, reactions,
   │                                                     │          cursors, notifications, ontology,
   │                                                     │          change log, outbox
   └─WebSocket (ticket) ─────────────────────────────────┤─ sockets: sync stream, presence, Town signaling
                                                         ├─ alarm: outbox drain, Town access checks,
                                                         │         ontology consolidation
                                                         └─ outbox ─► Queue ─► Web Push / Expo, ontology ingest
```

### Where data lives

| Store | Contents |
| --- | --- |
| `CORE_DB` (D1) | Better Auth users, accounts, sessions. Organization directory, invite codes, memberships and roles, active workspace. Push subscriptions (one per device, across workspaces). |
| Workspace DO SQLite | Channels and channel members, posts, reactions, direct messages, read cursors, notifications and preferences, ontology nodes, links and chunks, `change_log`, `outbox`, `schedule`. |
| R2 | Attachments, avatars, logos. The workspace DO authorizes attachment reads. |
| Vectorize | Ontology embeddings, filtered by workspace. |

The `workspace_database` registry, `WORKSPACE_DB_<n>` bindings, the database pool, the capacity job and `databaseBinding` fields are removed. The object's name is the workspace ID, and its `workspace_identity` row records which workspace initialized it, so it refuses callers for any other workspace.

## The workspace object

`WorkspaceRoom` became `Workspace`, which `extends DurableObject` and exposes typed RPC methods. The internal `fetch("https://room/change")` routes are gone.

```
apps/api/src/engine/
  object.ts          the Durable Object: execute, initialize, record, workspaceChanged,
                     memberChanged, ingest, alarm, destroy, sockets
  storage.ts         Drizzle durable-sqlite client, migrations and runAll for raw batches
  scope.ts           Caller and WorkspaceScope types
  operations.ts      registry of every module's operations, addressed as "<module>.<name>"
  changes.ts         append, read since, prune, audience filter, per-viewer shape
  outbox.ts          durable side effects: enqueue, drain with backoff
  schedule.ts        timed tasks that share the alarm: wake, takeDue
  client.ts          Worker side: workspaceStub, openWorkspace, runInWorkspace,
                     workspaceChanged, memberChanged
apps/api/src/modules/<module>/operations.ts    what runs inside the object
apps/api/src/modules/realtime/room.ts          sockets: hello, subscribe, live delivery, Town signaling

apps/api/src/modules/notifications/
  notify.ts          recipients for a post, notify(), withdraw(), unread counts
  operations.ts      list, markRead, preferences, setPreference
```

Each module keeps its `procedures.ts` in the Worker. A procedure authenticates, checks membership in core, then calls `execute(caller, "<module>.<name>", input)` on the object. Errors return as data so clients keep their codes. File bodies and core-only writes stay in the Worker.

### Caller identity

The Worker is the only place that reads the session. For each call it resolves membership from `CORE_DB` and passes a server-built `Caller`:

```ts
type Caller = { workspace: WorkspaceContext; user: { id; name; email; image } };
```

The object trusts `Caller` because only the Worker holds the binding. Channel visibility, restricted channels and DM participation are checked inside the object against its own tables, in the same transaction as the write.

When a role changes or a member is removed in core, the Worker calls `stub.memberChanged(memberId, role | null)`. A removed member's sockets get `workspace.removed` and close with `4003`. Otherwise each socket's manager flag is updated in place, and a call or watched channel the member can no longer read is closed or dropped. Then a `workspace.changed` goes to everyone. Other core writes, such as a rename, a logo or an avatar, call `stub.workspaceChanged()`.

### Storage

- Use `drizzle-orm/durable-sqlite` so table definitions and query code carry over from the D1 schema.
- Migrations run synchronously in the constructor, from `drizzle/workspace`, and are recorded in `_migrations`. A workspace is migrated the first time it's touched after a deploy.
- Multi-statement mutations run in `ctx.storage.transactionSync`. SQLite storage is durable once the call returns, so nothing is buffered in memory and nothing waits for a socket to close.
- The in-memory `routes` map remains a cache that can be rebuilt. Socket state still lives in the hibernation attachments.

## Write path

Every mutation follows one shape:

```
mutate(caller, input):
  authorize against local tables and write rows   (transactionSync when several)
  scope.record(change)                            append the change row; seq assigned here
    └─ deliver to sockets                         synchronously, in log order
  write notification rows                         (same synchronous turn)
  append outbox rows                              (ontology ingest; push in Phase 6)
  return result
```

- **Record right after the write,** with no `await` in between. Writes in one synchronous turn commit together, and nothing else runs on the object in between, so every socket sees changes in log order.
- **A delivery can cause changes of its own,** for example a Town count when an expired socket is closed. `record` queues those until the current delivery finishes.
- **Idempotency.** A `clientId` makes DM retries safe through `direct_message_retry_idx`. Reactions only record a change when a row was actually added or removed. Posts have no `clientId` yet.
- **Side effects use the outbox, never `waitUntil`.** The row is written in the same turn as the change, so both commit or neither does. The alarm drains up to 50 rows at a time and deletes them only after delivery succeeds, so an eviction can't drop an ingest or a push. A failed delivery backs off from 10 seconds to an hour and is dropped after eight attempts.
- **One alarm for every timed task.** The `schedule` table holds a due time per task, and the alarm is set to the earliest of those and the outbox. `wake` only ever moves a task earlier. Tasks: `consolidate` (an hour after a write, then daily) and `town` (every minute while someone is in a call).
- **Town start** is an ordinary local mutation that records `post.created`. Joins and departures record `town.changed`.

## Change log

```sql
CREATE TABLE change_log (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  at         INTEGER NOT NULL,
  kind       TEXT NOT NULL,      -- see below
  channel_id TEXT,               -- channel-scoped visibility
  members    TEXT,               -- JSON array; member-scoped visibility
  data       TEXT NOT NULL       -- viewer-neutral facts; each socket gets its own shape
);
```

| Kind | Audience | Client effect |
| --- | --- | --- |
| `post.created` | channel readers | inserted into matching feed pages, with `canDelete` for its author |
| `post.deleted` | channel readers | pruned rows removed, the post itself kept as a tombstone if it has replies |
| `reaction.changed` | channel readers | the emoji's absolute count, plus `mine` for the member who reacted |
| `town.changed` | channel readers | the Town post's live count, or ended at zero |
| `dm.created` | the two participants | appended to the conversation, inbox preview moved |
| `notification.created` | the recipient | prepended to the Activity list, with the new unread count |
| `notifications.changed` | the member | items marked read or removed, with the new unread count |
| `notification.preference` | the member | the channel's notification level in the preferences cache |
| `workspace.changed` | everyone | reload the workspace and what it shows; a `channelId` marks an access reset |

- **Who sees a change:** a change with `members` goes only to those members. A change with `channel_id` goes to members who can read that channel (public channel, a `channel_member` grant, or a manager). Anything else goes to the whole workspace. Catch-up applies the same check with current permissions.
- **Changes carry content.** This drops the old "no content leaves the room" rule. It's safe because the audience check runs in the same process, against the same rows, right after the write.
- **Viewer-specific fields are derived on send.** The row stores member IDs, never account IDs, and [`present`](../apps/api/src/engine/changes.ts) turns them into `canDelete`, `mine` and the DM peer for each socket.
- **Retention:** keep 30 days or the latest 50,000 rows, whichever is larger. Every thousandth append prunes, so no alarm is needed. A client asking for a pruned `seq` gets `reset`.

## Sync protocol

There's one socket per tab per workspace. Switching channel sends a command instead of reconnecting.

```
client → { type: "hello", since: 1832 | null, channelId: "…" | null }
server → { type: "changes", changes: [{ seq, change }], seq: 1840 }   filtered catch-up, at most 500 rows
       | { type: "reset", seq: 1840 }                 no position, too far behind or ahead: reload what is on screen
server → { type: "change", seq: 1841, change: {...} }                live, already filtered for this socket
client → { type: "subscribe", channelId: "…" | null }               watch another channel's Town without reconnecting
server → { type: "town", channelId, postId, count, … }              the watched channel's Town roster
```

- **No gap detection is needed.** One object writes the log and sends every frame, in order, over one socket. A socket can only miss changes by disconnecting, and its next `hello` carries the last `seq` it saw. Changes a member can't read are skipped on purpose, and catch-up skips them the same way.
- **Subscriptions only choose which Town roster a socket watches.** Every change the member can read is sent live, whatever channel is open. A subscription never widens permissions.
- **Heartbeat** stays on the hibernation auto-response (`ping`/`pong`). Session expiry still closes with `4003`.
- **Tickets stay.** A browser WebSocket can't send an `Authorization` header, and a desktop or mobile client has no cookie. The ticket is still a one-minute HMAC token the Worker issues after checking the session. A workspace socket's ticket carries no channel. A Town call still opens its own socket for its channel, so the call survives navigation, and it only accepts Town commands.

## Client

```
packages/client/src/room-socket.ts   transport for both sockets: ticket, frame validation, heartbeat
packages/client/src/sync/
  apply.ts      applyChange(queryClient, scope, change): patches query caches
  engine.ts     openWorkspaceSync: hello/subscribe, seq tracking, backoff, follow-up refreshes
```

- **`applyChange` patches cached data in place:**
  - Inserts a post into the matching infinite-query page.
  - Appends a DM to its conversation and updates the inbox preview.
  - Updates reaction counts and Town status.
  - The ontology and files refetch half a second after a post change, and `workspace.changed` or `reset` reloads the workspace's queries.
- **The 75 and 100 ms debounced refetches are gone.** A writer's own tab still refreshes its feed after a mutation succeeds. Matching optimistic writes on `clientId` is left for later.
- **Removed:** the 2-minute `sync()` poll, invalidate-all on focus and reconnect, the 60-second `refetchInterval` on workspace access, and `isError → Navigate("/")` on a transient workspace refetch failure. Returning to a tab or coming back online only reconnects a socket that is waiting to retry.
- **`seq` is kept in memory at first.** Persisting caches and `seq` in IndexedDB for offline start is a later step and doesn't change the protocol.

## Notification engine

**Built (in-app):** mentions, replies, DMs, Town rings and new posts in channels set to "All new posts". They're stored per recipient in the workspace object, sent live over the sync socket, and listed on the Activity page with an unread badge in the rail.

A mutation resolves recipients first, then writes its rows and the notifications in one synchronous turn:

```ts
const recipients = await postRecipients(scope, { channelId, parentId, mentions }); // reads CORE_DB
insertPost(...); scope.record(post.created);
notify(scope, recipients, { channelId, postId, rootId, messageId, body });           // rows + changes
```

Recipients need a core lookup (account to member, and roles for channel access), which is async, so it happens before the write. Nothing awaits between the write and `notify`, so the post and its notifications commit together.

| Kind | Recipients | Status |
| --- | --- | --- |
| `mention` | Mentioned members who can read the channel | Built |
| `reply` | Authors of the root and of every reply in the thread, except the actor | Built |
| `post` | Members with the channel at "All new posts", for top-level posts | Built |
| `dm` | The other participant (not for notes to self) | Built |
| `ring` | Members someone in a live Town rings through `town.ring`: everyone in the channel or chosen people. Skips members already in the Town, who muted the channel, who can't read it, or who were rung for this Town in the last 30 seconds. The client plays a ring and shows a Join prompt for 30 seconds. | Built |
| `reaction` | Post author, grouped per post | Later |
| `town.started` | Channel members with "All new posts" | Later |
| `channel.added` | A member granted access to a restricted channel | Later |

- **One notification per member per write.** A mention outranks a reply, and a reply outranks a new-post alert.
- **Preferences:** `notification_preference(member_id, channel_id, level)` with `all`, `mentions` (the default, stored as no row) or `none`. `none` mutes everything from that channel, mentions included. Do-not-disturb and DM mutes come later.
- **Access:** recipients are filtered by channel access at write time. Reads filter by the reader's current access too, so a member who loses access to a restricted channel stops seeing its notifications and they leave the unread count.
- **Deleted content:** channel and post keys cascade. Deleting a post whose row survives as a tombstone deletes its notifications explicitly and sends `notifications.changed` with `removed`.
- **Read state:** `notification.read_at`. `notifications.markRead` takes `all`, a list of IDs, a DM peer or a thread root. The web app marks a DM or thread read while it is on screen, and each change reaches the member's other tabs.

**Push (Phase 6):** if a recipient has no socket whose client reported `focused`, add an outbox row. The queue consumer loads that user's push subscriptions from `CORE_DB`, sends Web Push (VAPID) and deletes subscriptions that answer `404` or `410`. Expo push uses the same consumer later.

**Unread per channel and DM (Phase 4):**

- `channel_read(member_id, channel_id, post_id)` and `dm_read(member_id, peer_id, message_id)` drive unread counts.
- Marking something read appends a `cursor.moved` change, so a member's other tabs and devices update too.
- Unread badges for other workspaces in the switcher: the Worker calls `unreadSummary(memberId)` on each of the user's workspace objects in parallel. A user belongs to few workspaces, so this stays cheap.

## Ontology

- Ontology tables move into the object.
- Ingest goes through the outbox. With `KNOWLEDGE_QUEUE` bound, the alarm sends one message per row and the consumer calls the object's `ingest`. Without it, as in local development, the alarm runs ingest itself.
- Consolidation runs on each object's own alarm: an hour after a write, then once a day. There is no global cron, so an idle workspace wakes once a day at most.

## Workspace lifecycle

- **Create:**
  1. The core batch writes the organization, owner membership and active selection.
  2. Then `stub.initialize({ id, name, ownerMemberId })` creates the general channel.
  3. An unfinished initialize is retried on first access, so there's no pool and no reservation.
- **Delete:**
  1. `stub.destroy()` closes sockets with `4003`.
  2. It deletes R2 prefixes and Vectorize entries, then calls `ctx.storage.deleteAll()`.
  3. Then the core rows are removed.
- **Location:** pass `locationHint` from the creator's region on first access.

## Limits and tradeoffs

- **One object per workspace is single-threaded.** Local SQLite reads and writes take microseconds, which is plenty for team-sized workspaces. Very large workspaces would later need channel shards with their own logs. That's out of scope here.
- **10 GB per object.** Attachments are in R2, so text and ontology rows stay well under that.
- **No read replicas.** Members far from the object pay the round trip on reads as well as writes.
- **Operations.**
  - There's no `wrangler d1 execute` for workspace data. An owner-only admin RPC covers inspection and export.
  - Point-in-time recovery (30 days) covers mistakes.
  - Analytics across workspaces need an export, not a SQL join.
- **Migrations are lazy.** A breaking migration has to be compatible with code one deploy behind, because objects migrate when first touched.

## Plan

Each phase ships on its own and keeps `bun run verify` green.

| Phase | Work | Done when |
| --- | --- | --- |
| 0 · done | Retry transient errors on the workspace query, and redirect only on `NOT_FOUND`/`FORBIDDEN`. | Waking the laptop or restarting the dev worker keeps the current page. |
| 1 · done | Engine: `Workspace extends DurableObject`, durable-sqlite storage and migrations, the `Caller` type, the operation registry and the Worker-side client. The whole workspace schema, including the ontology, moved into the object. Posts, DMs, channels, reactions, attachment checks, ontology and Town run inside it. The D1 pool, capacity job and `databaseBinding` are deleted. Refetch events are unchanged. | Integration tests run workspace objects in-process on `node:sqlite`, and socket tests run them in workerd. No `WORKSPACE_DB_` references remain. |
| 2 · done | Change log with inline pruning. Socket protocol with `hello`/`subscribe`/`changes`/`reset`. Client `sync/` engine and `applyChange`. `memberChanged` and `workspaceChanged` replace the old `publish` hints. `sync()` and polling are removed. | A post appears in another tab with no feed refetch. A reconnect catches up from `seq`. Switching channel keeps the same socket. |
| 3 · done | The outbox and its alarm. Ingest through the outbox and consolidation on the object's alarm. Remove the global `scheduled` scan. | Ontology tests pass, and ingest survives an object restart mid-queue. |
| 4 | Read cursors, unread counts per channel and DM, cross-workspace unread summary. | Badges update across tabs and devices. |
| 5 · in-app done | Notification engine, inbox and preferences. Left: reactions, Town starts, channel grants, do-not-disturb. | Mentions, replies and DMs create notifications and respect mutes. |
| 6 | Web Push: service worker, VAPID keys, `push.subscribe`/`unsubscribe`, outbox consumer. Then Expo. | A DM to a member with no focused tab arrives as a push and opens the conversation. |

## Open decisions

- **Mutations over HTTP or over the socket.** The proposal keeps oRPC over HTTP for mutations, because it already has retries, CSRF protection and typed errors. The socket only carries the change stream and Town. This can be revisited once the stream is proven.
- **Change retention numbers** (30 days and 50,000 rows).
- **Push previews.** Web Push payloads are encrypted for the device. A preference could still hide message text on lock screens.
