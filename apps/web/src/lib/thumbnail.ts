export type ThumbnailKind = "photo" | "logo";

// Center-crop both pictures to fill the circular avatar. PNG preserves logo alpha.
export async function thumbnail(file: File, kind: ThumbnailKind) {
	if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
		throw new Error("Choose a PNG, JPEG or WebP image.");
	if (file.size > 10 * 1024 * 1024)
		throw new Error("Choose an image under 10 MB.");
	const bitmap = await createImageBitmap(file).catch(() => {
		throw new Error("This image couldn’t be opened. Try another.");
	});
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 256;
	try {
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Couldn’t resize this image.");
		const { width, height } = bitmap;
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
	} finally {
		bitmap.close();
	}
	return new Promise<Blob>((resolve, reject) =>
		canvas.toBlob(
			(blob) =>
				blob ? resolve(blob) : reject(new Error("Couldn’t resize this image.")),
			kind === "logo" ? "image/png" : "image/jpeg",
			0.9,
		),
	);
}
