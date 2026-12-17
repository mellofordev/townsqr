import { appError } from "#/server/errors.ts";
import { isRecord, parseInviteCode } from "#/server/validators/shared.ts";

export function validateAcceptOrganizationInvite(value: unknown) {
	if (!isRecord(value))
		throw appError("INVITE_INVALID", 400, "Invalid invite data.");
	return { inviteCode: parseInviteCode(value) };
}
