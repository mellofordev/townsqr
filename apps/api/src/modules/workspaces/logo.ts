import { type WorkspaceId, workspaceId } from "@townsqr/contract/model";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { createRequestContext, type RequestContext } from "#/core/context.ts";
import { appError } from "#/core/errors.ts";
import { organization } from "#/db/schema/core.ts";
import { notify } from "#/modules/realtime/room-client.ts";
import {
	readThumbnail,
	replaceThumbnail,
} from "#/modules/storage/thumbnail.ts";
import {
	findMembership,
	requireWorkspace,
} from "#/modules/workspaces/membership.ts";
import { assertCanManageWorkspace } from "#/modules/workspaces/permissions.ts";

export function logoFor({
	id,
	logoId,
}: {
	id: string;
	logoId: string | null;
}): {
	logo?: string;
} {
	return logoId
		? {
				logo: `/api/workspace-logo?workspace=${encodeURIComponent(id)}&v=${logoId}`,
			}
		: {};
}

async function readLogo(file: File) {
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
		throw appError("BAD_REQUEST", 400, "Expected a PNG thumbnail.");
	}
	return bytes;
}

export async function saveWorkspaceLogo(
	ctx: RequestContext,
	change: { organizationId: WorkspaceId } & ({ remove: true } | { logo: File }),
) {
	const workspace = await requireWorkspace(ctx, { id: change.organizationId });
	assertCanManageWorkspace(workspace.memberRole);
	const bucket = ctx.env.ATTACHMENTS;
	if (!bucket)
		throw appError(
			"STORAGE_UNAVAILABLE",
			503,
			"Workspace logo storage is unavailable.",
		);
	await replaceThumbnail({
		bucket,
		prefix: `workspace-logos/${workspace.id}`,
		previous: workspace.logoId,
		bytes: "logo" in change ? await readLogo(change.logo) : null,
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
	const ctx = await createRequestContext(request.headers);
	const params = new URL(request.url).searchParams;
	const id = workspaceId.safeParse(params.get("workspace")).data;
	const revision = z.uuid().safeParse(params.get("v")).data;
	const bucket = ctx.env.ATTACHMENTS;
	if (!ctx.session || !bucket || !id || !revision)
		return new Response(null, { status: 404 });
	const workspace = await findMembership(ctx.core, ctx.session.user.id, { id });
	if (workspace?.logoId !== revision)
		return new Response(null, { status: 404 });
	return readThumbnail(
		bucket,
		`workspace-logos/${workspace.id}/${revision}`,
		"image/png",
	);
}
