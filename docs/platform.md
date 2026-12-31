# Platform architecture

TownSqr ships one API and several clients. The web dashboard comes first. A desktop app (Electron) and a native mobile app (Expo React Native) will reuse the same contract and client package. Nothing renders on the server.

```
packages/contract   schemas + oRPC contract      ← single source of truth
packages/client     API client, queries, socket  ← shared by web, desktop, mobile
apps/api            Cloudflare Worker            ← implements the contract
apps/web            Vite SPA + TanStack Router   ← first client
```

## One Worker, one origin

The [Worker](../apps/api/src/index.ts) serves the built SPA as static assets and handles everything under `/api`:

| Path | Purpose |
| --- | --- |
| `/api/rpc/*` | oRPC procedures from the [contract](../packages/contract/src/contract.ts) |
| `/api/auth/*` | Better Auth |
| `/api/realtime?ticket=…` | Workspace WebSocket, routed to the workspace's `Workspace` Durable Object |
| `/api/attachments`, `/api/avatar`, `/api/workspace-logo` | Authorized media reads from R2 |

Unknown paths fall back to `index.html`, so deep links load the SPA. In development the Cloudflare Vite plugin runs the same Worker, which keeps one origin and one set of cookies.

## URLs

Resources are path segments. Search params are reserved for view options such as Ontology filters.

| Path | Page |
| --- | --- |
| `/` | Redirects to the default workspace or onboarding |
| `/:workspace` and `/:workspace/posts/:post` | Workspace feed and a post opened from it |
| `/:workspace/channels/:channel` and `…/posts/:post#comment-:id` | Channel feed, an open post and a reply anchor |
| `/:workspace/dm/:member` | A direct conversation (`self` is private notes) |
| `/:workspace/files`, `/:workspace/ontology/:node?` | Files, and Ontology catch-up or one message's connected knowledge |
| `/:workspace/settings/account/:section?`, `/:workspace/settings/workspace`, `/:workspace/settings/channels/:channel/:section?` | Settings |
| `/join/:code?` | Join with an invite |

Workspace slugs are fixed when a workspace is created and never reuse reserved names. Channel slugs follow renames, and open pages move to the new slug in place. Post and message IDs are UUIDv7. They are not guessable, they sort by creation time and they double as pagination cursors.

[links.ts](../packages/contract/src/links.ts) builds the same paths for every client. Desktop deep links (`townsqr://<path>`) and mobile universal links resolve through it, so a shared link opens the same resource everywhere.

## Authentication

| Client | Session | Requests |
| --- | --- | --- |
| Web | Better Auth cookie | Same-origin. The oRPC link adds a CSRF header and the Worker rejects requests without it. |
| Mobile | Better Auth [bearer token](https://better-auth.com/docs/plugins/bearer), stored in the OS keychain or secure storage | `createApi({ baseUrl, headers: () => ({ Authorization: "Bearer …" }) })` |
| Desktop | Session cookie in the app's own profile. Google sign-in runs in the system browser at `/login/desktop`, which returns a single-use code to a temporary `127.0.0.1` address. The [app](../apps/desktop/src/browser-sign-in.ts) trades it for its own session through [`/api/auth/desktop/session`](../apps/api/src/modules/auth/desktop.ts). | Loads the web app |

WebSockets cannot carry custom headers from every runtime. A client calls `realtime.ticket` for a signed ticket that is valid for one minute, then connects to `/api/realtime?ticket=…`. The Worker verifies the signature, the live session and the membership before upgrading. This replaces cookie and Origin checks, so it works the same way for browsers, Electron and React Native.

## Building another client

1. Create the API with the deployed origin and a header function that returns the bearer token.
2. Reuse the query options from `@townsqr/client` with your QueryClient. They take the API as their first argument.
3. Open the workspace sync engine with `openWorkspaceSync({ client, connect, … })`, where `connect` exchanges a ticket for `realtimeUrl(baseUrl, ticket)`. It keeps your query caches current from the change stream.
4. Map routes to the same paths as `links`.

The client package has no DOM or browser-storage dependencies. Biome blocks them in `packages/*`.

## Planned features and where they plug in

None of these exist yet. The structure leaves room for them without another restructuring.

**Interactive posts.** Add a versioned `blocks` field to posts in the contract: a discriminated union of declarative components such as polls, checklists, forms, embeds and agent cards. Each client renders blocks from its own component registry: React DOM on web and desktop, React Native on mobile. User or agent content should never ship executable JSX. Declarative blocks keep posts safe, searchable and portable across clients. Block actions become contract procedures, such as `blocks.act({ postId, blockId, action })`, with the same server-side authorization as every other write.

**Agents in a workspace.** Treat an agent as a workspace member whose kind is `agent`. A manager creates it and it holds a scoped API token. An agent calls the same contract as any client through `@townsqr/client`, so it can read channels, post, reply and react under its own identity and permissions. A provider bridge, in the style of t3code, runs Claude Code, Codex or another CLI locally and relays between the CLI session and a channel or DM. Joining a Town needs a media participant on the room protocol, for example text-to-speech in and speech-to-text out, and comes after text.

**MCP.** Every procedure already has Zod input and output schemas. An `/api/mcp` route can expose a curated set of them as MCP tools, using the agent's token for authorization. The ontology procedures (`search`, `node`, `context`, `catchUp`) are the retrieval tools, and they already apply the caller's channel access. Claude, Codex and other MCP hosts would then work with a workspace without custom glue.

**Workspace themes.** Add a `theme` schema to the contract: a strict set of design tokens such as colors, radii and fonts, validated by Zod with no raw CSS. Store it per workspace and edit it as JSON in workspace settings, the way VS Code edits theme settings. Web maps tokens to the CSS variables in [styles.css](../apps/web/src/styles.css). React Native maps the same tokens to its theme provider.
