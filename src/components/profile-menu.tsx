import { GearSixIcon, MoonIcon, SignOutIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { Avatar } from "#/components/avatar.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { useDarkMode, useSignOut } from "#/hooks/use-account.ts";
import type { Workspace } from "#/lib/workspace.ts";

type Profile = Pick<Workspace, "user" | "name" | "role">;

export function ProfileMenu({ workspace }: { workspace: Profile }) {
	const { user } = workspace;
	const logout = useSignOut();

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						aria-label="Profile menu"
						variant="ghost"
						size="icon"
						className="size-9 rounded-full p-0 hover:bg-transparent aria-expanded:bg-transparent"
					/>
				}
			>
				<Avatar
					name={user.name}
					className="size-8 bg-foreground/10 text-foreground/80 ring-2 ring-transparent transition-shadow duration-100 group-hover/button:ring-foreground/10 group-aria-expanded/button:ring-foreground/15"
				/>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				side="right"
				sideOffset={8}
				aria-label="Profile"
				className="w-64 min-w-0 max-w-[calc(100vw-1.5rem)]"
			>
				<div className="flex items-center gap-2.5 px-2 pt-2 pb-2.5">
					<Avatar name={user.name} className="size-8" />
					<div className="min-w-0">
						{user.name !== user.email && (
							<p className="truncate text-sm font-semibold">{user.name}</p>
						)}
						<p className="truncate text-xs text-muted-foreground">
							{user.email}
						</p>
					</div>
				</div>
				<div className="mx-1 mb-1 flex min-w-0 items-center justify-between gap-2 rounded-lg bg-muted px-2 py-1.5 text-xs">
					<span className="truncate font-medium">{workspace.name}</span>
					<span className="shrink-0 text-muted-foreground capitalize">
						{workspace.role}
					</span>
				</div>
				<DropdownMenuItem render={<Link to="/settings/account" />}>
					<GearSixIcon className="text-muted-foreground" />
					Account settings
				</DropdownMenuItem>
				<ThemeSwitch />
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
