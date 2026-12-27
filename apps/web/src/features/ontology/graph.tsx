import { Link } from "@tanstack/react-router";
import { type GraphEdge, relationLabel } from "@townsqr/client/ontology";
import type { OntologyNode } from "@townsqr/contract/ontology";
import { plainText } from "@townsqr/contract/rich-text";
import { useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { ontologyLink } from "#/lib/links.ts";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";
import { KindIcon, StatusBadge } from "./node-item.tsx";

export function graphLimit(space: number) {
	if (space < 355) return 5;
	return space < 460 ? 7 : 10;
}

function position(index: number, count: number) {
	const angle = (index * 2 * Math.PI) / Math.max(count, 1) - Math.PI / 2;
	return { x: 50 + Math.cos(angle) * 40, y: 50 + Math.sin(angle) * 40 };
}

const tones: Record<string, string> = {
	answers: "stroke-emerald-500",
	resolves: "stroke-emerald-500",
	supersedes: "stroke-zinc-400",
	contradicts: "stroke-rose-500",
	duplicates: "stroke-amber-500",
	follows_up: "stroke-blue-500",
};

function snippet(node: OntologyNode) {
	const text = plainText(node.text) || "Attachment";
	return text.length > 90 ? `${text.slice(0, 90)}…` : text;
}

function caption(
	shown: GraphEdge[],
	edges: GraphEdge[],
	highlighted?: GraphEdge,
) {
	if (highlighted)
		return `${relationLabel(highlighted.type, highlighted.incoming)} · ${highlighted.node.author.name}: ${snippet(highlighted.node)}`;
	if (!shown.length)
		return "No connections yet. Links appear as the workspace replies, answers and refers back.";
	const total = edges.length > shown.length ? ` of ${edges.length}` : "";
	const noun = edges.length === 1 ? "message" : "messages";
	return `${shown.length}${total} connected ${noun} · dashed lines were inferred`;
}

export function NeighborhoodGraph({
	center,
	edges,
	limit,
}: {
	center: OntologyNode;
	edges: GraphEdge[];
	limit: number;
}) {
	const workspace = useWorkspace();
	const [hover, setHover] = useState<string>();
	const shown = edges.slice(0, limit);
	const highlighted = shown.find((edge) => edge.node.id === hover);
	return (
		<div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[radial-gradient(var(--input)_0.8px,transparent_0.8px)] bg-size-[18px_18px]">
			<div className="absolute inset-0 grid place-items-center px-12 pt-6 pb-16">
				<div className="relative h-full max-h-[34rem] w-full max-w-[42rem]">
					<svg
						viewBox="0 0 100 100"
						preserveAspectRatio="none"
						fill="none"
						aria-hidden="true"
						className="absolute inset-0 size-full overflow-visible"
					>
						{shown.map((edge, i) => {
							const point = position(i, shown.length);
							return (
								<line
									key={edge.node.id}
									x1={50}
									y1={50}
									x2={point.x}
									y2={point.y}
									vectorEffect="non-scaling-stroke"
									strokeWidth={edge.node.id === hover ? 2.5 : 1.5}
									strokeDasharray={edge.derived ? "4 4" : undefined}
									className={cn(
										tones[edge.type] ?? "stroke-foreground/25",
										hover && edge.node.id !== hover && "opacity-30",
									)}
								/>
							);
						})}
					</svg>
					<div className="absolute top-1/2 left-1/2 w-[min(17rem,46%)] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover p-3 text-sm shadow-sm ring-1 ring-border">
						<div className="flex min-w-0 items-center gap-2">
							<Avatar
								name={center.author.name}
								image={
									center.author.memberId === null
										? undefined
										: center.author.image
								}
								small
							/>
							<span className="min-w-0 flex-1 truncate font-semibold">
								{center.author.name}
							</span>
							<StatusBadge status={center.status} />
						</div>
						<p className="mt-1.5 line-clamp-4 whitespace-pre-wrap [overflow-wrap:anywhere]">
							{snippet(center)}
						</p>
						<p className="mt-1 truncate text-xs text-muted-foreground">
							#{center.channel.name}
						</p>
					</div>
					{shown.map((edge, i) => {
						const point = position(i, shown.length);
						const label = relationLabel(edge.type, edge.incoming);
						return (
							<Link
								key={edge.node.id}
								{...ontologyLink(workspace.slug, edge.node.id)}
								aria-label={`${label}: ${edge.node.author.name}, ${snippet(edge.node)}`}
								onMouseEnter={() => setHover(edge.node.id)}
								onMouseLeave={() => setHover(undefined)}
								onFocus={() => setHover(edge.node.id)}
								onBlur={() => setHover(undefined)}
								style={{ left: `${point.x}%`, top: `${point.y}%` }}
								className="group absolute grid -translate-x-1/2 -translate-y-1/2 justify-items-center rounded-full outline-none"
							>
								<span
									className={cn(
										"relative grid size-10 place-items-center rounded-full bg-popover shadow-[0_0_0_4px_var(--feed)] ring-1 ring-border group-hover:ring-2 group-hover:ring-foreground/40 group-focus-visible:ring-2 group-focus-visible:ring-ring",
										edge.node.status === "superseded" && "opacity-60",
									)}
								>
									<Avatar
										name={edge.node.author.name}
										image={
											edge.node.author.memberId === null
												? undefined
												: edge.node.author.image
										}
										className="size-full text-[11px]"
									/>
									<span className="absolute -right-1 -bottom-1 grid size-4.5 place-items-center rounded-full bg-popover ring-1 ring-border">
										<KindIcon node={edge.node} className="size-2.5" />
									</span>
								</span>
								<span className="mt-1 max-w-28 truncate rounded bg-(--feed) px-1 text-[11px] leading-4 font-medium text-muted-foreground first-letter:uppercase">
									{label}
								</span>
							</Link>
						);
					})}
				</div>
			</div>
			<p
				className="pointer-events-none absolute inset-x-3 bottom-3 line-clamp-2 rounded bg-(--feed) px-1 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]"
				aria-live="polite"
			>
				{caption(shown, edges, highlighted)}
			</p>
		</div>
	);
}
