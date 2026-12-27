import { workspaceId } from "@townsqr/contract/model";
import { z } from "zod";
import { createRequestContext } from "#/core/context.ts";
import { customEmojiKey } from "#/modules/emoji/procedures.ts";
import { findMembership } from "#/modules/workspaces/membership.ts";

// Each upload gets a new id and is never rewritten, so browsers may keep it.
export async function serveCustomEmoji(request: Request) {
	const ctx = await createRequestContext(request.headers);
	const params = new URL(request.url).searchParams;
	const id = workspaceId.safeParse(params.get("workspace")).data;
	const emoji = z.uuid().safeParse(params.get("id")).data;
	const bucket = ctx.env.ATTACHMENTS;
	const missing = () => new Response(null, { status: 404 });
	if (!ctx.session || !bucket || !id || !emoji) return missing();
	const member = await findMembership(ctx.core, ctx.session.user.id, { id });
	if (!member) return missing();
	const object = await bucket.get(customEmojiKey(member.id, emoji));
	if (!object) return missing();
	return new Response(await object.arrayBuffer(), {
		headers: {
			"Content-Type": "image/png",
			"Cache-Control": "private, max-age=31536000, immutable",
			"X-Content-Type-Options": "nosniff",
			"Cross-Origin-Resource-Policy": "same-origin",
		},
	});
}
