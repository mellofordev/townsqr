import { useMutation } from "@tanstack/react-query";
import { channelName, workspaceName } from "@townsqr/contract/workspace";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { SettingsRow } from "#/components/settings/layout.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";

const nameSchemas = {
	display: z.string().trim().min(1).max(80),
	workspace: workspaceName,
	channel: channelName,
};

export function NameForm({
	value,
	kind = "display",
	onSave,
}: {
	value: string;
	kind?: "display" | "workspace" | "channel";
	onSave: (name: string) => Promise<void>;
}) {
	const channel = kind === "channel";
	const label = {
		display: "Display name",
		workspace: "Workspace name",
		channel: "Channel name",
	}[kind];
	const [draft, setDraft] = useState<string>();
	const save = useMutation({
		mutationFn: (name: string) =>
			toast
				.promise(onSave(name), {
					loading: `Saving ${label.toLowerCase()}…`,
					success: `${label} updated.`,
					error: channel
						? "Could not save this name. Try a different channel name."
						: "Could not save your changes. Try again.",
				})
				.unwrap(),
		onSuccess: () => setDraft(undefined),
	});
	const name = draft ?? value;
	const { data: trimmed } = nameSchemas[kind].safeParse(name);
	const disabled = save.isPending || trimmed === undefined || trimmed === value;
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				if (!disabled) save.mutate(trimmed);
			}}
		>
			<SettingsRow
				title={
					<Label className="text-md leading-5" htmlFor="settings-name">
						{label}
					</Label>
				}
				description={
					channel && (
						<span id="channel-name-hint">
							Renaming this channel can change its link.
						</span>
					)
				}
			>
				<div className="flex w-full min-w-0 items-center gap-2.5 sm:max-w-[24rem]">
					<Input
						id="settings-name"
						value={name}
						aria-describedby={channel ? "channel-name-hint" : undefined}
						onChange={(e) => setDraft(e.target.value)}
						required
						maxLength={channel ? 40 : 80}
						readOnly={save.isPending}
					/>
					<Button type="submit" loading={save.isPending} disabled={disabled}>
						Save changes
					</Button>
				</div>
			</SettingsRow>
		</form>
	);
}
