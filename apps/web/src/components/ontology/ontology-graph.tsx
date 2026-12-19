import {
	ArrowsOutSimpleIcon,
	CheckCircleIcon,
	CubeIcon,
	HashIcon,
	MinusIcon,
	PlusIcon,
	TagIcon,
	UserIcon,
	UsersThreeIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { Connection, Entity } from "@townsqr/client/ontology-graph";
import { useRef, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import { ontologyLink } from "#/lib/links.ts";
import { cn } from "#/lib/utils.ts";
import { useWorkspace } from "#/store/workspace.ts";

const kinds = {
	project: {
		icon: CubeIcon,
		color: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
	},
	team: {
		icon: UsersThreeIcon,
		color:
			"bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
	},
	topic: {
		icon: TagIcon,
		color: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
	},
	decision: {
		icon: CheckCircleIcon,
		color:
			"bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
	},
	channel: {
		icon: HashIcon,
		color: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
	},
	person: {
		icon: UserIcon,
		color: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
	},
};

export function EntityIcon({
	node,
	className,
}: {
	node: Entity;
	className?: string;
}) {
	const { icon: Icon, color } = kinds[node.ref.kind];
	return (
		<span
			className={cn(
				"grid size-8 shrink-0 place-items-center overflow-hidden rounded-full ring-1 ring-inset ring-foreground/5",
				color,
				className,
			)}
		>
			{node.image ? (
				<img alt="" src={node.image} className="size-full object-cover" />
			) : (
				<Icon className="size-1/2" weight="bold" />
			)}
		</span>
	);
}

export function connectionLabel(edge: Connection) {
	return `${edge.from.label} ${edge.relation} ${edge.to.label}`;
}

function position(index: number, count: number) {
	if (count === 2) return { x: index ? 76 : 24, y: 50 };
	if (count === 3) {
		if (index === 0) return { x: 50, y: 18 };
		return { x: index === 1 ? 22 : 78, y: 76 };
	}
	if (index === 0) return { x: 50, y: 50 };
	const angle = ((index - 1) * 2 * Math.PI) / (count - 1) - Math.PI / 2;
	return { x: 50 + Math.cos(angle) * 48, y: 50 + Math.sin(angle) * 48 };
}

// Bend chords that would otherwise pass through the center node and make
// two unrelated connections look like one straight line.
function edgePath(a: { x: number; y: number }, b: { x: number; y: number }) {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const x = (a.x + b.x) / 2;
	const y = (a.y + b.y) / 2;
	const bend = (x - 50) * dy > (y - 50) * dx ? 0.42 : -0.42;
	const segment =
		Math.hypot(dx, dy) > 85 ? `Q ${x + bend * dy} ${y - bend * dx}` : "L";
	return `M ${a.x} ${a.y} ${segment} ${b.x} ${b.y}`;
}

export function OntologyGraph({
	nodes,
	total,
	edges,
	focus,
	selected,
	onSelect,
}: {
	nodes: Entity[];
	total: number;
	edges: Connection[];
	focus?: Entity;
	selected?: Connection;
	onSelect: (edge: Connection) => void;
}) {
	const workspace = useWorkspace();
	const [hover, setHover] = useState<string>();
	const [edgeHover, setEdgeHover] = useState<Connection>();
	const [zoom, setZoom] = useState(1);
	const viewport = useRef<HTMLDivElement>(null);
	const drag = useRef<{ x: number; y: number } | null>(null);
	const points = new Map(
		nodes.map((node, i) => [node.id, position(i, nodes.length)]),
	);
	const highlight = edgeHover ?? selected;

	function scale(value: number) {
		const panel = viewport.current;
		if (!panel) return;
		const x = (panel.scrollLeft + panel.clientWidth / 2) / zoom;
		const y = (panel.scrollTop + panel.clientHeight / 2) / zoom;
		setZoom(value);
		requestAnimationFrame(() => {
			panel.scrollLeft = x * value - panel.clientWidth / 2;
			panel.scrollTop = y * value - panel.clientHeight / 2;
		});
	}

	return (
		<div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[radial-gradient(var(--input)_0.8px,transparent_0.8px)] bg-size-[18px_18px]">
			<div
				ref={viewport}
				className={cn(
					"absolute inset-0 overflow-auto [scrollbar-width:none]",
					zoom > 1 && "cursor-grab active:cursor-grabbing",
				)}
				onPointerDown={(e) => {
					if (
						zoom <= 1 ||
						e.pointerType !== "mouse" ||
						e.button !== 0 ||
						(e.target as Element).closest('a,[role="button"]')
					)
						return;
					const panel = e.currentTarget;
					panel.setPointerCapture(e.pointerId);
					drag.current = {
						x: panel.scrollLeft + e.clientX,
						y: panel.scrollTop + e.clientY,
					};
				}}
				onPointerMove={(e) => {
					if (!drag.current) return;
					e.currentTarget.scrollLeft = drag.current.x - e.clientX;
					e.currentTarget.scrollTop = drag.current.y - e.clientY;
				}}
				onLostPointerCapture={() => {
					drag.current = null;
				}}
			>
				<div
					className="grid min-h-[18rem] place-items-center px-12 pt-8 pb-24 min-[1120px]:px-16 min-[1120px]:pt-16 min-[1120px]:pb-28"
					style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}
				>
					<div
						className="relative h-full w-full"
						style={{
							maxHeight: `${34 * zoom}rem`,
							maxWidth: `${40 * zoom}rem`,
						}}
					>
						<svg
							aria-label="Connections"
							viewBox="0 0 100 100"
							preserveAspectRatio="none"
							fill="none"
							className="absolute inset-0 size-full overflow-visible"
						>
							<title>Connections backed by shared posts</title>
							{edges.map((edge) => {
								const a = points.get(edge.from.id);
								const b = points.get(edge.to.id);
								if (!a || !b) return null;
								const path = edgePath(a, b);
								const prominent = highlight
									? highlight === edge
									: hover === edge.from.id || hover === edge.to.id;
								return (
									// biome-ignore lint/a11y/useSemanticElements: SVG connections need a line-shaped hit target and keyboard support.
									<g
										key={JSON.stringify([edge.from.id, edge.to.id])}
										role="button"
										tabIndex={0}
										aria-label={`Show sources for ${connectionLabel(edge)}`}
										className="group cursor-pointer outline-none"
										onClick={() => onSelect(edge)}
										onKeyDown={(e) => {
											if (e.key === "Enter" || e.key === " ") {
												e.preventDefault();
												onSelect(edge);
											}
										}}
										onMouseEnter={() => setEdgeHover(edge)}
										onMouseLeave={() => setEdgeHover(undefined)}
										onFocus={() => setEdgeHover(edge)}
										onBlur={() => setEdgeHover(undefined)}
									>
										<path
											d={path}
											vectorEffect="non-scaling-stroke"
											strokeWidth={Math.min(
												4,
												1 + Math.log2(edge.posts.size) * 0.8,
											)}
											className={cn(
												"stroke-foreground/20 group-focus-visible:stroke-blue-500",
												(highlight || hover) && "stroke-foreground/10",
												prominent && "stroke-blue-500",
											)}
										/>
										<path
											d={path}
											vectorEffect="non-scaling-stroke"
											stroke="transparent"
											strokeWidth={15}
										/>
									</g>
								);
							})}
						</svg>
						{nodes.map((node) => {
							const point = points.get(node.id);
							if (!point) return null;
							const active =
								focus === node ||
								highlight?.from === node ||
								highlight?.to === node;
							return (
								<Link
									key={node.id}
									{...ontologyLink(workspace.slug, node.ref)}
									aria-label={`Explore ${node.ref.kind} ${node.label}`}
									title={`${node.label} · ${node.ref.kind}`}
									onMouseEnter={() => setHover(node.id)}
									onMouseLeave={() => setHover(undefined)}
									onFocus={() => setHover(node.id)}
									onBlur={() => setHover(undefined)}
									style={{ left: `${point.x}%`, top: `${point.y}%` }}
									className="group absolute -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-4 focus-visible:ring-offset-background"
								>
									<EntityIcon
										node={node}
										className={cn(
											"size-10 shadow-[0_0_0_4px_var(--feed)] group-hover:ring-2 group-hover:ring-current/45 min-[1120px]:size-12",
											node === nodes[0] &&
												nodes.length !== 2 &&
												"size-12 min-[1120px]:size-15",
											active && "ring-2 ring-current",
										)}
									/>
									<span className="absolute top-[calc(100%+3px)] left-1/2 grid w-max max-w-[5.75rem] -translate-x-1/2 justify-items-center rounded-md bg-(--feed) px-1 text-center min-[1120px]:max-w-32">
										<span className="max-w-full truncate text-xs font-semibold min-[1120px]:text-sm">
											{node.label}
										</span>
										<span className="text-[11px] leading-4 text-muted-foreground capitalize">
											{node.ref.kind}
										</span>
									</span>
								</Link>
							);
						})}
					</div>
				</div>
			</div>
			<div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
				<span
					className="line-clamp-2 rounded bg-(--feed) px-1 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]"
					aria-live="polite"
				>
					{highlight
						? connectionLabel(highlight)
						: `${nodes.length}${total > nodes.length ? ` of ${total}` : ""} ${nodes.length === 1 ? "entity" : "entities"} · ${edges.length} ${edges.length === 1 ? "connection" : "connections"}`}
				</span>
				<div className="pointer-events-auto flex shrink-0 gap-0.5 rounded-full bg-popover p-1 shadow-sm ring-1 ring-border">
					<Button
						size="icon-sm"
						variant="ghost"
						aria-label="Zoom out"
						disabled={zoom <= 1}
						onClick={() => scale(zoom - 0.5)}
					>
						<MinusIcon />
					</Button>
					<Button
						size="icon-sm"
						variant="ghost"
						aria-label="Fit graph"
						onClick={() => scale(1)}
					>
						<ArrowsOutSimpleIcon />
					</Button>
					<Button
						size="icon-sm"
						variant="ghost"
						aria-label="Zoom in"
						disabled={zoom >= 3}
						onClick={() => scale(zoom + 0.5)}
					>
						<PlusIcon />
					</Button>
				</div>
			</div>
		</div>
	);
}
