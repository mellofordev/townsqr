import type { R2Bucket } from "@cloudflare/workers-types";
import { appError } from "#/server/errors.ts";

// Publish the new object only after the database points to it. Each caller
// checks the previous revision in its update so concurrent uploads stay safe.
export async function replaceThumbnail({
	bucket,
	prefix,
	previous,
	bytes,
	commit,
}: {
	bucket: R2Bucket;
	prefix: string;
	previous?: string | null;
	bytes: Uint8Array | null;
	commit: (revision: string | null) => Promise<boolean>;
}) {
	const revision = bytes ? crypto.randomUUID() : null;
	if (bytes) await bucket.put(`${prefix}/${revision}`, bytes);
	try {
		if (!(await commit(revision)))
			throw appError("IMAGE_CONFLICT", 409, "Image changed. Try again.");
	} catch (error) {
		if (revision) await bucket.delete(`${prefix}/${revision}`);
		throw error;
	}
	if (previous) {
		await bucket
			.delete(`${prefix}/${previous}`)
			.catch((error) => console.warn("Thumbnail cleanup failed", error));
	}
}

export async function readThumbnail(
	bucket: R2Bucket,
	key: string,
	type: "image/jpeg" | "image/png",
) {
	const object = await bucket.get(key);
	if (!object) return new Response(null, { status: 404 });
	return new Response(await object.arrayBuffer(), {
		headers: {
			"Content-Type": type,
			"Cache-Control": "private, no-cache",
			"X-Content-Type-Options": "nosniff",
			"Cross-Origin-Resource-Policy": "same-origin",
		},
	});
}
