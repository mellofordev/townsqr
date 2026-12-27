import type { ContractInputs } from "@townsqr/contract/contract";
import { maxCustomEmoji } from "@townsqr/contract/emoji";
import { asc, count, eq, sql } from "drizzle-orm";
import { appError } from "#/core/errors.ts";
import { customEmoji, organizationChannel } from "#/db/schema/workspace.ts";
import type { WorkspaceScope } from "#/engine/scope.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";
import { canManageWorkspace } from "#/modules/workspaces/permissions.ts";

type Inputs = ContractInputs["emoji"];

export function requireCustomEmoji(db: WorkspaceDb, id: string) {
	const found = db
		.select({ id: customEmoji.id })
		.from(customEmoji)
		.where(eq(customEmoji.id, id))
		.get();
	if (!found) throw appError("EMOJI_NOT_FOUND", 404, "Emoji not found.");
}

export function customEmojiExists(db: WorkspaceDb, name: string) {
	return !!db
		.select({ id: customEmoji.id })
		.from(customEmoji)
		.where(eq(customEmoji.name, name))
		.get();
}

function list({ db, user, workspace }: WorkspaceScope) {
	const manager = canManageWorkspace(workspace.memberRole);
	return db
		.select({
			id: customEmoji.id,
			name: customEmoji.name,
			createdBy: customEmoji.createdByUserId,
		})
		.from(customEmoji)
		.orderBy(asc(customEmoji.name))
		.all()
		.map(({ createdBy, ...item }) => ({
			...item,
			canRemove: manager || createdBy === user.id,
		}));
}

function add(scope: WorkspaceScope, data: { name: string; id: string }) {
	const { db, user } = scope;
	const total = db.select({ count: count() }).from(customEmoji).get();
	if ((total?.count ?? 0) >= maxCustomEmoji)
		throw appError(
			"EMOJI_LIMIT",
			409,
			`A workspace can have up to ${maxCustomEmoji} custom emoji.`,
		);
	const created = db
		.insert(customEmoji)
		.values({ id: data.id, name: data.name, createdByUserId: user.id })
		.onConflictDoNothing()
		.returning({ id: customEmoji.id, name: customEmoji.name })
		.get();
	if (!created)
		throw appError(
			"EMOJI_NAME_TAKEN",
			409,
			`:${data.name}: is already taken. Try another name.`,
		);
	scope.record({ kind: "workspace.changed" });
	return { ...created, canRemove: true };
}

function remove(scope: WorkspaceScope, data: Inputs["remove"]) {
	const { db, user, workspace } = scope;
	const target = db
		.select({ createdBy: customEmoji.createdByUserId })
		.from(customEmoji)
		.where(eq(customEmoji.id, data.emojiId))
		.get();
	if (!target) throw appError("EMOJI_NOT_FOUND", 404, "Emoji not found.");
	if (target.createdBy !== user.id && !canManageWorkspace(workspace.memberRole))
		throw appError(
			"WORKSPACE_FORBIDDEN",
			403,
			"Only the person who added this emoji or an admin can remove it.",
		);
	db.transaction(() => {
		db.delete(customEmoji).where(eq(customEmoji.id, data.emojiId)).run();
		db.update(organizationChannel)
			.set({ icon: null, updatedAt: new Date() })
			.where(
				sql`json_extract(${organizationChannel.icon}, '$.kind') = 'custom' and json_extract(${organizationChannel.icon}, '$.id') = ${data.emojiId}`,
			)
			.run();
	});
	scope.record({ kind: "workspace.changed" });
}

export const emojiOperations = { list, add, remove };
