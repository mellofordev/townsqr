import { z } from "zod";

export const maxFiles = 5;
export const maxFileSize = 10 * 1024 * 1024;
export const maxUploadSize = 20 * 1024 * 1024;

export const mediaType = z.enum([
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
	"video/mp4",
	"video/webm",
	"video/quicktime",
]);
export type MediaType = z.infer<typeof mediaType>;

export const attachment = z.object({
	id: z.uuid(),
	name: z.string(),
	size: z.int().positive(),
	preview: mediaType.nullable(),
});
export type Attachment = z.infer<typeof attachment>;

// The name is only a hint for requesting a preview. The server checks the bytes.
export function videoHint(name: string) {
	if (/\.(mp4|m4v)$/i.test(name)) return "video/mp4";
	if (/\.webm$/i.test(name)) return "video/webm";
	if (/\.mov$/i.test(name)) return "video/quicktime";
	return null;
}

export function fileError(files: readonly { size: number }[]) {
	if (files.length > maxFiles)
		return `Attach up to ${maxFiles} files per message.`;
	if (files.some((file) => !file.size)) return "Empty files can’t be attached.";
	if (files.some((file) => file.size > maxFileSize))
		return "Each file must be 10 MB or smaller.";
	if (files.reduce((sum, file) => sum + file.size, 0) > maxUploadSize)
		return "Attachments must total 20 MB or less.";
	return "";
}

export function fileSize(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
