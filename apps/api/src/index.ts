import type { MessageBatch } from "@cloudflare/workers-types";
import { RPCHandler } from "@orpc/server/fetch";
import {
	SimpleCsrfProtectionHandlerPlugin,
	StrictGetMethodPlugin,
} from "@orpc/server/plugins";
import type { AppEnv } from "#/core/env.ts";
import { errorResponse, publicError } from "#/core/errors.ts";
import { serveAvatar } from "#/modules/account/avatar.ts";
import { serveCustomEmoji } from "#/modules/emoji/media.ts";
import { consume, type IngestMessage } from "#/modules/ontology/queue.ts";
import { serveAttachment } from "#/modules/posts/attachments.ts";
import { upgrade } from "#/modules/realtime/gateway.ts";
import { serveWorkspaceLogo } from "#/modules/workspaces/logo.ts";
import { router } from "#/router.ts";

export { Workspace } from "#/engine/object.ts";

export const rpc = new RPCHandler(router, {
	plugins: [
		new StrictGetMethodPlugin(),
		new SimpleCsrfProtectionHandlerPlugin(),
	],
	interceptors: [
		async ({ next }) => {
			try {
				return await next();
			} catch (error) {
				throw publicError(error);
			}
		},
	],
});

const media: Record<string, (request: Request) => Promise<Response>> = {
	"/api/attachments": serveAttachment,
	"/api/avatar": serveAvatar,
	"/api/emoji": serveCustomEmoji,
	"/api/workspace-logo": serveWorkspaceLogo,
};

async function route(request: Request, env: AppEnv) {
	const { pathname } = new URL(request.url);
	if (pathname.startsWith("/api/auth/")) {
		const { auth } = await import("#/modules/auth/auth.ts");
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
}

// Static assets are served before the Worker runs. Only /api reaches here.
export default {
	async fetch(request: Request, env: AppEnv) {
		try {
			return await route(request, env);
		} catch (error) {
			return errorResponse(error);
		}
	},
	queue(batch: MessageBatch<IngestMessage>, env: AppEnv) {
		return consume(batch, env);
	},
};
