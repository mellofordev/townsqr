# TownSqr

TownSqr is a workspace feed built with TanStack Start, Cloudflare Workers, Better Auth and Drizzle. One shared D1 database stores accounts and memberships. Each workspace has its own D1 database for channels, posts, comments and reactions.

## Using TownSqr

1. Create an account and name a workspace, or join one with an invite link or code. New workspaces start with `#general`.
2. Owners and admins can create channels with **+** and share an invite from **Invite people**. Anyone with the code can join as a member. Channels are open to all workspace members by default.
3. **Feed** shows the newest posts across the workspace. Pick a destination in the composer or open a channel to post there. Use **Cmd+Enter** or **Ctrl+Enter** to send.
4. Choose **Comment** on a post or **Reply** on any comment. The smile button adds emoji reactions. Select a reaction again to remove your own.

Owners and admins can open the **…** menu next to a channel name. **Manage channel** opens the General tab for renaming or deleting a channel. Renaming can change the link. Deletion requires confirmation. **Manage access** opens the Access tab. A restricted channel is visible to owners, admins and selected workspace members. Reopening it shares its history with the whole workspace.

Open your profile menu and choose **Account settings** to change your display name, switch themes or sign out of this or other sessions. Accounts with a password can change it here.

The feed uses a workspace WebSocket for live updates and refreshes on reconnect. A page contains up to 20 top-level posts with all their replies. Use the workspace menu to switch between joined workspaces.

## Huddles and knowledge

- Open a channel and select **Huddle** to start or join an audio call with up to six people. Leaving the channel ends your participation. Use localhost or HTTPS. This version uses direct WebRTC audio and may need a TURN relay on restrictive networks.
- In a post or reply, write `[[project:Atlas]]`, `[[team:Design]]`, `[[decision:Use navy]]` or `[[topic:Onboarding]]`. Click the reference to see related sources across channels you can read. **Knowledge** also searches ordinary posts and comments.

See [Live collaboration and company knowledge](docs/realtime-and-knowledge.md) for the data model, local checks and proposed provider bridge for Codex, Claude Code and other agents.

## Local development

Use Bun and Node.js 22.13 or later. Wrangler uses the binding names in [wrangler.jsonc](wrangler.jsonc) for local storage. You get one core database and two workspace databases without a Cloudflare account or a Postgres connection.

```sh
bun install
# On a fresh checkout, generate a local secret once. Keep this file private.
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" >> .env.local
bun run db:migrate
bun run dev
```

Visit [localhost:3000](http://localhost:3000). Use email and password locally. See [.env.example](.env.example) for optional Google sign-in.

- `bun run db:generate` generates separate core and workspace migrations after schema changes.
- `bun run db:migrate` applies pending migrations to every configured **local** D1 binding.
- `bun run db:capacity` lists free local workspace bindings.
- `bun run test` checks workspace isolation, nested replies, reactions, pagination, tooltip timing and capacity management with disposable databases.
- `bun run typecheck` and `bun run build` check TypeScript and build the Worker.

To add local capacity, copy a workspace entry in [wrangler.jsonc](wrangler.jsonc). Give it a new numeric suffix and database name. Keep `drizzle/d1/workspace`, run `bun run db:migrate` and restart the dev server. Keep existing binding names stable.

## Google sign-in

The login and signup pages show Google when Better Auth has both credentials. Email and password work without Google.

1. Create or select a **Web application** OAuth client in [Google Cloud](https://console.cloud.google.com/auth/clients). Add `http://localhost:3000/api/auth/callback/google` to its authorized redirect URIs.
2. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the existing `.env.local` file alongside `BETTER_AUTH_SECRET`. Keep them server-side. If you use `.dev.vars`, [Wrangler skips the dotenv files](https://developers.cloudflare.com/workers/local-development/environment-variables/), so put all three values in that file instead.
3. Restart `bun run dev` and open [login](http://localhost:3000/login). For a deployed Worker, set both Google credentials as Worker secrets, set `BETTER_AUTH_URL` to the public origin and register that origin's `/api/auth/callback/google` URL with Google.

See [Better Auth's Google provider guide](https://better-auth.com/docs/authentication/google) for the OAuth setup.

## Cloudflare deployment

The [D1 setup guide](docs/d1-scaling.md#remote-setup) covers the core database, runner credentials and capacity ceiling. The deployment runner generates the remote bindings from the core registry. Leave the checked-in configuration local.

After setup, `bun run db:scale:remote` previews capacity changes. Adding `--apply` can create databases and deploy the checked-out Worker. Add `--watch` after `--apply` to check every five minutes. Keep one runner on the approved release. For normal releases use `bun run db:migrate:remote` followed by `bun run deploy`.
