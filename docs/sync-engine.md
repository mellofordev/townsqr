# Workspace engine and sync

**Decision · 24 December 2026. Phases 0, 1 and 2 are done.** Each workspace's data lives in that workspace's Durable Object, in its built-in SQLite database. The same object writes every change, keeps an ordered change log, holds the workspace's WebSockets, runs Town signaling and produces notifications. The shared `CORE_DB` stays in D1 for everything that spans workspaces. This replaces the earlier plan of one D1 database per workspace. [Storage](storage.md) describes the current layout.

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
                                                         │         ontology consolidation, log pruning
                                                         └─ outbox ─► Queue ─► Web Push / Expo, ontology ingest
```

### Where data lives

| Store | Contents |
| --- | --- |
| `CORE_DB` (D1) | Better Auth users, accounts, sessions. Organization directory, invite codes, memberships and roles, active workspace. Push subscriptions (one per device, across workspaces). |
| Workspace DO SQLite | Channels and channel members, posts, reactions, direct messages, read cursors, notifications and preferences, ontology nodes, links and chunks, `change`, `outbox`. |
| R2 | Attachments, avatars, logos. The workspace DO authorizes attachment reads. |
| Vectorize | Ontology embeddings, filtered by workspace. |

The `workspace_database` registry, `WORKSPACE_DB_<n>` bindings, the database pool, the capacity job and `databaseBinding` fields are removed. The object's name is the workspace ID, and its `workspace_identity` row records which workspace initialized it, so it refuses callers for any other workspace.

## The workspace object

`WorkspaceRoom` became `Workspace`, which `extends DurableObject` and exposes typed RPC methods. The internal `fetch("https://room/change")` routes are gone.

```
apps/api/src/engine/
  object.ts          the Durable Object: execute, initialize, record, workspaceChanged,
                     memberChanged, ingest, consolidate, destroy, sockets
  storage.ts         Drizzle durable-sqlite client, migrations and runAll for raw batches
  scope.ts           Caller and WorkspaceScope types
  operations.ts      registry of every module's operations, addressed as "<module>.<name>"
  changes.ts         append, read since, prune, audience filter, per-viewer shape
  client.ts          Worker side: workspaceStub, openWorkspace, runInWorkspace,
                     workspaceChanged, memberChanged
apps/api/src/modules/<module>/operations.ts    what runs inside the object
apps/api/src/modules/realtime/room.ts          sockets: hello, subscribe, live delivery, Town signaling

Later phases add to engine/:
  outbox.ts          durable side effects, drained by the alarm
  notifications/     rules, recipients, preferences, delivery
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
  write notification rows                         (Phase 5)
  append outbox rows                              (Phase 3: ontology ingest, then push)
  return result
```

- **Record right after the write,** with no `await` in between. Writes in one synchronous turn commit together, and nothing else runs on the object in between, so every socket sees changes in log order.
- **A delivery can cause changes of its own,** for example a Town count when an expired socket is closed. `record` queues those until the current delivery finishes.
- **Idempotency.** A `clientId` makes DM retries safe through `direct_message_retry_idx`. Reactions only record a change when a row was actually added or removed. Posts have no `clientId` yet.
- **Side effects use the outbox, never `waitUntil`.** A row is only removed after the queue send succeeds, so an eviction can't drop a push or an ingest. This arrives in Phase 3 with its first user, ontology ingest.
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

One entry point inside the object, called from mutations inside their transaction:

```ts
notify(tx, { kind, actor, target, audience, preview })
```

| Kind | Recipients |
| --- | --- |
| `mention` | Mentioned members who can read the channel |
| `reply` | Root author and thread participants, except the actor |
| `dm` | The other participant |
| `reaction` | Post author, grouped per post |
| `town.started` | Channel members with "all activity" on |
| `channel.added` | A member granted access to a restricted channel |

Steps:

1. **Recipients:** the rule for that kind picks members from local tables, already limited to members who can read the target.
2. **Preferences:** apply each member's per-channel level (`all`, `mentions`, `none`), mutes and do-not-disturb.
3. **Store:** write `notification` rows, and a `notification.created` change addressed to each recipient.
4. **Push:** if a recipient has no socket whose client reported `focused`, add an outbox row. The queue consumer loads that user's push subscriptions from `CORE_DB`, sends Web Push (VAPID) and deletes subscriptions that answer `404` or `410`. Expo push uses the same consumer later.

Read state:

- `channel_read(member_id, channel_id, post_id)` and `dm_read(member_id, peer_id, message_id)` drive unread counts.
- `notification.read_at` drives the inbox.
- Marking something read appends a `cursor.moved` change, so a member's other tabs and devices update too.

Unread badges for other workspaces in the switcher: the Worker calls `unreadSummary(memberId)` on each of the user's workspace objects in parallel. A user belongs to few workspaces, so this stays cheap.

## Ontology

- Ontology tables move into the object.
- Ingest stays on `KNOWLEDGE_QUEUE`, fed from the outbox. The consumer reads nodes through an RPC method, calls Workers AI and Vectorize, and writes results back through another.
- The hourly global `scheduled` scan is replaced by each object's own alarm. That way an idle workspace costs nothing, and a busy one consolidates on its own schedule.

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
| 3 | The outbox and its alarm. Ingest through the outbox and consolidation on the object's alarm. Remove the global `scheduled` scan. | Ontology tests pass, and ingest survives an object restart mid-queue. |
| 4 | Read cursors, unread counts per channel and DM, cross-workspace unread summary. | Badges update across tabs and devices. |
| 5 | Notification engine, inbox and preferences. | Mentions, replies and DMs create notifications and respect mutes. |
| 6 | Web Push: service worker, VAPID keys, `push.subscribe`/`unsubscribe`, outbox consumer. Then Expo. | A DM to a member with no focused tab arrives as a push and opens the conversation. |

## Open decisions

- **Mutations over HTTP or over the socket.** The proposal keeps oRPC over HTTP for mutations, because it already has retries, CSRF protection and typed errors. The socket only carries the change stream and Town. This can be revisited once the stream is proven.
- **Change retention numbers** (30 days and 50,000 rows).
- **Push previews.** Web Push payloads are encrypted for the device. A preference could still hide message text on lock screens.
