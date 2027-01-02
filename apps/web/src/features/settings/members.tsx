import { memberDetail } from "@townsqr/client/agents";
import type { WorkspaceAccessData as Access } from "@townsqr/contract/access";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { CaretDownIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
import { api } from "#/lib/api.ts";
import { SettingsGroup } from "./layout.tsx";
import { MemberDetail } from "./member-detail.tsx";
import type { AccessActions } from "./workspace-access.tsx";

export function Members({
	workspace,
	members,
	confirm,
}: AccessActions & Pick<Access, "members">) {
	const [search, setSearch] = useState("");
	const filter = search.trim().toLowerCase();
	const matches = members.filter((m) =>
		`${m.name} ${memberDetail(m)}`.toLowerCase().includes(filter),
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
							<Avatar
								name={member.name}
								image={member.image}
								agent={member.agent?.kind}
							/>
							<div className="min-w-0 flex-1">
								<div className="truncate text-md font-medium">
									{member.name}
									{workspace.user.memberId === member.id && (
										<span className="ml-1 text-sm font-normal text-muted-foreground">
											(you)
										</span>
									)}
								</div>
								<div className="text-muted-foreground [overflow-wrap:anywhere]">
									<MemberDetail member={member} />
								</div>
							</div>
							{member.agent && (
								<Button
									variant="ghost"
									size="sm"
									className="text-muted-foreground"
									aria-label={`Remove ${member.name}`}
									onClick={() =>
										confirm({
											title: `Remove ${member.name} from this workspace?`,
											description: `${member.agent?.owner.name} added this agent and can add it again. Its posts stay.`,
											label: "Remove agent",
											success: "Agent removed.",
											destructive: true,
											run: () =>
												api.agents.remove({
													organizationId: workspace.id,
													memberId: member.id,
												}),
										})
									}
								>
									Remove
								</Button>
							)}
							{!member.agent && canEdit && (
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
														api.members.changeRole({
															organizationId: workspace.id,
															memberId: member.id,
															role,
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
														api.members.remove({
															organizationId: workspace.id,
															memberId: member.id,
														}),
												})
											}
										>
											Remove from workspace
										</DropdownMenuItem>
									</DropdownMenuContent>
								</DropdownMenu>
							)}
							{!member.agent && !canEdit && (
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
