import { appError } from "#/server/errors.ts";
import {
	assertEmail,
	isRecord,
	parseChannel,
	parseInviteCode,
	readOptionalStringArray,
	readString,
} from "#/server/validators/shared.ts";
import { organizationTypes } from "#/types/organization.ts";

export function validateCompleteOnboarding(value: unknown) {
	if (!isRecord(value))
		throw appError("ONBOARDING_INVALID", 400, "Invalid onboarding data.");

	const name = readString(
		value,
		"organizationName",
		"Enter your organization name.",
	).trim();
	if (name.length < 2)
		throw appError("ONBOARDING_INVALID", 400, "Enter your organization name.");
	const type = organizationTypes.find(
		(type) => type === value.organizationType,
	);
	if (!type)
		throw appError("ONBOARDING_INVALID", 400, "Select an organization type.");
	const inviteCode = parseInviteCode(value);

	const names = readOptionalStringArray(value, "channelNames");
	const channels = new Map<string, ReturnType<typeof parseChannel>>();
	for (const channelName of names?.length
		? names
		: ["general", "announcements"]) {
		if (!channelName.trim()) continue;
		const channel = parseChannel(channelName);
		channels.set(channel.slug, channel);
	}
	if (!channels.size)
		throw appError("CHANNEL_INVALID", 400, "Add at least one channel.");

	const emails = readOptionalStringArray(value, "inviteEmails") ?? [];
	const inviteEmails = new Set(emails.filter(Boolean).map(assertEmail));
	if (typeof value.inviteEmail === "string" && value.inviteEmail.trim())
		inviteEmails.add(assertEmail(value.inviteEmail));
	return {
		name,
		type,
		inviteCode,
		channels: [...channels.values()],
		inviteEmails: [...inviteEmails],
	};
}

export type WorkspaceSetup = ReturnType<typeof validateCompleteOnboarding>;
