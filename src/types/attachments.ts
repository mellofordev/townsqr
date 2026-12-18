import { z } from "zod";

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
