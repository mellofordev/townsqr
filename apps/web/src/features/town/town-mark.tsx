import { type CSSProperties, useState } from "react";
import type { Call } from "#/features/town/use-call.ts";
import { cn } from "#/lib/utils.ts";

export type TownState =
	| "connecting"
	| "waiting"
	| "active"
	| "talking"
	| "poor";

const colors: Record<TownState, string> = {
	connecting: "text-muted-foreground",
	waiting: "text-sky-600 dark:text-sky-400",
	active: "text-emerald-600 dark:text-emerald-400",
	talking: "text-emerald-600 dark:text-emerald-400",
	poor: "text-amber-600 dark:text-amber-400",
};

const rings = [-90, 30, 150];

export function townState(
	call: Pick<Call, "self" | "peers" | "health">,
): TownState {
	if (!call.self) return "connecting";
	if (call.health.poor) return "poor";
	if (call.peers.length === 1) return "waiting";
	return call.health.talking ? "talking" : "active";
}

export function TownMark({
	state,
	className,
}: {
	state: TownState;
	className?: string;
}) {
	// Every motion starts and ends with the rings at rest, so a running one
	// finishes its cycle before the next begins.
	const [motion, setMotion] = useState(state);
	if (motion === "active" && state !== "active") setMotion(state);
	return (
		<span
			aria-hidden="true"
			data-motion={motion}
			onAnimationIteration={() => setMotion(state)}
			className={cn(
				"ui-town-mark relative block size-7 shrink-0 transition-colors duration-300",
				colors[state],
				className,
			)}
		>
			{rings.map((angle) => (
				<span
					key={angle}
					style={{ "--angle": `${angle}deg` } as CSSProperties}
				/>
			))}
		</span>
	);
}
