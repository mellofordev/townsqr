import { GraphIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { NewPostDialog } from "#/components/composer.tsx";
import { SourceLink } from "#/components/knowledge.tsx";
import {
	connectionLabel,
	EntityIcon,
	OntologyGraph,
} from "#/components/ontology-graph.tsx";
import { WorkspaceShell } from "#/components/shell.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Navigation } from "#/components/workspace.tsx";
import {
	connectionsFor,
	type EntityRef,
	entitiesFor,
	entityFilter,
	entityId,
	entityRef,
} from "#/lib/ontology-graph.ts";
import { requireWorkspaceRoute } from "#/lib/route-guards.ts";
import { cn } from "#/lib/utils.ts";
import { knowledgeOptions } from "#/store/knowledge.ts";
import { useRoom } from "#/store/room.ts";
import { workspaceOptions } from "#/store/workspace.ts";
import { conceptKind } from "#/types/ontology.ts";
import type { Workspace } from "#/types/workspace.ts";

export const Route = createFileRoute("/ontology")({
	validateSearch: z.object({
		focus: entityRef.optional().catch(undefined),
		tagKind: conceptKind.optional().catch(undefined),
	}),
	loader: requireWorkspaceRoute,
	component: OntologyPage,
	head: () => ({ meta: [{ title: "Ontology | TownSqr" }] }),
});

function OntologyPage() {
	const initial = Route.useLoaderData().workspace;
	const { focus, tagKind } = Route.useSearch();
	const { data: workspace } = useQuery({
		...workspaceOptions(initial.user.id),
		initialData: initial,
	});
	const [composing, setComposing] = useState(false);
	const [text, setText] = useState("");
	const [term, setTerm] = useState("");
	useRoom(initial, null);
	useEffect(() => {
		const timer = window.setTimeout(() => setTerm(text.trim()), 200);
		return () => window.clearTimeout(timer);
	}, [text]);
	if (!workspace || workspace.id !== initial.id)
		return <Navigate to="/" replace />;
	const compose = workspace.channels.length
		? () => setComposing(true)
		: undefined;
	return (
		<WorkspaceShell
			workspace={workspace}
			section="home"
			sidebar={(close) => (
				<Navigation workspace={workspace} channel={null} close={close} />
			)}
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
		</WorkspaceShell>
	);
}

function Explorer({
	workspace,
	focus,
	term,
	compose,
}: {
	workspace: Workspace;
	focus?: EntityRef;
	term: string;
	compose?: () => void;
}) {
	const { tagKind } = Route.useSearch();
	const navigate = Route.useNavigate();
	const result = useInfiniteQuery(
		knowledgeOptions(workspace, { ...entityFilter(focus), term, tagKind }),
	);
	const [view, setView] = useState<"Sources" | "Entities">("Sources");
	const [pair, setPair] = useState<string[]>();
	const [kind, setKind] = useState("");
	const graph = useRef<HTMLElement>(null);
	const [limit, setLimit] = useState(9);
	useEffect(() => {
		if (!graph.current || !window.ResizeObserver) return;
		const observer = new ResizeObserver(([entry]) => {
			if (!entry) return;
			const { width, height } = entry.contentRect;
			const space = Math.min(width, height - (focus ? 44 : 0));
			setLimit(space < 355 ? 5 : space < 410 ? 7 : 9);
		});
		observer.observe(graph.current);
		return () => observer.disconnect();
	}, [focus]);
	const { sources, entities, center, nodes, edges } = useMemo(() => {
		const channels = new Set(workspace.channels.map((channel) => channel.id));
		const sources =
			result.data?.pages
				.flatMap((page) => page.sources)
				.filter((source) => channels.has(source.inChannel.id)) ?? [];
		const entities = entitiesFor(sources);
		const center =
			focus && entities.find((node) => node.id === entityId(focus));
		// Keep the overview readable even for heavily tagged posts. The full
		// index remains navigable and each selection runs a fresh scoped query.
		const anchor =
			center ??
			entities.find((node) => node.ref.kind === "project") ??
			entities[0];
		const nodes = anchor
			? [
					anchor,
					...entities.filter((node) => node !== anchor).slice(0, limit - 1),
				]
			: [];
		return { sources, entities, center, nodes, edges: connectionsFor(nodes) };
	}, [workspace.channels, focus, result.data, limit]);
	const selected =
		pair &&
		edges.find(
			(edge) => pair.includes(edge.from.id) && pair.includes(edge.to.id),
		);
	const shown = selected
		? sources.filter((source) => selected.posts.has(source.id))
		: sources;
	const kinds = Array.from(
		new Set(entities.map((entity) => entity.ref.kind)),
	).sort();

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
							to="/ontology"
							search={{}}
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
				{result.isPending ? (
					<p className="m-auto text-muted-foreground">Loading ontology…</p>
				) : result.isError && !result.isFetchNextPageError ? (
					<Button
						variant="outline"
						className="m-auto"
						onClick={() => void result.refetch()}
					>
						Couldn’t load ontology. Try again
					</Button>
				) : nodes.length ? (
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
				) : (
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
									Tag a project, team, decision or topic in a post to connect it
									to people and channels.
								</p>
								{compose && <Button onClick={compose}>New post</Button>}
							</>
						)}
					</div>
				)}
			</section>
			<aside
				aria-label="Explore ontology"
				className="flex min-h-0 min-w-0 flex-1 flex-col border-t min-[1120px]:w-[21rem] min-[1120px]:flex-none min-[1120px]:border-t-0 min-[1120px]:border-l"
			>
				<div className="flex shrink-0 items-center gap-3 border-b px-3 sm:gap-4 sm:px-4">
					{(["Sources", "Entities"] as const).map((tab) => (
						<button
							key={tab}
							type="button"
							aria-pressed={tab === view}
							className="flex h-11 items-center gap-1.5 border-b-2 border-transparent text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-foreground aria-pressed:text-foreground"
							onClick={() => setView(tab)}
						>
							{tab}
							<span className="text-xs text-muted-foreground tabular-nums">
								{tab === "Sources" ? shown.length : entities.length}
							</span>
						</button>
					))}
					<select
						aria-label="Filter posts by tag type"
						className="ml-auto h-8 min-w-0 max-w-28 rounded-md bg-(--field) px-1.5 text-xs font-medium"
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
					</select>
				</div>
				<div
					key={JSON.stringify([view, pair])}
					className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2"
				>
					{result.isError && !result.isFetchNextPageError ? null : view ===
						"Sources" ? (
						<>
							{selected && (
								<button
									type="button"
									className="mb-1 flex w-full items-center justify-between gap-2 rounded-lg bg-muted p-2.5 text-left text-xs font-medium [overflow-wrap:anywhere]"
									onClick={() => setPair(undefined)}
								>
									{connectionLabel(selected)}{" "}
									<XIcon className="size-4 shrink-0" />
									<span className="sr-only">Clear connection</span>
								</button>
							)}
							{shown.map((source) => (
								<article
									key={source.id}
									className="border-b border-foreground/[0.06] last:border-0"
								>
									<SourceLink source={source} />
									{source.mentions.length > 0 && (
										<div className="flex flex-wrap gap-1 px-3 pb-3">
											{source.mentions.map((concept) => (
												<Link
													key={entityId(concept)}
													to="/ontology"
													search={{
														focus: { kind: concept.kind, key: concept.key },
													}}
													className="max-w-full truncate rounded-full bg-muted px-2 py-0.5 text-xs font-medium hover:bg-foreground/10"
												>
													{concept.kind} · {concept.label}
												</Link>
											))}
										</div>
									)}
								</article>
							))}
						</>
					) : (
						<>
							<select
								value={kind}
								onChange={(event) => setKind(event.target.value)}
								aria-label="Filter entities by type"
								className="mb-2 h-9 w-full rounded-lg bg-muted px-3 text-sm"
							>
								<option value="">All types</option>
								{kinds.map((item) => (
									<option key={item} value={item}>
										{item.charAt(0).toUpperCase() + item.slice(1)}
									</option>
								))}
							</select>
							{entities
								.filter((node) => !kind || node.ref.kind === kind)
								.map((node) => (
									<Link
										key={node.id}
										to="/ontology"
										search={{ focus: node.ref }}
										className={cn(
											"flex items-center gap-3 rounded-lg p-2 hover:bg-muted",
											center === node && "bg-muted",
										)}
									>
										<EntityIcon node={node} />
										<span className="grid min-w-0 flex-1">
											<span className="truncate font-medium">{node.label}</span>
											<span className="text-xs text-muted-foreground capitalize">
												{node.ref.kind}
											</span>
										</span>
										<span className="text-xs text-muted-foreground tabular-nums">
											{node.sources.size}{" "}
											{node.sources.size === 1 ? "source" : "sources"}
										</span>
									</Link>
								))}
						</>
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
