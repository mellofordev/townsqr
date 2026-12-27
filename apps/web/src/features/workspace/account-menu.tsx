import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import {
	GearSixIcon,
	LockSimpleIcon,
	MoonIcon,
	SignOutIcon,
	SmileyIcon,
	SparkleIcon,
	XIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { useSignOut } from "#/hooks/use-account.ts";
import { onboardingReplayEnabled } from "#/lib/feature-flags.ts";
import { usePresence } from "#/store/presence.ts";
import { useDarkMode } from "#/store/ui.tsx";
import { useWorkspace } from "#/store/workspace.ts";
import { StatusDialog } from "./status-dialog.tsx";
import { useSetPresence } from "./use-set-presence.ts";

export function AccountMenu({ close }: { close?: () => void }) {
	const workspace = useWorkspace();
	const { user } = workspace;
	const { availability, status } = usePresence(null);
	const away = availability === "away";
	let statusLine = away ? "Away" : "Active";
	if (status) statusLine = `${status.emoji ?? ""} ${status.text}`.trim();
	const logout = useSignOut();
	const setPresence = useSetPresence();
	const [statusOpen, setStatusOpen] = useState(false);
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
										size="icon-lg"
										aria-label={`Account: ${user.name}, ${away ? "away" : "active"}${status ? `, ${status.text}` : ""}`}
										className="rounded-full hover:bg-(--workspace-hover) aria-expanded:bg-(--workspace-hover)"
									/>
								}
							/>
						}
					>
						<Avatar
							name={user.name}
							image={user.image}
							presence={availability}
							className="size-7 text-[10px]"
						/>
					</TooltipTrigger>
					<TooltipContent align="start" className="grid gap-0 text-left">
						<span className="font-semibold">{user.name}</span>
						<span className="opacity-70">{statusLine}</span>
					</TooltipContent>
				</Tooltip>
				<DropdownMenuContent
					align="start"
					side="top"
					sideOffset={6}
					aria-label="Account"
					className="w-64 min-w-0 max-w-[calc(100vw-4rem)]"
				>
					<div className="flex items-center gap-2.5 px-2 pt-2 pb-2.5">
						<Avatar
							name={user.name}
							image={user.image}
							presence={availability}
							className="size-8 [--presence-ring:var(--popover)]"
						/>
						<div className="min-w-0">
							{user.name !== user.email && (
								<p className="truncate text-sm font-semibold">{user.name}</p>
							)}
							<p className="truncate text-xs text-muted-foreground">
								{user.email}
							</p>
						</div>
					</div>
					<DropdownMenuItem onClick={() => setStatusOpen(true)}>
						{status?.emoji ? (
							<span aria-hidden="true" className="w-4 text-center">
								{status.emoji}
							</span>
						) : (
							<SmileyIcon className="text-muted-foreground" />
						)}
						<span className="min-w-0 flex-1 truncate">
							{status ? status.text : "Set a status"}
						</span>
					</DropdownMenuItem>
					{status && (
						<DropdownMenuItem
							disabled={setPresence.isPending}
							onClick={() => setPresence.mutate({ status: null })}
						>
							<XIcon className="text-muted-foreground" />
							Clear status
						</DropdownMenuItem>
					)}
					<DropdownMenuItem
						disabled={setPresence.isPending}
						onClick={() => setPresence.mutate({ away: !away })}
					>
						<span aria-hidden="true" className="grid size-4 place-items-center">
							<span
								className={
									away
										? "size-2.5 rounded-full bg-emerald-500"
										: "size-2.5 rounded-full border-[1.5px] border-foreground/45"
								}
							/>
						</span>
						{away ? "Set yourself as active" : "Set yourself as away"}
					</DropdownMenuItem>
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
			<StatusDialog
				status={status}
				open={statusOpen}
				onOpenChange={setStatusOpen}
			/>
		</>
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
