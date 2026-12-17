import { type AppErrorCode, appError } from "#/server/errors.ts";

export const organizationRoleOptions = ["owner", "admin", "member"] as const;

export type OrganizationRole = (typeof organizationRoleOptions)[number];

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readString(
	data: Record<string, unknown>,
	key: string,
	message: string,
	code: AppErrorCode = "ONBOARDING_INVALID",
) {
	const value = data[key];

	if (typeof value !== "string") {
		throw appError(code, 400, message);
	}

	return value;
}

export function readOptionalStringArray(
	data: Record<string, unknown>,
	key: string,
	code: AppErrorCode = "ONBOARDING_INVALID",
) {
	const value = data[key];

	if (value === undefined) {
		return undefined;
	}

	if (
		!Array.isArray(value) ||
		!value.every((item) => typeof item === "string")
	) {
		throw appError(code, 400, "Invalid form data.");
	}

	return value;
}

export function assertEmail(email: string) {
	const normalizedEmail = email.trim().toLowerCase();

	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
		throw appError("INVITE_INVALID_EMAIL", 400, "Enter a valid email address.");
	}

	return normalizedEmail;
}

export function assertOrganizationRole(role: string): OrganizationRole {
	const match = organizationRoleOptions.find((option) => option === role);
	if (match) return match;

	throw appError("INVITE_INVALID", 400, "Select a valid role.");
}

function sanitizeInviteCode(code: string) {
	return code
		.toUpperCase()
		.replace(/[^A-Z0-9]/g, "")
		.slice(0, 8);
}

export function parseInviteCode(input: Record<string, unknown>) {
	const code = sanitizeInviteCode(
		readString(
			input,
			"inviteCode",
			"Invite code is invalid.",
			"INVITE_INVALID",
		),
	);
	if (code.length < 6)
		throw appError("INVITE_INVALID", 400, "Invite code is invalid.");
	return code;
}

export function parseChannel(input: string) {
	const name = input.trim().replace(/\s+/g, " ");
	if (name.length < 2 || name.length > 40)
		throw appError(
			"CHANNEL_INVALID",
			400,
			"Keep channel names between 2 and 40 characters.",
		);
	const slug = name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 64);
	if (!slug)
		throw appError(
			"CHANNEL_INVALID",
			400,
			"Use letters or numbers in channel names.",
		);
	return { name, slug };
}
