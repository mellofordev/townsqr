import { GraphIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { knowledgeOptions } from "@townsqr/client/knowledge";
import {
	entityFilter,
	graphLimit,
	projectGraph,
} from "@townsqr/client/ontology-graph";
import {
	type Concept,
	conceptKind,
	type EntityRef,
	entityRef,
} from "@townsqr/contract/ontology";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { NewPostDialog } from "#/components/composer/new-post-dialog.tsx";
import {
	EntityIcon,
	OntologyGraph,
} from "#/components/ontology/ontology-graph.tsx";
import { EntityList, SourceList } from "#/components/ontology/results.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { NativeSelect } from "#/components/ui/native-select.tsx";
import { WorkspacePanel } from "#/components/workspace/shell.tsx";
import { api } from "#/lib/api.ts";
import { ontologyLink } from "#/lib/links.ts";
import { useKnowledge } from "#/store/knowledge.ts";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/$workspace/ontology")({
	validateSearch: z.object({
		focus: entityRef.optional().catch(undefined),
		tagKind: conceptKind.optional().catch(undefined),
	}),
	loaderDeps: ({ search }) => ({
		focus: search.focus,
		tagKind: search.tagKind,
	}),
	loader: ({ context, deps }) =>
		context.queryClient.prefetchInfiniteQuery(
			knowledgeOptions(api, context.workspace, {
				...entityFilter(deps.focus),
				term: "",
				tagKind: deps.tagKind,
			}),
		),
	component: OntologyPage,
	head: () => ({ meta: [{ title: "Ontology | TownSqr" }] }),
});

function OntologyPage() {
	const workspace = useWorkspace();
	const { focus, tagKind } = Route.useSearch();
	const [composing, setComposing] = useState(false);
	const [text, setText] = useState("");
	const [term, setTerm] = useState("");

	useEffect(() => {
		const timer = window.setTimeout(() => setTerm(text.trim()), 200);
		return () => window.clearTimeout(timer);
	}, [text]);
	const compose = workspace.channels.length
		? () => setComposing(true)
		: undefined;
	return (
		<WorkspacePanel
			title={<h1 className="truncate px-1 text-md font-medium">Ontology</h1>}
			actions={
				<div className="relative w-[min(54vw,20rem)]">
					<MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input
						type="search"
						aria-label="Search ontology"
						placeholder="Search ontology"
						value={text}
						maxLength={120}
						onChange={(event) => setText(event.target.value)}
						className="h-8 rounded-full pl-9 text-sm"
					/>
				</div>
			}
		>
			<Explorer
				key={JSON.stringify([workspace.id, focus, tagKind, term])}
				workspace={workspace}
				focus={focus}
				tagKind={tagKind}
				term={term}
				compose={compose}
			/>
			{compose && (
				<NewPostDialog
					workspace={workspace}
					channel={null}
					open={composing}
					onOpenChange={setComposing}
					onPosted={() => setText("")}
				/>
			)}
		</WorkspacePanel>
	);
}

function Explorer({
	workspace,
	focus,
	tagKind,
	term,
	compose,
}: {
	workspace: Workspace;
	focus?: EntityRef;
	tagKind?: Concept["kind"];
	term: string;
	compose?: () => void;
}) {
	const navigate = Route.useNavigate();
	const { result, sources } = useKnowledge(workspace, {
		...entityFilter(focus),
		term,
		tagKind,
	});
	const [view, setView] = useState<"Sources" | "Entities">("Sources");
	const [pair, setPair] = useState<string[]>();
	const [kind, setKind] = useState("");
	const graph = useRef<HTMLElement>(null);
	const [limit, setLimit] = useState(9);
	useLayoutEffect(() => {
		const element = graph.current;
		if (!element || !window.ResizeObserver) return;
		const measure = () => {
			const space = Math.min(
				element.clientWidth,
				element.clientHeight - (focus ? 44 : 0),
			);
			setLimit(graphLimit(space));
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [focus]);
	const { entities, center, nodes, edges } = useMemo(
		() => projectGraph(sources, focus, limit),
		[sources, focus, limit],
	);
	const selected =
		pair &&
		edges.find(
			(edge) => pair.includes(edge.from.id) && pair.includes(edge.to.id),
		);
	const shown = selected
		? sources.filter((source) => selected.posts.has(source.id))
		: sources;
	const failed = result.isError && !result.isFetchNextPageError;
	function renderGraph() {
		if (result.isPending)
			return <p className="m-auto text-muted-foreground">Loading ontology…</p>;
		if (failed)
			return (
				<Button
					variant="outline"
					className="m-auto"
					onClick={() => void result.refetch()}
				>
					Couldn’t load ontology. Try again
				</Button>
			);
		if (nodes.length)
			return (
				<OntologyGraph
					nodes={nodes}
					total={entities.length}
					edges={edges}
					focus={center}
					selected={selected}
					onSelect={(edge) => {
						setPair([edge.from.id, edge.to.id]);
						setView("Sources");
					}}
				/>
			);
		return (
			<div className="m-auto grid max-w-xs justify-items-center gap-2 px-5 text-center text-muted-foreground">
				<GraphIcon className="size-8" />
				{term || focus || tagKind ? (
					<p>No matching posts or replies in your channels.</p>
				) : (
					<>
						<h2 className="text-body font-semibold text-foreground">
							No connections yet
						</h2>
						<p>
							Tag a project, team, decision or topic in a post to connect it to
							people and channels.
						</p>
						{compose && <Button onClick={compose}>New post</Button>}
					</>
				)}
			</div>
		);
	}

	return (
		<div className="mt-12 flex min-h-0 flex-1 flex-col border-t text-sm min-[1120px]:flex-row">
			<section
				ref={graph}
				className="flex h-[max(22rem,48dvh)] min-h-0 shrink-0 flex-col max-[1120px]:max-h-[60%] min-[1120px]:h-auto min-[1120px]:min-w-0 min-[1120px]:flex-1"
				aria-label="Ontology graph"
			>
				{focus && (
					<div className="flex h-11 shrink-0 items-center gap-2 border-b px-3">
						<Link
							{...ontologyLink(workspace.slug)}
							className={buttonVariants({
								size: "sm",
								variant: "secondary",
								className: "max-w-full shrink",
							})}
						>
							{center && <EntityIcon node={center} className="size-5" />}
							<span className="truncate">
								{center?.label ?? "Filtered view"}
							</span>
							<XIcon />
							<span className="sr-only">Clear filter</span>
						</Link>
					</div>
				)}
				{renderGraph()}
			</section>
			<aside
				aria-label="Explore ontology"
				className="flex min-h-0 min-w-0 flex-1 flex-col border-t min-[1120px]:w-[21rem] min-[1120px]:flex-none min-[1120px]:border-t-0 min-[1120px]:border-l"
			>
				<div className="flex shrink-0 items-center gap-3 border-b px-3 sm:gap-4 sm:px-4">
					{(["Sources", "Entities"] as const).map((tab) => (
						<Button
							variant="ghost"
							key={tab}
							type="button"
							aria-pressed={tab === view}
							className="h-11 rounded-none border-0 border-b-2 px-0 text-muted-foreground hover:bg-transparent aria-pressed:border-foreground aria-pressed:text-foreground pointer-coarse:h-11"
							onClick={() => setView(tab)}
						>
							{tab}
							<span className="text-xs text-muted-foreground tabular-nums">
								{tab === "Sources" ? shown.length : entities.length}
							</span>
						</Button>
					))}
					<NativeSelect
						aria-label="Filter posts by tag type"
						className="ml-auto max-w-28"
						value={tagKind ?? ""}
						onChange={(event) => {
							const kind = conceptKind.safeParse(event.target.value).data;
							void navigate({ search: { focus, tagKind: kind } });
						}}
					>
						<option value="">All posts</option>
						<option value="project">Projects</option>
						<option value="team">Teams</option>
						<option value="decision">Decisions</option>
						<option value="topic">Topics</option>
					</NativeSelect>
				</div>
				<div
					key={JSON.stringify([view, pair])}
					className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2"
				>
					{!failed && view === "Sources" && (
						<SourceList
							sources={shown}
							selected={selected}
							onClear={() => setPair(undefined)}
						/>
					)}
					{!failed && view === "Entities" && (
						<EntityList
							entities={entities}
							center={center}
							kind={kind}
							onChange={setKind}
						/>
					)}
					{result.hasNextPage && (
						<Button
							className="mx-auto my-3 flex"
							variant="secondary"
							disabled={result.isFetching}
							onClick={() => void result.fetchNextPage()}
						>
							{result.isFetchNextPageError ? "Try again" : "Load older posts"}
						</Button>
					)}
				</div>
			</aside>
		</div>
	);
}
