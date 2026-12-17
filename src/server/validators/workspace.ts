import { appError } from "#/server/errors.ts";
import {
	assertEmail,
	assertOrganizationRole,
	isRecord,
	parseChannel,
	readOptionalStringArray,
	readString,
} from "#/server/validators/shared.ts";

export function validateCreateOrganizationInvite(value: unknown) {
	if (!isRecord(value)) {
		throw appError("INVITE_INVALID", 400, "Invalid invitation data.");
	}

	const channelAccess = readString(
		value,
		"channelAccess",
		"Select valid channel access.",
		"INVITE_INVALID",
	);

	if (channelAccess !== "all-current" && channelAccess !== "selected-only") {
		throw appError("INVITE_INVALID", 400, "Select valid channel access.");
	}

	const channelIds =
		channelAccess === "selected-only"
			? [
					...new Set(
						readOptionalStringArray(value, "channelIds", "INVITE_INVALID"),
					),
				]
			: [];
	if (channelAccess === "selected-only" && !channelIds.length)
		throw appError("INVITE_INVALID", 400, "Select at least one channel.");
	return {
		organizationId: validateWorkspaceId(value.organizationId),
		channelIds,
		email: assertEmail(
			readString(
				value,
				"email",
				"Enter a valid email address.",
				"INVITE_INVALID_EMAIL",
			),
		),
		role: assertOrganizationRole(
			readString(value, "role", "Select a valid role.", "INVITE_INVALID"),
		),
	};
}

export function validateCreateOrganizationChannel(value: unknown) {
	if (!isRecord(value)) {
		throw appError("CHANNEL_INVALID", 400, "Invalid channel data.");
	}

	return {
		organizationId: validateWorkspaceId(value.organizationId),
		...parseChannel(
			readString(value, "name", "Enter a channel name.", "CHANNEL_INVALID"),
		),
	};
}

export function validateUpdateOrganizationChannel(value: unknown) {
	if (!isRecord(value)) {
		throw appError("CHANNEL_INVALID", 400, "Invalid channel data.");
	}

	return {
		organizationId: validateWorkspaceId(value.organizationId),
		channelId: readString(
			value,
			"channelId",
			"Select a valid channel.",
			"CHANNEL_INVALID",
		),
		...parseChannel(
			readString(value, "name", "Enter a channel name.", "CHANNEL_INVALID"),
		),
	};
}

export function validateUpdateOrganizationMemberRole(value: unknown) {
	if (!isRecord(value)) {
		throw appError("MEMBER_INVALID", 400, "Invalid member data.");
	}

	return {
		organizationId: validateWorkspaceId(value.organizationId),
		memberId: readString(
			value,
			"memberId",
			"Select a valid member.",
			"MEMBER_INVALID",
		),
		role: assertOrganizationRole(
			readString(value, "role", "Select a valid role.", "MEMBER_INVALID"),
		),
	};
}

export function validateWorkspaceId(id: unknown) {
	if (typeof id !== "string" || !id.trim()) {
		throw appError("WORKSPACE_NOT_FOUND", 404, "Workspace unavailable.");
	}
	return id;
}
