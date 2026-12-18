import { ArrowLeftIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { Avatar } from "#/components/avatar.tsx";
import { DirectConversation } from "#/components/direct-conversation.tsx";
import { WorkspaceShell } from "#/components/shell.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useRoom } from "#/hooks/use-room.ts";
import { type Contact, getDirectInbox } from "#/lib/direct-messages.ts";
import { workspaceKeys } from "#/lib/query-keys.ts";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";
import { cn } from "#/lib/utils.ts";
import type { Workspace } from "#/lib/workspace.ts";

export const Route = createFileRoute("/chat/dm/")({
	validateSearch: z.object({
		to: z.string().min(1).max(128).optional().catch(undefined),
	}),
	loader: requireWorkspaceRoute,
	component: DirectMessages,
	head: () => ({ meta: [{ title: "Direct messages | TownSqr" }] }),
});

function DirectMessages() {
	const { workspace } = Route.useLoaderData();
	return (
		<Inbox
			key={JSON.stringify([workspace.user.id, workspace.id])}
			workspace={workspace}
		/>
	);
}

function label(person: Contact) {
	return person.memberId === null ? "Yourself" : person.name;
}

function Inbox({ workspace }: { workspace: Workspace }) {
	useRoom(workspace, null);
	const { to } = Route.useSearch();
	const directory = useQuery({
		queryKey: [...workspaceKeys(workspace.user.id, workspace.id).dms, "inbox"],
		queryFn: () => getDirectInbox({ data: { organizationId: workspace.id } }),
		gcTime: 0,
	});
	const [search, setSearch] = useState("");
	const people = directory.data ?? [];
	const term = search.trim().toLowerCase();
	const matches = people
		.filter((person) =>
			[person.name, label(person)].some((name) =>
				name.toLowerCase().includes(term),
			),
		)
		.sort((a, b) => {
			if (a.memberId === null) return -1;
			if (b.memberId === null) return 1;
			return (b.latest?.id ?? 0) - (a.latest?.id ?? 0);
		});
	// A search or a newly arrived message should never switch the composer.
	const current = people.find(
		(person) => (person.memberId ?? "self") === (to ?? "self"),
	);
	const list = (close?: () => void) => (
		<div className="flex min-h-0 flex-1 flex-col gap-2">
			<div className="relative mx-1">
				<MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
				<Input
					type="search"
					aria-label="Search people"
					placeholder="Search people"
					className="h-8 pl-8 text-sm"
					value={search}
					onChange={(event) => setSearch(event.target.value)}
				/>
			</div>
			<div className="min-h-0 overflow-y-auto overscroll-contain">
				{matches.map((person) => (
					<Link
						to="/chat/dm"
						search={{ to: person.memberId ?? "self" }}
						key={person.memberId ?? "self"}
						aria-current={person === current ? "page" : undefined}
						aria-label={label(person)}
						onClick={close}
						className="flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-md outline-none hover:bg-(--workspace-hover) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:text-sm md:aria-[current=page]:bg-(--workspace-selected)"
					>
						<Avatar name={person.name} image={person.image} />
						<div className="min-w-0 flex-1">
							<div className="flex items-baseline gap-1">
								<span className="flex-1 truncate font-medium">
									{label(person)}
								</span>
								{person.latest && (
									<time
										className="shrink-0 text-[11px] text-muted-foreground"
										dateTime={person.latest.createdAt.toISOString()}
									>
										{person.latest.createdAt.toDateString() ===
										new Date().toDateString()
											? person.latest.createdAt.toLocaleTimeString(undefined, {
													hour: "numeric",
													minute: "2-digit",
												})
											: person.latest.createdAt.toLocaleDateString(undefined, {
													month: "short",
													day: "numeric",
												})}
									</time>
								)}
							</div>
							{person.latest ? (
								<p className="truncate text-xs text-muted-foreground">
									{person.latest.mine && person.memberId !== null && "You: "}
									{person.latest.preview}
								</p>
							) : (
								person.memberId === null && (
									<p className="text-xs text-muted-foreground">Private notes</p>
								)
							)}
						</div>
					</Link>
				))}
				{!matches.length && people.length > 0 && (
					<p className="px-2 py-3 text-sm text-muted-foreground">
						No matching people.
					</p>
				)}
			</div>
		</div>
	);
	return (
		<WorkspaceShell
			workspace={workspace}
			section="dms"
			sidebar={(close) => (
				<nav
					aria-label="Direct messages"
					className="flex h-full min-h-0 flex-col px-2 pb-2"
				>
					<h2 className="mb-2 flex h-14 shrink-0 items-center pl-2 text-[15px] font-semibold tracking-[-0.01em]">
						Direct messages
					</h2>
					{people.length > 0 && list(close)}
				</nav>
			)}
			title={
				<>
					{to && (
						<Link
							to="/chat/dm"
							aria-label="All people"
							className={buttonVariants({
								variant: "ghost",
								size: "icon-sm",
								className: "md:hidden",
							})}
						>
							<ArrowLeftIcon />
						</Link>
					)}
					{(!to || !current) && (
						<h1
							className={cn(
								"truncate px-1 text-md font-medium",
								current && "md:hidden",
							)}
						>
							Direct messages
						</h1>
					)}
					{current && (
						<h1
							className={cn(
								"flex min-w-0 items-center gap-2 px-1 text-md font-medium",
								!to && "hidden md:flex",
							)}
						>
							<Avatar name={current.name} image={current.image} small />
							<span className="truncate">{label(current)}</span>
						</h1>
					)}
				</>
			}
		>
			{directory.isPending ? (
				<p className="m-auto text-sm text-muted-foreground">Loading people…</p>
			) : directory.isError ? (
				<Button
					className="m-auto"
					variant="outline"
					onClick={() => void directory.refetch()}
				>
					Couldn’t load people. Try again
				</Button>
			) : !current ? (
				<div className="m-auto grid justify-items-center gap-3 text-sm text-muted-foreground">
					This person is no longer in your workspace.
					<Link
						to="/chat/dm"
						className={buttonVariants({ variant: "outline" })}
					>
						All people
					</Link>
				</div>
			) : (
				<>
					{!to && (
						<div className="mt-12 flex min-h-0 flex-1 flex-col px-3 py-2 md:hidden">
							{list()}
						</div>
					)}
					<section
						className={cn(
							"mt-12 flex min-h-0 flex-1 flex-col",
							!to && "hidden md:flex",
						)}
					>
						<DirectConversation workspace={workspace} person={current} />
					</section>
				</>
			)}
		</WorkspaceShell>
	);
}
