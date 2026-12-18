import { DotsThreeIcon, UserPlusIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { SettingsRow } from "#/components/settings/layout.tsx";
import type { AccessActions } from "#/components/settings/workspace-access.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "#/components/ui/dialog.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { CopyInviteLink, InviteCode } from "#/components/workspace/invite.tsx";
import {
	changeSharedInvite,
	createWorkspaceInvitation,
} from "#/functions/workspace-admin.ts";
import { mutationToast } from "#/lib/mutation-toast.ts";
import type { WorkspaceAccessData as Access } from "#/types/access.ts";
import { invitationEmail, type SharedInviteAction } from "#/types/access.ts";
import type { WorkspaceId } from "#/types/model.ts";

const inviteActions = {
	enable: {
		title: "Enable a shared invite link?",
		description: "Anyone with the new link or code can join as a member.",
		success: "Shared invite link enabled.",
		label: "Enable link",
	},
	reset: {
		title: "Reset the shared link?",
		description:
			"The old link and code will stop working. Share the new link with anyone who still needs it.",
		success: "Shared invite link reset.",
		label: "Reset link",
	},
	disable: {
		title: "Disable the shared link?",
		description:
			"The shared link and code will stop working. Individual invitations will still work.",
		success: "Shared invite link disabled.",
		label: "Disable link",
	},
};

export function SharedInvite({
	workspace,
	confirm,
	code,
}: AccessActions & { code: string | null }) {
	function update(action: SharedInviteAction) {
		confirm({
			...inviteActions[action],
			destructive: action !== "enable",
			run: () =>
				changeSharedInvite({ data: { organizationId: workspace.id, action } }),
		});
	}
	return (
		<SettingsRow
			title="Shared invite link"
			description={
				code
					? "Anyone with the link or code can join as a member."
					: "Off. Only individual invitations can be used to join."
			}
		>
			{code ? (
				<div className="flex items-center gap-1">
					<CopyInviteLink code={code} compact />
					<DropdownMenu>
						<DropdownMenuTrigger
							render={
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label="Manage shared invite link"
								/>
							}
						>
							<DotsThreeIcon weight="bold" />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<DropdownMenuItem onClick={() => update("reset")}>
								Reset link
							</DropdownMenuItem>
							<DropdownMenuItem onClick={() => update("disable")}>
								Disable link
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			) : (
				<Button variant="outline" size="sm" onClick={() => update("enable")}>
					Enable link
				</Button>
			)}
		</SettingsRow>
	);
}

export function NewInvitation({
	organizationId,
	access,
	refresh,
}: {
	organizationId: WorkspaceId;
	access: Access;
	refresh: () => Promise<unknown>;
}) {
	const create = useMutation({
		mutationFn: (email: string) =>
			createWorkspaceInvitation({ data: { organizationId, email } }),
		...mutationToast<string>({
			loading: "Creating invite link…",
			success: "Individual invite link created.",
			error:
				"Could not create the link. Check the email and pending invitations.",
		}),
		onSuccess: refresh,
		onError: () => void refresh(),
	});
	return (
		<Dialog
			onOpenChange={(open) => {
				if (open) create.reset();
			}}
		>
			<DialogTrigger render={<Button size="sm" />}>
				<UserPlusIcon /> Invite people
			</DialogTrigger>
			<DialogContent>
				{create.data ? (
					<>
						<DialogHeader>
							<DialogTitle>Invitation ready</DialogTitle>
							<DialogDescription className="[overflow-wrap:anywhere]">
								Share this link directly with {create.data.email}. It expires in
								7 days and works once.
							</DialogDescription>
						</DialogHeader>
						<InviteCode code={create.data.code} />
					</>
				) : (
					<>
						<DialogHeader>
							<DialogTitle>Invite someone</DialogTitle>
							<DialogDescription>
								Create a one-time link for an account with this email address.
								Copy and share it yourself within 7 days.
							</DialogDescription>
						</DialogHeader>
						<form
							className="grid gap-4"
							onSubmit={(e) => {
								e.preventDefault();
								if (create.isPending) return;
								const { data: email } = invitationEmail.safeParse(
									new FormData(e.currentTarget).get("email"),
								);
								if (!email)
									return void toast.error("Enter a valid email address.");
								if (access.members.some((m) => m.email.toLowerCase() === email))
									return void toast.error("This person is already a member.");
								if (access.invitations.some((i) => i.email === email))
									return void toast.error(
										"This email already has a pending invitation.",
									);
								create.mutate(email);
							}}
						>
							<div className="grid gap-2">
								<Label htmlFor="invite-email">Email address</Label>
								<Input
									id="invite-email"
									type="email"
									name="email"
									required
									maxLength={254}
									placeholder="name@example.com"
									readOnly={create.isPending}
								/>
							</div>
							<Button type="submit" loading={create.isPending}>
								Create invite link
							</Button>
						</form>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}
