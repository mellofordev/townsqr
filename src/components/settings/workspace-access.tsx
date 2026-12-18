import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
	NewInvitation,
	SharedInvite,
} from "#/components/settings/invitations.tsx";
import { SettingsGroup, SettingsRow } from "#/components/settings/layout.tsx";
import { Members } from "#/components/settings/members.tsx";
import { WorkspaceChannelAccess } from "#/components/settings/workspace-channel-access.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog.tsx";
import { CopyInviteLink } from "#/components/workspace/invite.tsx";
import { revokeWorkspaceInvitation } from "#/functions/workspace-admin.ts";
import { mutationToast } from "#/lib/mutation-toast.ts";
import { workspaceAccessOptions } from "#/store/access.ts";
import { userKeys } from "#/store/query-keys.ts";
import type { Workspace } from "#/types/workspace.ts";

type Confirmation = {
	title: string;
	description: string;
	label: string;
	success: string;
	destructive?: boolean;
	run: () => Promise<void>;
};

export type AccessActions = {
	workspace: Workspace;
	confirm: (action: Confirmation) => void;
};

export function WorkspaceAccess({ workspace }: { workspace: Workspace }) {
	const client = useQueryClient();
	const organizationId = workspace.id;
	const workspaceKey = userKeys(workspace.user.id).workspace;
	const access = useQuery(workspaceAccessOptions(workspace));
	const [action, setAction] = useState<Confirmation>();
	const [open, setOpen] = useState(false);
	function confirm(action: Confirmation) {
		setAction(action);
		setOpen(true);
	}
	const change = useMutation({
		mutationFn: (action: Confirmation) => action.run(),
		...mutationToast<Confirmation>({
			loading: "Updating workspace access…",
			success: (action) => action.success,
			error:
				"Could not update workspace access. Check your permissions and try again.",
		}),
		onSuccess: async () => {
			await client.invalidateQueries({ queryKey: workspaceKey });
			setOpen(false);
		},
		// A different manager may have already changed this setting.
		onError: () => void client.invalidateQueries({ queryKey: workspaceKey }),
	});
	if (access.isPending)
		return (
			<output className="mt-8 block px-4 text-muted-foreground">
				Loading invitations and access…
			</output>
		);
	if (access.isError)
		return (
			<div className="mt-8 flex flex-wrap items-center gap-3 px-4">
				<p role="alert">Could not load invitations and access.</p>
				<Button variant="outline" onClick={() => void access.refetch()}>
					Try again
				</Button>
			</div>
		);
	const { invitations, members, sharedCode } = access.data;
	const names = new Map(members.map((m) => [m.id, m.name]));
	return (
		<>
			<section className="mt-9">
				<h2 className="mb-3 px-4 text-body font-semibold">Invitations</h2>
				<SettingsGroup>
					<SharedInvite
						code={sharedCode}
						workspace={workspace}
						confirm={confirm}
					/>
					<SettingsRow
						title="Individual invitations"
						description={
							invitations.length
								? `${invitations.length} pending`
								: "No pending invitations."
						}
					>
						<NewInvitation
							organizationId={organizationId}
							access={access.data}
							refresh={() => access.refetch()}
						/>
					</SettingsRow>
					{invitations.map((invitation) => (
						<SettingsRow
							key={invitation.id}
							title={invitation.email}
							description={
								<>
									Created by {names.get(invitation.invitedBy)} · Expires{" "}
									{invitation.expiresAt.toLocaleDateString(undefined, {
										month: "short",
										day: "numeric",
									})}
								</>
							}
						>
							<div className="flex items-center gap-1">
								<CopyInviteLink code={invitation.code} compact />
								<Button
									variant="ghost"
									size="sm"
									className="text-muted-foreground"
									aria-label={`Revoke invitation for ${invitation.email}`}
									onClick={() =>
										confirm({
											title: "Revoke invitation?",
											description: `The individual link for ${invitation.email} will stop working immediately.`,
											label: "Revoke invitation",
											destructive: true,
											success: "Invitation revoked.",
											run: () =>
												revokeWorkspaceInvitation({
													data: { organizationId, invitationId: invitation.id },
												}),
										})
									}
								>
									Revoke
								</Button>
							</div>
						</SettingsRow>
					))}
				</SettingsGroup>
			</section>
			<Members workspace={workspace} members={members} confirm={confirm} />
			<WorkspaceChannelAccess workspace={workspace} members={members} />
			<Dialog
				open={open}
				onOpenChangeComplete={(open) => {
					if (!open) setAction(undefined);
				}}
				onOpenChange={(open) => {
					if (!open && !change.isPending) setOpen(false);
				}}
			>
				<DialogContent showCloseButton={false} className="sm:max-w-sm">
					<DialogHeader>
						<DialogTitle className="[overflow-wrap:anywhere]">
							{action?.title}
						</DialogTitle>
						<DialogDescription className="[overflow-wrap:anywhere]">
							{action?.description}
						</DialogDescription>
					</DialogHeader>
					<div className="flex flex-wrap justify-end gap-2">
						<Button
							variant="ghost"
							disabled={change.isPending}
							onClick={() => setOpen(false)}
						>
							Cancel
						</Button>
						<Button
							variant={action?.destructive ? "destructive" : "default"}
							loading={change.isPending}
							onClick={() => action && change.mutate(action)}
						>
							{action?.label}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
