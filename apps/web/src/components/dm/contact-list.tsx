import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { inboxOptions } from "@townsqr/client/direct-messages";
import type { Contact } from "@townsqr/contract/direct-messages";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { Input } from "#/components/ui/input.tsx";
import { api } from "#/lib/api.ts";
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
export function DirectNavigation({ close }: { close?: () => void }) {
	const { people, current } = useDirectory();
	return (
		<nav
			aria-label="Direct messages"
			className="workspace-nav flex h-full min-h-0 flex-col px-2 pb-2"
		>
			<h2 className="mb-2 flex h-14 shrink-0 items-center pl-2 text-[15px] font-semibold tracking-[-0.01em]">
				Direct messages
			</h2>
			{people.length > 0 && (
				<ContactList people={people} current={current} close={close} />
			)}
		</nav>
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
						to="/$workspace/dm/{-$memberId}"
						params={{
							workspace: workspace.slug,
							memberId: person.memberId ?? "self",
						}}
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
}
