# TownSqr on Cloudflare D1

**Decision · 17 December 2026.** Run one shared `CORE_DB` and **one dedicated D1 database per workspace**, including small workspaces. Both self-hosted and managed installations use the same Drizzle schemas and routing code. Ten workspaces use eleven databases plus any unused spares.

## Current implementation

| Location | Data and responsibilities |
| --- | --- |
| [Core schema](../src/db/schema.ts) | Better Auth users, accounts, sessions and verification records. Organization directory, invite codes, the workspace database registry, provisioning state, memberships, roles and each user's active workspace. |
| [Workspace schema](../src/db/schema/workspace.ts) | A singleton identity row, channels, email invitations and their selected channels. User IDs are references to core data enforced by the app. |
| [Worker](../src/server/context.ts) | Authenticates the user and checks membership for the requested organization. Resolves a server-controlled binding and checks the workspace database's identity. |
| Later | Messages, threads, read positions and attachment metadata in each workspace database, private files in R2, a Durable Object per room for live delivery, Queues for background jobs and billing summaries in core. |

The application uses [Drizzle's D1 driver](https://orm.drizzle.team/docs/sqlite/connect-cloudflare-d1) with [Better Auth's SQLite provider](https://better-auth.com/docs/adapters/drizzle). Text IDs are preserved. Dates use UTC epoch milliseconds and booleans use SQLite integers. The historical PostgreSQL migrations remain in `drizzle/` for reference. Only the two `drizzle/d1/` directories are applied to D1.

### Creation and recovery

1. The [capacity job](../scripts/d1.ts) creates, migrates and deploys spare databases under `WORKSPACE_DB_<number>` bindings. Local development starts with two. The app Worker needs no Cloudflare management token.
2. [Onboarding](../src/lib/onboarding.ts) calls [provisionWorkspace](../src/server/provision-workspace.ts). It picks and reserves one unused binding in a single core statement. It only considers bindings available to the running Worker. The reservation lives in `organization.database_binding`. Unique constraints protect the binding, invite code and one in-progress reservation per creator. A full pool returns `WORKSPACE_UNAVAILABLE`. There is no fallback to a shared database.
3. One [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) writes the workspace identity, initial channels and invitations. The identity table permits only one organization. The rest of the schema references that identity. An unsuccessful batch leaves the reservation available for the same user to retry.
4. A second batch in core activates the workspace, creates its owner membership and selects it. A retry after the first batch reuses the saved workspace data. Only active organizations can be accessed or joined. Invite email is best-effort after activation.
5. Joining by code resolves an active workspace through core. Membership and active selection commit together in core. Updating the invite status happens in the workspace database. Repeating the join finishes an interrupted update without overwriting an existing role.

D1 has no cross-database transaction here. Monitor reservations stuck in `provisioning`. Fix the missing binding or migration and retry with the original owner. Never point an assigned binding at another workspace's database. Quarantine inconsistent assignments and reconcile both sides before retiring a database.

The active workspace references an actual membership. Creating or joining a workspace selects it. Summary, settings and mutations carry an organization ID and check the caller's membership. The server keeps binding names private and rejects missing or mismatched identities. React Query scopes workspace results by user and organization. A workspace switcher is future work.

### Local development

Follow the [quick start](../README.md). The local configuration omits `database_id`. Wrangler uses binding names as local keys. If a previous checkout stored local data under a placeholder UUID, set that binding's `preview_database_id` to the old UUID locally to reopen it. Keep the same keys on subsequent runs.

Edit each Drizzle schema independently. Generate migrations with `bun run db:generate`, review the SQL and run `bun run db:migrate`. Check the remaining bindings with `bun run db:capacity`. The local runner never creates remote databases.

### Remote setup

[Cloudflare versions](https://developers.cloudflare.com/workers/versions-and-deployments/) include the Worker's bindings. Creating a D1 database alone does not make it available to a running Worker. The [runner](../scripts/d1.ts) builds a new version when it adds capacity. The [capacity calculation](../scripts/workspace-capacity.ts) counts every reservation, including unfinished onboarding.

1. Choose a Cloudflare account and create the shared database once with `bunx wrangler d1 create townsqr-core`. Keep the returned UUID. Keep the checked-in Wrangler file for local development. If Wrangler offers to edit it, decline.
2. Configure the following variables on a trusted deployment runner. Use a separate account or a separate Worker name and core database for each environment.
3. Configure `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` on the Worker before allowing traffic. Set Google and email secrets there if enabled. Keep the Cloudflare API token in the runner's secret store.

| Runner variable | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Target account's 32-character ID |
| `CLOUDFLARE_API_TOKEN` | Account-scoped token with D1 write and Worker deployment permissions |
| `TOWNSQR_CORE_DATABASE_ID` | UUID returned when creating the core database |
| `TOWNSQR_D1_MAX` | Required ceiling for all workspace databases including spares. Excludes core. The runner accepts 1 to 4,000. Choose a number within the account's remaining quota. |
| `TOWNSQR_D1_SPARES` | Target number of unassigned databases. Defaults to 2. Accepts 1 to 20. |

For a single-workspace self-host, set both limits to 1. For a dedicated Free account, set the maximum to 9 or less. With a maximum of 9, seven assigned workspaces and two spares fill the pool. The eighth and ninth signups can use those spares. Further signups receive a 503 until more capacity is available.

Run these steps from the release you intend to deploy.

```sh
bun run db:migrate:remote           # Apply core and registered workspace migrations
bun run db:scale:remote             # Preview without changing Cloudflare
bun run db:scale:remote --apply     # Create missing databases and deploy if needed
```

The runner calls the [D1 create API](https://developers.cloudflare.com/api/d1/methods/create/) for each missing database. It records the returned UUID and binding in `CORE_DB.workspace_database` with `deployed = 0`. It generates an ignored `wrangler.generated.json` with every registered binding and applies the workspace migrations to pending databases. It checks the account and bindings in the build before deploying. Only a successful deployment marks those rows deployed.

### Automatic capacity and releases

Run `bun run db:scale:remote --apply --watch` under a process supervisor for an immediate check and another five minutes after each successful check. A failed run exits with an error. Alternatively, schedule the one-time `--apply` command on a private runner. Use a single runner per installation and serialize it with releases. No scheduler starts during app deployment.

**The job deploys the full checked-out Worker.** Pin it to the approved release. Pause the job during releases, run `bun run db:migrate:remote` and `bun run deploy`, then restart the job on that release. Use the project scripts so each deployment includes the current registry. Running Wrangler directly against the local config can replace the live bindings.

- Keep enough spares for the largest expected signup burst during a check and deployment. A full pool can reject signups before the next check. Watch for `capped: true` and runner failures. Lowering the ceiling never deletes databases.
- A failed migration or deployment leaves pending registrations. Rerun after fixing the error. [Wrangler migrations](https://developers.cloudflare.com/d1/reference/migrations/) track each database separately. The runner migrates them sequentially.
- If creation succeeds but the registry write fails, verify the new database's name, UUID and ownership in Cloudflare before recording its binding in core. The runner never adopts a database by name. If an existing installation already has assignments, register their verified UUIDs before deploying. The runner stops on a missing assignment or duplicate UUID.
- Roll back application code with the current binding registry. Rolling back to an older Worker version can remove bindings added since that version. Keep migrations compatible with both releases.
- Keep bulk inserts and filters below D1's 100 bound parameters per statement. Use Drizzle's typed batch operations. The installed adapter failed on parameterized raw `db.run()` inside `db.batch()` during local tests.

## From Neon to D1

The configured Neon connection reported no visible application tables during the local migration check. No live data was changed. For a populated installation use a separate, rehearsed import before switching traffic. The schema migration commands do not copy records.

1. Take a consistent read-only snapshot and inventory all nine historical tables. Provision at least one workspace binding per organization. Detect duplicate pending invitations for a normalized email in one organization before importing.
2. Load users and accounts, keeping IDs and password hashes. Convert timestamps to milliseconds and booleans to 0 or 1. Decide whether to expire sessions and verification records. Preserve the auth secret if retaining sessions.
3. Import organizations in provisioning state with dedicated assignments. In each target database insert its identity, channels and invitations, then the invite-channel links whose two parents belong to that workspace. Reject mismatched links. Import memberships, select an authorized active membership per user and activate only verified workspaces.
4. Compare counts, timestamps and checksums by organization, run `PRAGMA foreign_key_check` in every database and smoke-test sign-in and tenant isolation. Pause writes during the final sync. Retain Neon for rollback. Reconcile any writes accepted by D1 before switching back. [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) operates per database, so rehearse coordinated recovery of core and workspace data.

## Capacity and operating costs

[Cloudflare's D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and [pricing](https://developers.cloudflare.com/d1/platform/pricing/) apply at both database and account level.

| Constraint | Workers Free | Workers Paid |
| --- | ---: | ---: |
| Per database | 500 MB | 10 GB |
| Proposed early warning at 70% | 350 MB | 7 GB |
| Default account storage | 5 GB | 1 TB |
| Databases including core | 10 | Up to 1 million, first 100,000 included |
| Included reads and writes | 5M and 100k per day | 25B and 50M per month |

A self-host on a dedicated Free account can bind up to nine workspace databases alongside core. Account allowances are shared. A busy workspace can still exhaust Free quotas for the installation. On Paid, check aggregate storage well before onboarding thousands of workspaces. A single script supports roughly 5,000 bindings depending on metadata size. Before reaching that boundary, group workspace bindings behind [internal Workers](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/) and record both the Worker group and binding in core.

### Sizing future chat

Run `node docs/experiments/d1-capacity.mjs` after `bun install`. The [local experiment](experiments/d1-capacity.mjs) inserted 20,000 synthetic messages per body size with two indexes using Drizzle and Miniflare. It measured three written rows per insert and 50 reads for an indexed 50-message page.

| Body size | Stored bytes per message across two runs |
| ---: | ---: |
| 80 B | 530–533 |
| 300 B | 788–790 |
| 1,000 B | 1,640–1,645 |

At 1,000 sends per day and 790 bytes each, one workspace accumulates about 288 MB per year. **100 such workspaces use 100 workspace databases plus one core**, with about 28.8 GB of history and 9M message-row writes per 30 days. The estimate excludes empty schema space, other tables, search, jobs, edits, deletes and attachments. Measure the final schema and real traffic before pricing.

### Scaling beyond a single workspace database

- Monitor per-database bytes, forecast days to capacity, scanned rows, p95 commit latency, overloads and background lag. Alert at 70% or if reaching it within 30 days. Benchmark at twice forecast peak with uneven room activity.
- Each primary processes queries serially. One workspace's message writes have independent capacity. Tune indexes, batch writes and keep presence and typing out of D1. [Read replicas and Sessions](https://developers.cloudflare.com/d1/best-practices/read-replication/) can accelerate history. Keep authorization on the primary and carry bookmarks per database.
- A second database for another workspace cannot increase capacity for a single large workspace. Before one workspace fills, plan explicit retention or historical segments with per-room sequence boundaries and an index in its home database. For sustained write pressure, partition busy rooms across additional databases dedicated solely to that workspace. Both extensions require new routing and migration tests.
- Monitor core separately. Expire stale sessions and verification records and paginate directories. Avoid a core write per message. If core saturates, split the directory and identity workloads after measuring bottlenecks.

## Hosted product roadmap

Use [hibernating WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) per room. Check membership and channel permissions on access and revoke live subscriptions when permissions change. Commit before acknowledging or broadcasting. Use room sequence numbers, stable client send IDs and an atomic outbox for retryable notifications. Deduplicate [Queue deliveries](https://developers.cloudflare.com/queues/reference/delivery-guarantees/).

Before public hosting, decide the policy for general join codes and verified email for elevated invitations. Selected channels are currently invitation metadata. Implement and test actual channel access enforcement before exposing private history. Add backups, export, deletion and an open-source license before release.

Offer self-hosting in the operator's Cloudflare account and a flat managed workspace fee with unlimited seats. Show included activity, storage, alerts and optional capacity upgrades in the dashboard. Budget for Workers, Durable Objects, D1, R2, jobs, email, backups and support using pilot measurements.
