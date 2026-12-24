import {
	BuildingsIcon,
	CaretRightIcon,
	CheckIcon,
	GearSixIcon,
	LockSimpleIcon,
	MoonIcon,
	PlusIcon,
	SignOutIcon,
	SparkleIcon,
	SquaresFourIcon,
	UserPlusIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { userKeys } from "@townsqr/client/query-keys";
import { workspaceListOptions } from "@townsqr/client/workspace";
import type { Workspace, WorkspaceChoice } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, WorkspaceAvatar } from "#/components/avatar.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { useSignOut } from "#/hooks/use-account.ts";
import { api } from "#/lib/api.ts";
import { onboardingReplayEnabled } from "#/lib/feature-flags.ts";
import { useDarkMode } from "#/store/ui.tsx";
import { Invite } from "./invite.tsx";

type Profile = Pick<
	Workspace,
	"id" | "slug" | "user" | "name" | "logo" | "inviteCode" | "canManageWorkspace"
>;

type MenuProps = { workspace: Profile; close?: () => void };

export function ProfileMenu({ workspace, close }: MenuProps) {
	const { user } = workspace;
	const logout = useSignOut();

	const [inviteOpen, setInviteOpen] = useState(false);
	return (
		<>
			<DropdownMenu>
				<Tooltip>
					<TooltipTrigger
						render={
							<DropdownMenuTrigger
								render={
									<Button
										variant="ghost"
										size="icon"
										aria-label={`${workspace.name} workspace and account`}
										className="size-9 rounded-full p-0 hover:bg-transparent aria-expanded:bg-transparent"
									/>
								}
							/>
						}
					>
						<WorkspaceAvatar
							workspace={workspace}
							className="size-9 text-sm ring-2 ring-transparent transition-shadow duration-100 group-hover/button:ring-foreground/10 group-aria-expanded/button:ring-foreground/15"
						/>
					</TooltipTrigger>
					<TooltipContent side="right" sideOffset={8}>
						Workspace and account
					</TooltipContent>
				</Tooltip>
				<DropdownMenuContent
					align="end"
					side="right"
					sideOffset={8}
					aria-label="Workspace and account"
					className="w-64 min-w-0 max-w-[calc(100vw-4rem)]"
				>
					<div className="flex items-center gap-2.5 px-2 pt-2 pb-2.5">
						<Avatar name={user.name} image={user.image} className="size-8" />
						<div className="min-w-0">
							{user.name !== user.email && (
								<p className="truncate text-sm font-semibold">{user.name}</p>
							)}
							<p className="truncate text-xs text-muted-foreground">
								{user.email}
							</p>
						</div>
					</div>
					<DropdownMenuSeparator />
					<DropdownMenuItem
						render={
							<Link
								to="/$workspace/settings/account/{-$section}"
								params={{ workspace: workspace.slug }}
								onClick={close}
							/>
						}
					>
						<GearSixIcon className="text-muted-foreground" />
						Account settings
					</DropdownMenuItem>
					<DropdownMenuItem
						render={
							<Link
								to="/$workspace/settings/account/{-$section}"
								params={{ workspace: workspace.slug, section: "security" }}
								onClick={close}
							/>
						}
					>
						<LockSimpleIcon className="text-muted-foreground" />
						Sign-in and security
					</DropdownMenuItem>
					<ThemeSwitch />
					<DropdownMenuSeparator />
					{workspace.canManageWorkspace && (
						<DropdownMenuItem
							render={
								<Link
									to="/$workspace/settings/workspace"
									params={{ workspace: workspace.slug }}
									onClick={close}
								/>
							}
						>
							<BuildingsIcon className="text-muted-foreground" />
							Workspace settings
						</DropdownMenuItem>
					)}
					{workspace.inviteCode && (
						<DropdownMenuItem onClick={() => setInviteOpen(true)}>
							<UserPlusIcon className="text-muted-foreground" />
							Invite people
						</DropdownMenuItem>
					)}
					<WorkspaceSwitcher workspace={workspace} close={close} />
					{onboardingReplayEnabled() && (
						<DropdownMenuItem
							render={
								<Link
									to="/onboarding/$step"
									params={{ step: "profile" }}
									state={{ intro: true }}
									onClick={close}
								/>
							}
						>
							<SparkleIcon className="text-muted-foreground" />
							Replay onboarding
						</DropdownMenuItem>
					)}
					<DropdownMenuSeparator />
					<DropdownMenuItem
						closeOnClick={false}
						disabled={logout.isPending}
						aria-busy={logout.isPending}
						onClick={() => logout.mutate()}
					>
						<SignOutIcon className="text-muted-foreground" />
						Sign out
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			{workspace.inviteCode && (
				<Invite
					code={workspace.inviteCode}
					open={inviteOpen}
					onOpenChange={setInviteOpen}
				/>
			)}
		</>
	);
}

function WorkspaceSwitcher({ workspace, close }: MenuProps) {
	const client = useQueryClient();
	const navigate = useNavigate();
	const choices = useQuery(workspaceListOptions(api, workspace.user.id));
	const change = useMutation({
		mutationFn: async (item: WorkspaceChoice) => {
			await api.workspaces.setDefault({ organizationId: item.id });
			return item;
		},
		onSuccess: async (item) => {
			await client.invalidateQueries({
				queryKey: userKeys(workspace.user.id).workspace,
			});
			close?.();
			await navigate({ to: "/$workspace", params: { workspace: item.slug } });
		},
		onError: () => {
			toast.error("Could not switch workspaces. Try again.", {
				id: "switch-workspace",
			});
		},
	});
	return (
		<DropdownMenuSub>
			<DropdownMenuSubTrigger>
				<SquaresFourIcon className="text-muted-foreground" />
				Switch workspace
				<CaretRightIcon className="ml-auto text-muted-foreground" />
			</DropdownMenuSubTrigger>
			<DropdownMenuContent
				side="right"
				align="end"
				aria-label="Workspaces"
				className="w-56"
			>
				{choices.data?.items.map((item) => (
					<DropdownMenuItem
						key={item.id}
						closeOnClick={item.id === workspace.id}
						disabled={change.isPending}
						onClick={() => {
							if (item.id !== workspace.id) change.mutate(item);
						}}
					>
						<WorkspaceAvatar workspace={item} className="size-5 text-[10px]" />
						<span className="truncate">{item.name}</span>
						{item.id === workspace.id && <CheckIcon className="ml-auto" />}
					</DropdownMenuItem>
				))}
				<DropdownMenuSeparator />
				<DropdownMenuItem
					render={<Link to="/join/{-$inviteCode}" onClick={close} />}
				>
					<PlusIcon />
					Join workspace
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenuSub>
	);
}

function ThemeSwitch() {
	const { dark, setDark } = useDarkMode();
	return (
		<DropdownMenuCheckboxItem checked={dark} onCheckedChange={setDark}>
			<MoonIcon className="text-muted-foreground" />
			Dark mode
			<span
				aria-hidden="true"
				className="ml-auto flex h-3.5 w-6 items-center rounded-full bg-foreground/20 p-0.5 dark:bg-foreground"
			>
				<span className="ui-switch-thumb size-2.5 rounded-full bg-background shadow-sm dark:translate-x-2.5" />
			</span>
		</DropdownMenuCheckboxItem>
	);
}
