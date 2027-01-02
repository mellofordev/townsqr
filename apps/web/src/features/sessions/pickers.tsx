import type { Project, SessionSetup } from "@townsqr/contract/desktop";
import { type ReactNode, useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import {
	CaretDownIcon,
	CoffeeIcon,
	FolderSimpleIcon,
	InfoIcon,
	LightningIcon,
	PlusIcon,
	ShieldCheckIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover.tsx";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils.ts";
import {
	useCaffeine,
	useProjectStatus,
	useProjects,
	type Worker,
} from "./use-sessions.ts";

function Trigger({ label, children }: { label: string; children: ReactNode }) {
	return (
		<DropdownMenuTrigger
			render={
				<Button
					type="button"
					variant="ghost"
					size="sm"
					aria-label={label}
					className="min-w-0 max-w-56 shrink gap-1.5 px-2 text-muted-foreground"
				/>
			}
		>
			{children}
			<CaretDownIcon className="size-3! opacity-60" />
		</DropdownMenuTrigger>
	);
}

const option =
	"data-checked:bg-foreground/[0.06] data-checked:font-medium data-highlighted:data-checked:bg-accent";

export function AgentPicker({
	agents,
	value,
	onChange,
}: {
	agents: readonly Worker[];
	value: Worker;
	onChange: (agentId: string) => void;
}) {
	return (
		<DropdownMenu>
			<Trigger label={`Agent: ${value.name}`}>
				<Avatar
					name={value.name}
					image={value.image}
					agent={value.agent.kind}
					className="size-5 text-[10px]"
				/>
				<span className="truncate">{value.name}</span>
			</Trigger>
			<DropdownMenuContent side="top" className="w-60">
				<DropdownMenuRadioGroup value={value.memberId} onValueChange={onChange}>
					{agents.map((agent) => (
						<DropdownMenuRadioItem
							key={agent.memberId}
							value={agent.memberId}
							closeOnClick
							className={option}
						>
							<Avatar
								name={agent.name}
								image={agent.image}
								agent={agent.agent.kind}
								className="size-5 text-[10px]"
							/>
							<span className="truncate">{agent.name}</span>
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function statusText(status: ReturnType<typeof useProjectStatus>) {
	if (!status) return "";
	const { branch, changes } = status;
	return [
		branch,
		changes > 0 && `${changes} ${changes === 1 ? "change" : "changes"}`,
	]
		.filter(Boolean)
		.join(" · ");
}

// Folders live on this computer. Elsewhere, only the project's name is known.
export function ProjectPicker({
	value,
	known,
	working = false,
	onChange,
}: {
	value: string | null;
	known: string | null;
	working?: boolean;
	onChange: (project: Project | null) => void;
}) {
	const { projects, add } = useProjects();
	const status = statusText(useProjectStatus(value, working));
	if (!window.townsqrDesktop)
		return known ? (
			<span className="flex min-w-0 items-center gap-1.5 px-2 text-sm">
				<FolderSimpleIcon className="size-4 shrink-0" />
				<span className="truncate">{known}</span>
			</span>
		) : null;
	const current = projects.find((project) => project.path === value);
	const names = new Map<string, number>();
	for (const { name } of projects) names.set(name, (names.get(name) ?? 0) + 1);
	return (
		<DropdownMenu>
			<Trigger label={`Project: ${current?.name ?? "none"}`}>
				<FolderSimpleIcon />
				<span className="truncate">{current?.name ?? "No project"}</span>
				{status && (
					<span className="truncate font-normal opacity-70 max-sm:hidden">
						{status}
					</span>
				)}
			</Trigger>
			<DropdownMenuContent side="top" className="w-72">
				<DropdownMenuRadioGroup
					value={value ?? ""}
					onValueChange={(path: string) =>
						onChange(projects.find((project) => project.path === path) ?? null)
					}
				>
					{projects.map(({ path, name }) => (
						<DropdownMenuRadioItem
							key={path}
							value={path}
							closeOnClick
							title={path}
							className={option}
						>
							<FolderSimpleIcon className="text-muted-foreground" />
							<span className="truncate">{name}</span>
							{(names.get(name) ?? 0) > 1 && (
								<span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground [direction:rtl]">
									{path}
								</span>
							)}
						</DropdownMenuRadioItem>
					))}
					<DropdownMenuRadioItem value="" closeOnClick className={option}>
						<span className="w-4" />
						No project
					</DropdownMenuRadioItem>
				</DropdownMenuRadioGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem
					onClick={() =>
						void add().then(
							(project) => project && onChange(project),
							() => {},
						)
					}
				>
					<PlusIcon className="text-muted-foreground" />
					Add a project…
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

const levels = {
	auto: {
		name: "Auto",
		detail: "Works freely. Risky actions are checked first.",
		icon: ShieldCheckIcon,
	},
	full: {
		name: "Full access",
		detail: "Runs everything without checks, on your whole computer.",
		icon: LightningIcon,
	},
} as const;

export function AccessPicker({
	value,
	onChange,
}: {
	value: SessionSetup["access"];
	onChange: (access: SessionSetup["access"]) => void;
}) {
	if (!window.townsqrDesktop) return null;
	const { name, icon: Icon } = levels[value];
	return (
		<DropdownMenu>
			<Trigger label={`Access: ${name}`}>
				<Icon />
				<span className="truncate">{name}</span>
			</Trigger>
			<DropdownMenuContent side="top" className="w-72">
				<DropdownMenuRadioGroup value={value} onValueChange={onChange}>
					{(["auto", "full"] as const).map((level) => {
						const { name, detail, icon: LevelIcon } = levels[level];
						return (
							<DropdownMenuRadioItem
								key={level}
								value={level}
								closeOnClick
								className={cn(option, "items-start font-normal!")}
							>
								<LevelIcon className="mt-0.5 text-muted-foreground" />
								<span>
									<span className="block font-medium">{name}</span>
									<span className="block text-xs text-muted-foreground">
										{detail}
									</span>
								</span>
							</DropdownMenuRadioItem>
						);
					})}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

// Opens on hover, and on a tap where there is no pointer.
export function SessionInfo({ onTour }: { onTour: () => void }) {
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				openOnHover
				delay={200}
				render={
					<Button
						variant="ghost"
						size="icon"
						aria-label="About sessions"
						className="text-muted-foreground"
					/>
				}
			>
				<InfoIcon className="size-5" />
			</PopoverTrigger>
			<PopoverContent
				align="end"
				initialFocus={false}
				className="w-64 px-3 py-2.5 text-sm text-pretty"
			>
				Only you can see a session. Your agents can read every channel you can.
				<button
					type="button"
					onClick={() => {
						setOpen(false);
						onTour();
					}}
					className="mt-1.5 block rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
				>
					See what agents can do
				</button>
			</PopoverContent>
		</Popover>
	);
}

export function CaffeineToggle() {
	const { available, on, toggle } = useCaffeine();
	if (!available) return null;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant="ghost"
						size="default"
						aria-pressed={on}
						aria-label="Caffeine mode"
						onClick={toggle}
						className={cn(
							"gap-1.5 px-2",
							on
								? "bg-foreground/[0.07] text-foreground"
								: "text-muted-foreground",
						)}
					/>
				}
			>
				<CoffeeIcon className="size-[22px]" />
				{on && <span className="max-sm:hidden">Awake</span>}
			</TooltipTrigger>
			<TooltipContent side="bottom" align="end">
				{on
					? "Your computer stays awake. Closing the lid still puts it to sleep."
					: "Keep this computer awake for your agents"}
			</TooltipContent>
		</Tooltip>
	);
}
