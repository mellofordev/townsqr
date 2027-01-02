import { useMatches } from "@tanstack/react-router";
import type { AgentKind } from "@townsqr/contract/agents";
import type { Workspace } from "@townsqr/contract/workspace";
import { useState } from "react";
import { AgentLogo } from "#/components/agent-logo.tsx";
import { XIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useWorkers } from "#/features/sessions/use-sessions.ts";
import { inDesktopApp } from "#/lib/desktop.ts";
import { UpsellDialog } from "./upsell-dialog.tsx";

const dismissedKey = "townsqr:upsell-dismissed";
const products: AgentKind[] = ["claude-code", "codex"];

function wasDismissed() {
	try {
		return localStorage.getItem(dismissedKey) !== null;
	} catch {
		return false;
	}
}

// In the browser's sidebar, until someone has an agent or closes it.
export function UpsellCard({ workspace }: { workspace: Workspace }) {
	const [dismissed, setDismissed] = useState(wasDismissed);
	if (inDesktopApp || window.townsqrDesktop || dismissed) return null;
	return (
		<Offer
			workspace={workspace}
			dismiss={() => {
				setDismissed(true);
				try {
					localStorage.setItem(dismissedKey, "1");
				} catch {}
			}}
		/>
	);
}

function Offer({
	workspace,
	dismiss,
}: {
	workspace: Workspace;
	dismiss: () => void;
}) {
	const [open, setOpen] = useState(false);
	const { agents, isPending } = useWorkers(workspace);
	// That page makes the same offer itself.
	const offeredThere = useMatches({
		select: (matches) =>
			matches.at(-1)?.routeId === "/$workspace/agents/{-$sessionId}",
	});
	if (isPending || agents.length || offeredThere) return null;
	return (
		<aside
			aria-label="Desktop app"
			className="relative mt-2 shrink-0 rounded-xl bg-(--feed) p-3 shadow-[inset_0_0_0_1px_var(--panel-ring)] max-md:hidden"
		>
			<div aria-hidden="true" className="mb-2 flex">
				{products.map((kind) => (
					<span
						key={kind}
						className="grid size-7 place-items-center rounded-full bg-(--feed) shadow-[0_0_0_1px_var(--border)] not-first:-ml-1.5"
					>
						<AgentLogo kind={kind} className="size-4" />
					</span>
				))}
			</div>
			<p className="text-sm font-medium">Bring your agents</p>
			<p className="mt-0.5 text-xs text-pretty text-muted-foreground">
				Get the desktop app to add Claude Code and Codex.
			</p>
			<Button
				size="sm"
				variant="outline"
				className="mt-2.5 w-full"
				onClick={() => setOpen(true)}
			>
				Get the app
			</Button>
			<Button
				size="icon-xs"
				variant="ghost"
				aria-label="Dismiss"
				className="absolute top-2 right-2 text-muted-foreground"
				onClick={dismiss}
			>
				<XIcon />
			</Button>
			<UpsellDialog workspace={workspace} open={open} onOpenChange={setOpen} />
		</aside>
	);
}
