import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { organization } from "#/db/schema.ts";
import { assertCanManageWorkspace } from "#/server/authorization/workspace.ts";
import {
	createRequestContext,
	getWorkspaceContext,
	requireWorkspace,
} from "#/server/context.ts";
import { notify } from "#/server/realtime.ts";
import { readThumbnail, replaceThumbnail } from "#/server/thumbnail.ts";
import { workspaceId } from "#/types/model.ts";

async function readLogo(file: FormDataEntryValue | null) {
	if (
		!(file instanceof File) ||
		file.type !== "image/png" ||
		file.size > 320 * 1024
	)
		throw new Error("Invalid workspace logo.");
	const bytes = new Uint8Array(await file.arrayBuffer());
	// The picker fits the original artwork onto a 256×256 transparent PNG.
	const header = new DataView(bytes.buffer);
	if (
		bytes.length < 33 ||
		header.getUint32(0) !== 0x89504e47 ||
		header.getUint32(4) !== 0x0d0a1a0a ||
		header.getUint32(12) !== 0x49484452 ||
		header.getUint32(16) !== 256 ||
		header.getUint32(20) !== 256
	) {
		throw new Error("Expected a PNG thumbnail.");
	}
	return bytes;
}

export async function saveWorkspaceLogo(data: FormData) {
	const ctx = await createRequestContext();
	const workspace = await requireWorkspace(
		ctx,
		workspaceId.parse(data.get("organizationId")),
	);
	assertCanManageWorkspace(workspace.memberRole);
	const bucket = ctx.env.ATTACHMENTS;
	if (!bucket) throw new Error("Workspace logo storage is unavailable.");
	await replaceThumbnail({
		bucket,
		prefix: `workspace-logos/${workspace.id}`,
		previous: workspace.logoId,
		bytes:
			data.get("remove") === "true" ? null : await readLogo(data.get("logo")),
		commit: async (logoId) => {
			const [updated] = await ctx.core
				.update(organization)
				.set({ logoId, updatedAt: new Date() })
				.where(
					and(
						eq(organization.id, workspace.id),
						workspace.logoId === null
							? isNull(organization.logoId)
							: eq(organization.logoId, workspace.logoId),
					),
				)
				.returning({ id: organization.id });
			return !!updated;
		},
	});
	await notify(workspace, { type: "workspace.changed" });
}

export async function serveWorkspaceLogo(request: Request) {
	const ctx = await createRequestContext();
	const params = new URL(request.url).searchParams;
	const id = workspaceId.safeParse(params.get("workspace")).data;
	const revision = z.uuid().safeParse(params.get("v")).data;
	const bucket = ctx.env.ATTACHMENTS;
	if (!ctx.session || !bucket || !id || !revision)
		return new Response(null, { status: 404 });
	const workspace = await getWorkspaceContext(ctx, id);
	if (workspace?.logoId !== revision)
		return new Response(null, { status: 404 });
	return readThumbnail(
		bucket,
		`workspace-logos/${workspace.id}/${revision}`,
		"image/png",
	);
}
