import {
	type Attachment,
	type MediaType,
	videoHint,
} from "@townsqr/contract/attachments";
import type { PostId, WorkspaceId } from "@townsqr/contract/model";

export type DraftFile = { key: string; file: File };
export type MediaItem = { url: string; name: string; type: MediaType };

export function attachmentSource(
	workspace: WorkspaceId,
	postId: PostId,
	file: Attachment,
) {
	const params = new URLSearchParams({
		workspace,
		post: postId,
		file: file.id,
	});
	const url = `/api/attachments?${params}`;
	const type = file.preview ?? videoHint(file.name);
	return { url, media: type ? { url, name: file.name, type } : null };
}
