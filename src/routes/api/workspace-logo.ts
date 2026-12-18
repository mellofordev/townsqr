import { createFileRoute } from "@tanstack/react-router";
import { serveWorkspaceLogo } from "#/server/workspace-logo.ts";

export const Route = createFileRoute("/api/workspace-logo")({
	server: { handlers: { GET: ({ request }) => serveWorkspaceLogo(request) } },
});
