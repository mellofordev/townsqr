import { MagnifyingGlassIcon } from "@phosphor-icons/react";

import { Link } from "@tanstack/react-router";

import { Avatar } from "#/components/avatar.tsx";

import { Input } from "#/components/ui/input.tsx";

import type { Contact } from "#/types/direct-messages.ts";

export function label(person: Contact) {
	return person.memberId === null ? "Yourself" : person.name;
}

export function ContactList({
	people,
	search,
	onSearch,
	current,
	close,
}: {
	people: Contact[];
	search: string;
	onSearch: (value: string) => void;
	current?: Contact;
	close?: () => void;
}) {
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
					onChange={(event) => onSearch(event.target.value)}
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
}
