import { customEmojiSize } from "@townsqr/contract/emoji";

export type ThumbnailKind = "photo" | "logo" | "emoji";

// Center-crop pictures to fill the circular avatar. Emoji keep their whole
// shape inside the square. PNG preserves logo and emoji alpha.
export async function thumbnail(file: File, kind: ThumbnailKind) {
	const types = ["image/png", "image/jpeg", "image/webp"];
	if (kind === "emoji") types.push("image/gif");
	if (!types.includes(file.type))
		throw new Error(
			kind === "emoji"
				? "Choose a PNG, JPEG, GIF or WebP image."
				: "Choose a PNG, JPEG or WebP image.",
		);
	if (file.size > 10 * 1024 * 1024)
		throw new Error("Choose an image under 10 MB.");
	const bitmap = await createImageBitmap(file).catch(() => {
		throw new Error("This image couldn’t be opened. Try another.");
	});
	const side = kind === "emoji" ? customEmojiSize : 256;
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = side;
	try {
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Couldn’t resize this image.");
		const { width, height } = bitmap;
		if (kind === "emoji") {
			const scale = side / Math.max(width, height);
			const w = width * scale;
			const h = height * scale;
			ctx.drawImage(bitmap, (side - w) / 2, (side - h) / 2, w, h);
		} else {
			const size = Math.min(width, height);
			if (kind === "photo") {
				ctx.fillStyle = "#fff";
				ctx.fillRect(0, 0, 256, 256);
			}
			ctx.drawImage(
				bitmap,
				(width - size) / 2,
				(height - size) / 2,
				size,
				size,
				0,
				0,
				256,
				256,
			);
		}
	} finally {
		bitmap.close();
	}
	return new Promise<Blob>((resolve, reject) =>
		canvas.toBlob(
			(blob) =>
				blob ? resolve(blob) : reject(new Error("Couldn’t resize this image.")),
			kind === "photo" ? "image/jpeg" : "image/png",
			0.9,
		),
	);
}
