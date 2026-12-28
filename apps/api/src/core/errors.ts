import { ORPCError } from "@orpc/server";
import type { ErrorCode } from "@townsqr/contract/errors";
import { DrizzleQueryError } from "drizzle-orm";

export function appError(code: ErrorCode, status: number, message: string) {
	return new ORPCError(code, { status, message });
}

export function isAppError(error: unknown) {
	return error instanceof ORPCError;
}

const unexpected = {
	code: "INTERNAL_SERVER_ERROR",
	message: "Something went wrong. Please try again.",
};

// Query parameters can hold emails, tokens and messages. Log only the query.
function report(error: unknown) {
	if (error instanceof DrizzleQueryError)
		console.error("Query failed", error.query, error.cause);
	else console.error("Unexpected error", error);
}

export function publicError(error: unknown) {
	if (error instanceof ORPCError && error.code !== unexpected.code)
		return error;
	report(error);
	return new ORPCError(unexpected.code, { message: unexpected.message });
}

export function errorResponse(error: unknown) {
	report(error);
	return Response.json(unexpected, { status: 500 });
}
