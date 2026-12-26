import { channelId, messageId, postId } from "@townsqr/contract/model";
import { notificationId } from "@townsqr/contract/notifications";
import { uuidv7 } from "uuidv7";

export const newPostId = () => postId.parse(uuidv7());
export const newMessageId = () => messageId.parse(uuidv7());
export const newNotificationId = () => notificationId.parse(uuidv7());
export const newChannelId = () => channelId.parse(crypto.randomUUID());

export function newInviteCode() {
	return crypto.randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase();
}
