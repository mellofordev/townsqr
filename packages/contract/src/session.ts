import { z } from "zod";

export const sessionUser = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
});
export type SessionUser = z.infer<typeof sessionUser>;
export const authProviders = z.object({ google: z.boolean() });
export const account = z.object({
	createdAt: z.date(),
	hasPassword: z.boolean(),
	hasGoogle: z.boolean(),
	ownedWorkspaces: z.object({ slug: z.string(), name: z.string() }).array(),
});
export type Account = z.infer<typeof account>;

export const photo = z
	.file()
	.mime("image/jpeg")
	.max(256 * 1024);
export const avatarChange = z.union([
	z.object({ remove: z.literal(true) }),
	z.object({ photo }),
]);

export const accountRemoval = z.object({
	password: z.string().max(256).optional(),
});
