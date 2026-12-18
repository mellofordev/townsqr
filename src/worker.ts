import start from "@tanstack/react-start/server-entry";
import type { AppEnv } from "#/server/env.ts";
import { upgrade } from "#/server/realtime.ts";

export { WorkspaceRoom } from "#/server/workspace-room.ts";

export default {
	fetch(request: Request, env: AppEnv) {
		if (new URL(request.url).pathname === "/api/realtime") {
			return upgrade(request, env);
		}
		return start.fetch(request);
	},
};
