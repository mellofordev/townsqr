import { z } from "zod";

export const sessionUser = z.object({ id: z.string(), name: z.string() });
export type SessionUser = z.infer<typeof sessionUser>;
export const authProviders = z.object({ google: z.boolean() });
export const account = z.object({
	createdAt: z.date(),
	hasPassword: z.boolean(),
	hasGoogle: z.boolean(),
});
export type Account = z.infer<typeof account>;

// The client crops the image to a small JPEG before uploading it.
export const avatarChange = z.union([
	z.object({ remove: z.literal(true) }),
	z.object({
		photo: z
			.file()
			.mime("image/jpeg")
			.max(256 * 1024),
	}),
]);
