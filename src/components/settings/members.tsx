import { CaretDownIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { SettingsGroup } from "#/components/settings/layout.tsx";
import type { AccessActions } from "#/components/settings/workspace-access.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
	changeMemberRole,
	removeWorkspaceMember,
} from "#/functions/workspace-admin.ts";
import type { WorkspaceAccessData as Access } from "#/types/access.ts";

export function Members({
	workspace,
	members,
	confirm,
}: AccessActions & Pick<Access, "members">) {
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
