# How TownSqr is organized

A page starts in [src/routes](../src/routes). The [Files route](../src/routes/_workspace/files.tsx) is a small example. It chooses the query, handles loading, retry and empty states, and puts a gallery inside the workspace shell. The [gallery](../src/components/media/file-gallery.tsx) handles file tiles and previews. It has no route dependencies.

## Adding or changing a page

1. Put the route definition, search validation, loader and page composition together. Protected pages live under [`_workspace/`](../src/routes/_workspace). The underscore keeps that directory out of public URLs. Run `bun run generate-routes` after renaming, adding or deleting a route.
2. Use the [workspace layout](../src/routes/_workspace.tsx) for session and workspace checks. Loaders can read `context.workspace`. Components read `useWorkspace()` to receive later permission, membership and name updates. The [channel route](../src/routes/_workspace/channels/$channelSlug.tsx) resolves the URL slug to a stable channel ID and follows renames while preserving the current thread.
3. Keep the page in the route. Extract a focused piece such as a form, list, toolbar or media viewer to [components](../src/components) under its feature. Share a hook when several views need the same interaction. Keep pure calculations such as [thread assembly](../src/lib/posts.ts) in [lib](../src/lib).
4. Render loading, failure and empty states explicitly. Early returns work well inside the route when the shell stays visible. Use the `#/` alias for internal modules. Biome checks type-only imports, flags nested ternaries and prevents direct database imports in page code.

## Choosing where state belongs

| State | Owner | Example |
| --- | --- | --- |
| Shareable page state | Router params and validated search | Channel slug, open post, DM recipient, settings tab |
| Server data | TanStack Query | Workspace summary, account, feeds, access, messages and files |
| Cross-page preferences | [TanStack Store](../src/store/ui.tsx) | Theme |
| Workspace connections | [Room subscription](../src/store/room.ts) and [call](../src/store/call.ts) | The room follows navigation. A call stays in its original channel. |
| Short-lived input | Component state or a feature hook | [Composer](../src/hooks/use-composer.ts) and [DM drafts](../src/hooks/use-direct-draft.ts) |

[The router](../src/router.tsx) creates a QueryClient for each router instance and connects it to SSR. The root creates a UI store per render tree. Avoid module-level stores with per-user data. Keep a single copy of fetched records in Query. The workspace context exposes the current query result. The workspace shell stays mounted while the router prepares the next panel. Prefetch the first page in the route loader with the same query options as the component. Include search fields that change the query in `loaderDeps`.

Define query options in [store](../src/store) and reuse them in loaders and components. Use [userKeys and workspaceKeys](../src/store/query-keys.ts) with the signed-in account and workspace IDs. Include the channel, peer, post or filters that change the result. Mutations and socket events invalidate the same keys. For example, `invalidatePosts` also refreshes Files and Ontology. Message history, inbox, access lists and the initial Files and Ontology results have a five-second handoff between preloading and mounting. Mentions and typed knowledge searches still release inactive results immediately.

Keep cache updates in the feature store. The [direct message store](../src/store/direct-messages.ts) merges older pages only when the cursor still matches. When a live event arrives during a read, the [refresh helpers](../src/store/query-keys.ts) wait for that read to settle before requesting fresh data.

The [access store](../src/store/access.ts) coordinates the workspace card and channel editor. The editor submits only the grants and revocations a manager selected. The [server](../src/functions/channel-access.ts) checks the channel's visibility in the same D1 batch that applies those changes. Switching to Everyone clears all individual grants.

## Sharing types and enforcing access

Define request schemas in [types](../src/types). Use `z.input` for values before parsing and `z.infer` for validated values. For example, [newChannel](../src/types/workspace.ts) derives the slug from the channel name. When a server function already defines a response, derive the view type with a type-only import as in [direct messages](../src/types/direct-messages.ts). Keep database rows and server credentials out of those contracts.

Expose reads and mutations through [TanStack Start server functions](../src/functions). Validate every request again on the server and verify session, membership and resource permissions there. Route redirects and hidden controls only guide navigation. Put Worker bindings, authorization and storage operations in [server](../src/server) and Drizzle schemas in [db](../src/db).

## UI and checks

Start with the [shadcn configuration](../components.json), [UI primitives](../src/components/ui) and [theme tokens](../src/styles.css). Extend a primitive or add a variant before repeating classes across pages. Base UI imports belong in `components/ui`. Specialized controls such as the video timeline and hidden upload inputs stay with their feature.

- Run `bun run check --write` to format code, organize imports and apply safe lint fixes.
- Test page transitions and cache updates with the [generated router tests](../tests/workspace-routes.test.tsx). Run `bun run test --project app` for the application suite.
- Test authorization, persistence and validation under [tests/d1](../tests/d1). The [fixtures](../tests/d1/fixtures.ts) create fresh local bindings and apply migrations per test. Use `bun run test --project d1` for this suite.
- Run `bun run verify` before opening a pull request. It checks formatting and lint, TypeScript, both test projects and the production builds.
