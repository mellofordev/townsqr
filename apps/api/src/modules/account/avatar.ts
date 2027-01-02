import type { avatarChange } from "@townsqr/contract/session";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import {
	createRequestContext,
	type RequestContext,
	requireSession,
} from "#/core/context.ts";
import { appError } from "#/core/errors.ts";
import { organization, organizationMember, user } from "#/db/schema/core.ts";
import { workspaceChanged } from "#/engine/client.ts";
import { avatarPrefix, avatarRevision } from "#/modules/account/avatar-url.ts";
import {
	readThumbnail,
	replaceThumbnail,
} from "#/modules/storage/thumbnail.ts";
import { activeMemberships } from "#/modules/workspaces/membership.ts";

function photoStorage(ctx: RequestContext) {
	if (!ctx.env.ATTACHMENTS)
		throw appError(
			"STORAGE_UNAVAILABLE",
			503,
			"Profile picture storage is unavailable.",
		);
	return ctx.env.ATTACHMENTS;
}

async function jpegBytes(photo: File) {
	const bytes = new Uint8Array(await photo.arrayBuffer());
	if (
		bytes[0] !== 255 ||
		bytes[1] !== 216 ||
		bytes[2] !== 255 ||
		bytes.at(-2) !== 255 ||
		bytes.at(-1) !== 217
	)
		throw appError("BAD_REQUEST", 400, "Expected a JPEG thumbnail.");
	return bytes;
}

export const photoPrefix = (userId: string) => `avatars/${userId}`;
const imageFor = (photo: string | null) =>
	photo ? avatarPrefix + photo : null;

// Stores the picture for a user that `insert` is about to create with it.
export async function storeFirstPhoto(
	ctx: RequestContext,
	userId: string,
	photo: File,
	insert: (image: string | null) => Promise<void>,
) {
	await replaceThumbnail({
		bucket: photoStorage(ctx),
		prefix: photoPrefix(userId),
		bytes: await jpegBytes(photo),
		commit: async (revision) => {
			await insert(imageFor(revision));
			return true;
		},
	});
}

export async function replacePhoto(
	ctx: RequestContext,
	person: { id: string; image?: string | null },
	change: z.infer<typeof avatarChange>,
) {
	await replaceThumbnail({
		bucket: photoStorage(ctx),
		prefix: photoPrefix(person.id),
		previous: avatarRevision(person.image),
		bytes: "photo" in change ? await jpegBytes(change.photo) : null,
		commit: async (revision) => {
			const [updated] = await ctx.core
				.update(user)
				.set({ image: imageFor(revision), updatedAt: new Date() })
				.where(
					and(
						eq(user.id, person.id),
						person.image == null
							? isNull(user.image)
							: eq(user.image, person.image),
					),
				)
				.returning({ id: user.id });
			return !!updated;
		},
	});
}

export async function saveAvatar(
	ctx: RequestContext,
	change: z.infer<typeof avatarChange>,
) {
	const { user: me } = requireSession(ctx);
	await replacePhoto(ctx, me, change);
	const workspaces = await activeMemberships(ctx.core, me.id);
	await Promise.all(
		workspaces.map((workspace) => workspaceChanged(ctx.env, workspace.id)),
	);
}

export async function serveAvatar(request: Request) {
	const ctx = await createRequestContext(request.headers);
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
		`${photoPrefix(owner)}/${photo}`,
		"image/jpeg",
	);
}
