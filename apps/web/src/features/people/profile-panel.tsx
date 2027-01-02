import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { workspacePeopleOptions } from "@townsqr/client/workspace";
import type { Person, Workspace } from "@townsqr/contract/workspace";
import { type ReactNode, useContext, useEffect, useRef } from "react";
import { PoweredBy } from "#/components/agent-logo.tsx";
import { Avatar } from "#/components/avatar.tsx";
import {
	ChatCircleIcon,
	GearSixIcon,
	NotePencilIcon,
	XIcon,
} from "#/components/icons.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { TownWith } from "#/features/town/town-with.tsx";
import { CallContext } from "#/features/town/use-call.ts";
import { usePerson } from "#/hooks/use-person.ts";
import { api } from "#/lib/api.ts";
import { directLink } from "#/lib/links.ts";
import { cn } from "#/lib/utils.ts";
import { type Availability, usePresence } from "#/store/presence.ts";
import { closeProfile, openProfile, useOpenProfile } from "#/store/profile.ts";

const availabilityLabels: Record<Availability, string> = {
	online: "Active",
	away: "Away",
	offline: "Offline",
};

const action = "min-w-0 flex-1";

function Actions({
	workspace,
	person,
	self,
}: {
	workspace: Workspace;
	person: Person;
	self: boolean;
}) {
	const mine = person.agent?.owner.memberId === workspace.user.memberId;
	return (
		<div className="flex gap-2">
			{(!person.agent || mine) && (
				<Link
					{...directLink(workspace.slug, self ? "self" : person.memberId)}
					onClick={closeProfile}
					className={buttonVariants({ className: action })}
				>
					{self ? <NotePencilIcon /> : <ChatCircleIcon />}
					{self ? "Your notes" : "Message"}
				</Link>
			)}
			{person.agent && !mine && (
				<p className="flex-1 text-center text-muted-foreground">
					Tag {person.name} in a channel to ask something.
				</p>
			)}
			{self && (
				<Link
					to="/$workspace/settings/account/{-$section}"
					params={{ workspace: workspace.slug }}
					onClick={closeProfile}
					className={buttonVariants({ variant: "outline", className: action })}
				>
					<GearSixIcon />
					Edit profile
				</Link>
			)}
			{mine && (
				<Link
					to="/$workspace/settings/agents"
					params={{ workspace: workspace.slug }}
					onClick={closeProfile}
					className={buttonVariants({ variant: "outline", className: action })}
				>
					<GearSixIcon />
					Edit agent
				</Link>
			)}
			{!self && !person.agent && (
				<TownWith workspace={workspace} person={person} className={action} />
			)}
		</div>
	);
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex min-h-8 items-center justify-between gap-4">
			<dt className="shrink-0 text-muted-foreground">{label}</dt>
			<dd className="min-w-0 truncate">{children}</dd>
		</div>
	);
}

function PersonButton({
	memberId,
	children,
	className,
}: {
	memberId: string;
	children: ReactNode;
	className?: string;
}) {
	return (
		<button
			type="button"
			onClick={() => openProfile(memberId)}
			className={cn(
				"outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
				className,
			)}
		>
			{children}
		</button>
	);
}

function OwnedAgents({
	workspace,
	memberId,
}: {
	workspace: Workspace;
	memberId: string;
}) {
	const people = useQuery(workspacePeopleOptions(api, workspace));
	const agents = (people.data ?? []).filter(
		(person) => person.agent?.owner.memberId === memberId,
	);
	if (!agents.length) return null;
	return (
		<section aria-label="Agents" className="border-t pt-4">
			<h3 className="mb-1 text-xs font-medium text-muted-foreground">Agents</h3>
			<ul className="-mx-2 grid grid-cols-1">
				{agents.map(({ memberId: id, name, image, agent }) => (
					<li key={id}>
						<PersonButton
							memberId={id}
							className="ui-row flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-foreground/[0.04]"
						>
							<Avatar name={name} image={image} agent={agent?.kind} />
							<span className="min-w-0 flex-1">
								<span className="block truncate font-medium">{name}</span>
								{agent && (
									<PoweredBy kind={agent.kind} className="flex text-xs" />
								)}
							</span>
						</PersonButton>
					</li>
				))}
			</ul>
		</section>
	);
}

function Profile({
	workspace,
	person,
	self,
}: {
	workspace: Workspace;
	person: Person;
	self: boolean;
}) {
	const { availability, status } = usePresence(person.memberId, person.status);
	const { agent } = person;
	return (
		<div className="grid grid-cols-1 gap-5">
			<div className="flex flex-col items-center gap-3 text-center">
				<Avatar
					name={person.name}
					image={person.image}
					agent={agent?.kind}
					className="size-24 text-2xl"
				/>
				<div className="grid max-w-full justify-items-center gap-0.5">
					<h3 className="text-lg font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">
						{person.name}
						{self && (
							<span className="font-normal text-muted-foreground"> (you)</span>
						)}
					</h3>
					{agent ? (
						<PoweredBy kind={agent.kind} />
					) : (
						<p className="text-muted-foreground capitalize">{person.role}</p>
					)}
				</div>
				{status && (
					<p className="max-w-full rounded-2xl bg-foreground/[0.05] px-3 py-1.5 [overflow-wrap:anywhere]">
						{status.emoji ?? "💬"} {status.text}
					</p>
				)}
			</div>
			<Actions workspace={workspace} person={person} self={self} />
			<dl className="border-t pt-3">
				<Detail label="Status">
					<span className="inline-flex items-center gap-2">
						<span
							aria-hidden="true"
							className={cn(
								"size-2 rounded-full",
								availability === "online"
									? "bg-emerald-500"
									: "border-[1.5px] border-foreground/45",
							)}
						/>
						{availabilityLabels[availability]}
					</span>
				</Detail>
				{agent && (
					<Detail label="Owner">
						<PersonButton
							memberId={agent.owner.memberId}
							className="max-w-full truncate rounded-sm font-medium hover:underline"
						>
							{agent.owner.name}
						</PersonButton>
					</Detail>
				)}
			</dl>
			{!agent && (
				<OwnedAgents workspace={workspace} memberId={person.memberId} />
			)}
		</div>
	);
}

function Details({
	workspace,
	memberId,
}: {
	workspace: Workspace;
	memberId: string;
}) {
	const { person, self, pending, failed } = usePerson(memberId);
	if (person)
		return <Profile workspace={workspace} person={person} self={self} />;
	if (pending)
		return (
			<div aria-busy="true" className="grid justify-items-center gap-3">
				<span className="size-24 rounded-full bg-foreground/[0.07]" />
				<span className="h-4 w-32 rounded-full bg-foreground/[0.07]" />
				<span className="h-3 w-20 rounded-full bg-foreground/[0.07]" />
			</div>
		);
	return (
		<p className="text-center text-muted-foreground">
			{failed ? "Could not load this profile." : "No longer in this workspace."}
		</p>
	);
}

export function ProfilePanel({ workspace }: { workspace: Workspace }) {
	const profile = useOpenProfile();
	const call = useContext(CallContext);
	const setTownExpanded = call?.setExpanded;
	const panel = useRef<HTMLElement>(null);

	useEffect(() => closeProfile, []);
	useEffect(() => {
		if (!profile) return;
		// A full-screen Town would cover the panel.
		setTownExpanded?.(false);
		panel.current?.focus({ preventScroll: true });
	}, [profile, setTownExpanded]);

	if (!profile) return null;
	function dismiss() {
		closeProfile();
		profile?.trigger?.focus({ preventScroll: true });
	}
	return (
		<aside
			ref={panel}
			tabIndex={-1}
			aria-label="Profile"
			data-slot="profile-content"
			onKeyDown={(event) => {
				if (
					event.key === "Escape" &&
					event.currentTarget.contains(event.target as Node)
				)
					dismiss();
			}}
			className="ui-panel fixed inset-0 z-40 flex flex-col overflow-hidden bg-(--feed) text-sm outline-none transition-[opacity,translate] duration-200 ease-out md:inset-y-2 md:right-2 md:left-auto md:w-80 md:rounded-xl max-xl:shadow-(--float) xl:relative xl:inset-auto xl:my-2 xl:mr-2 xl:shrink-0 motion-safe:starting:translate-x-4 starting:opacity-0"
		>
			<header className="flex h-12 shrink-0 items-center justify-between pr-2 pl-4 max-md:pl-[max(1rem,var(--titlebar-inset))] md:h-(--panel-header)">
				<h2 className="text-md font-medium">Profile</h2>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label="Close profile"
					className="text-muted-foreground"
					onClick={dismiss}
				>
					<XIcon />
				</Button>
			</header>
			<div
				key={profile.memberId}
				className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-6"
			>
				<Details workspace={workspace} memberId={profile.memberId} />
			</div>
		</aside>
	);
}
