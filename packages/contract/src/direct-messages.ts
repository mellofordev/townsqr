import { z } from "zod";
import { agentProfile } from "./agents.ts";
import {
	maxBodyLength,
	memberId,
	messageId,
	workspaceTarget,
} from "./model.ts";
import { customStatus } from "./presence.ts";

// The caller names only the other end. A null peer is the private notes thread.
export const directTarget = workspaceTarget.extend({
	peerId: memberId.nullable(),
});
export const directHistoryInput = directTarget.extend({
	before: messageId.nullable(),
});
export const directMessageInput = directTarget.extend({
	body: z.string().trim().min(1).max(maxBodyLength),
	clientId: z.uuid(),
});
export type DirectTarget = z.infer<typeof directTarget>;
export type DirectMessageInput = z.input<typeof directMessageInput>;

export const contact = z.object({
	memberId: memberId.nullable(),
	name: z.string(),
	image: z.string().optional(),
	status: customStatus.nullable(),
	agent: agentProfile.optional(),
	latest: z
		.object({
			id: messageId,
			mine: z.boolean(),
			preview: z.string(),
			createdAt: z.date(),
		})
		.nullable(),
});
export type Contact = z.infer<typeof contact>;

export const directMessage = z.object({
	id: messageId,
	body: z.string(),
	createdAt: z.date(),
	mine: z.boolean(),
});
export const directHistory = z.object({
	messages: directMessage.array(),
	before: messageId.nullable(),
});
export type DirectHistory = z.infer<typeof directHistory>;
