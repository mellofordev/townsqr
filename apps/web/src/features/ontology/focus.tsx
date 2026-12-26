import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	neighborhoodEdges,
	ontologyNodeOptions,
} from "@townsqr/client/ontology";
import type { NodeId } from "@townsqr/contract/ontology";
import type { Workspace } from "@townsqr/contract/workspace";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowSquareOutIcon, XIcon } from "#/components/icons.tsx";
import { buttonVariants } from "#/components/ui/button.tsx";
import { api } from "#/lib/api.ts";
import { ontologyLink } from "#/lib/links.ts";
import { graphLimit, NeighborhoodGraph } from "./graph.tsx";
import { sourceLink } from "./node-item.tsx";

export function Focus({
	workspace,
	nodeId,
}: {
	workspace: Workspace;
	nodeId: NodeId;
}) {
	const result = useQuery(ontologyNodeOptions(api, workspace, nodeId));
	const graph = useRef<HTMLDivElement>(null);
	const [limit, setLimit] = useState(10);
	useLayoutEffect(() => {
		const element = graph.current;
		if (!element || !window.ResizeObserver) return;
		const measure = () =>
			setLimit(
				graphLimit(Math.min(element.clientWidth, element.clientHeight - 44)),
			);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	const edges = useMemo(
		() => (result.data ? neighborhoodEdges(result.data) : []),
		[result.data],
	);
	function body() {
		if (result.isPending)
			return <p className="m-auto text-muted-foreground">Loading…</p>;
		if (result.isError)
			return (
				<div className="m-auto grid justify-items-center gap-2 text-center text-muted-foreground">
					<p>This message is unavailable or was deleted.</p>
					<Link
						{...ontologyLink(workspace.slug)}
						className={buttonVariants({ variant: "outline" })}
					>
						Back to catch-up
					</Link>
				</div>
			);
		return (
			<NeighborhoodGraph
				center={result.data.node}
				edges={edges}
				limit={limit}
			/>
		);
	}
	return (
		<div ref={graph} className="flex min-h-0 flex-1 flex-col">
			<div className="flex h-11 shrink-0 items-center gap-2 border-b px-3">
				<Link
					{...ontologyLink(workspace.slug)}
					className={buttonVariants({ size: "sm", variant: "secondary" })}
				>
					<XIcon />
					Catch-up
				</Link>
				{result.data && (
					<Link
						{...sourceLink(workspace.slug, result.data.node)}
						className={buttonVariants({
							size: "sm",
							variant: "ghost",
							className: "ml-auto",
						})}
					>
						Open message
						<ArrowSquareOutIcon />
					</Link>
				)}
			</div>
			{body()}
		</div>
	);
}
