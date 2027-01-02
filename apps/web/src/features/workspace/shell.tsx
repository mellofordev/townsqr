import { useNavigate, useParams } from "@tanstack/react-router";
import type { WorkspaceView } from "@townsqr/contract/workspace";
import {
	type ComponentType,
	createContext,
	type ReactNode,
	useContext,
	useRef,
	useState,
} from "react";
import { SidebarSimpleIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ProgressiveBlur } from "#/components/ui/progressive-blur.tsx";
import {
	Sheet,
	SheetContent,
	SheetTitle,
	SheetTrigger,
} from "#/components/ui/sheet.tsx";
import { ComposeContext } from "#/features/composer/compose-state.ts";
import { NewPostDialog } from "#/features/composer/new-post-dialog.tsx";
import { ProfilePanel } from "#/features/people/profile-panel.tsx";
import { TownActivity } from "#/features/town/town-activity.tsx";
import { TownDock } from "#/features/town/town-dock.tsx";
import { feedLink } from "#/lib/links.ts";
import { useLiveTown } from "#/store/room.ts";

export type Section =
	| "home"
	| "agents"
	| "dms"
	| "activity"
	| "files"
	| "settings";

type Sidebar = ComponentType<{ close?: () => void }>;

const NavigationControls = createContext<ReactNode>(null);

export function WorkspaceShell({
	workspace,
	channel,
	sidebar: Sidebar,
	children,
}: WorkspaceView & {
	sidebar: Sidebar;
	children: ReactNode;
}) {
	const [composing, setComposing] = useState(false);
	const feedViewport = useRef<HTMLElement>(null);
	const town = useLiveTown(channel?.id ?? null);
	const navigate = useNavigate();
	const postId = useParams({
		strict: false,
		select: (params) => params.postId,
	});
	return (
		<ComposeContext value={{ newPost: () => setComposing(true), feedViewport }}>
			<div className="workspace-shell flex h-dvh overflow-hidden bg-(--workspace) text-foreground">
				<aside className="hidden w-60 shrink-0 pt-[max(0px,var(--titlebar-height)-0.5rem)] md:block lg:w-64">
					<Sidebar />
				</aside>
				<div className="flex min-w-0 flex-1 flex-col">
					<main className="relative my-0 flex min-w-0 flex-1 flex-col overflow-hidden bg-(--feed) ui-panel md:my-2 md:mr-2 md:rounded-xl">
						<NavigationControls value={<MobileNavigation sidebar={Sidebar} />}>
							{children}
						</NavigationControls>
						<TownDock workspace={workspace} />
						<div className="pointer-events-none absolute inset-x-0 bottom-[max(.75rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-3 md:hidden">
							<TownActivity className="pointer-events-auto w-72 max-w-full [--town-card-shadow:var(--float)]" />
						</div>
					</main>
				</div>
				<ProfilePanel workspace={workspace} />
			</div>
			{workspace.channels.length > 0 && (
				<NewPostDialog
					key={channel?.id ?? workspace.id}
					workspace={workspace}
					channel={channel}
					town={town}
					open={composing}
					onOpenChange={setComposing}
					onPosted={() => {
						if (postId)
							void navigate({
								...feedLink(workspace.slug, channel?.slug ?? null),
								replace: true,
							});
						feedViewport.current?.scrollTo({ top: 0 });
					}}
				/>
			)}
		</ComposeContext>
	);
}

export function useNavigationControls() {
	return useContext(NavigationControls);
}

export function WorkspacePanel({
	title,
	leading,
	actions,
	children,
}: {
	title?: ReactNode;
	leading?: ReactNode;
	actions?: ReactNode;
	children: ReactNode;
}) {
	const controls = useContext(NavigationControls);
	return (
		<>
			<header className="ui-header absolute inset-x-0 top-0 z-20 flex h-12 items-center gap-1 px-2 max-md:pl-[max(0.5rem,var(--titlebar-inset))] md:h-(--panel-header) sm:px-3">
				<ProgressiveBlur className="absolute inset-x-0 top-0 -z-10 h-20" />
				{leading ?? (
					<>
						{controls}
						{title}
					</>
				)}
				<div className="ml-auto flex shrink-0 items-center gap-1">
					{actions}
				</div>
			</header>
			{children}
		</>
	);
}

function MobileNavigation({ sidebar: Sidebar }: { sidebar: Sidebar }) {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	return (
		<Sheet open={open} onOpenChange={setOpen}>
			<SheetTrigger
				render={
					<Button
						variant="ghost"
						size="icon"
						className="md:hidden"
						aria-label="Open navigation"
					/>
				}
			>
				<SidebarSimpleIcon />
			</SheetTrigger>
			<SheetContent
				side="left"
				className="w-auto max-w-[calc(100vw-3rem)] flex-row gap-0 bg-(--workspace) data-[side=left]:border-0"
				showCloseButton={false}
			>
				<SheetTitle className="sr-only">Workspace navigation</SheetTitle>
				<div className="w-64 pt-[max(0px,var(--titlebar-height)-0.5rem)]">
					<Sidebar close={close} />
				</div>
			</SheetContent>
		</Sheet>
	);
}
