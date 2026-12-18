import { Menu } from "@base-ui/react/menu";
import {
	BuildingsIcon,
	CaretRightIcon,
	CheckIcon,
	GearSixIcon,
	LockSimpleIcon,
	MoonIcon,
	PlusIcon,
	SignOutIcon,
	SquaresFourIcon,
	UserPlusIcon,
} from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Avatar, WorkspaceAvatar } from "#/components/avatar.tsx";
import { Invite } from "#/components/invite.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { useDarkMode, useSignOut } from "#/hooks/use-account.ts";
import { switchWorkspace, type Workspace } from "#/lib/workspace.ts";

type Profile = Pick<
	Workspace,
	| "id"
	| "user"
	| "name"
	| "logo"
	| "choices"
	| "inviteCode"
	| "canManageWorkspace"
>;

type MenuProps = { workspace: Profile; close?: () => void };

function Divider() {
	return <Menu.Separator className="-mx-1 my-1 h-px bg-border" />;
}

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
					<Divider />
					<DropdownMenuItem
						render={
							<Link
								to="/settings/account"
								search={{ tab: undefined }}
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
								to="/settings/account"
								search={{ tab: "security" }}
								onClick={close}
							/>
						}
					>
						<LockSimpleIcon className="text-muted-foreground" />
						Sign-in and security
					</DropdownMenuItem>
					<ThemeSwitch />
					<Divider />
					{workspace.canManageWorkspace && (
						<DropdownMenuItem
							render={<Link to="/settings/workspace" onClick={close} />}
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
					<Divider />
					<DropdownMenuItem
						closeOnClick={false}
						disabled={logout.isPending}
						onClick={() => logout.mutate()}
					>
						<SignOutIcon className="text-muted-foreground" />
						{logout.isPending ? "Signing out…" : "Sign out"}
					</DropdownMenuItem>
					{logout.isError && (
						<p role="alert" className="px-2.5 py-1 text-xs text-destructive">
							Could not sign out. Try again.
						</p>
					)}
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
	const change = useMutation({
		mutationFn: (organizationId: Workspace["id"]) =>
			switchWorkspace({ data: { organizationId } }),
		onSuccess: () => window.location.assign("/"),
	});
	return (
		<Menu.SubmenuRoot>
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
				{workspace.choices.map((item) => (
					<DropdownMenuItem
						key={item.id}
						closeOnClick={item.id === workspace.id}
						disabled={change.isPending}
						onClick={() => {
							if (item.id !== workspace.id) change.mutate(item.id);
						}}
					>
						<WorkspaceAvatar workspace={item} className="size-5 text-[10px]" />
						<span className="truncate">{item.name}</span>
						{item.id === workspace.id && <CheckIcon className="ml-auto" />}
					</DropdownMenuItem>
				))}
				<Divider />
				<DropdownMenuItem render={<Link to="/join" onClick={close} />}>
					<PlusIcon />
					Join workspace
				</DropdownMenuItem>
				{change.isError && (
					<p role="alert" className="px-2.5 py-1.5 text-xs text-destructive">
						Could not switch workspaces. Try again.
					</p>
				)}
			</DropdownMenuContent>
		</Menu.SubmenuRoot>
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
