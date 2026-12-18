import { UserPlusIcon, XIcon } from "@phosphor-icons/react";
import { useId, useRef, useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import type { WorkspaceMember as Member } from "#/types/access.ts";
import type { ChannelGrant } from "#/types/model.ts";
import type { Channel } from "#/types/workspace.ts";

export type Grant = Pick<ChannelGrant, "memberId" | "granted">;

// Keep newly revealed controls reachable when editing the last row of the card.
function revealControls(node: HTMLElement | null) {
	node?.scrollIntoView?.({ block: "nearest" });
}

export function ChannelMembers({
	channel,
	members,
	pending,
	saving,
	onChange,
}: {
	channel: Channel;
	members: Member[];
	pending: Grant[];
	saving: boolean;
	onChange: (change: Grant) => void;
}) {
	const [open, setOpen] = useState(false);
	const [filter, setFilter] = useState("");
	const id = useId();
	const button = useRef<HTMLButtonElement>(null);
	const pendingByMember = new Map(
		pending.map((change) => [change.memberId, change.granted]),
	);
	const selected = members.filter(
		(m) => pendingByMember.get(m.id) ?? m.channelIds.includes(channel.id),
	);
	const ids = new Set(selected.map((m) => m.id));
	const term = filter.trim().toLowerCase();
	const matches = term
		? members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(term))
		: members;
	function close() {
		setOpen(false);
		setFilter("");
		button.current?.focus();
	}
	return (
		<div
			ref={saving ? revealControls : undefined}
			className="-mt-1.5 scroll-mb-16 pb-4 sm:pl-6"
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-sm text-muted-foreground">
					{members.length
						? "Owners and admins always have access."
						: "This workspace only has owners and admins. They always have access."}
				</p>
				{members.length > 0 && (
					<Button
						ref={button}
						variant="outline"
						size="sm"
						aria-expanded={open}
						aria-controls={open ? id : undefined}
						aria-label={
							open
								? `Close members for #${channel.name}`
								: `Add members to #${channel.name}`
						}
						onClick={() => (open ? close() : setOpen(true))}
					>
						{open ? (
							<>
								<XIcon />
								Close
							</>
						) : (
							<>
								<UserPlusIcon />
								Add members
							</>
						)}
					</Button>
				)}
			</div>
			{open ? (
				<fieldset
					ref={revealControls}
					id={id}
					className="mt-3 min-w-0 scroll-mb-20"
					onKeyDown={(e) => {
						if (e.key === "Escape") {
							e.preventDefault();
							close();
						}
					}}
				>
					<legend className="sr-only">Members of #{channel.name}</legend>
					{members.length > 5 && (
						<Input
							type="search"
							aria-label="Find members"
							placeholder="Find by name or email"
							className="mb-2 h-8"
							value={filter}
							onChange={(e) => setFilter(e.target.value)}
						/>
					)}
					<div className="max-h-60 overflow-y-auto overscroll-contain">
						{matches.map((m) => (
							<label
								key={m.id}
								className="ui-row flex min-h-12 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5"
							>
								<Avatar name={m.name} image={m.image} small />
								<span className="min-w-0 flex-1">
									<span className="block truncate font-medium">{m.name}</span>
									<span className="block truncate text-xs text-muted-foreground">
										{m.email}
									</span>
								</span>
								<input
									type="checkbox"
									className="size-4 shrink-0 accent-foreground"
									checked={ids.has(m.id)}
									disabled={saving}
									aria-disabled={pendingByMember.has(m.id)}
									onChange={(e) => {
										if (!pendingByMember.has(m.id))
											onChange({ memberId: m.id, granted: e.target.checked });
									}}
								/>
							</label>
						))}
						{!matches.length && (
							<p className="p-2 text-muted-foreground">No members found.</p>
						)}
					</div>
				</fieldset>
			) : (
				!!selected.length && (
					<div className="mt-3 flex flex-wrap gap-1.5">
						{selected.slice(0, 5).map((m) => (
							<span
								key={m.id}
								className="flex max-w-full items-center gap-1.5 rounded-full bg-muted py-0.5 pr-0.5 pl-1"
							>
								<Avatar
									name={m.name}
									image={m.image}
									small
									className="size-5"
								/>
								<span className="truncate">{m.name}</span>
								<Button
									variant="ghost"
									size="icon-xs"
									disabled={pendingByMember.has(m.id)}
									aria-label={`Remove ${m.email} from #${channel.name}`}
									onClick={() => onChange({ memberId: m.id, granted: false })}
								>
									<XIcon />
								</Button>
							</span>
						))}
						{selected.length > 5 && (
							<Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
								+{selected.length - 5} more
							</Button>
						)}
					</div>
				)
			)}
		</div>
	);
}
