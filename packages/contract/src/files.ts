import { z } from "zod";
import { attachment } from "./attachments.ts";
import { channelId, memberId, postId, workspaceTarget } from "./model.ts";

export const filesPage = workspaceTarget.extend({ before: postId.optional() });

export const fileSource = z.object({
	id: postId,
	threadId: postId,
	replyTo: postId.nullable(),
	attachments: attachment.array(),
	createdAt: z.date(),
	inChannel: z.object({ id: channelId, name: z.string(), slug: z.string() }),
	authoredBy: z.object({
		memberId: memberId.nullable(),
		name: z.string(),
		image: z.string().optional(),
	}),
});
export type FileSource = z.infer<typeof fileSource>;

export const files = z.object({
	sources: fileSource.array(),
	before: postId.nullable(),
});
export type Files = z.infer<typeof files>;
