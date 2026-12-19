import {
	ChatCircleDotsIcon,
	FolderSimpleIcon,
	HouseIcon,
	SidebarSimpleIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { Workspace } from "@townsqr/contract/workspace";
import {
	type ComponentType,
	createContext,
	type ReactNode,
	useContext,
	useState,
} from "react";
import { TownDock } from "#/components/town/town-dock.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ProgressiveBlur } from "#/components/ui/progressive-blur.tsx";
import {
	Sheet,
	SheetContent,
	SheetTitle,
	SheetTrigger,
} from "#/components/ui/sheet.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { ProfileMenu } from "#/components/workspace/profile-menu.tsx";
import { cn } from "#/lib/utils.ts";

const sections = [
	{ id: "home", label: "Home", to: "/$workspace", icon: HouseIcon },
	{
		id: "dms",
		label: "DMs",
		to: "/$workspace/dm/{-$memberId}",
		icon: ChatCircleDotsIcon,
	},
	{
		id: "files",
		label: "Files",
		to: "/$workspace/files",
		icon: FolderSimpleIcon,
	},
] as const;

export type Section = (typeof sections)[number]["id"] | "settings";

type NavigationProps = {
	workspace: Workspace;
	section: Section;
	sidebar: ComponentType<{ close?: () => void }>;
};

const NavigationControls = createContext<ReactNode>(null);

export function WorkspaceShell({
	workspace,
	section,
	sidebar: Sidebar,
	children,
}: NavigationProps & { children: ReactNode }) {
	return (
		<div className="workspace-shell flex h-dvh overflow-hidden bg-(--workspace) text-foreground">
			<div className="hidden md:flex">
				<Rail workspace={workspace} section={section} />
			</div>
			<aside className="hidden w-56 shrink-0 md:block lg:w-60">
				<Sidebar />
			</aside>
			<div className="flex min-w-0 flex-1 flex-col">
				<main className="relative my-0 flex min-w-0 flex-1 flex-col overflow-hidden bg-(--feed) md:my-2 md:mr-2 md:rounded-xl md:shadow-[0_0_0_1px_var(--panel-ring)]">
					<NavigationControls
						value={
							<MobileNavigation
								workspace={workspace}
								section={section}
								sidebar={Sidebar}
							/>
						}
					>
						{children}
					</NavigationControls>
				</main>
				<TownDock workspace={workspace} />
			</div>
		</div>
	);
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

function MobileNavigation({
	workspace,
	section,
	sidebar: Sidebar,
}: NavigationProps) {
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
				<Rail workspace={workspace} section={section} close={close} />
				<div className="w-60">
					<Sidebar close={close} />
				</div>
			</SheetContent>
		</Sheet>
	);
}

function Rail({
	workspace,
	section,
	close,
}: {
	workspace: Workspace;
	section: Section;
	close?: () => void;
}) {
	return (
		<TooltipProvider delay={600} timeout={500}>
			<nav
				aria-label="Sections"
				className="flex h-full w-[60px] shrink-0 flex-col items-center pt-2.5 pb-2"
			>
				<div className="flex flex-col items-center gap-1.5">
					{sections.map((item) => (
						<RailLink
							key={item.id}
							workspace={workspace.slug}
							item={item}
							active={section === item.id}
							onClick={close}
						/>
					))}
				</div>
				<div className="mt-auto flex h-10 items-center">
					<ProfileMenu workspace={workspace} close={close} />
				</div>
			</nav>
		</TooltipProvider>
	);
}

function RailLink({
	workspace,
	item: { label, to, icon: Icon },
	active,
	onClick,
}: {
	workspace: string;
	item: (typeof sections)[number];
	active: boolean;
	onClick?: () => void;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Link
						to={to}
						params={{ workspace }}
						onClick={onClick}
						aria-label={label}
						aria-current={active ? "page" : undefined}
						activeProps={{}}
						activeOptions={{ exact: true }}
						className={cn(
							"ui-press grid size-9 place-items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
							active
								? "text-foreground"
								: "text-foreground/60 hover:bg-(--workspace-hover) hover:text-foreground",
						)}
					/>
				}
			>
				<Icon size={22} weight={active ? "fill" : "regular"} />
			</TooltipTrigger>
			<TooltipContent side="right" sideOffset={8}>
				{label}
			</TooltipContent>
		</Tooltip>
	);
}
