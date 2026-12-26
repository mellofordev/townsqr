import type { Channel } from "@townsqr/contract/workspace";
import { HashIcon, LockSimpleIcon } from "#/components/icons.tsx";

export function ChannelIcon({
	channel,
	className,
}: {
	channel?: Channel;
	className?: string;
}) {
	return channel?.restricted ? (
		<>
			<LockSimpleIcon className={className} />
			<span className="sr-only">Restricted channel</span>
		</>
	) : (
		<HashIcon className={className} />
	);
}
