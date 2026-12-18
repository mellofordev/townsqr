import { createServerFn } from "@tanstack/react-start";
import { and, eq, ne, notExists, sql } from "drizzle-orm";
import { organizationChannel, post } from "#/db/schema/workspace.ts";
import { assertCanManageWorkspace } from "#/server/authorization/workspace.ts";
import { openWorkspace } from "#/server/context.ts";
import { appError } from "#/server/errors.ts";
import { removeFiles } from "#/server/post-media.ts";
import { notify } from "#/server/realtime.ts";
import { channelTarget } from "#/types/model.ts";
import { channelRename, newChannel } from "#/types/workspace.ts";

export const createChannel = createServerFn({ method: "POST" })
	.validator(newChannel)
	.handler(async ({ data }) => {
		const { workspace, db, user } = await openWorkspace(data.organizationId);
		assertCanManageWorkspace(workspace.memberRole);
		const [channel] = await db
			.insert(organizationChannel)
			.values({
				...data,
				id: crypto.randomUUID(),
				createdByUserId: user.id,
			})
			.onConflictDoNothing()
			.returning({ slug: organizationChannel.slug });
		if (!channel)
			throw appError(
				"CHANNEL_ALREADY_EXISTS",
				409,
				"A channel with this name already exists.",
			);
		await notify(workspace, { type: "workspace.changed" });
		return channel;
	});

export const renameChannel = createServerFn({ method: "POST" })
	.validator(channelRename)
	.handler(async ({ data }) => {
		const { workspace, db } = await openWorkspace(data.organizationId);
		assertCanManageWorkspace(workspace.memberRole);
		const duplicate = db
			.select({ id: organizationChannel.id })
			.from(organizationChannel)
			.where(
				and(
					eq(organizationChannel.slug, data.slug),
					ne(organizationChannel.id, data.channelId),
				),
			);
		const [updated] = await db
			.update(organizationChannel)
			.set({ name: data.name, slug: data.slug, updatedAt: new Date() })
			.where(
				and(eq(organizationChannel.id, data.channelId), notExists(duplicate)),
			)
			.returning({ slug: organizationChannel.slug });
		if (!updated)
			throw appError(
				"CHANNEL_ALREADY_EXISTS",
				409,
				"Channel unavailable or name already in use.",
			);
		await notify(workspace, { type: "workspace.changed" });
		return updated;
	});

export const deleteChannel = createServerFn({ method: "POST" })
	.validator(channelTarget)
	.handler(async ({ data }) => {
		const { workspace, db } = await openWorkspace(data.organizationId);
		assertCanManageWorkspace(workspace.memberRole);
		// Channel foreign keys cascade through conversations and reactions.
		const [media, [deleted]] = await db.batch([
			db
				.select({ files: post.attachments })
				.from(post)
				.where(
					and(
						eq(post.channelId, data.channelId),
						sql`${post.attachments} <> '[]'`,
					),
				),
			db
				.delete(organizationChannel)
				.where(
					and(
						eq(organizationChannel.organizationId, workspace.id),
						eq(organizationChannel.id, data.channelId),
					),
				)
				.returning({ id: organizationChannel.id }),
		]);
		if (!deleted)
			throw appError("CHANNEL_NOT_FOUND", 404, "Channel not found.");
		await removeFiles(
			workspace.id,
			media.flatMap((item) => item.files),
		);
		await notify(workspace, {
			type: "workspace.changed",
			resetChannel: data.channelId,
		});
	});
