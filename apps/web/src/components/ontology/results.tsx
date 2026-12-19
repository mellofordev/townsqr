import { XIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import {
	type Connection,
	type Entity,
	entityId,
} from "@townsqr/client/ontology-graph";
import type { KnowledgeSource } from "@townsqr/contract/knowledge";
import { SourceLink } from "#/components/ontology/knowledge.tsx";
import {
	connectionLabel,
	EntityIcon,
} from "#/components/ontology/ontology-graph.tsx";
import { Button } from "#/components/ui/button.tsx";
import { NativeSelect } from "#/components/ui/native-select.tsx";
import { ontologyLink } from "#/lib/links.ts";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function SourceList({
	sources,
	selected,
	onClear,
}: {
	sources: KnowledgeSource[];
	selected?: Connection;
	onClear: () => void;
}) {
	const workspace = useWorkspace();
	return (
		<>
			{selected && (
				<Button
					variant="ghost"
					type="button"
					className="mb-1 h-auto w-full justify-between gap-2 rounded-lg bg-muted p-2.5 text-left text-xs whitespace-normal [overflow-wrap:anywhere] pointer-coarse:h-auto"
					onClick={onClear}
				>
					{connectionLabel(selected)} <XIcon className="size-4 shrink-0" />
					<span className="sr-only">Clear connection</span>
				</Button>
			)}
			{sources.map((source) => (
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
									{...ontologyLink(workspace.slug, {
										kind: concept.kind,
										key: concept.key,
									})}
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
	);
}

export function EntityList({
	entities,
	center,
	kind,
	onChange,
}: {
	entities: Entity[];
	center?: Entity;
	kind: string;
	onChange: (value: string) => void;
}) {
	const workspace = useWorkspace();
	const kinds = Array.from(
		new Set(entities.map((entity) => entity.ref.kind)),
	).sort();

	return (
		<>
			<NativeSelect
				value={kind}
				onChange={(event) => onChange(event.target.value)}
				aria-label="Filter entities by type"
				className="mb-2 h-9 w-full rounded-lg bg-muted px-3 text-sm"
			>
				<option value="">All types</option>
				{kinds.map((item) => (
					<option key={item} value={item}>
						{item.charAt(0).toUpperCase() + item.slice(1)}
					</option>
				))}
			</NativeSelect>
			{entities
				.filter((node) => !kind || node.ref.kind === kind)
				.map((node) => (
					<Link
						key={node.id}
						{...ontologyLink(workspace.slug, node.ref)}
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
	);
}
