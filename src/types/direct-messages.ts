import { z } from "zod";
import type {
	getDirectInbox,
	getDirectMessages,
} from "#/functions/direct-messages.ts";
import { maxBodyLength, memberId, workspaceTarget } from "#/types/model.ts";

const directTarget = workspaceTarget.extend({ peerId: memberId.nullable() });
export const directHistoryInput = directTarget.extend({
	before: z.int().positive().nullable(),
});
export const directMessageInput = directTarget.extend({
	body: z.string().trim().min(1).max(maxBodyLength),
	clientId: z.uuid(),
});
export const inboxSearch = z.object({
	to: memberId.optional().catch(undefined),
});
export type DirectTarget = z.infer<typeof directTarget>;
export type DirectMessageInput = z.input<typeof directMessageInput>;
export type Contact = Awaited<ReturnType<typeof getDirectInbox>>[number];
export type DirectHistory = Awaited<ReturnType<typeof getDirectMessages>>;
