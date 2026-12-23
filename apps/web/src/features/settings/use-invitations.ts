import { useMutation } from "@tanstack/react-query";
import {
	type CreatedInvitations,
	maxInvitations,
} from "@townsqr/contract/access";
import type { WorkspaceId } from "@townsqr/contract/model";
import { toast } from "sonner";
import {
	allEmails,
	type EmailEntries,
	isEmailAddress,
} from "#/components/email-chips-input.tsx";
import { api } from "#/lib/api.ts";

function people(emails: string[]) {
	return emails.length === 1 ? emails[0] : `${emails.length} people`;
}

export function invitationSummary({
	invitations,
	alreadyMembers,
}: CreatedInvitations) {
	const emailed = invitations.filter((item) => item.emailed);
	const unsent = invitations.filter((item) => !item.emailed);
	return [
		emailed.length &&
			`Invitation sent to ${people(emailed.map((item) => item.email))}.`,
		unsent.length &&
			`Couldn’t email ${people(unsent.map((item) => item.email))}. Copy the invite link from workspace settings instead.`,
		alreadyMembers.length &&
			`${people(alreadyMembers)} ${alreadyMembers.length === 1 ? "is" : "are"} already in this workspace.`,
	]
		.filter(Boolean)
		.join(" ");
}

// A string is the message to show on the field.
export function checkInvitations(entries: EmailEntries): string | string[] {
	const emails = allEmails(entries);
	const invalid = emails.filter((email) => !isEmailAddress(email));
	if (invalid.length)
		return `Check ${invalid.length === 1 ? "this address" : "these addresses"}: ${invalid.join(", ")}`;
	if (!emails.length) return "Enter at least one email address.";
	if (emails.length > maxInvitations)
		return `Invite up to ${maxInvitations} people at a time.`;
	return emails;
}

export function useSendInvitations(
	organizationId: WorkspaceId,
	onSent?: (result: CreatedInvitations) => void,
) {
	return useMutation({
		mutationFn: (emails: string[]) =>
			api.members.invite({ organizationId, emails }),
		onSuccess: (result) => {
			const message = invitationSummary(result);
			if (result.invitations.some((item) => !item.emailed))
				toast.warning(message, { id: "invitations" });
			else if (result.invitations.length)
				toast.success(message, { id: "invitations" });
			else toast.info(message, { id: "invitations" });
			onSent?.(result);
		},
		onError: () => {
			toast.error("Could not send invitations. Try again.", {
				id: "invitations",
			});
		},
	});
}
