import {
	type AgentKind,
	agentKinds,
	agentProducts,
} from "@townsqr/contract/agents";
import { Avatar } from "#/components/avatar.tsx";
import { PlusIcon, XIcon } from "#/components/icons.tsx";
import { Reveal } from "#/components/reveal.tsx";
import { Branch } from "#/components/thread-branch.tsx";
import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils.ts";
import { AgentFields } from "./agent-fields.tsx";
import type { AgentDraft, useAgentDrafts } from "./use-agent-drafts.ts";

type Props = ReturnType<typeof useAgentDrafts>;

export function AgentDrafts(props: Props) {
	return (
		<ul className="grid grid-cols-[minmax(0,1fr)] gap-1 [--indent:2.75rem] [--trunk:16px]">
			{agentKinds.map((kind) => (
				<AgentThread key={kind} kind={kind} {...props} />
			))}
		</ul>
	);
}

const nameOf = (draft: AgentDraft) => draft.name.trim() || "Unnamed";

// Like a comment and its replies: the product, with each agent branching off.
function AgentThread({ kind, ...agents }: Props & { kind: AgentKind }) {
	const { openKind, saving, start, toggle } = agents;
	const product = agentProducts[kind];
	const open = openKind === kind;
	const added = agents.added.filter((person) => person.agent.kind === kind);
	const drafts = agents.drafts.filter((draft) => draft.kind === kind);
	const ready = agents.ready.filter((draft) => draft.kind === kind);
	const names = [...added.map((person) => person.name), ...ready.map(nameOf)];
	const branches = added.length + drafts.length;
	const canAddAnother =
		open && names.length > 0 && ready.length === drafts.length;
	return (
		<li>
			<div className="flex items-center gap-1">
				<button
					type="button"
					disabled={saving}
					onClick={() => toggle(kind)}
					aria-expanded={open}
					aria-label={names.length ? undefined : `Add ${product}`}
					className="group/kind relative isolate flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 text-left text-md font-medium outline-none before:absolute before:-inset-x-2 before:inset-y-0 before:-z-10 before:rounded-xl before:transition-colors hover:before:bg-foreground/[0.04] focus-visible:before:ring-2 focus-visible:before:ring-ring/50 disabled:opacity-50 pointer-coarse:py-1.5"
				>
					<Avatar name={product} agent={kind} />
					<span className="shrink-0">{product}</span>
					<span
						className={cn(
							"flex min-w-0 flex-1 items-center justify-end text-sm font-normal text-muted-foreground transition-opacity duration-150 group-hover/kind:text-foreground",
							open && "opacity-0",
						)}
					>
						{names.length ? (
							<span className="truncate">{names.join(", ")}</span>
						) : (
							<PlusIcon className="size-4" />
						)}
					</span>
				</button>
				{canAddAnother && (
					<Button
						variant="ghost"
						size="sm"
						className="-mr-2.5 font-normal text-muted-foreground transition-opacity duration-150 starting:opacity-0"
						aria-label={`Add another ${product}`}
						disabled={saving}
						onClick={() => start(kind)}
					>
						Add another
						<PlusIcon className="size-4" />
					</Button>
				)}
			</div>
			<Reveal open={open}>
				<div className="pb-2">
					{added.map((person, i) => (
						<Branch key={person.memberId} last={i === branches - 1} reach="h-8">
							<div className="flex items-center gap-2.5 text-md font-medium">
								<Avatar name={person.name} image={person.image} agent={kind} />
								<span className="truncate">{person.name}</span>
							</div>
						</Branch>
					))}
					{drafts.map((draft, i) => (
						<Branch
							key={draft.id}
							last={added.length + i === branches - 1}
							reach="h-[38px]"
						>
							<DraftRow
								{...agents}
								draft={draft}
								open={open}
								entering={added.length + i > 0}
							/>
						</Branch>
					))}
				</div>
			</Reveal>
		</li>
	);
}

// The agent being edited shows its fields. The others fold to a single line.
function DraftRow({
	draft,
	open,
	entering,
	active,
	saving,
	select,
	edit,
	discard,
}: Props & { draft: AgentDraft; open: boolean; entering: boolean }) {
	const { id, kind, name, photo, error } = draft;
	const product = agentProducts[kind];
	const editing = active[kind] === id;
	return (
		<>
			<Reveal open={editing} entering={entering}>
				<div className="py-0.5">
					<AgentFields
						id={`agent-${id}`}
						kind={kind}
						label={`Name for your ${product} agent`}
						name={name}
						image={photo?.url}
						error={error}
						disabled={saving}
						focused={open && editing}
						onNameChange={(next) => edit(id, { name: next })}
						onPhotoChange={(next) => edit(id, { photo: next })}
						onEscape={() => discard(draft)}
					>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={`Discard ${name.trim() || `this ${product} agent`}`}
							className="-mr-1.5 shrink-0 text-muted-foreground"
							disabled={saving}
							onClick={() => discard(draft)}
						>
							<XIcon />
						</Button>
					</AgentFields>
				</div>
			</Reveal>
			<Reveal open={!editing}>
				<button
					type="button"
					disabled={saving}
					onClick={() => select(draft)}
					aria-label={`Edit ${nameOf(draft)}`}
					className="my-0.5 flex h-10 w-full items-center gap-2.5 rounded-xl text-left text-md font-medium outline-none hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
				>
					<Avatar name={name} image={photo?.url} agent={kind} />
					<span
						className={cn("truncate", error && "text-destructive-foreground")}
					>
						{nameOf(draft)}
					</span>
				</button>
			</Reveal>
		</>
	);
}
