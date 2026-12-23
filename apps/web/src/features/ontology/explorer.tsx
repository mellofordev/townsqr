import { useInfiniteQuery } from "@tanstack/react-query";
import { ontologySearchOptions } from "@townsqr/client/ontology";
import {
	type NodeId,
	type NodeKind,
	type NodeStatus,
	nodeKind,
	nodeStatus,
	type OntologyFilters,
} from "@townsqr/contract/ontology";
import type { Workspace } from "@townsqr/contract/workspace";
import { useMemo, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { NativeSelect } from "#/components/ui/native-select.tsx";
import { api } from "#/lib/api.ts";
import { statusOptions } from "./node-item.tsx";
import { Related } from "./related.tsx";
import { NodeList } from "./results.tsx";

export type View = { status?: NodeStatus; kind?: NodeKind };

export function filtersFor(view: View, query: string): OntologyFilters {
	return {
		query: query || undefined,
		status: view.status,
		kinds: view.kind ? [view.kind] : undefined,
	};
}

function tabLabel(tab: "related" | "results", query: string) {
	if (tab === "related") return "Related";
	return query ? "Results" : "Recent";
}

export function Explorer({
	workspace,
	focus,
	view,
	query,
	onViewChange,
}: {
	workspace: Workspace;
	focus?: NodeId;
	view: View;
	query: string;
	onViewChange: (view: View) => void;
}) {
	const [tab, setTab] = useState<"related" | "results">("related");
	const showRelated = !!focus && !query && tab === "related";
	const result = useInfiniteQuery(
		ontologySearchOptions(api, workspace, filtersFor(view, query)),
	);
	const nodes = useMemo(() => {
		const visible = new Set(workspace.channels.map((channel) => channel.id));
		return (
			result.data?.pages
				.flatMap((page) => page.nodes)
				.filter((node) => visible.has(node.channel.id)) ?? []
		);
	}, [result.data, workspace.channels]);
	const semantic = result.data?.pages[0]?.semantic;
	const tabs = [
		...(focus && !query ? (["related"] as const) : []),
		"results" as const,
	];
	return (
		<aside
			aria-label="Explore knowledge"
			className="flex min-h-0 min-w-0 flex-1 flex-col border-t min-[1120px]:w-[23rem] min-[1120px]:flex-none min-[1120px]:border-t-0 min-[1120px]:border-l"
		>
			<div className="flex shrink-0 items-center gap-3 border-b px-3 sm:px-4">
				{tabs.map((item) => (
					<Button
						variant="ghost"
						key={item}
						type="button"
						aria-pressed={item === "related" ? showRelated : !showRelated}
						className="h-11 rounded-none border-0 border-b-2 px-0 text-muted-foreground capitalize hover:bg-transparent aria-pressed:border-foreground aria-pressed:text-foreground pointer-coarse:h-11"
						onClick={() => setTab(item)}
					>
						{tabLabel(item, query)}
					</Button>
				))}
				{!showRelated && (
					<div className="ml-auto flex gap-1.5">
						<NativeSelect
							aria-label="Filter by status"
							className="max-w-32"
							value={view.status ?? ""}
							onChange={(event) =>
								onViewChange({
									...view,
									status: nodeStatus.safeParse(event.target.value).data,
								})
							}
						>
							<option value="">Any status</option>
							{statusOptions.map((option) => (
								<option key={option.value} value={option.value}>
									{option.label}
								</option>
							))}
						</NativeSelect>
						<NativeSelect
							aria-label="Filter by kind"
							className="max-w-28"
							value={view.kind ?? ""}
							onChange={(event) =>
								onViewChange({
									...view,
									kind: nodeKind.safeParse(event.target.value).data,
								})
							}
						>
							<option value="">Everything</option>
							<option value="post">Posts</option>
							<option value="reply">Replies</option>
							<option value="artifact">Files</option>
						</NativeSelect>
					</div>
				)}
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
				{showRelated && focus ? (
					<Related workspace={workspace} nodeId={focus} />
				) : (
					<>
						{query && semantic === false && (
							<p className="px-3 pb-1 text-xs text-muted-foreground">
								Keyword matches only. Meaning-based search turns on when
								embeddings are configured.
							</p>
						)}
						{result.isError && !result.isFetchNextPageError && (
							<Button
								variant="outline"
								className="mx-auto my-4 flex"
								onClick={() => void result.refetch()}
							>
								Couldn’t search. Try again
							</Button>
						)}
						{result.isPending && (
							<p className="p-4 text-muted-foreground">Searching…</p>
						)}
						{result.data && (
							<NodeList
								nodes={nodes}
								active={focus}
								empty={
									query
										? "No matching knowledge in your channels."
										: "Nothing here yet. Post in a channel to start the ontology."
								}
							/>
						)}
						{result.hasNextPage && (
							<Button
								className="mx-auto my-3 flex"
								variant="secondary"
								disabled={result.isFetching}
								onClick={() => void result.fetchNextPage()}
							>
								{result.isFetchNextPageError ? "Try again" : "Load older"}
							</Button>
						)}
					</>
				)}
			</div>
		</aside>
	);
}
