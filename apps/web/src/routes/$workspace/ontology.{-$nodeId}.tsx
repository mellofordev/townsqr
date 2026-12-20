import {
	ArrowSquareOutIcon,
	GraphIcon,
	MagnifyingGlassIcon,
	XIcon,
} from "@phosphor-icons/react";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
	neighborhoodEdges,
	ontologyCatchUpOptions,
	ontologyNodeOptions,
	ontologySearchOptions,
	ontologyTriageOptions,
} from "@townsqr/client/ontology";
import {
	type NodeId,
	type NodeKind,
	type NodeStatus,
	nodeId as nodeIdSchema,
	nodeKind,
	nodeStatus,
	type OntologyFilters,
} from "@townsqr/contract/ontology";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { Avatar } from "#/components/avatar.tsx";
import {
	NodeItem,
	sourceLink,
	statusOptions,
} from "#/components/ontology/node-item.tsx";
import {
	graphLimit,
	NeighborhoodGraph,
} from "#/components/ontology/ontology-graph.tsx";
import { CatchUp, NodeList } from "#/components/ontology/results.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { NativeSelect } from "#/components/ui/native-select.tsx";
import { WorkspacePanel } from "#/components/workspace/shell.tsx";
import { api } from "#/lib/api.ts";
import { ontologyLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";

type View = { status?: NodeStatus; kind?: NodeKind };

function filtersFor(view: View, query: string): OntologyFilters {
	return {
		query: query || undefined,
		status: view.status,
		kinds: view.kind ? [view.kind] : undefined,
	};
}

export const Route = createFileRoute("/$workspace/ontology/{-$nodeId}")({
	validateSearch: z.object({
		status: nodeStatus.optional().catch(undefined),
		kind: nodeKind.optional().catch(undefined),
	}),
	loaderDeps: ({ search }) => ({ status: search.status, kind: search.kind }),
	loader: ({ context: { queryClient, workspace }, params, deps }) => {
		const focus = nodeIdSchema.safeParse(params.nodeId).data;
		return Promise.all([
			queryClient.prefetchInfiniteQuery(
				ontologySearchOptions(api, workspace, filtersFor(deps, "")),
			),
			focus
				? queryClient.prefetchQuery(ontologyNodeOptions(api, workspace, focus))
				: queryClient.prefetchQuery(ontologyCatchUpOptions(api, workspace)),
		]);
	},
	component: OntologyPage,
	head: () => ({ meta: [{ title: "Ontology | TownSqr" }] }),
});

function OntologyPage() {
	const workspace = useWorkspace();
	const params = Route.useParams();
	const view = Route.useSearch();
	const focus = nodeIdSchema.safeParse(params.nodeId).data;
	const [text, setText] = useState("");
	const [query, setQuery] = useState("");
	useEffect(() => {
		const timer = window.setTimeout(() => setQuery(text.trim()), 250);
		return () => window.clearTimeout(timer);
	}, [text]);
	return (
		<WorkspacePanel
			title={<h1 className="truncate px-1 text-md font-medium">Ontology</h1>}
			actions={
				<div className="relative w-[min(54vw,20rem)]">
					<MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input
						type="search"
						aria-label="Search workspace knowledge"
						placeholder="Search knowledge"
						value={text}
						maxLength={200}
						onChange={(event) => setText(event.target.value)}
						className="h-8 rounded-full pl-9 text-sm"
					/>
				</div>
			}
		>
			<div className="mt-12 flex min-h-0 flex-1 flex-col border-t text-sm min-[1120px]:flex-row">
				<section
					aria-label={focus ? "Connected knowledge" : "Catch up"}
					className="flex h-[max(22rem,48dvh)] min-h-0 shrink-0 flex-col max-[1120px]:max-h-[60%] min-[1120px]:h-auto min-[1120px]:min-w-0 min-[1120px]:flex-1"
				>
					{focus ? (
						<Focus key={focus} workspace={workspace} nodeId={focus} />
					) : (
						<Overview workspace={workspace} />
					)}
				</section>
				<Explorer
					key={workspace.id}
					workspace={workspace}
					focus={focus}
					view={view}
					query={query}
				/>
			</div>
		</WorkspacePanel>
	);
}

function Overview({ workspace }: { workspace: Workspace }) {
	const catchUp = useQuery(ontologyCatchUpOptions(api, workspace));
	const seen = useMutation({
		mutationFn: () => api.ontology.markSeen({ organizationId: workspace.id }),
	});
	const marked = useRef(false);
	useEffect(() => {
		if (!catchUp.isSuccess || marked.current) return;
		marked.current = true;
		seen.mutate();
	}, [catchUp.isSuccess, seen]);
	if (catchUp.isPending)
		return <p className="m-auto text-muted-foreground">Loading…</p>;
	if (catchUp.isError)
		return (
			<Button
				variant="outline"
				className="m-auto"
				onClick={() => void catchUp.refetch()}
			>
				Couldn’t load your catch-up. Try again
			</Button>
		);
	const { forYou, openQuestions, decisions } = catchUp.data;
	if (!forYou.length && !openQuestions.length && !decisions.length)
		return (
			<div className="m-auto grid max-w-xs justify-items-center gap-2 px-5 text-center text-muted-foreground">
				<GraphIcon className="size-8" />
				<h2 className="text-body font-semibold text-foreground">
					You’re all caught up
				</h2>
				<p>
					Every post, reply and file joins the ontology on its own. Questions,
					answers and decisions surface here as your team talks.
				</p>
			</div>
		);
	return (
		<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
			<CatchUp data={catchUp.data} />
		</div>
	);
}

function Focus({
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

function Related({
	workspace,
	nodeId,
}: {
	workspace: Workspace;
	nodeId: NodeId;
}) {
	const triage = useQuery(ontologyTriageOptions(api, workspace, nodeId));
	if (triage.isPending)
		return <p className="p-4 text-muted-foreground">Finding related…</p>;
	if (triage.isError)
		return (
			<Button
				variant="outline"
				className="m-4"
				onClick={() => void triage.refetch()}
			>
				Couldn’t load related knowledge. Try again
			</Button>
		);
	const { people, related } = triage.data;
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

function tabLabel(tab: "related" | "results", query: string) {
	if (tab === "related") return "Related";
	return query ? "Results" : "Recent";
}

function Explorer({
	workspace,
	focus,
	view,
	query,
}: {
	workspace: Workspace;
	focus?: NodeId;
	view: View;
	query: string;
}) {
	const navigate = Route.useNavigate();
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
								void navigate({
									search: {
										...view,
										status: nodeStatus.safeParse(event.target.value).data,
									},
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
								void navigate({
									search: {
										...view,
										kind: nodeKind.safeParse(event.target.value).data,
									},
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
