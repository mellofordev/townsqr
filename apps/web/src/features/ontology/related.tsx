import { useQuery } from "@tanstack/react-query";
import { ontologyNodeOptions } from "@townsqr/client/ontology";
import type { NodeId } from "@townsqr/contract/ontology";
import type { Workspace } from "@townsqr/contract/workspace";
import { Avatar } from "#/components/avatar.tsx";
import { Button } from "#/components/ui/button.tsx";
import { api } from "#/lib/api.ts";
import { NodeItem } from "./node-item.tsx";

export function Related({
	workspace,
	nodeId,
}: {
	workspace: Workspace;
	nodeId: NodeId;
}) {
	const connections = useQuery(ontologyNodeOptions(api, workspace, nodeId));
	if (connections.isPending)
		return <p className="p-4 text-muted-foreground">Finding related…</p>;
	if (connections.isError)
		return (
			<Button
				variant="outline"
				className="m-4"
				onClick={() => void connections.refetch()}
			>
				Couldn’t load related knowledge. Try again
			</Button>
		);
	const { people, related } = connections.data;
	return (
		<>
			{people.length > 0 && (
				<section aria-label="People who can help" className="px-3 pt-2 pb-3">
					<h2 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
						People who can help
					</h2>
					<ul className="flex flex-wrap gap-2">
						{people.map((person) => (
							<li
								key={person.id}
								className="flex items-center gap-1.5 rounded-full bg-muted py-0.5 pr-2.5 pl-0.5 text-xs font-medium"
							>
								<Avatar name={person.name} image={person.image} small />
								{person.name}
							</li>
						))}
					</ul>
				</section>
			)}
			{related.length ? (
				<div className="divide-y divide-foreground/[0.06]">
					{related.map(({ node, relation, incoming }) => (
						<NodeItem
							key={node.id}
							node={node}
							relation={{ type: relation, incoming }}
						/>
					))}
				</div>
			) : (
				<p className="px-3 py-6 text-center text-muted-foreground">
					Nothing related yet.
				</p>
			)}
		</>
	);
}
