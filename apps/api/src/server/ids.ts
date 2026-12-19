import { messageId, postId } from "@townsqr/contract/model";
import { uuidv7 } from "uuidv7";

export const newPostId = () => postId.parse(uuidv7());
export const newMessageId = () => messageId.parse(uuidv7());
