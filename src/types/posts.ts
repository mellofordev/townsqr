import { z } from "zod";
import { attachment } from "#/types/attachments.ts";
import {
	channelId,
	type Emoji,
	emoji,
	mention,
	postId,
} from "#/types/model.ts";
import { liveTown } from "#/types/realtime.ts";

const townStatus = z.discriminatedUnion("status", [
	z.object({ status: z.literal("unavailable") }),
	z.object({ status: z.literal("ended") }),
	z.object({ status: z.literal("live"), count: liveTown.shape.count }),
]);
export type TownStatus = z.infer<typeof townStatus>;

export const postRow = z.object({
	id: postId,
	channelId,
	parentId: postId.nullable(),
	body: z.string().nullable(),
	town: townStatus.optional(),
	attachments: attachment.array(),
	mentions: mention.array(),
	canDelete: z.boolean(),
	authorName: z.string(),
	authorImage: z.string().optional(),
	createdAt: z.date(),
	emoji: emoji.nullable(),
	count: z.int().nonnegative(),
	mine: z.boolean(),
});

type Row = z.infer<typeof postRow>;
export type Post = Omit<Row, "emoji" | "mine" | "count"> & {
	reactions: (Pick<Row, "count" | "mine"> & { emoji: Emoji })[];
};

export type Conversation = Post & {
	replies: Conversation[];
	commentCount: number;
};

export type FeedDisplay = {
	groupByDay: boolean;
};
