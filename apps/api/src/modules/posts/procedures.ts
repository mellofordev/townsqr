import type { newPost } from "@townsqr/contract/posts";
import type { z } from "zod";
import type { RequestContext } from "#/core/context.ts";
import { os } from "#/core/procedure.ts";
import { openWorkspace, runInWorkspace } from "#/engine/client.ts";
import { removeFiles, storeFiles } from "#/modules/posts/attachments.ts";

// File bodies stay in the Worker. The workspace checks the destination before
// they are stored and again when the post is written.
async function savePost(ctx: RequestContext, data: z.infer<typeof newPost>) {
	const files = data.files ?? [];
	const { workspace, run } = await openWorkspace(ctx, data.organizationId);
	if (files.length) await run("posts.destination", data.target);
	const attachments = files.length ? await storeFiles(workspace.id, files) : [];
	try {
		return await run("posts.create", {
			target: data.target,
			body: data.body,
			mentions: data.mentions ?? [],
			attachments,
		});
	} catch (error) {
		await removeFiles(workspace.id, attachments);
		throw error;
	}
}

export const posts = {
	feed: os.posts.feed.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "posts.feed", input),
	),
	create: os.posts.create.handler(({ input, context: { ctx } }) =>
		savePost(ctx, input),
	),
	edit: os.posts.edit.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "posts.edit", input),
	),
	remove: os.posts.remove.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "posts.remove", input),
	),
	react: os.posts.react.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "posts.react", input),
	),
	reactors: os.posts.reactors.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "posts.reactors", input),
	),
	mentionCandidates: os.posts.mentionCandidates.handler(
		({ input, context: { ctx } }) =>
			runInWorkspace(ctx, "posts.mentionCandidates", input),
	),
	files: os.posts.files.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "posts.files", input),
	),
};
