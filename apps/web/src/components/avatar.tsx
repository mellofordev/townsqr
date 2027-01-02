import type { AgentKind } from "@townsqr/contract/agents";
import { useState } from "react";
import { AgentLogo } from "#/components/agent-logo.tsx";
import { cn } from "#/lib/utils.ts";

export function WorkspaceAvatar({
	workspace,
	className,
}: {
	workspace: { name: string; logo?: string };
	className?: string;
}) {
	return (
		<Avatar
			name={Array.from(workspace.name)[0] ?? ""}
			image={workspace.logo}
			className={cn(
				"overflow-hidden rounded-full bg-foreground/10 text-foreground/80",
				className,
			)}
		/>
	);
}

function initialsOf(name: string) {
	return name
		.trim()
		.split(/\s+/)
		.slice(0, 2)
		.map((part) => Array.from(part)[0])
		.join("")
		.toUpperCase();
}

export function Avatar({
	name,
	image,
	agent,
	small = false,
	className,
	presence,
}: {
	name: string;
	image?: string;
	agent?: AgentKind;
	small?: boolean;
	className?: string;
	presence?: "online" | "away" | "offline";
}) {
	const [failed, setFailed] = useState<string>();
	const fallback = agent ? (
		<AgentLogo kind={agent} className="size-[56%]" />
	) : (
		initialsOf(name)
	);
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative grid shrink-0 place-items-center rounded-full bg-foreground/[0.07] font-semibold text-foreground/70 dark:bg-foreground/10",
				small ? "size-6 text-[10px]" : "size-8 text-[11px]",
				className,
			)}
		>
			{image && image !== failed ? (
				<img
					key={image}
					src={image}
					alt=""
					className="absolute inset-0 size-full rounded-[inherit] object-cover"
					onError={() => setFailed(image)}
				/>
			) : (
				fallback
			)}
			{presence && presence !== "offline" && (
				<span
					data-presence={presence}
					className={cn(
						"absolute -right-0.5 -bottom-0.5 size-[38%] min-h-2 min-w-2 rounded-full ring-2 ring-(--presence-ring,var(--workspace))",
						presence === "online"
							? "bg-emerald-500"
							: "border-[1.5px] border-foreground/45 bg-(--presence-ring,var(--workspace))",
					)}
				/>
			)}
		</span>
	);
}
