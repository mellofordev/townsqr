import { Link, useRouter } from "@tanstack/react-router";
import type { Channel } from "@townsqr/contract/workspace";
import type { ReactNode } from "react";
import {
	ArrowLeftIcon,
	BuildingsIcon,
	UserCircleIcon,
} from "#/components/icons.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { WorkspacePanel } from "#/features/workspace/shell.tsx";
import { channelLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function SettingsNavigation({ close }: { close?: () => void }) {
	const { canManageWorkspace, slug } = useWorkspace();
	const link =
		"ui-row flex h-[34px] shrink-0 items-center gap-2 rounded-lg px-2 text-sm font-medium text-foreground/70 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 aria-[current=page]:text-foreground pointer-coarse:h-11 [&_svg]:size-4 [&_svg]:shrink-0";
	const activeOptions = { exact: true, includeSearch: false };
	return (
		<nav
			aria-label="Settings"
			className="workspace-nav flex h-full flex-col overflow-y-auto overscroll-contain px-2 pb-4"
		>
			<div className="flex h-14 shrink-0 items-center">
				<Link
					to="/$workspace"
					params={{ workspace: slug }}
					onClick={close}
					className="ui-row flex h-8 items-center gap-2 rounded-lg px-2 text-sm font-medium text-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 [&_svg]:size-4"
				>
					<ArrowLeftIcon />
					Back to workspace
				</Link>
			</div>
			<h2 className="mb-1 px-2 text-xs font-medium text-muted-foreground">
				Settings
			</h2>
			<Link
				to="/$workspace/settings/account/{-$section}"
				params={{ workspace: slug }}
				replace
				onClick={close}
				activeOptions={activeOptions}
				className={link}
			>
				<UserCircleIcon /> Account
			</Link>
			{canManageWorkspace && (
				<Link
					to="/$workspace/settings/workspace"
					params={{ workspace: slug }}
					replace
					onClick={close}
					activeOptions={activeOptions}
					className={link}
				>
					<BuildingsIcon /> Workspace
				</Link>
			)}
		</nav>
	);
}

export function SettingsLayout({
	title,
	channel,
	children,
}: {
	title: string;
	channel?: Channel;
	children: ReactNode;
}) {
	const router = useRouter();
	const workspace = useWorkspace();
	const back = buttonVariants({
		variant: "ghost",
		size: "sm",
		className: "min-w-0 shrink text-muted-foreground",
	});
	return (
		<WorkspacePanel
			title={
				channel ? (
					<Link className={back} {...channelLink(workspace.slug, channel.slug)}>
						<ArrowLeftIcon />
						<span className="truncate">Back to #{channel.name}</span>
					</Link>
				) : (
					<Button
						className={back}
						variant="ghost"
						size="sm"
						onClick={() => {
							if (router.history.canGoBack()) router.history.back();
							else void router.navigate({ to: "/", replace: true });
						}}
					>
						<ArrowLeftIcon /> Back to app
					</Button>
				)
			}
		>
			<ScrollArea className="bg-foreground/[0.025] dark:bg-transparent">
				<div className="mx-auto w-full max-w-[44rem] px-4 pt-5 pb-16 text-sm sm:px-8 sm:pt-6">
					<h1 className="mb-7 px-4 text-2xl leading-8 font-medium tracking-[-0.025em] [overflow-wrap:anywhere] sm:text-[26px]">
						{title}
					</h1>
					{children}
				</div>
			</ScrollArea>
		</WorkspacePanel>
	);
}

export function SettingsGroup({ children }: { children: ReactNode }) {
	return (
		<div className="divide-y rounded-2xl border bg-card px-4 shadow-xs">
			{children}
		</div>
	);
}

export function SettingsRow({
	title,
	description,
	children,
}: {
	title: ReactNode;
	description?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className="flex min-h-16 flex-wrap items-center justify-between gap-x-5 gap-y-3 py-4">
			<div className="min-w-0 flex-[1_1_9rem] [overflow-wrap:anywhere]">
				<div className="text-md font-medium">{title}</div>
				{description && (
					<div className="mt-0.5 text-muted-foreground">{description}</div>
				)}
			</div>
			{children}
		</div>
	);
}

export const settingsTabClass =
	"ui-control -mb-px border-b-2 border-transparent pb-2.5 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-[current=page]:border-foreground aria-[current=page]:text-foreground";
