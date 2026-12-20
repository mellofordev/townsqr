import type { OntologyCatchUp, OntologyNode } from "@townsqr/contract/ontology";
import { NodeItem } from "#/components/ontology/node-item.tsx";

export function NodeList({
	nodes,
	active,
	empty,
}: {
	nodes: OntologyNode[];
	active?: string;
	empty?: string;
}) {
	if (!nodes.length)
		return empty ? (
			<p className="px-3 py-6 text-center text-sm text-muted-foreground">
				{empty}
			</p>
		) : null;
	return (
		<div className="divide-y divide-foreground/[0.06]">
			{nodes.map((node) => (
				<NodeItem key={node.id} node={node} active={node.id === active} />
			))}
		</div>
	);
}

function Section({
	title,
	nodes,
	empty,
}: {
	title: string;
	nodes: OntologyNode[];
	empty: string;
}) {
	return (
		<section aria-label={title} className="min-w-0">
			<h2 className="px-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
				{title}
				<span className="ml-1.5 tabular-nums">{nodes.length || ""}</span>
			</h2>
			<NodeList nodes={nodes} empty={empty} />
		</section>
	);
}

export function CatchUp({ data }: { data: OntologyCatchUp }) {
	return (
		<div className="mx-auto grid w-full max-w-2xl gap-6 px-2 py-4">
			<p className="px-3 text-sm text-muted-foreground">
				Since{" "}
				{data.since.toLocaleString(undefined, {
					month: "short",
					day: "numeric",
					hour: "numeric",
					minute: "2-digit",
				})}
			</p>
			<Section
				title="For you"
				nodes={data.forYou}
				empty="Nothing new in your threads or mentions."
			/>
			<Section
				title="Open questions"
				nodes={data.openQuestions}
				empty="No unanswered questions in the last two weeks."
			/>
			<Section
				title="Decisions"
				nodes={data.decisions}
				empty="No new decisions."
			/>
		</div>
	);
}
