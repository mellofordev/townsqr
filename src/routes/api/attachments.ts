import { createFileRoute } from "@tanstack/react-router";
import { serveAttachment } from "#/server/post-media.ts";

export const Route = createFileRoute("/api/attachments")({
	server: { handlers: { GET: ({ request }) => serveAttachment(request) } },
});
