import { memberDetail } from "@townsqr/client/agents";
import type {
	GrantChange,
	WorkspaceMember as Member,
} from "@townsqr/contract/access";
import type { Channel } from "@townsqr/contract/workspace";
import { useRef, useState } from "react";
import { Avatar } from "#/components/avatar.tsx";
import { TrashIcon, UserPlusIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Combobox,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxInput,
	ComboboxItem,
	ComboboxList,
	ComboboxTrigger,
} from "#/components/ui/combobox.tsx";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog.tsx";
import { cn } from "#/lib/utils.ts";
import { MemberDetail } from "./member-detail.tsx";

// Keep newly revealed controls reachable when editing the last row of the card.
function revealControls(node: HTMLElement | null) {
	node?.scrollIntoView?.({ block: "nearest" });
}

function MemberDetails({ member }: { member: Member }) {
	return (
		<>
			<Avatar
				name={member.name}
				image={member.image}
				agent={member.agent?.kind}
				small
			/>
			<span className="min-w-0 flex-1">
				<span className="block truncate font-medium">{member.name}</span>
				<span className="block truncate text-xs text-muted-foreground">
					<MemberDetail member={member} />
				</span>
			</span>
			{member.automatic && (
				<span className="text-xs text-muted-foreground capitalize">
					{member.role}
				</span>
			)}
		</>
	);
}

export function ChannelMembers({
	channel,
	members,
	pending,
	selected,
	saving,
	onChange,
}: {
	channel: Channel;
	members: Member[];
	pending: ReadonlyMap<string, boolean>;
	selected: Member[];
	saving: boolean;
	onChange: (change: GrantChange) => void;
}) {
	// Hold the button in place while the menu is open. Checkmarks and saves
	// update immediately, then the card shows the latest rows on dismissal.
	const [rowsAtOpen, setRowsAtOpen] = useState<Member[] | null>(null);
	const [removing, setRemoving] = useState<Member>();
	const addButton = useRef<HTMLButtonElement>(null);
	const rows = rowsAtOpen ?? selected;
	if (!members.length) return null;
	function requestRemoval(member: Member) {
		setRowsAtOpen(null);
		setRemoving(member);
	}
	return (
		<div
			ref={saving ? revealControls : undefined}
			className={cn(
				"-mt-1.5 flex scroll-mb-16 items-center gap-1.5 pb-4 sm:gap-2 sm:pl-6",
				rows.length > 1 && "flex-wrap",
			)}
		>
			{rows.length > 0 && (
				<ul className="contents" aria-label={`Members of #${channel.name}`}>
					{rows.map((member) => (
						<li key={member.id} className="flex min-w-0 max-w-full">
							{member.automatic ? (
								<span
									className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full bg-secondary pr-2.5 pl-1 font-medium text-secondary-foreground pointer-coarse:h-10"
									title={memberDetail(member)}
								>
									<Avatar
										name={member.name}
										image={member.image}
										agent={member.agent?.kind}
										small
									/>
									<span className="truncate">{member.name}</span>
									<span className="text-xs font-normal text-muted-foreground capitalize">
										{member.role}
									</span>
								</span>
							) : (
								<Button
									variant="secondary"
									className="max-w-full gap-2 pr-2.5 pl-1"
									title={memberDetail(member)}
									disabled={saving || pending.has(member.id)}
									aria-label={`Remove ${member.name} (${memberDetail(member)}) from #${channel.name}`}
									aria-haspopup="dialog"
									onClick={() => requestRemoval(member)}
								>
									<Avatar
										name={member.name}
										image={member.image}
										agent={member.agent?.kind}
										small
									/>
									<span className="truncate">{member.name}</span>
									<TrashIcon className="size-3.5 text-destructive opacity-0 group-hover/button:opacity-100 group-focus-visible/button:opacity-100 pointer-coarse:opacity-100" />
								</Button>
							)}
						</li>
					))}
				</ul>
			)}
			<Combobox
				multiple
				modal={false}
				open={rowsAtOpen !== null}
				autoHighlight
				items={members}
				value={selected}
				itemToStringLabel={(member) => `${member.name} ${memberDetail(member)}`}
				itemToStringValue={(member) => member.id}
				isItemEqualToValue={(a, b) => a.id === b.id}
				onOpenChange={(open) => setRowsAtOpen(open ? selected : null)}
				onValueChange={(next) => {
					const granted = next.length > selected.length;
					const previous = new Set(
						(granted ? selected : next).map((m) => m.id),
					);
					const changed = (granted ? next : selected).find(
						(m) => !previous.has(m.id),
					);
					if (
						!changed ||
						changed.automatic ||
						saving ||
						pending.has(changed.id)
					)
						return;
					if (!granted) return requestRemoval(changed);
					onChange({ memberId: changed.id, granted: true });
				}}
			>
				<ComboboxTrigger
					ref={addButton}
					render={<Button variant="outline" className="px-2 sm:px-2.5" />}
					aria-label={`Add members to #${channel.name}`}
				>
					<UserPlusIcon />
					Add members
				</ComboboxTrigger>
				<ComboboxContent aria-label={`Add members to #${channel.name}`}>
					<ComboboxInput
						aria-label="Find members"
						placeholder="Search by name or email"
					/>
					{/* Keep the search field stationary when filtering a menu above the button. */}
					<div
						className="min-h-0"
						style={{ height: `${Math.min(members.length, 5) * 3}rem` }}
					>
						<ComboboxEmpty className="text-center text-muted-foreground not-empty:py-4">
							No members found.
						</ComboboxEmpty>
						<ComboboxList className="max-h-full overflow-y-auto overscroll-contain">
							{(member: Member) => (
								<ComboboxItem
									key={member.id}
									value={member}
									disabled={
										member.automatic || saving || pending.has(member.id)
									}
									className="h-12"
								>
									<MemberDetails member={member} />
								</ComboboxItem>
							)}
						</ComboboxList>
					</div>
				</ComboboxContent>
			</Combobox>
			{removing && (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open) setRemoving(undefined);
					}}
				>
					<DialogContent
						showCloseButton={false}
						className="sm:max-w-sm"
						finalFocus={addButton}
					>
						<DialogHeader>
							<DialogTitle className="[overflow-wrap:anywhere]">
								Remove {removing.name} from #{channel.name}?
							</DialogTitle>
							<DialogDescription className="[overflow-wrap:anywhere]">
								{removing.email ?? removing.name} will lose access to this
								channel and stay in the workspace.
							</DialogDescription>
						</DialogHeader>
						<div className="flex flex-wrap justify-end gap-2">
							<Button variant="ghost" onClick={() => setRemoving(undefined)}>
								Cancel
							</Button>
							<Button
								variant="destructive"
								disabled={
									saving ||
									pending.has(removing.id) ||
									!selected.some((m) => m.id === removing.id && !m.automatic)
								}
								onClick={() => {
									onChange({ memberId: removing.id, granted: false });
									setRemoving(undefined);
								}}
							>
								Remove from channel
							</Button>
						</div>
					</DialogContent>
				</Dialog>
			)}
		</div>
	);
}
