import { createFileRoute } from "@tanstack/react-router";
import { serveAvatar } from "#/server/avatar.ts";

export const Route = createFileRoute("/api/avatar")({
	server: { handlers: { GET: ({ request }) => serveAvatar(request) } },
});
