import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { inboxOptions } from "@townsqr/client/direct-messages";
import type { Contact } from "@townsqr/contract/direct-messages";
import { useState } from "react";
import { PoweredBy } from "#/components/agent-logo.tsx";
import { Avatar } from "#/components/avatar.tsx";
import { MagnifyingGlassIcon } from "#/components/icons.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useDirectUnread } from "#/features/activity/use-activity.ts";
import { api } from "#/lib/api.ts";
import { cn } from "#/lib/utils.ts";
import { useToday } from "#/store/clock.ts";
import { usePresence } from "#/store/presence.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function label(person: Contact) {
	return person.memberId === null ? "Yourself" : person.name;
}

export function useDirectory() {
	const workspace = useWorkspace();
	const to = useParams({
		strict: false,
		select: (params) => params.memberId,
	});
	const directory = useQuery(inboxOptions(api, workspace));
	const people = directory.data ?? [];
	// A search or a newly arrived message should never switch the composer.
	const current = people.find(
		(person) => (person.memberId ?? "self") === (to ?? "self"),
	);
	return { directory, people, current, to };
}
function ContactAvatar({ person }: { person: Contact }) {
	const { availability } = usePresence(person.memberId, person.status);
	return (
		<Avatar
			name={person.name}
			image={person.image}
			agent={person.agent?.kind}
			presence={person.memberId === null ? undefined : availability}
			className="[--presence-ring:var(--feed)]"
		/>
	);
}

function Introduction({ person }: { person: Contact }) {
	if (person.agent)
		return <PoweredBy kind={person.agent.kind} className="flex text-xs" />;
	return (
		person.memberId === null && (
			<p className="text-xs text-muted-foreground">Private notes</p>
		)
	);
}

function StatusEmoji({ person }: { person: Contact }) {
	const { status } = usePresence(person.memberId, person.status);
	if (!status) return null;
	return (
		<span title={status.text} className="shrink-0 self-center text-xs">
			{status.emoji ?? "💬"}
		</span>
	);
}

export function ContactList({
	people,
	current,
	close,
}: {
	people: Contact[];
	current?: Contact;
	close?: () => void;
}) {
	const workspace = useWorkspace();
	const today = useToday();
	const unread = useDirectUnread(workspace);
	const unreadFrom = (person: Contact) =>
		person.memberId ? (unread.get(person.memberId) ?? 0) : 0;
	const [search, setSearch] = useState("");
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
			return (b.latest?.id ?? "").localeCompare(a.latest?.id ?? "");
		});
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<div className="relative">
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
			<div className="grid min-h-0 grid-cols-1 content-start gap-0.5 overflow-y-auto overscroll-contain">
				{matches.map((person) => (
					<Link
						to="/$workspace/dm/{-$memberId}"
						params={{
							workspace: workspace.slug,
							memberId: person.memberId ?? "self",
						}}
						key={person.memberId ?? "self"}
						aria-current={person === current ? "page" : undefined}
						aria-label={
							unreadFrom(person)
								? `${label(person)}, ${unreadFrom(person)} unread`
								: label(person)
						}
						onClick={close}
						className="flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-md outline-none hover:bg-(--workspace-hover) focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:text-sm md:aria-[current=page]:bg-(--workspace-selected)"
					>
						<ContactAvatar person={person} />
						<div className="min-w-0 flex-1">
							<div className="flex items-baseline gap-1">
								<span
									className={cn(
										"flex-1 truncate",
										unreadFrom(person) ? "font-semibold" : "font-medium",
									)}
								>
									{label(person)}
								</span>
								<StatusEmoji person={person} />
								{person.latest && (
									<time
										className="shrink-0 text-[11px] text-muted-foreground"
										dateTime={person.latest.createdAt.toISOString()}
									>
										{person.latest.createdAt.toDateString() === today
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
								<div className="flex items-center gap-2">
									<p
										className={cn(
											"min-w-0 flex-1 truncate text-xs",
											unreadFrom(person)
												? "font-medium text-foreground"
												: "text-muted-foreground",
										)}
									>
										{person.latest.mine && person.memberId !== null && "You: "}
										{person.latest.preview}
									</p>
									{unreadFrom(person) > 0 && (
										<span
											aria-hidden="true"
											className="grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white tabular-nums"
										>
											{unreadFrom(person) > 99 ? "99+" : unreadFrom(person)}
										</span>
									)}
								</div>
							) : (
								<Introduction person={person} />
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
}
