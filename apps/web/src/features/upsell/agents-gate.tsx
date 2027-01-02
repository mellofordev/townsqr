import type { AgentKind } from "@townsqr/contract/agents";
import type { Workspace } from "@townsqr/contract/workspace";
import { AgentLogo } from "#/components/agent-logo.tsx";
import { currentNeed, details, OfferAction } from "./offer.tsx";
import { UpsellDialog } from "./upsell-dialog.tsx";
import { useOffer } from "./use-offer.ts";

const products: AgentKind[] = ["claude-code", "codex"];
const titles = {
	download: "Get the app to bring your agents",
	update: "Update the app to bring your agents",
	setup: "Bring your first agent",
};

// What stays on the page once the dialog is closed: the same next step.
export function AgentsGate({ workspace }: { workspace: Workspace }) {
	const offer = useOffer(true);
	const need = currentNeed();
	return (
		<div className="m-auto grid max-w-md justify-items-center px-6 pb-[8vh] text-center">
			<div aria-hidden="true" className="mb-5 flex gap-2.5">
				{products.map((kind) => (
					<span
						key={kind}
						className="grid size-12 place-items-center rounded-[0.875rem] bg-card shadow-[0_0_0_1px_var(--panel-ring),0_2px_8px_rgb(0_0_0/0.06)]"
					>
						<AgentLogo kind={kind} className="size-7" />
					</span>
				))}
			</div>
			<h2 className="text-lg font-semibold tracking-[-0.02em] text-balance">
				{titles[need]}
			</h2>
			<p className="mt-1 mb-5 text-sm text-pretty text-muted-foreground">
				{details[need]}
			</p>
			<OfferAction workspace={workspace} />
			<UpsellDialog workspace={workspace} {...offer} />
		</div>
	);
}
