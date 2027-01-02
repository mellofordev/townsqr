import {
	type AgentKind,
	type AgentProfile,
	agentKinds,
	agentProducts,
} from "@townsqr/contract/agents";
import type { Person } from "@townsqr/contract/workspace";
import { Avatar } from "#/components/avatar.tsx";
import { PlusIcon, XIcon } from "#/components/icons.tsx";
import { Branch } from "#/components/thread-branch.tsx";
import { Button } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils.ts";
import { AgentFields } from "./agent-fields.tsx";
import type { useAgentDrafts } from "./use-agent-drafts.ts";

type Props = ReturnType<typeof useAgentDrafts> & {
	added?: (Person & { agent: AgentProfile })[];
};

export function AgentDrafts(props: Props) {
	return (
		<ul className="grid gap-1.5 [--indent:2.75rem] [--trunk:16px]">
			{agentKinds.map((kind) => (
				<AgentThread key={kind} kind={kind} {...props} />
			))}
		</ul>
	);
}

// Like a comment and its replies: the product, with each agent branching off.
function AgentThread({
	kind,
	added = [],
	drafts,
	saving,
	add,
	edit,
	discard,
}: Props & { kind: AgentKind }) {
	const product = agentProducts[kind];
	const existing = added.filter((person) => person.agent.kind === kind);
	const open = drafts.filter((draft) => draft.kind === kind);
	const branches = existing.length + open.length;
	return (
		<li className={cn(branches > 0 && "pb-2")}>
			<button
				type="button"
				disabled={saving}
				onClick={() => add(kind)}
				aria-label={`Add ${branches ? "another " : ""}${product}`}
				className="group/kind relative flex w-full items-center gap-3 rounded-lg py-1 text-left text-md font-medium outline-none before:absolute before:-inset-x-2 before:inset-y-0 before:-z-10 before:rounded-xl hover:before:bg-foreground/[0.04] focus-visible:before:ring-2 focus-visible:before:ring-ring/50 disabled:opacity-50 isolate pointer-coarse:py-1.5"
			>
				<Avatar name={product} agent={kind} />
				<span className="flex-1">{product}</span>
				<span className="flex items-center gap-1 text-sm font-normal text-muted-foreground group-hover/kind:text-foreground">
					{branches > 0 && "Add another"}
					<PlusIcon className="size-4" />
				</span>
			</button>
			{existing.map((person, i) => (
				<Branch key={person.memberId} last={i === branches - 1} reach="h-8">
					<div className="flex items-center gap-2.5 text-md font-medium">
						<Avatar name={person.name} image={person.image} agent={kind} />
						<span className="truncate">{person.name}</span>
					</div>
				</Branch>
			))}
			{open.map((draft, i) => (
				<Branch
					key={draft.id}
					last={existing.length + i === branches - 1}
					reach="h-9"
				>
					<div className="transition-[opacity,translate] duration-200 ease-(--ui-ease-out) motion-reduce:transition-none starting:-translate-y-1 starting:opacity-0">
						<AgentFields
							id={`agent-${draft.id}`}
							kind={kind}
							label={`Name for your ${product} agent`}
							name={draft.name}
							image={draft.photo?.url}
							error={draft.error}
							disabled={saving}
							onNameChange={(name) => edit(draft.id, { name })}
							onPhotoChange={(photo) => edit(draft.id, { photo })}
							onEscape={() => discard(draft.id)}
						>
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label={`Discard ${draft.name.trim() || `this ${product} agent`}`}
								className="-mr-1.5 shrink-0 text-muted-foreground"
								disabled={saving}
								onClick={() => discard(draft.id)}
							>
								<XIcon />
							</Button>
						</AgentFields>
					</div>
				</Branch>
			))}
		</li>
	);
}
