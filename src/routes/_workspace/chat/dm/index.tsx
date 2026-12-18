import { ArrowLeftIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { ContactList, label } from "#/components/dm/contact-list.tsx";
import { DirectConversation } from "#/components/dm/direct-conversation.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { WorkspaceShell } from "#/components/workspace/shell.tsx";
import { cn } from "#/lib/utils.ts";
import { inboxOptions } from "#/store/direct-messages.ts";
import { useWorkspace } from "#/store/workspace.ts";
import { inboxSearch } from "#/types/direct-messages.ts";

export const Route = createFileRoute("/_workspace/chat/dm/")({
	validateSearch: inboxSearch,
	component: DirectMessages,
	head: () => ({ meta: [{ title: "Direct messages | TownSqr" }] }),
});

function DirectMessages() {
	const workspace = useWorkspace();
	const { to } = Route.useSearch();
	const directory = useQuery(inboxOptions(workspace));
	const [search, setSearch] = useState("");
	const people = directory.data ?? [];
	// A search or a newly arrived message should never switch the composer.
	const current = people.find(
		(person) => (person.memberId ?? "self") === (to ?? "self"),
	);
	const list = (close?: () => void) => (
		<ContactList
			people={people}
			search={search}
			onSearch={setSearch}
			current={current}
			close={close}
		/>
	);
	function renderConversation() {
		if (directory.isPending)
			return (
				<p className="m-auto text-sm text-muted-foreground">Loading people…</p>
			);
		if (directory.isError)
			return (
				<Button
					className="m-auto"
					variant="outline"
					onClick={() => void directory.refetch()}
				>
					Couldn’t load people. Try again
				</Button>
			);
		if (!current)
			return (
				<div className="m-auto grid justify-items-center gap-3 text-sm text-muted-foreground">
					This person is no longer in your workspace.
					<Link
						to="/chat/dm"
						className={buttonVariants({ variant: "outline" })}
					>
						All people
					</Link>
				</div>
			);
		return (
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
		);
	}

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
			{renderConversation()}
		</WorkspaceShell>
	);
}
