import { z } from "zod";

export const avatarPrefix = "/api/avatar?photo=";
export function avatarRevision(image?: string | null) {
	if (!image?.startsWith(avatarPrefix)) return;
	return z.uuid().safeParse(image.slice(avatarPrefix.length)).data;
}

// Expose a workspace membership and a cache version, never the account ID
// or an arbitrary URL from the auth profile.
export function avatarFor(
	memberId: string,
	image?: string | null,
): { image?: string } {
	const photo = avatarRevision(image);
	return photo
		? {
				image: `${avatarPrefix}${photo}&member=${encodeURIComponent(memberId)}`,
			}
		: {};
}
