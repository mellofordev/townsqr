import { BooksIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "#/components/ui/dialog.tsx";
import { Input } from "#/components/ui/input.tsx";
import { searchKnowledge } from "#/lib/knowledge.ts";
import type { PostId } from "#/lib/model.ts";
import { type Concept, conceptSpans } from "#/lib/ontology.ts";
import type { Workspace } from "#/lib/workspace.ts";

export function PostText({
	workspace,
	body,
}: {
	workspace?: Workspace;
	body: string;
}) {
	const [selected, setSelected] = useState<Concept>();
	const parts: ReactNode[] = [];
	let cursor = 0;
	for (const { start, end, concept } of conceptSpans(body)) {
		parts.push(body.slice(cursor, start));
		parts.push(
			workspace ? (
				<button
					key={start}
					type="button"
					title={concept.kind}
					className="ui-control relative z-10 inline rounded bg-foreground/[0.055] px-1 text-left font-medium hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring"
					aria-label={`Explore ${concept.kind} ${concept.label}`}
					onClick={() => setSelected(concept)}
				>
					{concept.label}
				</button>
			) : (
				concept.label
			),
		);
		cursor = end;
	}
	if (!cursor) return body;
	return (
		<>
			{parts}
			{body.slice(cursor)}
			{selected && workspace && (
				<Knowledge
					workspace={workspace}
					initial={selected}
					close={() => setSelected(undefined)}
				/>
			)}
		</>
	);
}

export function Knowledge({
	workspace,
	className,
	initial,
	close,
}: {
	workspace: Workspace;
	className?: string;
	initial?: Concept;
	close?: () => void;
}) {
	const [open, setOpen] = useState(!!initial);
	return (
		<Dialog
			open={open}
			onOpenChange={(value) => {
				setOpen(value);
				if (initial && !value) close?.();
			}}
		>
			{!initial && (
				<DialogTrigger className={className}>
					<BooksIcon />
					Knowledge
				</DialogTrigger>
			)}
			<DialogContent className="gap-3 sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Workspace knowledge</DialogTitle>
					<DialogDescription>
						Search posts and replies across your channels. Link a project, team,
						decision or topic in any post with{" "}
						<code className="text-foreground">[[project:Atlas]]</code>.
					</DialogDescription>
				</DialogHeader>
				<KnowledgeSearch
					initial={initial}
					workspace={workspace}
					onSelect={() => {
						setOpen(false);
						close?.();
					}}
				/>
			</DialogContent>
		</Dialog>
	);
}

function KnowledgeSearch({
	initial,
	workspace,
	onSelect,
}: {
	workspace: Workspace;
	initial?: Concept;
	onSelect: () => void;
}) {
	const [text, setText] = useState("");
	const [term, setTerm] = useState("");
	const [concept, setConcept] = useState<Concept | undefined>(initial);
	useEffect(() => {
		const timer = window.setTimeout(() => setTerm(text.trim()), 200);
		return () => window.clearTimeout(timer);
	}, [text]);
	const result = useInfiniteQuery({
		queryKey: [
			"knowledge",
			workspace.user.id,
			workspace.id,
			term,
			concept?.kind,
			concept?.key,
		],
		queryFn: ({ pageParam }) =>
			searchKnowledge({
				data: {
					organizationId: workspace.id,
					term,
					concept,
					before: pageParam,
				},
			}),
		initialPageParam: undefined as PostId | undefined,
		getNextPageParam: (last) => last.before,
		gcTime: 0,
	});
	const sources = result.data?.pages.flatMap((page) => page.sources) ?? [];
	return (
		<>
			<div className="relative">
				<MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
				<Input
					className="pl-9"
					type="search"
					aria-label="Search knowledge"
					placeholder="Search posts, people or channels"
					value={text}
					maxLength={120}
					onChange={(e) => setText(e.target.value)}
				/>
			</div>
			{concept && (
				<Button
					size="xs"
					className="max-w-full justify-self-start"
					variant="secondary"
					onClick={() => setConcept(undefined)}
				>
					<span className="truncate">
						{concept.kind} · {concept.label}
					</span>
					<XIcon />
					<span className="sr-only">Clear filter</span>
				</Button>
			)}
			<div
				key={JSON.stringify([term, concept])}
				className="-mx-2 h-[min(48dvh,26rem)] overflow-y-auto overscroll-contain"
				aria-busy={result.isFetching}
			>
				{result.isPending ? (
					<p className="p-3 text-muted-foreground">Searching…</p>
				) : result.isError ? (
					<Button variant="ghost" onClick={() => void result.refetch()}>
						Search failed. Try again
					</Button>
				) : (
					!sources.length && (
						<p className="p-3 text-muted-foreground">
							No matching posts or replies.
						</p>
					)
				)}
				{sources.map((item) => (
					<article
						key={item.id}
						className="grid gap-1 rounded-lg px-2 py-2.5 hover:bg-foreground/[0.035]"
					>
						<Link
							to="/channels/$channelId"
							params={{ channelId: item.inChannel.slug }}
							search={{ post: item.threadId }}
							hash={item.replyTo ? `comment-${item.id}` : undefined}
							onClick={onSelect}
							className="grid gap-1 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							<div className="truncate text-xs text-muted-foreground">
								<span className="font-semibold text-foreground">
									{item.authoredBy.name}
								</span>
								{item.replyTo ? " replied in " : " in "}#{item.inChannel.name} ·{" "}
								{item.createdAt.toLocaleDateString()}
							</div>
							<p className="line-clamp-3 whitespace-pre-wrap [overflow-wrap:anywhere]">
								<PostText body={item.body} />
							</p>
						</Link>
						{item.mentions.length > 0 && (
							<div className="mt-1 flex flex-wrap gap-1">
								{item.mentions.map((link) => (
									<Button
										key={`${link.kind}:${link.key}`}
										variant="secondary"
										size="xs"
										className="max-w-full"
										onClick={() => {
											setConcept(link);
											setText("");
											setTerm("");
										}}
									>
										<span className="truncate">
											{link.kind} · {link.label}
										</span>
									</Button>
								))}
							</div>
						)}
					</article>
				))}
				{result.hasNextPage && (
					<Button
						variant="ghost"
						disabled={result.isFetching}
						onClick={() => void result.fetchNextPage()}
					>
						Show older results
					</Button>
				)}
			</div>
		</>
	);
}
