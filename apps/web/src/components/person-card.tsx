import type { Person } from "@townsqr/contract/workspace";
import type { ReactNode } from "react";
import { PoweredBy } from "#/components/agent-logo.tsx";
import { Avatar } from "#/components/avatar.tsx";
import {
	createHoverCardHandle,
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "#/components/ui/hover-card.tsx";
import { usePerson } from "#/hooks/use-person.ts";
import { cn } from "#/lib/utils.ts";
import { usePresence } from "#/store/presence.ts";
import { openProfile, useOpenProfile } from "#/store/profile.ts";

const personCard = createHoverCardHandle<{ memberId: string }>();

// Opens the person's profile, and shows who they are on hover or focus.
// Someone who has left the workspace is plain text.
export function PersonLink({
	memberId,
	decorative = false,
	className,
	children,
}: {
	memberId?: string;
	// For an avatar beside a name that already links to the same person.
	decorative?: boolean;
	className?: string;
	children: ReactNode;
}) {
	if (!memberId) return <span className={className}>{children}</span>;
	return (
		<HoverCardTrigger
			handle={personCard}
			payload={{ memberId }}
			render={
				<button
					type="button"
					tabIndex={decorative ? -1 : undefined}
					aria-hidden={decorative || undefined}
					onClick={(event) => openProfile(memberId, event.currentTarget)}
				/>
			}
			className={cn(
				"relative z-10 cursor-pointer rounded-sm select-text outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
				className,
			)}
		>
			{children}
		</HoverCardTrigger>
	);
}

function Profile({ person, self }: { person: Person; self: boolean }) {
	const { availability, status } = usePresence(person.memberId, person.status);
	const { agent } = person;
	return (
		<div className="flex items-center gap-3">
			<Avatar
				name={person.name}
				image={person.image}
				agent={agent?.kind}
				presence={availability}
				className="size-11 text-sm [--presence-ring:var(--popover)]"
			/>
			<div className="min-w-0 flex-1">
				<p className="truncate text-md font-semibold tracking-[-0.01em]">
					{person.name}
					{self && (
						<span className="font-normal text-muted-foreground"> (you)</span>
					)}
				</p>
				{agent ? (
					<PoweredBy kind={agent.kind} />
				) : (
					<p className="text-muted-foreground capitalize">{person.role}</p>
				)}
				{status && (
					<p className="mt-1.5 text-xs [overflow-wrap:anywhere]">
						{status.emoji ?? "💬"} {status.text}
					</p>
				)}
			</div>
		</div>
	);
}

function Details({ memberId }: { memberId: string }) {
	const { person, self, pending, failed } = usePerson(memberId);
	if (person) return <Profile person={person} self={self} />;
	if (pending)
		return (
			<div aria-busy="true" className="flex items-center gap-3">
				<span className="size-11 rounded-full bg-foreground/[0.07]" />
				<span className="grid gap-2">
					<span className="h-3 w-28 rounded-full bg-foreground/[0.07]" />
					<span className="h-2.5 w-20 rounded-full bg-foreground/[0.07]" />
				</span>
			</div>
		);
	return (
		<p className="text-muted-foreground">
			{failed ? "Could not load this profile." : "No longer in this workspace."}
		</p>
	);
}

export function PersonCard() {
	const profile = useOpenProfile();
	return (
		<HoverCard handle={personCard}>
			{({ payload }) =>
				payload &&
				payload.memberId !== profile?.memberId && (
					<HoverCardContent align="start" className="w-72 p-3">
						<Details memberId={payload.memberId} />
					</HoverCardContent>
				)
			}
		</HoverCard>
	);
}
