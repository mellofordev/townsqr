import { ORPCError } from "@orpc/server";
import type { ErrorCode } from "@townsqr/contract/errors";

export function appError(code: ErrorCode, status: number, message: string) {
	return new ORPCError(code, { status, message });
}

export function isAppError(error: unknown) {
	return error instanceof ORPCError;
}
