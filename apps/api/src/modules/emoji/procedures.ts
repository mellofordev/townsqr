import { customEmojiSize } from "@townsqr/contract/emoji";
import { appError } from "#/core/errors.ts";
import { os } from "#/core/procedure.ts";
import { openWorkspace, runInWorkspace } from "#/engine/client.ts";

export const customEmojiKey = (workspaceId: string, id: string) =>
	`${workspaceId}/emoji/${id}`;

async function readImage(file: File) {
	const bytes = new Uint8Array(await file.arrayBuffer());
	// The picker fits the artwork onto a square transparent PNG.
	const header = new DataView(bytes.buffer);
	if (
		bytes.length < 33 ||
		header.getUint32(0) !== 0x89504e47 ||
		header.getUint32(4) !== 0x0d0a1a0a ||
		header.getUint32(12) !== 0x49484452 ||
		header.getUint32(16) !== customEmojiSize ||
		header.getUint32(20) !== customEmojiSize
	) {
		throw appError("BAD_REQUEST", 400, "Expected a PNG emoji image.");
	}
	return bytes;
}

export const emoji = {
	list: os.emoji.list.handler(({ input, context: { ctx } }) =>
		runInWorkspace(ctx, "emoji.list", input),
	),
	add: os.emoji.add.handler(async ({ input, context: { ctx } }) => {
		const bytes = await readImage(input.image);
		const { workspace, run } = await openWorkspace(ctx, input.organizationId);
		const bucket = ctx.env.ATTACHMENTS;
		if (!bucket)
			throw appError(
				"STORAGE_UNAVAILABLE",
				503,
				"Emoji storage is unavailable.",
			);
		const id = crypto.randomUUID();
		const key = customEmojiKey(workspace.id, id);
		await bucket.put(key, bytes);
		try {
			return await run("emoji.add", { name: input.name, id });
		} catch (error) {
			await bucket.delete(key);
			throw error;
		}
	}),
	remove: os.emoji.remove.handler(async ({ input, context: { ctx } }) => {
		const { workspace, run } = await openWorkspace(ctx, input.organizationId);
		await run("emoji.remove", input);
		await ctx.env.ATTACHMENTS?.delete(
			customEmojiKey(workspace.id, input.emojiId),
		).catch((error) => console.warn("Emoji cleanup failed", error));
	}),
};
