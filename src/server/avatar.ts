import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { organization, organizationMember, user } from "#/db/schema.ts";
import { avatarPrefix, avatarRevision } from "#/lib/avatar.ts";
import {
	createRequestContext,
	getWorkspaceContext,
	requireSession,
} from "#/server/context.ts";
import { notify } from "#/server/realtime.ts";

import { readThumbnail, replaceThumbnail } from "#/server/thumbnail.ts";

export async function saveAvatar(data: FormData) {
	const ctx = await createRequestContext();
	const { user: me } = requireSession(ctx);
	const bucket = ctx.env.ATTACHMENTS;
	if (!bucket) throw new Error("Profile picture storage is unavailable.");
	const file = data.get("photo");
	const remove = data.get("remove") === "true";
	let bytes = null;
	if (!remove) {
		if (!(file instanceof File) || file.size > 256 * 1024)
			throw new Error("Invalid profile picture.");
		bytes = new Uint8Array(await file.arrayBuffer());
		if (
			bytes[0] !== 255 ||
			bytes[1] !== 216 ||
			bytes[2] !== 255 ||
			bytes.at(-2) !== 255 ||
			bytes.at(-1) !== 217
		)
			throw new Error("Expected a JPEG thumbnail.");
	}

	await replaceThumbnail({
		bucket,
		prefix: `avatars/${me.id}`,
		previous: avatarRevision(me.image),
		bytes,
		commit: async (photo) => {
			const [updated] = await ctx.core
				.update(user)
				.set({
					image: photo ? avatarPrefix + photo : null,
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(user.id, me.id),
						me.image == null ? isNull(user.image) : eq(user.image, me.image),
					),
				)
				.returning({ id: user.id });
			return !!updated;
		},
	});
	const workspace = await getWorkspaceContext(ctx);
	if (workspace) await notify(workspace, { type: "workspace.changed" });
}

export async function serveAvatar(request: Request) {
	const ctx = await createRequestContext();
	const params = new URL(request.url).searchParams;
	const photo = z.uuid().safeParse(params.get("photo")).data;
	const member = params.get("member");
	const me = ctx.session?.user;
	const missing = () => new Response(null, { status: 404 });
	if (!me || !photo || !ctx.env.ATTACHMENTS) return missing();
	let owner = me.id;
	if (member) {
		const memberships = ctx.core
			.select({ id: organizationMember.organizationId })
			.from(organizationMember)
			.innerJoin(
				organization,
				eq(organization.id, organizationMember.organizationId),
			)
			.where(
				and(
					eq(organizationMember.userId, me.id),
					eq(organization.state, "active"),
				),
			);
		const author = await ctx.core
			.select({ id: user.id })
			.from(organizationMember)
			.innerJoin(user, eq(user.id, organizationMember.userId))
			.where(
				and(
					eq(organizationMember.id, member),
					inArray(organizationMember.organizationId, memberships),
					eq(user.image, avatarPrefix + photo),
				),
			)
			.get();
		if (!author) return missing();
		owner = author.id;
	} else if (avatarRevision(me.image) !== photo) return missing();

	return readThumbnail(
		ctx.env.ATTACHMENTS,
		`avatars/${owner}/${photo}`,
		"image/jpeg",
	);
}
