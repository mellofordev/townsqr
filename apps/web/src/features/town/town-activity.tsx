import { IncomingRing } from "#/features/town/ring.tsx";
import { TownBar } from "#/features/town/town-bar.tsx";
import { cn } from "#/lib/utils.ts";

export function TownActivity({
	className,
	onNavigate,
}: {
	className?: string;
	onNavigate?: () => void;
}) {
	return (
		<div className={cn("grid shrink-0 gap-2 empty:hidden", className)}>
			<IncomingRing onJoin={onNavigate} />
			<TownBar onOpen={onNavigate} />
		</div>
	);
}
