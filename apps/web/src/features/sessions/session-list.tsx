import { Link } from "@tanstack/react-router";
import type { Session } from "@townsqr/contract/sessions";
import type { ReactNode } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { CircleNotchIcon } from "#/components/icons.tsx";
import { PostTime } from "#/features/feed/post-time.tsx";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";
import type { Worker } from "./use-sessions.ts";

const states = { idle: "", waiting: ", waiting", working: ", working" };

export const untitled = "Untitled";

// The session being written, before its first message names it.
export type Draft = { agent: Worker; project: string | null };

function Row({
	to,
	label,
	current,
	agent,
	title,
	unread = false,
	time,
	detail,
	mark,
}: {
	to: string;
	label: string;
	current: boolean;
	agent?: Worker;
	title: string;
	unread?: boolean;
	time?: ReactNode;
	detail: string;
	mark?: ReactNode;
}) {
	const workspace = useWorkspace();
	return (
		<li>
			<Link
				to="/$workspace/agents/{-$sessionId}"
				params={{ workspace: workspace.slug, sessionId: to }}
				aria-current={current ? "page" : undefined}
				aria-label={label}
				className="flex min-h-12 items-center gap-2.5 rounded-lg px-2 py-2 text-md outline-none hover:bg-(--workspace-hover) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:text-sm md:aria-[current=page]:bg-(--workspace-selected)"
			>
				<Avatar
					name={agent?.name ?? "Agent"}
					image={agent?.image}
					agent={agent?.agent.kind}
				/>
				<span className="min-w-0 flex-1">
					<span className="flex items-baseline gap-2">
						<span
							className={cn(
								"min-w-0 flex-1 truncate",
								unread ? "font-semibold" : "font-medium",
							)}
						>
							{title}
						</span>
						{time && (
							<span className="shrink-0 text-[11px] text-muted-foreground">
								{time}
							</span>
						)}
					</span>
					<span className="flex items-center gap-2 text-xs text-muted-foreground">
						<span className="min-w-0 flex-1 truncate">{detail}</span>
						{mark}
					</span>
				</span>
			</Link>
		</li>
	);
}

function Mark({ session }: { session: Session }) {
	if (session.state !== "idle")
		return (
			<CircleNotchIcon
				className={cn(
					"size-3 shrink-0",
					session.state === "working" && "motion-safe:animate-spin",
				)}
			/>
		);
	return session.unread ? (
		<span className="size-2 shrink-0 rounded-full bg-destructive" />
	) : null;
}

export function SessionList({
	sessions,
	agents,
	current,
	draft,
}: {
	sessions: readonly Session[];
	agents: readonly Worker[];
	current?: string;
	draft?: Draft;
}) {
	return (
		<ul className="grid min-h-0 grid-cols-1 content-start gap-0.5 overflow-y-auto overscroll-contain">
			{draft && (
				<Row
					to="new"
					label={untitled}
					current
					agent={draft.agent}
					title={untitled}
					detail={draft.project ?? draft.agent.name}
				/>
			)}
			{sessions.map((session) => {
				const agent = agents.find((item) => item.memberId === session.agentId);
				return (
					<Row
						key={session.id}
						to={session.id}
						label={`${session.title}${states[session.state]}${session.unread ? ", unread" : ""}`}
						current={session.id === current}
						agent={agent}
						title={session.title}
						unread={session.unread}
						time={<PostTime date={new Date(session.activeAt)} />}
						detail={session.project ?? agent?.name ?? "No project"}
						mark={<Mark session={session} />}
					/>
				);
			})}
		</ul>
	);
}
