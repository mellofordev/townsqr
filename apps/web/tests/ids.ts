import { messageId, postId } from "@townsqr/contract/model";

const uuid = (n: number) =>
	`0190a000-0000-7000-8000-${n.toString(16).padStart(12, "0")}`;
export const testPostId = (n: number) => postId.parse(uuid(n));
export const testMessageId = (n: number) => messageId.parse(uuid(n));
