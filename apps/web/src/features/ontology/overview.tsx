import { useMutation, useQuery } from "@tanstack/react-query";
import { ontologyCatchUpOptions } from "@townsqr/client/ontology";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect, useRef } from "react";
import { EmptyState, GraphArt } from "#/components/empty-state.tsx";
import { Button } from "#/components/ui/button.tsx";
import { api } from "#/lib/api.ts";
import { CatchUp } from "./results.tsx";

export function Overview({ workspace }: { workspace: Workspace }) {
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
	if (!catchUp.data.forYou.length)
		return (
			<EmptyState illustration={<GraphArt />} title="You’re all caught up">
				Every post, reply and file joins the ontology on its own. Replies,
				mentions and links to your messages show up here.
			</EmptyState>
		);
	return (
		<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
			<CatchUp data={catchUp.data} />
		</div>
	);
}
