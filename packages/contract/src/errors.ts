// Stable codes every client can branch on. Messages are for people.
export const errorCodes = [
	"ACCOUNT_OWNS_WORKSPACES",
	"AGENT_NAME_TAKEN",
	"AUTH_REQUIRED",
	"BAD_REQUEST",
	"CHANNEL_ACCESS_CONFLICT",
	"CHANNEL_ALREADY_EXISTS",
	"CHANNEL_NOT_FOUND",
	"EMOJI_LIMIT",
	"EMOJI_NAME_TAKEN",
	"EMOJI_NOT_FOUND",
	"IMAGE_CONFLICT",
	"INVITE_NOT_FOUND",
	"INVITE_CONFLICT",
	"MEMBER_NOT_FOUND",
	"MESSAGE_CONFLICT",
	"NODE_NOT_FOUND",
	"PASSWORD_INCORRECT",
	"POST_NOT_FOUND",
	"REAUTH_REQUIRED",
	"SESSION_NOT_FOUND",
	"STORAGE_UNAVAILABLE",
	"WORKSPACE_FORBIDDEN",
	"WORKSPACE_UNAVAILABLE",
	"WORKSPACE_NOT_FOUND",
	"WORKSPACE_SLUG_TAKEN",
] as const;
export type ErrorCode = (typeof errorCodes)[number];

export function hasErrorCode(error: unknown, code: ErrorCode) {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === code
	);
}
