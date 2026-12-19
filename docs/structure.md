# How TownSqr is organized

TownSqr is a Bun workspace with two apps and two shared packages.

| Package | Role | May import |
| --- | --- | --- |
| [packages/contract](../packages/contract) | Zod schemas, branded IDs, error codes, deep-link paths and the oRPC [contract](../packages/contract/src/contract.ts) | `zod`, `@orpc/contract` |
| [packages/client](../packages/client) | API client factory, TanStack Query options and keys, the realtime socket and pure view logic such as [thread assembly](../packages/client/src/posts.ts) | contract, `@orpc/client`, `@tanstack/react-query` |
| [apps/api](../apps/api) | The Cloudflare Worker: oRPC procedures, Better Auth, D1, R2, the workspace Durable Object and media routes | contract and server libraries |
| [apps/web](../apps/web) | The Vite single-page app with TanStack Router | everything above except server code |

Biome enforces these boundaries. Shared packages cannot import React UI, the router or server code, and cannot touch `window`, `document`, `localStorage`, `location` or `navigator`. A desktop or mobile client reuses them by passing its own base URL and headers.

## Adding or changing a page

A page starts in [apps/web/src/routes](../apps/web/src/routes). The [Files route](../apps/web/src/routes/$workspace/files.tsx) is a small example. It chooses the query, handles loading, retry and empty states, and puts a gallery inside the workspace shell. The [gallery](../apps/web/src/components/media/file-gallery.tsx) handles file tiles and previews and takes the workspace as a prop.

1. Put the route definition, params, loader and page composition together. Workspace pages live under [`$workspace/`](../apps/web/src/routes/$workspace). Resources are path segments, never search params: `/$workspace/channels/$channelSlug/posts/$postId`. Use optional segments such as `dm.{-$memberId}` for an optional resource. Run `bun run generate-routes` after renaming, adding or deleting a route.
2. The [workspace layout](../apps/web/src/routes/$workspace/route.tsx) resolves the slug, checks the session and puts the workspace in route context. Loaders read `context.workspace`. Components call `useWorkspace()` to receive later permission, membership and name updates. The [channel layout](../apps/web/src/routes/$workspace/channels/$channelSlug/route.tsx) resolves the slug to a stable channel ID and follows renames while preserving the open post.
3. Posts open as child routes of the page that lists them (`_feed/posts.$postId.tsx`, `channels/$channelSlug/posts.$postId.tsx`), so the feed and composer stay mounted. Build links with the helpers in [links.ts](../apps/web/src/lib/links.ts).
4. Keep the page in the route. Extract a focused piece such as a form, list, toolbar or media viewer to [components](../apps/web/src/components) under its feature. Share a hook when several views need the same interaction. Platform-neutral calculations belong in `packages/client`.
5. Render loading, failure and empty states explicitly. Use the `#/` alias for modules inside an app.

## Choosing where state belongs

| State | Owner | Example |
| --- | --- | --- |
| Shareable page state | Router path params | Workspace, channel, open post, DM recipient, settings section |
| Server data | TanStack Query | Workspace summary, account, feeds, access, messages and files |
| Cross-page preferences | [TanStack Store](../apps/web/src/store/ui.tsx) | Theme |
| Workspace connections | [Room subscription](../apps/web/src/store/room.ts) and [call](../apps/web/src/store/call.ts) | The room follows navigation. A call stays in its original channel. |
| Short-lived input | Component state or a feature hook | [Composer](../apps/web/src/hooks/use-composer.ts) and [DM drafts](../apps/web/src/hooks/use-direct-draft.ts) |

[The router](../apps/web/src/router.tsx) creates a QueryClient per router instance and provides it to the tree. Keep a single copy of fetched records in Query. Prefetch the first page in the route loader with the same query options as the component.

Query options live in [packages/client](../packages/client/src) and take the API client as their first argument, for example `feedOptions(api, view)`. The web app passes its singleton from [lib/api.ts](../apps/web/src/lib/api.ts). Use [userKeys and workspaceKeys](../packages/client/src/query-keys.ts) with the signed-in account and workspace IDs. Mutations and socket events invalidate the same keys. For example, `invalidatePosts` also refreshes Files and Ontology. When a live event arrives during a read, the refresh helpers wait for that read to settle before requesting fresh data.

The [access store](../apps/web/src/store/access.ts) coordinates the workspace card and channel editor. The editor submits only the grants and revocations a manager selected. The [server](../apps/api/src/rpc/channels.ts) checks the channel's visibility in the same D1 batch and rejects a stale save with `CHANNEL_ACCESS_CONFLICT`.

## Changing the API

1. Add or change the schemas and the procedure in [packages/contract](../packages/contract/src). Use `z.input` for values before parsing and `z.infer` for validated values. Keep database rows and credentials out of the contract. Responses carry data, not web URLs; clients build paths with [links](../packages/contract/src/links.ts).
2. Implement it in [apps/api/src/rpc](../apps/api/src/rpc) with `os.<namespace>.<procedure>.handler(...)`. Verify session, membership and resource permissions there, even when the UI hides the control. Throw `appError(code, status, message)` with a code from [errors.ts](../packages/contract/src/errors.ts).
3. Call it from a client as `api.<namespace>.<procedure>(input)`. Files can be nested anywhere in the input, and oRPC sends them as multipart.

Put Worker bindings, authorization and storage operations in [server](../apps/api/src/server) and Drizzle schemas in [db](../apps/api/src/db).

## UI and checks

Start with the [shadcn configuration](../apps/web/components.json), [UI primitives](../apps/web/src/components/ui) and [theme tokens](../apps/web/src/styles.css). Extend a primitive or add a variant before repeating classes across pages. Base UI imports belong in `components/ui`.

- Run `bun run check --write` to format code, organize imports and apply safe lint fixes.
- Test page transitions and cache updates with the [router tests](../apps/web/tests/workspace-routes.test.tsx). They render the real route tree against a [contract-shaped API mock](../apps/web/tests/api-mock.ts).
- Test authorization, persistence and validation under [apps/api/tests/d1](../apps/api/tests/d1). The [fixtures](../apps/api/tests/d1/fixtures.ts) create fresh local bindings, apply migrations per test and call the real router through `createRouterClient`.
- Run `bun run verify` before opening a pull request.
