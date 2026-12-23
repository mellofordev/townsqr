# TownSqr

TownSqr is a workspace feed. A React single-page app talks to one Cloudflare Worker through a typed [oRPC](https://orpc.dev) contract. The same contract will serve the desktop (Electrobun) and mobile (Expo) clients. Better Auth handles sign-in and Drizzle maps the data. One shared D1 database stores accounts and memberships. Each workspace has its own D1 database for channels, posts, comments and reactions.

Every workspace lives under its own slug: `/<workspace>`, `/<workspace>/channels/<channel>`, `/<workspace>/channels/<channel>/posts/<post>`, `/<workspace>/dm/<member>`. Post and message IDs are UUIDv7. [Platform architecture](docs/platform.md) explains the packages, the URL scheme, client authentication and where upcoming features plug in.

## Using TownSqr

1. Create an account and name a workspace, or join one with an invite link or code. New workspaces start with `#general`.
2. Owners and admins can create channels with **+** and share an invite from **Invite people**. Anyone with the code can join as a member. Channels are open to all workspace members by default.
3. **Feed** shows the newest posts across the workspace. Pick a destination in the composer or open a channel to post there. Use **Cmd+Enter** or **Ctrl+Enter** to send.
4. Choose **Comment** on a post or **Reply** on any comment. The smile button adds emoji reactions. Select a reaction again to remove your own.

The composer expands for longer drafts, up to 20,000 characters. Use **@** to tag people in the channel. Mentions are saved with the message and do not send notifications. **Aa** offers bold, italics and inline code.

Open **DMs** to search workspace members and start a private text conversation. Press **Enter** to send or **Shift+Enter** for a new line. Messages and sidebar previews update live. Choose **Yourself** for private notes in the current workspace. DMs stay out of channels, the feed and Ontology.

Use the paperclip, paste or drop to attach up to five files per message (10 MB each, 20 MB total). You can send files without text. **Files** shows a gallery of attachments from channels you can access. Open a photo or video to browse across posts, click a document to download it, or follow the channel link below a file to its original post or reply.

Click an image or video in a draft to preview it locally before sending. The same viewer opens attachments in messages and **Files**. Swipe or use the navigation buttons to browse, double-click or pinch to zoom a photo, and press **Esc** to return. Use **Download** to save the original file.

For video, use **Space** or **K** to play or pause, **←/→** to seek five seconds, **0–9** to jump to a percentage, and **Shift + ←/→** to change attachments. **M** toggles mute, **<** and **>** adjust speed, **F** toggles fullscreen and **P** toggles picture-in-picture where available. Playback of MP4, WebM and QuickTime depends on browser codec support.

Owners and admins can open the **…** menu next to a channel name. **Manage channel** opens the General tab for renaming or deleting a channel. Renaming can change the link. Deletion requires confirmation. **Manage access** opens the Access tab. A restricted channel is visible to owners, admins and selected workspace members. Reopening it shares its history with the whole workspace.

Open the workspace avatar at the bottom of the sidebar. Choose **Account settings** to change your display name, profile photo or theme. Select **Sign-in and security** to manage sessions or change your password if you have one.

Profile photos are shared across your workspaces. Choose a JPEG, PNG or WebP up to 10 MB. Your browser crops the center to a 256 × 256 thumbnail before uploading it. **Remove photo** restores your initials.

Owners and admins can choose **Workspace settings** in the same menu to rename the workspace or upload a logo. Owners can delete the workspace under **Danger zone** after typing its URL. Everyone loses access at once, and its channels, posts, messages and files are removed. **Sign-in and security** also has **Delete account**. It asks for your password, or a sign-in within the last day for Google-only accounts. Delete any workspace you own first. The browser crops the center of the image to fill the circular avatar in the sidebar and workspace switcher. Choose a PNG, JPEG or WebP file up to 10 MB. **Remove logo** restores the workspace initial.

The feed uses a workspace WebSocket for live updates and refreshes on reconnect. A page contains up to 20 top-level posts with all their replies. Use the workspace menu to switch between joined workspaces.

## Town

Open **New post**, choose a channel and click **Start Town** in the composer. This posts a separate invitation. Your draft stays in the composer. The microphone starts on, and the camera starts off. A Town can have up to 50 participants, including the host.

Every active camera and one shared screen can use distributed WebRTC. With five compatible helpers, each publisher encodes its video once for distributed viewers. The helpers share the upload. Camera quality adjusts to the number of cameras and viewer playback. Browsers switch individual viewers to direct video when needed. A full grid still uses substantial bandwidth and device resources.

Use the bottom bar to mute, turn on your camera, share your screen, expand the view or leave. You stay connected when you switch channels within the workspace. Click the original channel name to return. When the last person leaves, the message shows **Town ended**.

Use HTTPS or localhost. [How a Town works](docs/town.md) walks through the Durable Object, WebRTC, screen sharing, network limits and optional TURN configuration.

## Ontology

The Ontology UI is temporarily hidden. Direct links return to the workspace feed. Indexing and permission checks continue in the background. Set `VITE_ENABLE_ONTOLOGY=true` in the web build environment and rebuild or restart Vite to restore the UI.

Ontology is the workspace's memory. Every post, reply, file and Town in a channel becomes a node as soon as it is sent. Nobody tags or curates anything. Nodes link to each other: replies, attached files and pasted post links connect immediately, and the Worker later infers which messages answer, resolve, supersede, duplicate, contradict or follow up on earlier ones. Questions show as **Open question**, **Answered** or **Unanswered** after two weeks. Decisions show as **Decision** until a later message replaces them.

Choose **Ontology** in the sidebar to catch up. **For you** lists replies in your threads, mentions and answers to your questions since your last visit. **Open questions** and **Decisions** show what the team still needs and what it settled. Search finds messages and files by keyword in any language, and by meaning when embeddings are configured. Select a result to see the messages connected to it, who can help and the original discussion.

Restricted channels stay restricted. You only see nodes, links and suggestions from channels you can open. Owners and admins see everything. DMs are never part of Ontology.

See [Live collaboration and company knowledge](docs/realtime-and-knowledge.md) for the data model, indexing pipeline and the agent integration plan.

## Local development

Use Bun and Node.js 22.13 or later. Wrangler uses the binding names in [apps/api/wrangler.jsonc](apps/api/wrangler.jsonc) for local storage. You get one core database and two workspace databases without a Cloudflare account. `bun run dev` starts Vite with the Cloudflare plugin, so the SPA and the Worker share one origin on port 3000.

```sh
bun install
# On a fresh checkout, generate a local secret once. Keep this file private.
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" >> apps/api/.env.local
bun run db:migrate
bun run dev
```

Visit [localhost:3000](http://localhost:3000). Use email and password locally. See [apps/api/.env.example](apps/api/.env.example) for optional Google sign-in and sender configuration. The [local email simulator](https://developers.cloudflare.com/email-service/observability/local-development/sending/) saves messages to temporary files and prints the paths in the dev console. Open the text file for a reset or invite link. Local messages never reach an inbox.

Migrations were re-baselined for the platform refactor. Delete `apps/api/.wrangler/state` once if your local databases predate it, then run `bun run db:migrate`.

- `bun run db:generate` generates separate core and workspace migrations after schema changes.
- `bun run db:migrate` applies pending migrations to every configured **local** D1 binding.
- `bun run db:capacity` lists free local workspace bindings.
- `bun run check` checks formatting, imports and lint rules in application code, scripts, tests and TypeScript configuration files. Use `bun run check --write` to apply safe fixes.
- `bun run test` runs every Vitest project: `web` (UI and router), `client` (shared client logic), `api` (Worker units) and `d1` (Worker integrations against disposable databases). Pass `--project <name>` to run one.
- `bun run typecheck` checks every package. `bun run build` builds the SPA and the Worker.
- `bun run verify` runs the Biome checks, TypeScript, the full test suite and the production build in order.

To add local capacity, copy a workspace entry in [wrangler.jsonc](apps/api/wrangler.jsonc). Give it a new numeric suffix and database name. Keep `drizzle/d1/workspace`, run `bun run db:migrate` and restart the dev server. Keep existing binding names stable.

## Where shared code lives

Read the [structure guide](docs/structure.md) for the route, state, validation and UI conventions.

| When changing | Start here |
| --- | --- |
| API surface | The [contract](packages/contract/src/contract.ts) lists every procedure with its input and output schemas. [IDs](packages/contract/src/model.ts), [posts](packages/contract/src/posts.ts) and [access inputs](packages/contract/src/access.ts) live beside it. |
| Server behavior | Each [module](apps/api/src/modules) owns one domain: its `procedures.ts` implements that part of the contract, and its other files hold the queries, storage and authorization it needs. Cross-cutting pieces live in [core](apps/api/src/core) and [db](apps/api/src/db). |
| Workspace pages | The [workspace layout](apps/web/src/routes/$workspace/route.tsx) resolves the slug, checks the session and owns the workspace connections. Write each page in [its route](apps/web/src/routes/$workspace) and build its sections in the matching [feature](apps/web/src/features). |
| Cached reads | [Query options](packages/client/src) take the API client as their first argument. [Query keys](packages/client/src/query-keys.ts) scope results by account and workspace. Use `invalidatePosts` after post changes so the feed, Ontology and Files stay in sync. |
| UI and preferences | [shadcn primitives](apps/web/src/components/ui) provide controls. The [UI store](apps/web/src/store/ui.tsx) manages the theme. |
| Posts and replies | [Post models](packages/client/src/posts.ts) group reactions and build threads. [Post writes](apps/api/src/modules/posts/write.ts) check the destination during the insert for messages, replies and Town invitations. |
| Town and live updates | [Realtime schemas](packages/contract/src/realtime.ts) define commands and events. [Room socket](packages/client/src/room-socket.ts) handles heartbeat and cleanup. [Room protocol](apps/api/src/modules/realtime/protocol.ts) validates private Worker requests and stored socket state. |

## Google sign-in

The login and signup pages show Google when Better Auth has both credentials. Email and password work without Google.

1. Create or select a **Web application** OAuth client in [Google Cloud](https://console.cloud.google.com/auth/clients). Add `http://localhost:3000/api/auth/callback/google` to its authorized redirect URIs.
2. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the existing `apps/api/.env.local` file alongside `BETTER_AUTH_SECRET`. Keep them server-side. If you use `.dev.vars`, [Wrangler skips the dotenv files](https://developers.cloudflare.com/workers/local-development/environment-variables/), so put all three values in that file instead.
3. Restart `bun run dev` and open [login](http://localhost:3000/login). For a deployed Worker, set both Google credentials as Worker secrets, set `BETTER_AUTH_URL` to the public origin and register that origin's `/api/auth/callback/google` URL with Google.

See [Better Auth's Google provider guide](https://better-auth.com/docs/authentication/google) for the OAuth setup.

## Transactional email

The Worker uses the `EMAIL` binding in [wrangler.jsonc](apps/api/wrangler.jsonc) for invitations, welcome messages, password resets and password change notices. No email API key is needed.

Before deploying, [onboard the sending domain](https://developers.cloudflare.com/email-service/get-started/send-emails/) in Cloudflare Email Service. Set `EMAIL_FROM` in the Worker configuration to an address on that domain, optionally with a display name. Set `BETTER_AUTH_URL` to the public origin so email links open the deployed app.

[Workers Free](https://developers.cloudflare.com/email-service/platform/pricing/) can only send to destination addresses verified in your Cloudflare account. Verify each tester's address for a private pilot. Use Workers Paid before offering password recovery to the public. If Cloudflare rejects an invitation, the sender can still copy the link from workspace settings.

## Cloudflare deployment

Create a private R2 bucket named `townsqr-attachments` in the deployment account for the `ATTACHMENTS` binding in [wrangler.jsonc](apps/api/wrangler.jsonc). Keep public access disabled. The Worker checks channel membership on each file request. Wrangler provides local R2 storage during development.

Ontology needs a queue and a vector index. Create the metadata index before the first deploy, because Vectorize only indexes vectors written after it exists:

```sh
wrangler queues create townsqr-knowledge
wrangler vectorize create townsqr-knowledge --dimensions=768 --metric=cosine
wrangler vectorize create-metadata-index townsqr-knowledge --property-name=channel_id --type=string
```

The deployment config adds the `AI` and `KNOWLEDGE_INDEX` bindings. Locally there is no Workers AI or Vectorize simulation, so `bun run dev` indexes with keyword search and simple question and decision heuristics.

The [D1 setup guide](docs/d1-scaling.md#remote-setup) covers the core database, runner credentials and capacity ceiling. The deployment runner generates the remote bindings from the core registry. Leave the checked-in configuration local.

After setup, `bun run db:scale:remote` previews capacity changes. Adding `--apply` can create databases and deploy the checked-out Worker. Add `--watch` after `--apply` to check every five minutes. Keep one runner on the approved release. For normal releases use `bun run db:migrate:remote` followed by `bun run deploy`.
