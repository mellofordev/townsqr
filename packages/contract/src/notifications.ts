import { z } from "zod";
import {
	channelId,
	memberId,
	postId,
	workspaceId,
	workspaceTarget,
} from "./model.ts";

export const notificationId = z
	.uuid({ version: "v7" })
	.brand<"NotificationId">();
export type NotificationId = z.infer<typeof notificationId>;

export const notificationKinds = [
	"mention",
	"reply",
	"post",
	"dm",
	"ring",
] as const;
export const notificationKind = z.enum(notificationKinds);
export type NotificationKind = z.infer<typeof notificationKind>;

// "mentions" also covers replies in threads the member took part in.
export const notificationLevels = ["all", "mentions", "none"] as const;
export const notificationLevel = z.enum(notificationLevels);
export type NotificationLevel = z.infer<typeof notificationLevel>;
export const defaultNotificationLevel: NotificationLevel = "mentions";

export const notification = z.object({
	id: notificationId,
	kind: notificationKind,
	actor: z.object({
		memberId,
		name: z.string(),
		image: z.string().optional(),
	}),
	channelId: channelId.nullable(),
	postId: postId.nullable(),
	rootId: postId.nullable(),
	preview: z.string(),
	createdAt: z.int().nonnegative(),
	read: z.boolean(),
});
export type Notification = z.infer<typeof notification>;

export const notificationPageInput = workspaceTarget.extend({
	before: notificationId.nullable(),
});
export const notificationPage = z.object({
	items: notification.array(),
	before: notificationId.nullable(),
	unread: z.int().nonnegative(),
});
export type NotificationPage = z.infer<typeof notificationPage>;

export const readTarget = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("all") }),
	z.object({ kind: z.literal("ids"), ids: notificationId.array().max(100) }),
	z.object({ kind: z.literal("dm"), peerId: memberId }),
	z.object({ kind: z.literal("thread"), rootId: postId }),
]);
export type ReadTarget = z.infer<typeof readTarget>;
export const markReadInput = workspaceTarget.extend({ target: readTarget });

export const channelPreference = z.object({
	channelId,
	level: notificationLevel,
});
export type ChannelPreference = z.infer<typeof channelPreference>;
export const channelPreferenceInput = channelPreference.extend({
	organizationId: workspaceId,
});

export const ringInput = z.object({
	organizationId: workspaceId,
	postId,
	memberIds: memberId.array().min(1).max(100).optional(),
});
export const ringResult = z.object({ rung: z.int().nonnegative() });
