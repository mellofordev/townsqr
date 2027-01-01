import { useNavigate } from "@tanstack/react-router";
import { useContext } from "react";
import { Button } from "#/components/ui/button.tsx";
import { LeaveControl, MuteControl } from "#/features/town/controls.tsx";
import { TownMark, townState } from "#/features/town/town-mark.tsx";
import { type Call, CallContext } from "#/features/town/use-call.ts";
import { postLink } from "#/lib/links.ts";
import { useWorkspace } from "#/store/workspace.ts";

export function townStatus(call: Call) {
	if (!call.self) return "Connecting…";
	if (call.health.poor) return "Poor connection";
	if (call.video?.local.screen) return "Sharing screen";
	if (call.peers.length === 1) return "Waiting for others";
	return `${call.peers.length} people here`;
}

export function TownBar({ onOpen }: { onOpen?: () => void }) {
	const call = useContext(CallContext);
	const workspace = useWorkspace();
	const navigate = useNavigate();
	if (!call?.channel || call.cardVisible || call.expanded) return null;
	const { channel, postId } = call;
	const name =
		workspace.channels.find((item) => item.id === channel.id)?.name ??
		channel.name;
	function open() {
		onOpen?.();
		if (call?.reveal() || !postId) return;
		void navigate(postLink(workspace.slug, null, postId));
	}
	return (
		<section aria-label="Town" className="ui-town-card flex items-center p-1">
			<button
				type="button"
				onClick={open}
				disabled={!postId}
				aria-label={`Go to the Town in #${name}`}
				className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 text-left outline-none enabled:hover:bg-foreground/[0.04] focus-visible:ring-2 focus-visible:ring-ring/50"
			>
				<TownMark state={townState(call)} />
				<span className="min-w-0">
					<span className="block truncate text-sm font-medium">#{name}</span>
					<span
						className="block truncate text-xs text-muted-foreground"
						aria-live="polite"
					>
						{townStatus(call)}
					</span>
				</span>
			</button>
			{call.self ? (
				<>
					<MuteControl call={call} size="sm" quiet />
					<LeaveControl call={call} compact />
				</>
			) : (
				<Button
					variant="ghost"
					size="sm"
					className="text-muted-foreground"
					onClick={call.leave}
				>
					Cancel
				</Button>
			)}
		</section>
	);
}
