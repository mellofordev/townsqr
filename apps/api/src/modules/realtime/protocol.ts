import { channelId, postId, workspaceId } from "@townsqr/contract/model";
import { noPresence, presence } from "@townsqr/contract/presence";
import { participant } from "@townsqr/contract/realtime";
import { z } from "zod";

export const viewer = z.strictObject({
	organizationId: workspaceId,
	channelId: channelId.nullable(),
	memberId: z.string().min(1),
	manager: z.boolean(),
	sessionId: z.string().min(1),
	expiresAt: z.int(),
	name: participant.shape.name,
	image: participant.shape.image,
	presence: presence.default(noPresence),
});
export type Viewer = z.infer<typeof viewer>;

// Preserve the attachment format across hibernation and rolling deploys.
// A participant always owns a Town, and cannot have a pending join. A
// workspace socket has no channel, and watches one only after its hello.
export const connection = z.union([
	viewer.extend({
		channelId,
		peer: participant,
		town: z.object({ postId }),
	}),
	viewer.extend({ channelId, joining: participant.shape.id }),
	viewer.extend({ channelId: z.null(), watching: channelId.nullable() }),
	viewer,
]);
export type Connection = z.infer<typeof connection>;
