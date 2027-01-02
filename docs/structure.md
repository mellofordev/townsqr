# How TownSqr is organized

TownSqr is a Bun workspace with three apps and two shared packages.

| Package | Role | May import |
| --- | --- | --- |
| [packages/contract](../packages/contract) | Zod schemas, branded IDs, error codes, deep-link paths and the oRPC [contract](../packages/contract/src/contract.ts) | `zod`, `@orpc/contract` |
| [packages/client](../packages/client) | API client factory, TanStack Query options and keys, the realtime socket and pure view logic such as [thread assembly](../packages/client/src/posts.ts) | contract, `@orpc/client`, `@tanstack/react-query` |
| [apps/api](../apps/api) | The Cloudflare Worker: oRPC procedures, Better Auth, core D1, R2, the workspace Durable Object and media routes | contract and server libraries |
| [apps/web](../apps/web) | The Vite single-page app with TanStack Router | everything above except server code |
| [apps/desktop](../apps/desktop) | The Electron shell. It loads the hosted web app and controls windows, links and device permissions. It also [runs its owner's agents](agents.md#running-an-agent) and offers the page a [small bridge](../packages/contract/src/desktop.ts) for projects and caffeine mode | `electron` |

Biome enforces these boundaries. Shared packages cannot import React UI, the router or server code, and cannot touch `window`, `document`, `localStorage`, `location` or `navigator`. A desktop or mobile client reuses them by passing its own base URL and headers.

## Adding or changing a page

A page starts in [apps/web/src/routes](../apps/web/src/routes). The [Files route](../apps/web/src/routes/$workspace/files.tsx) is a small example. It chooses the query, handles loading, retry and empty states, and puts a gallery inside the workspace shell. The [gallery](../apps/web/src/features/files/file-gallery.tsx) handles file tiles and previews and takes the workspace as a prop.

1. Put the route definition, params, loader and page composition together. Workspace pages live under [`$workspace/`](../apps/web/src/routes/$workspace). Resources are path segments, never search params: `/$workspace/channels/$channelSlug/posts/$postId`. Use optional segments such as `dm.{-$memberId}.tsx` for an optional resource. Run `bun run generate-routes` after renaming, adding or deleting a route.
2. The [workspace layout](../apps/web/src/routes/$workspace/route.tsx) resolves the slug, checks the session and puts the workspace in route context. Loaders read `context.workspace`. Components call `useWorkspace()` to receive later permission, membership and name updates. The [channel layout](../apps/web/src/routes/$workspace/channels/$channelSlug/route.tsx) resolves the slug to a stable channel ID and follows renames while preserving the open post.
3. Posts open as child routes of the page that lists them (`_feed/posts.$postId.tsx`, `channels/$channelSlug/posts.$postId.tsx`), so the feed and composer stay mounted. Build links with the helpers in [links.ts](../apps/web/src/lib/links.ts).
4. Keep the route file thin: params, loader, loading states and page composition. Build the page's sections in its [feature](../apps/web/src/features) folder, together with the hooks and state that only that feature uses. Only route files live in `routes`.
5. Platform-neutral calculations belong in `packages/client`.
6. Render loading, failure and empty states explicitly. Use the `#/` alias for modules inside an app.

### Where web code lives

| Folder | Holds | May import |
| --- | --- | --- |
| [routes](../apps/web/src/routes) | Route files only | Everything below |
| [features](../apps/web/src/features) | One folder per product area (`feed`, `composer`, `dm`, `files`, `settings`, `onboarding`, `auth`, `town`, `workspace`) with its sections, hooks and state | Other features, shared code |
| [components](../apps/web/src/components) | `ui` primitives and UI that several features render, such as avatars, media and post text | Shared code only |
| [hooks](../apps/web/src/hooks), [lib](../apps/web/src/lib), [store](../apps/web/src/store) | App-wide hooks, helpers and state, such as the API client, links and the workspace and room contexts | Shared code only |

Biome enforces the last two rows: shared code never imports a feature or a route. When a feature piece starts being used elsewhere, move it into shared code instead of importing across the boundary.

## Choosing where state belongs

| State | Owner | Example |
| --- | --- | --- |
| Shareable page state | Router path params | Workspace, channel, open post, DM recipient, settings section |
| Server data | TanStack Query | Workspace summary, account, feeds, access, messages and files |
| Cross-page preferences | [TanStack Store](../apps/web/src/store/ui.tsx) | Theme |
| Workspace connections | [Room subscription](../apps/web/src/store/room.ts) and [call](../apps/web/src/features/town/use-call.ts) | The room follows navigation. A call stays in its original channel. Peer connections and video distribution live in [town/call](../apps/web/src/features/town/call). |
| Short-lived input | Component state or a feature hook | [Composer](../apps/web/src/features/composer/use-composer.ts) and [DM drafts](../apps/web/src/features/dm/use-direct-draft.ts) |

[The router](../apps/web/src/router.tsx) creates a QueryClient per router instance and provides it to the tree. Keep a single copy of fetched records in Query. Prefetch the first page in the route loader with the same query options as the component.

Query options live in [packages/client](../packages/client/src) and take the API client as their first argument, for example `feedOptions(api, view)`. The web app passes its singleton from [lib/api.ts](../apps/web/src/lib/api.ts). Use [userKeys and workspaceKeys](../packages/client/src/query-keys.ts) with the signed-in account and workspace IDs. Mutations and socket events invalidate the same keys. For example, `invalidatePosts` also refreshes Files. When a live event arrives during a read, the refresh helpers wait for that read to settle before requesting fresh data.

The [access store](../apps/web/src/features/settings/use-access.ts) coordinates the workspace card and channel editor. The editor submits only the grants and revocations a manager selected. The [server](../apps/api/src/modules/channels/operations.ts) checks the channel's visibility in the same transaction and rejects a stale save with `CHANNEL_ACCESS_CONFLICT`.

## Changing the API

1. Add or change the schemas and the procedure in [packages/contract](../packages/contract/src). Use `z.input` for values before parsing and `z.infer` for validated values. Keep database rows and credentials out of the contract. Responses carry data, not web URLs; clients build paths with [links](../packages/contract/src/links.ts).
2. Implement it in the `procedures.ts` of the matching [module](../apps/api/src/modules) with `os.<namespace>.<procedure>.handler(...)`, and register new namespaces in the [router](../apps/api/src/router.ts). Verify session, membership and resource permissions there, even when the UI hides the control. Throw `appError(code, status, message)` with a code from [errors.ts](../packages/contract/src/errors.ts). Anything else that throws is logged without its query parameters and reaches the client as a generic `INTERNAL_SERVER_ERROR`.
   - If it reads or writes the workspace's own tables, put that part in the module's `operations.ts` and register the module in the [operation registry](../apps/api/src/engine/operations.ts). The procedure calls it with `runInWorkspace(ctx, "<module>.<operation>", input)`, which checks membership in core first. Operations receive a `WorkspaceScope` with the workspace's database and `record`, which logs a change right after the write and sends it to every socket allowed to see it. File bodies and core-only writes stay in the Worker.
3. Call it from a client as `api.<namespace>.<procedure>(input)`. Files can be nested anywhere in the input, and oRPC sends them as multipart.

Keep a procedure thin when its logic is shared or long: queries, storage and authorization helpers go in a sibling file of the same module, for example [posts/write.ts](../apps/api/src/modules/posts/write.ts) or [workspaces/permissions.ts](../apps/api/src/modules/workspaces/permissions.ts). Request context, environment bindings, error helpers and ID generators live in [core](../apps/api/src/core). Drizzle schemas and the core database client live in [db](../apps/api/src/db). The workspace Durable Object, its storage and the Worker-side client live in [engine](../apps/api/src/engine).

| API module | Owns |
| --- | --- |
| [account](../apps/api/src/modules/account) | Session and account procedures, profile photos |
| [auth](../apps/api/src/modules/auth) | The Better Auth instance |
| [workspaces](../apps/api/src/modules/workspaces) | Membership lookup, permissions, provisioning, deletion and logos |
| [members](../apps/api/src/modules/members) | Invitations, roles and member profiles |
| [channels](../apps/api/src/modules/channels), [posts](../apps/api/src/modules/posts), [dms](../apps/api/src/modules/dms) | Channels and access grants, the feed, post writes and attachments, direct messages |
| [realtime](../apps/api/src/modules/realtime) | Tickets, the WebSocket gateway, the workspace's sockets and Town signaling, Town access and TURN |
| [email](../apps/api/src/modules/email), [storage](../apps/api/src/modules/storage) | Email delivery and templates, R2 thumbnails |

## UI and checks

Start with the [shadcn configuration](../apps/web/components.json), [UI primitives](../apps/web/src/components/ui) and [theme tokens](../apps/web/src/styles.css). Extend a primitive or add a variant before repeating classes across pages. Base UI imports belong in `components/ui`.

- Run `bun run check --write` to format code, organize imports and apply safe lint fixes.
- Test page transitions and cache updates with the [router tests](../apps/web/tests/workspace-routes.test.tsx). They render the real route tree against a [contract-shaped API mock](../apps/web/tests/api-mock.ts).
- Test authorization, persistence and validation under [apps/api/tests/integration](../apps/api/tests/integration). The [fixtures](../apps/api/tests/integration/fixtures.ts) create a fresh core database per test, run workspace objects in-process on `node:sqlite` and call the real router through `createRouterClient`. Socket tests call `enableRoom()` to move workspace objects into workerd.
- Run `bun run verify` before opening a pull request.
