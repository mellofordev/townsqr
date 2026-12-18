import {
	ChatCircleDotsIcon,
	FolderSimpleIcon,
	HouseIcon,
	SidebarSimpleIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";
import { ProfileMenu } from "#/components/profile-menu.tsx";
import { TownDock } from "#/components/town-dock.tsx";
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
import { cn } from "#/lib/utils.ts";
import type { Workspace } from "#/types/workspace.ts";

const sections = [
	{ id: "home", label: "Home", to: "/", icon: HouseIcon },
	{ id: "dms", label: "DMs", to: "/chat/dm", icon: ChatCircleDotsIcon },
	{ id: "files", label: "Files", to: "/files", icon: FolderSimpleIcon },
] as const;

export type Section = (typeof sections)[number]["id"] | "settings";

type ShellProps = {
	workspace: Workspace;
	section: Section;
	sidebar?: (close?: () => void) => ReactNode;
	title?: ReactNode;
	leading?: ReactNode;
	actions?: ReactNode;
	children: ReactNode;
};

export function WorkspaceShell({
	workspace,
	section,
	sidebar,
	title,
	leading,
	actions,
	children,
}: ShellProps) {
	const panel = useRef<HTMLElement>(null);
	const [collapsed, setCollapsed] = useState(false);
	const [open, setOpen] = useState(false);
	useHeaderBlur(panel);
	const close = () => setOpen(false);
	return (
		<div className="workspace-shell flex h-dvh overflow-hidden bg-(--workspace) text-foreground">
			<div className="hidden md:flex">
				<Rail workspace={workspace} section={section} />
			</div>
			{sidebar && (
				<aside
					className={cn(
						"hidden w-56 shrink-0 lg:w-60",
						!collapsed && "md:block",
					)}
				>
					{sidebar()}
				</aside>
			)}
			<div className="flex min-w-0 flex-1 flex-col">
				<main
					ref={panel}
					className="relative my-0 flex min-w-0 flex-1 flex-col overflow-hidden bg-(--feed) md:my-2 md:mr-2 md:rounded-xl md:shadow-[0_0_0_1px_var(--panel-ring)]"
				>
					<header className="ui-header absolute inset-x-0 top-0 z-20 flex h-12 items-center gap-1 px-2 sm:px-3">
						<ProgressiveBlur className="absolute inset-x-0 top-0 -z-10 h-20" />
						{leading ?? (
							<>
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
										<SheetTitle className="sr-only">
											Workspace navigation
										</SheetTitle>
										<Rail
											workspace={workspace}
											section={section}
											close={close}
										/>
										{sidebar && <div className="w-60">{sidebar(close)}</div>}
									</SheetContent>
								</Sheet>
								{sidebar && (
									<Tooltip>
										<TooltipTrigger
											render={
												<Button
													variant="ghost"
													size="icon-sm"
													className="hidden text-muted-foreground aria-expanded:bg-transparent aria-expanded:text-muted-foreground md:inline-flex"
													aria-label={
														collapsed ? "Show sidebar" : "Hide sidebar"
													}
													aria-expanded={!collapsed}
													onClick={() => setCollapsed(!collapsed)}
												/>
											}
										>
											<SidebarSimpleIcon />
										</TooltipTrigger>
										<TooltipContent side="bottom">
											{collapsed ? "Show sidebar" : "Hide sidebar"}
										</TooltipContent>
									</Tooltip>
								)}
								{title}
							</>
						)}
						<div className="ml-auto flex shrink-0 items-center gap-1">
							{actions}
						</div>
					</header>
					{children}
				</main>
				<TownDock workspace={workspace} />
			</div>
		</div>
	);
}

function useHeaderBlur(panel: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const element = panel.current;
		if (!element) return;
		function onScroll(event: Event) {
			if (
				event.target instanceof Element &&
				event.target.classList.contains("ui-scroller")
			)
				element?.toggleAttribute("data-scrolled", event.target.scrollTop > 0);
		}
		element.addEventListener("scroll", onScroll, {
			capture: true,
			passive: true,
		});
		return () =>
			element.removeEventListener("scroll", onScroll, { capture: true });
	}, [panel]);
	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const element = panel.current;
			const scroller = element?.querySelector(".ui-scroller:not([hidden])");
			element?.toggleAttribute(
				"data-scrolled",
				!!scroller && scroller.scrollTop > 0,
			);
		});
		return () => cancelAnimationFrame(frame);
	});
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
	item: { label, to, icon: Icon },
	active,
	onClick,
}: {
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

export function ComingSoon({
	icon,
	title,
	children,
}: {
	icon: ReactNode;
	title: string;
	children: ReactNode;
}) {
	return (
		<section className="ui-scroller grid min-h-0 flex-1 place-content-center justify-items-center gap-1.5 overflow-y-auto px-6 pb-12 text-center">
			<span className="mb-3 grid size-12 place-items-center rounded-xl bg-foreground/[0.05] text-muted-foreground [&_svg]:size-5">
				{icon}
			</span>
			<h2 className="text-body font-semibold tracking-[-0.01em]">{title}</h2>
			<p className="max-w-xs text-sm text-muted-foreground">{children}</p>
		</section>
	);
}
