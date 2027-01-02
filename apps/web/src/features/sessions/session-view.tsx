import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { refreshSession, sessionOptions } from "@townsqr/client/sessions";
import { hasErrorCode } from "@townsqr/contract/errors";
import {
	type SessionDetail,
	type SessionMessage,
	sessionPage,
} from "@townsqr/contract/sessions";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "#/components/avatar.tsx";
import { PersonLink } from "#/components/person-card.tsx";
import { PostText } from "#/components/post-text.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { PostTime } from "#/features/feed/post-time.tsx";
import { api } from "#/lib/api.ts";
import { AccessPicker, ProjectPicker } from "./pickers.tsx";
import { type Message, SessionComposer } from "./session-composer.tsx";
import { useSessionSetup, useWorkers } from "./use-sessions.ts";
import { FinishedWork, RunningWork } from "./work.tsx";

function MessageRow({
	workspace,
	message,
}: {
	workspace: Workspace;
	message: SessionMessage;
}) {
	const { author, work } = message;
	return (
		<article className="flex gap-3">
			<PersonLink
				memberId={author.memberId}
				decorative
				className="h-8 rounded-full"
			>
				<Avatar
					name={author.name}
					image={author.image}
					agent={author.agent}
					className="size-8 text-[11px]"
				/>
			</PersonLink>
			<div className="min-w-0 flex-1">
				<header className="flex min-h-8 min-w-0 items-center gap-1.5 text-md">
					<h3 className="min-w-0 truncate font-semibold tracking-[-0.01em]">
						<PersonLink memberId={author.memberId}>{author.name}</PersonLink>
					</h3>
					<span className="shrink-0 text-sm text-muted-foreground tabular-nums">
						<PostTime date={new Date(message.createdAt)} />
					</span>
				</header>
				{work && <FinishedWork workspace={workspace} work={work} />}
				<PostText
					body={message.body}
					mentions={message.mentions}
					className="whitespace-pre-wrap text-[15px] leading-[1.6] [overflow-wrap:anywhere]"
				/>
			</div>
		</article>
	);
}

export function SessionView({
	workspace,
	sessionId,
}: {
	workspace: Workspace;
	sessionId: string;
}) {
	const [limit, setLimit] = useState(sessionPage);
	const session = useQuery(sessionOptions(api, workspace, sessionId, limit));
	if (session.isPending)
		return (
			<p className="m-auto text-sm text-muted-foreground">Loading session…</p>
		);
	if (!session.data)
		return hasErrorCode(session.error, "SESSION_NOT_FOUND") ? (
			<p className="m-auto text-sm text-muted-foreground">
				This session no longer exists.
			</p>
		) : (
			<Button
				className="m-auto"
				variant="outline"
				onClick={() => void session.refetch()}
			>
				Couldn’t load this session. Try again
			</Button>
		);
	return (
		<Board
			workspace={workspace}
			session={session.data}
			loadingEarlier={session.isPlaceholderData}
			showEarlier={() => setLimit(limit + sessionPage)}
		/>
	);
}

// Keeps the newest line in view until the reader scrolls up.
function useFollow(newest: string | undefined, mine: boolean) {
	const viewport = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const following = useRef(true);
	useLayoutEffect(() => {
		const view = viewport.current;
		const inner = content.current;
		if (!view || !inner) return;
		const observer = new ResizeObserver(() => {
			if (following.current) view.scrollTop = view.scrollHeight;
		});
		observer.observe(view);
		observer.observe(inner);
		return () => observer.disconnect();
	}, []);
	useLayoutEffect(() => {
		const view = viewport.current;
		if (!view || !newest || !mine) return;
		following.current = true;
		view.scrollTop = view.scrollHeight;
	}, [newest, mine]);
	return { viewport, content, following };
}

function Board({
	workspace,
	session,
	loadingEarlier,
	showEarlier,
}: {
	workspace: Workspace;
	session: SessionDetail;
	loadingEarlier: boolean;
	showEarlier: () => void;
}) {
	const client = useQueryClient();
	const { agents } = useWorkers(workspace);
	const { setup, change } = useSessionSetup(session.id);
	const target = { organizationId: workspace.id, sessionId: session.id };
	const refresh = () =>
		refreshSession(
			client,
			{ userId: workspace.user.id, workspaceId: workspace.id },
			session.id,
		);
	const last = session.messages.at(-1);
	const { viewport, content, following } = useFollow(
		last?.id,
		last?.mine ?? false,
	);
	const agent = agents.find((item) => item.memberId === session.agentId);

	const { mutate: markRead } = useMutation({
		mutationFn: (organizationId: Workspace["id"]) =>
			api.sessions.markRead({ organizationId, sessionId: session.id }),
	});
	const { unread } = session;
	useEffect(() => {
		if (!unread) return;
		const read = () => {
			if (!document.hidden) markRead(workspace.id);
		};
		read();
		document.addEventListener("visibilitychange", read);
		return () => document.removeEventListener("visibilitychange", read);
	}, [unread, markRead, workspace.id]);

	const stop = useMutation({
		mutationFn: () => api.sessions.stop(target),
		onSuccess: refresh,
		onError: () => toast.error("Could not stop. Try again."),
	});
	const setProject = useMutation({
		mutationFn: (project: string | null) =>
			api.sessions.setProject({ ...target, project }),
		onSuccess: refresh,
	});
	async function send(message: Message) {
		try {
			await api.sessions.send({ ...target, ...message });
		} catch {
			toast.error("Could not send. Your draft is still here.");
			return false;
		}
		refresh();
		return true;
	}

	const working = session.runs.length > 0;
	return (
		<>
			<ScrollArea
				viewport={
					<div
						ref={viewport}
						role="log"
						aria-label={session.title}
						className="[overflow-anchor:auto]"
						onScroll={(event) => {
							const view = event.currentTarget;
							following.current =
								view.scrollHeight - view.scrollTop - view.clientHeight < 64;
						}}
					/>
				}
			>
				<div
					ref={content}
					className="mx-auto flex min-h-full max-w-3xl flex-col gap-6 px-4 pt-6 pb-8 sm:px-6"
				>
					{session.earlier && (
						<Button
							className="mx-auto text-muted-foreground"
							variant="ghost"
							size="sm"
							loading={loadingEarlier}
							onClick={() => {
								following.current = false;
								showEarlier();
							}}
						>
							Show earlier messages
						</Button>
					)}
					{session.messages.map((message) => (
						<MessageRow
							key={message.id}
							workspace={workspace}
							message={message}
						/>
					))}
					{session.runs.map((run, index) => (
						<RunningWork
							key={run.id}
							run={run}
							first={index === 0}
							agent={agents.find((item) => item.memberId === run.agentId)}
						/>
					))}
				</div>
			</ScrollArea>
			<div className="mx-auto w-full max-w-3xl shrink-0 px-3 pb-4 sm:px-6 sm:pb-6">
				<SessionComposer
					workspace={workspace}
					agents={agents}
					placeholder={
						agent
							? `Message ${agent.name}, or tag another agent with @`
							: "Tag an agent with @"
					}
					onSend={send}
					onStop={working ? () => stop.mutate() : undefined}
					tools={
						<>
							<ProjectPicker
								value={setup.project}
								known={session.project}
								working={working}
								onChange={(project) => {
									change({ ...setup, project: project?.path ?? null });
									setProject.mutate(project?.name ?? null);
								}}
							/>
							<AccessPicker
								value={setup.access}
								onChange={(access) => change({ ...setup, access })}
							/>
						</>
					}
				/>
			</div>
		</>
	);
}
