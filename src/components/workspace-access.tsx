import {
	CaretDownIcon,
	DotsThreeIcon,
	UserPlusIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { CopyInviteLink, InviteCode } from "#/components/invite.tsx";
import { SettingsGroup, SettingsRow } from "#/components/settings.tsx";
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
import { WorkspaceChannelAccess } from "#/components/workspace-channel-access.tsx";
import type { WorkspaceId } from "#/lib/model.ts";
import { mutationToast } from "#/lib/mutation-toast.ts";
import { userKeys, workspaceKeys } from "#/lib/query-keys.ts";
import type { Workspace } from "#/lib/workspace.ts";
import {
	changeMemberRole,
	changeSharedInvite,
	createWorkspaceInvitation,
	getWorkspaceAccess,
	removeWorkspaceMember,
	revokeWorkspaceInvitation,
} from "#/lib/workspace-admin.ts";

type Access = Awaited<ReturnType<typeof getWorkspaceAccess>>;
type Confirmation = {
	title: string;
	description: string;
	label: string;
	success: string;
	destructive?: boolean;
	run: () => Promise<void>;
};

export function WorkspaceAccess({ workspace }: { workspace: Workspace }) {
	const client = useQueryClient();
	const organizationId = workspace.id;
	const workspaceKey = userKeys(workspace.user.id).workspace;
	const access = useQuery({
		queryKey: workspaceKeys(workspace.user.id, organizationId).workspaceAccess,
		queryFn: () => getWorkspaceAccess({ data: { organizationId } }),
		gcTime: 0,
		retry: false,
		refetchInterval: 60_000,
	});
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

type ActionProps = {
	workspace: Workspace;
	confirm: (action: Confirmation) => void;
};

function SharedInvite({
	workspace,
	confirm,
	code,
}: ActionProps & { code: string | null }) {
	function update(action: "reset" | "enable" | "disable") {
		const reset = action === "reset";
		const enable = action === "enable";
		const label = reset
			? "Reset link"
			: enable
				? "Enable link"
				: "Disable link";
		confirm({
			title: enable
				? "Enable a shared invite link?"
				: reset
					? "Reset the shared link?"
					: "Disable the shared link?",
			description: enable
				? "Anyone with the new link or code can join as a member."
				: reset
					? "The old link and code will stop working. Share the new link with anyone who still needs it."
					: "The shared link and code will stop working. Individual invitations will still work.",
			label,
			destructive: !enable,
			success: enable
				? "Shared invite link enabled."
				: reset
					? "Shared invite link reset."
					: "Shared invite link disabled.",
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

function NewInvitation({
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
								const email = String(new FormData(e.currentTarget).get("email"))
									.trim()
									.toLowerCase();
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

function Members({
	workspace,
	members,
	confirm,
}: ActionProps & Pick<Access, "members">) {
	const [search, setSearch] = useState("");
	const filter = search.trim().toLowerCase();
	const matches = members.filter((m) =>
		`${m.name} ${m.email}`.toLowerCase().includes(filter),
	);
	return (
		<section className="mt-9">
			<div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-4">
				<h2 className="text-body font-semibold">
					Members{" "}
					<span className="ml-1 text-sm font-normal text-muted-foreground">
						{members.length}
					</span>
				</h2>
				{(members.length > 5 || search) && (
					<Input
						aria-label="Search members"
						type="search"
						placeholder="Search members…"
						className="h-8 max-w-48"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
					/>
				)}
			</div>
			<SettingsGroup>
				{matches.length === 0 && (
					<p className="py-4 text-muted-foreground">No members found.</p>
				)}
				{matches.map((member) => {
					const promote = member.role === "member";
					const role = promote ? "admin" : "member";
					const canEdit =
						workspace.role === "owner" && (promote || member.role === "admin");
					return (
						<div key={member.id} className="flex items-center gap-3 py-3.5">
							<Avatar name={member.name} image={member.image} />
							<div className="min-w-0 flex-1">
								<div className="truncate text-md font-medium">
									{member.name}
									{workspace.user.email === member.email && (
										<span className="ml-1 text-sm font-normal text-muted-foreground">
											(you)
										</span>
									)}
								</div>
								<div className="text-muted-foreground [overflow-wrap:anywhere]">
									{member.email}
								</div>
							</div>
							{canEdit ? (
								<DropdownMenu>
									<DropdownMenuTrigger
										render={
											<Button
												variant="ghost"
												size="sm"
												className="capitalize"
												aria-label={`Manage ${member.email}, currently ${member.role}`}
											/>
										}
									>
										{member.role} <CaretDownIcon className="size-3" />
									</DropdownMenuTrigger>
									<DropdownMenuContent align="end" className="min-w-52">
										<DropdownMenuItem
											onClick={() =>
												confirm({
													title: promote
														? `Make ${member.name} an admin?`
														: `Remove admin access for ${member.name}?`,
													description: promote
														? `${member.email} will be able to manage invitations, workspace settings and all channels, including restricted ones.`
														: `${member.email} will stay a member and lose management access. They’ll only see restricted channels they have been added to.`,
													label: promote ? "Make admin" : "Change to member",
													success: "Member role updated.",
													run: () =>
														changeMemberRole({
															data: {
																organizationId: workspace.id,
																memberId: member.id,
																role,
															},
														}),
												})
											}
										>
											{promote ? "Make admin" : "Change to member"}
										</DropdownMenuItem>
										<DropdownMenuItem
											className="text-destructive data-highlighted:bg-destructive/10"
											onClick={() =>
												confirm({
													title: `Remove ${member.name} from this workspace?`,
													description: `${member.email} will lose access to this workspace and its channels. They can rejoin with a valid invite, including an active shared link.`,
													label: "Remove member",
													success: "Member removed.",
													destructive: true,
													run: () =>
														removeWorkspaceMember({
															data: {
																organizationId: workspace.id,
																memberId: member.id,
															},
														}),
												})
											}
										>
											Remove from workspace
										</DropdownMenuItem>
									</DropdownMenuContent>
								</DropdownMenu>
							) : (
								<span className="text-muted-foreground capitalize">
									{member.role}
								</span>
							)}
						</div>
					);
				})}
			</SettingsGroup>
		</section>
	);
}
