import { GraphIcon } from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ontologyCatchUpOptions } from "@townsqr/client/ontology";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect, useRef } from "react";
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
