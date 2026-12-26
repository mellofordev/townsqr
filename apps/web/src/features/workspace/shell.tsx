import type { Workspace } from "@townsqr/contract/workspace";
import {
	type ComponentType,
	createContext,
	type ReactNode,
	useContext,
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
import { TownDock } from "#/features/town/town-dock.tsx";

export type Section = "home" | "dms" | "activity" | "files" | "settings";

type Sidebar = ComponentType<{ close?: () => void }>;

const NavigationControls = createContext<ReactNode>(null);

export function WorkspaceShell({
	workspace,
	sidebar: Sidebar,
	children,
}: {
	workspace: Workspace;
	sidebar: Sidebar;
	children: ReactNode;
}) {
	const [composing, setComposing] = useState(false);
	return (
		<ComposeContext value={{ composing, setComposing }}>
			<div className="workspace-shell flex h-dvh overflow-hidden bg-(--workspace) text-foreground">
				<aside className="hidden w-60 shrink-0 md:block lg:w-64">
					<Sidebar />
				</aside>
				<div className="flex min-w-0 flex-1 flex-col">
					<main className="relative my-0 flex min-w-0 flex-1 flex-col overflow-hidden bg-(--feed) ui-panel md:my-2 md:mr-2 md:rounded-xl">
						<NavigationControls value={<MobileNavigation sidebar={Sidebar} />}>
							{children}
						</NavigationControls>
						<TownDock workspace={workspace} />
					</main>
				</div>
			</div>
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
			<header className="ui-header absolute inset-x-0 top-0 z-20 flex h-12 items-center gap-1 px-2 sm:px-3">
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
				<div className="w-64">
					<Sidebar close={close} />
				</div>
			</SheetContent>
		</Sheet>
	);
}
