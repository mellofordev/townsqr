export type AppErrorCode =
	| "AUTH_REQUIRED"
	| "CHANNEL_ACCESS_CONFLICT"
	| "CHANNEL_ALREADY_EXISTS"
	| "CHANNEL_NOT_FOUND"
	| "INVITE_NOT_FOUND"
	| "INVITE_CONFLICT"
	| "MEMBER_NOT_FOUND"
	| "MESSAGE_CONFLICT"
	| "POST_NOT_FOUND"
	| "WORKSPACE_FORBIDDEN"
	| "WORKSPACE_UNAVAILABLE"
	| "WORKSPACE_NOT_FOUND";

export function appError(code: AppErrorCode, status: number, message: string) {
	return Object.assign(new Error(message), { name: "AppError", code, status });
}
