import { createFileRoute, redirect } from "@tanstack/react-router";
import {
	ontologyCatchUpOptions,
	ontologyNodeOptions,
	ontologySearchOptions,
} from "@townsqr/client/ontology";
import {
	nodeId as nodeIdSchema,
	nodeKind,
	nodeStatus,
} from "@townsqr/contract/ontology";
import { useEffect, useState } from "react";
import { z } from "zod";
import { MagnifyingGlassIcon } from "#/components/icons.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Explorer, filtersFor } from "#/features/ontology/explorer.tsx";
import { Focus } from "#/features/ontology/focus.tsx";
import { Overview } from "#/features/ontology/overview.tsx";
import { WorkspacePanel } from "#/features/workspace/shell.tsx";
import { api } from "#/lib/api.ts";
import { ontologyEnabled } from "#/lib/feature-flags.ts";
import { feedLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";

export const Route = createFileRoute("/$workspace/ontology/{-$nodeId}")({
	beforeLoad: ({ params }) => {
		if (!ontologyEnabled())
			throw redirect({ ...feedLink(params.workspace, null), replace: true });
	},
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
	const navigate = Route.useNavigate();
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
					onViewChange={(search) => void navigate({ search })}
				/>
			</div>
		</WorkspacePanel>
	);
}
