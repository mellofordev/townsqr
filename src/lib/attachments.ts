import { z } from "zod";
import type { PostId, WorkspaceId } from "#/lib/model.ts";
export const maxFiles = 5;
export type DraftFile = { key: string; file: File };
export type MediaItem = {
	url: string;
	name: string;
	type: z.infer<typeof mediaType>;
};

export const mediaType = z.enum([
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
	"video/mp4",
	"video/webm",
	"video/quicktime",
]);

export const attachment = z.object({
	id: z.uuid(),
	name: z.string(),
	size: z.int().positive(),
	preview: mediaType.nullable(),
});
export type Attachment = z.infer<typeof attachment>;

// Earlier uploads stored a null preview for videos. This is a hint for
// requesting a preview only. The Worker independently checks the file bytes.
export function videoHint(name: string) {
	if (/\.(mp4|m4v)$/i.test(name)) return "video/mp4";
	if (/\.webm$/i.test(name)) return "video/webm";
	if (/\.mov$/i.test(name)) return "video/quicktime";
	return null;
}

export function attachmentSource(
	workspace: WorkspaceId,
	postId: PostId,
	file: Attachment,
) {
	const params = new URLSearchParams({
		workspace,
		post: String(postId),
		file: file.id,
	});
	const url = `/api/attachments?${params}`;
	const type = file.preview ?? videoHint(file.name);
	return { url, media: type ? { url, name: file.name, type } : null };
}

export function fileError(files: readonly File[]) {
	if (files.length > maxFiles)
		return `Attach up to ${maxFiles} files per message.`;
	if (files.some((file) => !file.size)) return "Empty files can’t be attached.";
	if (files.some((file) => file.size > 10 * 1024 * 1024))
		return "Each file must be 10 MB or smaller.";
	if (files.reduce((sum, file) => sum + file.size, 0) > 20 * 1024 * 1024)
		return "Attachments must total 20 MB or less.";
	return "";
}

export function fileSize(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
