import { Workspace } from "#/engine/object.ts";
import { openStorage } from "#/engine/storage.ts";
import type { Viewer } from "#/modules/realtime/protocol.ts";
import { townAccessBatch } from "#/modules/realtime/town-access.ts";
import { decode, encode } from "./wire.ts";

export class TestWorkspace extends Workspace {
	sql(query: string, params: unknown[]) {
		return this.ctx.storage.sql.exec(query, ...params).toArray();
	}

	townAccess(viewers: Viewer[]) {
		return townAccessBatch(this.env, openStorage(this.ctx.storage), viewers);
	}
}

type Stub = Record<string, (...args: unknown[]) => Promise<unknown>> & {
	fetch(request: Request): Promise<Response>;
};

export default {
	async fetch(
		request: Request,
		env: { WORKSPACES: { getByName(name: string): Stub } },
	) {
		const url = new URL(request.url);
		const stub = env.WORKSPACES.getByName(url.hostname);
		if (!url.pathname.startsWith("/rpc/")) return stub.fetch(request);
		const method = url.pathname.slice("/rpc/".length);
		try {
			const args = decode<unknown[]>(await request.text());
			return new Response(encode({ value: await stub[method]?.(...args) }));
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			return new Response(encode({ error: message }), { status: 500 });
		}
	},
};
