import type { OntologyCatchUp, OntologyNode } from "@townsqr/contract/ontology";
import { NodeItem } from "./node-item.tsx";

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
			<section aria-label="For you" className="min-w-0">
				<h2 className="px-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
					For you
					<span className="ml-1.5 tabular-nums">{data.forYou.length}</span>
				</h2>
				<NodeList nodes={data.forYou} />
			</section>
		</div>
	);
}
