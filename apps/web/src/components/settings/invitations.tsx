import { DotsThreeIcon, UserPlusIcon } from "@phosphor-icons/react";
import type { SharedInviteAction } from "@townsqr/contract/access";
import type { WorkspaceId } from "@townsqr/contract/model";
import { useState } from "react";
import {
	EmailChipsInput,
	noEmailEntries,
} from "#/components/email-chips-input.tsx";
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
import { Label } from "#/components/ui/label.tsx";
import { CopyInviteLink } from "#/components/workspace/invite.tsx";
import {
	checkInvitations,
	useSendInvitations,
} from "#/hooks/use-invitations.ts";
import { api } from "#/lib/api.ts";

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
				api.members.changeSharedInvite({
					organizationId: workspace.id,
					action,
				}),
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
	refresh,
}: {
	organizationId: WorkspaceId;
	refresh: () => Promise<unknown>;
}) {
	const [entries, setEntries] = useState(noEmailEntries);
	const [error, setError] = useState<string>();
	const send = useSendInvitations(organizationId, () => {
		setEntries(noEmailEntries);
		void refresh();
	});
	return (
		<Dialog
			onOpenChange={(open) => {
				if (!open) return;
				send.reset();
				setError(undefined);
			}}
		>
			<DialogTrigger render={<Button size="sm" />}>
				<UserPlusIcon /> Invite people
			</DialogTrigger>
			<DialogContent>
				{send.data?.invitations.length ? (
					<>
						<DialogHeader>
							<DialogTitle>Invitations ready</DialogTitle>
							<DialogDescription>
								Each link works once for the invited email address and expires
								in 7 days.
							</DialogDescription>
						</DialogHeader>
						<ul className="grid gap-1">
							{send.data.invitations.map((invitation) => (
								<li
									key={invitation.code}
									className="flex min-h-9 items-center justify-between gap-3"
								>
									<span className="min-w-0 truncate">{invitation.email}</span>
									{invitation.emailed ? (
										<span className="shrink-0 text-muted-foreground">
											Emailed
										</span>
									) : (
										<CopyInviteLink code={invitation.code} compact />
									)}
								</li>
							))}
						</ul>
					</>
				) : (
					<>
						<DialogHeader>
							<DialogTitle>Invite people</DialogTitle>
							<DialogDescription>
								We’ll email each person a one-time link. They need to sign in
								with the same address.
							</DialogDescription>
						</DialogHeader>
						<form
							className="grid gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								if (send.isPending) return;
								const checked = checkInvitations(entries);
								if (typeof checked === "string") return setError(checked);
								send.mutate(checked);
							}}
						>
							<div className="grid gap-2">
								<Label htmlFor="invite-emails">Email addresses</Label>
								<EmailChipsInput
									id="invite-emails"
									value={entries}
									onChange={(next) => {
										setEntries(next);
										setError(undefined);
									}}
									placeholder="name@example.com"
									disabled={send.isPending}
									invalid={Boolean(error)}
									describedBy={error ? "invite-emails-error" : undefined}
								/>
								{error && (
									<p
										id="invite-emails-error"
										className="text-sm text-destructive-foreground [overflow-wrap:anywhere]"
									>
										{error}
									</p>
								)}
							</div>
							<Button type="submit" loading={send.isPending}>
								Send invitations
							</Button>
						</form>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}
