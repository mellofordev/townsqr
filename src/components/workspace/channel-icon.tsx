import { HashIcon, LockSimpleIcon } from "@phosphor-icons/react";
import type { Channel } from "#/types/workspace.ts";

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
