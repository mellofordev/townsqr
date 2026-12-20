import type { MessageBatch } from "@cloudflare/workers-types";
import { RPCHandler } from "@orpc/server/fetch";
import {
	SimpleCsrfProtectionHandlerPlugin,
	StrictGetMethodPlugin,
} from "@orpc/server/plugins";
import { router } from "#/rpc/router.ts";
import { serveAvatar } from "#/server/avatar.ts";
import type { AppEnv } from "#/server/env.ts";
import { consolidate } from "#/server/ontology/consolidate.ts";
import { consume, type IngestMessage } from "#/server/ontology/queue.ts";
import { serveAttachment } from "#/server/post-media.ts";
import { upgrade } from "#/server/realtime.ts";
import { serveWorkspaceLogo } from "#/server/workspace-logo.ts";

export { WorkspaceRoom } from "#/server/workspace-room.ts";

export const rpc = new RPCHandler(router, {
	plugins: [
		new StrictGetMethodPlugin(),
		new SimpleCsrfProtectionHandlerPlugin(),
	],
});

const media: Record<string, (request: Request) => Promise<Response>> = {
	"/api/attachments": serveAttachment,
	"/api/avatar": serveAvatar,
	"/api/workspace-logo": serveWorkspaceLogo,
};

// Static assets are served before the Worker runs. Only /api reaches here.
export default {
	async fetch(request: Request, env: AppEnv) {
		const { pathname } = new URL(request.url);
		if (pathname.startsWith("/api/auth/")) {
			const { auth } = await import("#/server/auth.ts");
			return auth.handler(request);
		}
		if (pathname === "/api/realtime") return upgrade(request, env);
		const serve = media[pathname];
		if (serve && request.method === "GET") return serve(request);
		const { matched, response } = await rpc.handle(request, {
			prefix: "/api/rpc",
			context: { headers: request.headers },
		});
		return matched ? response : new Response(null, { status: 404 });
	},
	queue(batch: MessageBatch<IngestMessage>, env: AppEnv) {
		return consume(batch, env);
	},
	scheduled(_controller: unknown, env: AppEnv) {
		return consolidate(env);
	},
};
