import { channelId, postId, workspaceId } from "@townsqr/contract/model";
import { participant } from "@townsqr/contract/realtime";
import { z } from "zod";
import { isWorkspaceBinding } from "#/db/bindings.ts";

const databaseBinding = z
	.string()
	.refine((key): boolean => isWorkspaceBinding(key));

export const viewer = z.strictObject({
	organizationId: workspaceId,
	channelId: channelId.nullable(),
	memberId: z.string().min(1),
	manager: z.boolean(),
	sessionId: z.string().min(1),
	expiresAt: z.int(),
	name: participant.shape.name,
	image: participant.shape.image,
});
export type Viewer = z.infer<typeof viewer>;

// Preserve the attachment format across hibernation and rolling deploys.
// A participant always owns a Town, and cannot have a pending join.
export const connection = z.union([
	viewer.extend({
		channelId,
		peer: participant,
		town: z.object({ postId, databaseBinding }),
	}),
	viewer.extend({ channelId, joining: participant.shape.id }),
	viewer,
]);
export type Connection = z.infer<typeof connection>;

export const notification = z.object({
	databaseBinding,
	change: z.discriminatedUnion("type", [
		z.object({ type: z.literal("feed.changed"), channelId }),
		z.object({
			type: z.literal("dm.changed"),
			senderId: viewer.shape.memberId,
			recipientId: viewer.shape.memberId,
		}),
		z.object({
			type: z.literal("workspace.changed"),
			resetChannel: channelId.optional(),
			roleChanged: viewer.shape.memberId.optional(),
			removedMember: viewer.shape.memberId.optional(),
		}),
		z.object({ type: z.literal("workspace.deleted") }),
	]),
});
export type Change = z.infer<typeof notification>["change"];
