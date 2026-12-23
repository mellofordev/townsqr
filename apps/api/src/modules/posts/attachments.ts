import {
	type Attachment,
	fileError,
	videoHint,
} from "@townsqr/contract/attachments";
import { postId, type WorkspaceId, workspaceId } from "@townsqr/contract/model";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { createRequestContext } from "#/core/context.ts";
import { getEnv } from "#/core/env.ts";
import { appError, isAppError } from "#/core/errors.ts";
import { post } from "#/db/schema/workspace.ts";
import { openWorkspace } from "#/modules/workspaces/membership.ts";
import { visiblePost } from "#/modules/workspaces/permissions.ts";

// Choose inline content types from the bytes, never from a client MIME type.
// Unknown content (including HTML and SVG) must stay download-only.
function previewType(bytes: ArrayBuffer): Attachment["preview"] {
	const data = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 512));
	const starts = (...values: number[]) =>
		values.every((value, index) => data[index] === value);
	if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return "image/png";
	if (starts(255, 216, 255)) return "image/jpeg";
	const signature = String.fromCharCode(...data);
	if (/^GIF8[79]a/.test(signature)) return "image/gif";
	if (signature.startsWith("RIFF") && signature.startsWith("WEBP", 8))
		return "image/webp";
	// WebM's EBML header includes a DocType element containing "webm".
	if (starts(0x1a, 0x45, 0xdf, 0xa3) && signature.includes("\x42\x82\x84webm"))
		return "video/webm";
	if (data.length >= 16 && signature.startsWith("ftyp", 4)) {
		const boxSize = new DataView(data.buffer).getUint32(0);
		if (boxSize < 16 || boxSize > data.length || boxSize % 4) return null;
		const brand = signature.slice(8, 12);
		if (brand === "qt  ") return "video/quicktime";
		if (/^(?:isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(brand)) return "video/mp4";
	}
	return null;
}

export async function removeFiles(
	organizationId: WorkspaceId,
	items: Attachment[],
) {
	if (!items.length) return;
	try {
		const bucket = getEnv().ATTACHMENTS;
		if (!bucket) throw new Error("Missing ATTACHMENTS binding");
		for (let i = 0; i < items.length; i += 500) {
			await bucket.delete(
				items.slice(i, i + 500).map((item) => `${organizationId}/${item.id}`),
			);
		}
	} catch (error) {
		// The D1 delete has already removed access, even if storage is down.
		console.warn("Attachment cleanup failed", error);
	}
}

export async function storeFiles(organizationId: WorkspaceId, files: File[]) {
	const problem = fileError(files);
	if (problem) throw appError("BAD_REQUEST", 400, problem);
	const bucket = getEnv().ATTACHMENTS;
	if (!bucket)
		throw appError("STORAGE_UNAVAILABLE", 503, "File storage is unavailable.");
	const items: Attachment[] = [];
	try {
		for (const file of files) {
			const id = crypto.randomUUID();
			const name =
				Array.from(file.name.replace(/[\p{Cc}\\/]/gu, "_").trim())
					.slice(0, 200)
					.join("") || "attachment";
			const bytes = await file.arrayBuffer();
			items.push({
				id,
				name,
				size: file.size,
				preview: previewType(bytes),
			});
			await bucket.put(`${organizationId}/${id}`, bytes);
		}
		return items;
	} catch (error) {
		await removeFiles(organizationId, items);
		throw error;
	}
}

const fileQuery = z.object({
	workspace: workspaceId,
	post: postId,
	file: z.uuid(),
});

// Browsers probe the first bytes and later request open-ended ranges on seek.
// Ignore unsupported multi-range headers and reject unsatisfiable ranges.
function byteRange(header: string | null, size: number) {
	const match = header?.match(/^bytes=(\d*)-(\d*)$/i);
	if (!match || (!match[1] && !match[2])) return undefined;
	const offset = match[1]
		? Number(match[1])
		: Math.max(0, size - Number(match[2]));
	const last =
		match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
	if (offset > last) return null;
	return { offset, length: last - offset + 1 };
}

export async function serveAttachment(request: Request) {
	const params = new URL(request.url).searchParams;
	const parsed = fileQuery.safeParse(Object.fromEntries(params));
	const missing = () => new Response(null, { status: 404 });
	if (!parsed.success) return missing();
	const query = parsed.data;
	try {
		const { db, workspace } = await openWorkspace(
			await createRequestContext(request.headers),
			query.workspace,
		);
		const message = await db
			.select({ files: post.attachments })
			.from(post)
			.where(and(eq(post.id, query.post), visiblePost(workspace)))
			.get();
		const file = message?.files.find((item) => item.id === query.file);
		if (!file) return missing();
		const range = byteRange(request.headers.get("range"), file.size);
		if (range === null)
			return new Response(null, {
				status: 416,
				headers: {
					"Content-Range": `bytes */${file.size}`,
					"Cache-Control": "private, no-store",
				},
			});
		const bucket = getEnv().ATTACHMENTS;
		if (!bucket) return missing();
		const key = `${workspace.id}/${file.id}`;
		const download = params.has("download");
		let inline = download ? null : file.preview;
		if (!download && !inline && videoHint(file.name)) {
			const header = await bucket.get(key, {
				range: { offset: 0, length: Math.min(file.size, 512) },
			});
			if (!header) return missing();
			const detected = previewType(await header.arrayBuffer());
			if (detected?.startsWith("video/")) inline = detected;
		}
		const object = await bucket.get(key, range ? { range } : undefined);
		if (!object) return missing();
		const name = encodeURIComponent(file.name).replace(/'/g, "%27");
		// The R2 and DOM declarations differ. Narrow to the runtime's native
		// stream without buffering downloads or wrapping range requests.
		const { body } = object;
		if (!(body instanceof ReadableStream))
			throw new TypeError("Invalid R2 stream");
		return new Response(body, {
			status: range ? 206 : 200,
			headers: {
				"Content-Type": inline ?? "application/octet-stream",
				"Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
				"Accept-Ranges": "bytes",
				"Content-Length": String(range?.length ?? object.size),
				...(range
					? {
							"Content-Range": `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`,
						}
					: {}),
				"Cache-Control": "private, no-store",
				"Content-Security-Policy": "default-src 'none'; sandbox",
				"X-Content-Type-Options": "nosniff",
				"Cross-Origin-Resource-Policy": "same-origin",
			},
		});
	} catch (error) {
		if (isAppError(error)) return missing();
		throw error;
	}
}
