# Storage

**Decision · 24 December 2026.** Account and directory data lives in one shared D1 database, `CORE_DB`. Each workspace's own data lives in that workspace's Durable Object, in the object's built-in SQLite database. This replaces the 17 December plan of one D1 database per workspace. The [sync engine plan](sync-engine.md) explains why.

## Where data lives

| Store | Contents |
| --- | --- |
| [Core schema](../apps/api/src/db/schema/core.ts) in D1 | Better Auth users, accounts, sessions and verification records. The organization directory, invite codes, provisioning state, memberships, roles and each user's active workspace. |
| [Workspace schema](../apps/api/src/db/schema/workspace.ts) in each workspace object | A singleton identity row, channels and channel grants, posts, reactions, direct messages and the ontology. User and member IDs refer to core rows and are checked by the app. |
| R2 `ATTACHMENTS` | Post attachments, avatars and workspace logos. Every read is authorized by the Worker. |
| Vectorize `KNOWLEDGE_INDEX` | Ontology embeddings, filtered by workspace and channel. |

## The workspace object

[`Workspace`](../apps/api/src/engine/object.ts) is a Durable Object named by the workspace ID, so its storage can never be pointed at another workspace.

- **Requests.** A procedure authenticates in the Worker and checks membership in core. It then calls the object with a server-built caller and an operation name, such as `posts.create`. The [registry](../apps/api/src/engine/operations.ts) maps names to each module's `operations.ts`. Errors come back as data, so clients keep their error codes.
- **Identity.** The object refuses callers for any workspace other than the one it was initialized for.
- **Writes.** Durable Object SQLite is durable once a call returns. Multi-statement writes use one synchronous transaction. Nothing is buffered in memory, and nothing waits for a socket to close.
- **Sockets.** The object holds the workspace's WebSockets and Town signaling, so a write and its live update happen in the same place. Every change is also appended to its `change_log`, which reconnecting sockets catch up from.

### Migrations

- **Core.** Wrangler applies [drizzle/core](../apps/api/drizzle/core) with `bun run db:migrate` locally, which `bun run dev` runs on every start, and `bun run db:migrate:remote` remotely.
- **Workspaces.** Each object applies [drizzle/workspace](../apps/api/drizzle/workspace) the first time it starts after a deploy and records each file in `_migrations`. A workspace that is never opened is never migrated. Keep each migration compatible with code one release behind. A running `bun run dev` only sees migration files that existed when it started, so restart it after adding one.
- Run `bun run db:generate` after a schema change. It writes both sets. Review the SQL before committing.

## Creating and deleting a workspace

1. Creation reserves an organization row in core in `provisioning` state. A retry with a pending reservation resumes it.
2. `initialize` writes the identity row and the general channel in one transaction. Calling it again is harmless.
3. One core batch activates the workspace, adds the owner and selects it. If that fails, the next attempt reuses the same object.

Deletion removes the core rows first, which revokes access for everyone at once. The object then:
1. tells connected clients the workspace is gone,
2. removes its vectors,
3. erases its storage.

The Worker removes the workspace's R2 prefixes.

## Remote setup

1. Create the core database once with `bunx wrangler d1 create townsqr-core` and keep the returned UUID. Keep the checked-in Wrangler file for local development. If Wrangler offers to edit it, decline.
2. Set these variables on a trusted deployment runner. Use a separate account, or a separate Worker name and core database, for each environment.
3. Set `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` on the Worker before allowing traffic. Set Google credentials if they are enabled, and [configure Cloudflare Email Service](../README.md#transactional-email).

| Runner variable | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | The target account's 32-character ID |
| `CLOUDFLARE_API_TOKEN` | Account-scoped token with D1 write and Worker deployment permissions |
| `TOWNSQR_CORE_DATABASE_ID` | The UUID returned when the core database was created |

From the release you intend to deploy:

```sh
bun run db:migrate:remote   # Apply core migrations
bun run deploy              # Build, check the bindings and deploy
```

The [runner](../apps/api/scripts/d1.ts) writes an ignored `wrangler.generated.json` with the core database, Workers AI and Vectorize. It checks the built Worker's account and D1 bindings before deploying. Workspace objects need no provisioning.

## Limits

- **One object per workspace is single-threaded.** Local SQLite queries take microseconds, which is plenty for team-sized workspaces. Very large workspaces would need channel shards.
- **10 GB per object.** Attachments are in R2, so a workspace's text and ontology stay far below that. [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/) and [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) apply.
- **No read replicas.** An object runs near where it was first created. Members far away pay the round trip.
- **Operations.** There is no `wrangler d1 execute` for workspace data, and [point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/storage-api/#pitr-point-in-time-recovery-api) works per object. Analytics across workspaces need an export.
- **Core.** Every request reads membership from core, but message writes never touch it. Expire stale sessions and verification records.

The [sizing experiment](experiments/d1-capacity.mjs) measured about 790 stored bytes for a 300-byte message in SQLite. At 1,000 sends a day, one workspace grows by about 288 MB a year.
