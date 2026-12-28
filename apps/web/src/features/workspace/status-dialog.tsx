import type { CustomStatus } from "@townsqr/contract/presence";
import { useState } from "react";
import {
	CaretDownIcon,
	CheckIcon,
	SmileyIcon,
	XIcon,
} from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog.tsx";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover.tsx";
import { useSetPresence } from "./use-set-presence.ts";

const minute = 60_000;
const hour = 60 * minute;

const durations = {
	never: "Don’t clear",
	"30m": "30 minutes",
	"1h": "1 hour",
	"4h": "4 hours",
	today: "Today",
	week: "This week",
} as const;
type Duration = keyof typeof durations;

function clearAt(duration: Duration, now = new Date()) {
	if (duration === "never") return null;
	if (duration === "30m") return now.getTime() + 30 * minute;
	if (duration === "1h") return now.getTime() + hour;
	if (duration === "4h") return now.getTime() + 4 * hour;
	const end = new Date(now);
	end.setHours(23, 59, 59, 999);
	if (duration === "week")
		end.setDate(end.getDate() + ((7 - end.getDay()) % 7));
	return end.getTime();
}

const presets: { emoji: string; text: string; duration: Duration }[] = [
	{ emoji: "🗓️", text: "In a meeting", duration: "1h" },
	{ emoji: "🎧", text: "Focusing", duration: "4h" },
	{ emoji: "🚌", text: "Commuting", duration: "30m" },
	{ emoji: "🤒", text: "Out sick", duration: "today" },
	{ emoji: "🌴", text: "On vacation", duration: "never" },
	{ emoji: "🏡", text: "Working remotely", duration: "today" },
];

const emojis = [
	"💬",
	"🗓️",
	"🎧",
	"🚌",
	"🤒",
	"🌴",
	"🏡",
	"☕",
	"🍽️",
	"✈️",
	"🎯",
	"🔥",
	"🚀",
	"💻",
	"📚",
	"🧠",
	"🎉",
	"😴",
	"🏃",
	"🎮",
	"👶",
	"🛠️",
	"⛔",
	"✅",
];

export function StatusDialog({
	status,
	open,
	onOpenChange,
}: {
	status: CustomStatus | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const [emoji, setEmoji] = useState(status?.emoji ?? null);
	const [text, setText] = useState(status?.text ?? "");
	const [duration, setDuration] = useState<Duration>(
		status?.clearAt ? "today" : "never",
	);
	const [picking, setPicking] = useState(false);
	const save = useSetPresence();

	function reset() {
		setEmoji(status?.emoji ?? null);
		setText(status?.text ?? "");
		setDuration(status?.clearAt ? "today" : "never");
	}

	function submit(next: CustomStatus | null) {
		save.mutate({ status: next }, { onSuccess: () => onOpenChange(false) });
	}

	const trimmed = text.trim();
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (next) reset();
				onOpenChange(next);
			}}
		>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Set a status</DialogTitle>
				</DialogHeader>
				<form
					className="grid gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (!trimmed) return submit(null);
						submit({ emoji, text: trimmed, clearAt: clearAt(duration) });
					}}
				>
					<div className="relative">
						<Label htmlFor="status-text" className="sr-only">
							Status
						</Label>
						<Popover open={picking} onOpenChange={setPicking}>
							<PopoverTrigger
								render={
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label={emoji ? `Emoji ${emoji}` : "Choose an emoji"}
										className="absolute top-1/2 left-1 -translate-y-1/2 text-base text-muted-foreground"
									/>
								}
							>
								{emoji ?? <SmileyIcon className="size-4" />}
							</PopoverTrigger>
							<PopoverContent
								align="start"
								className="grid w-auto grid-cols-6 gap-0.5"
							>
								{emojis.map((item) => (
									<Button
										key={item}
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label={item}
										aria-pressed={item === emoji}
										className="text-base aria-pressed:bg-(--workspace-selected)"
										onClick={() => {
											setEmoji(item);
											setPicking(false);
										}}
									>
										{item}
									</Button>
								))}
							</PopoverContent>
						</Popover>
						<Input
							id="status-text"
							autoFocus
							autoComplete="off"
							maxLength={100}
							placeholder="What’s your status?"
							className="h-10 pr-9 pl-10"
							value={text}
							onChange={(event) => {
								setText(event.target.value);
								if (event.target.value && !emoji) setEmoji("💬");
							}}
						/>
						{(text || emoji) && (
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								aria-label="Clear"
								className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground"
								onClick={() => {
									setText("");
									setEmoji(null);
								}}
							>
								<XIcon />
							</Button>
						)}
					</div>
					{!trimmed && (
						<div className="grid gap-0.5">
							{presets.map((preset) => (
								<button
									key={preset.text}
									type="button"
									className="ui-row flex h-9 items-center gap-3 rounded-lg px-2 text-left text-sm outline-none hover:bg-(--workspace-hover) focus-visible:ring-2 focus-visible:ring-ring/50"
									onClick={() => {
										setEmoji(preset.emoji);
										setText(preset.text);
										setDuration(preset.duration);
									}}
								>
									<span
										aria-hidden="true"
										className="w-5 text-center text-base"
									>
										{preset.emoji}
									</span>
									<span className="font-medium">{preset.text}</span>
									<span className="text-muted-foreground">
										— {durations[preset.duration]}
									</span>
								</button>
							))}
						</div>
					)}
					{trimmed && (
						<div className="flex items-center justify-between gap-3">
							<span className="text-sm font-medium">Clear after</span>
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											type="button"
											variant="ghost"
											size="sm"
											className="-mr-2 text-muted-foreground"
											aria-label={`Clear after: ${durations[duration]}`}
										/>
									}
								>
									{durations[duration]}
									<CaretDownIcon className="size-3" />
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end" aria-label="Clear after">
									<DropdownMenuRadioGroup
										value={duration}
										onValueChange={(next: Duration) => setDuration(next)}
									>
										{Object.entries(durations).map(([value, label]) => (
											<DropdownMenuRadioItem
												key={value}
												value={value}
												closeOnClick
											>
												<span className="flex-1">{label}</span>
												{value === duration && <CheckIcon weight="bold" />}
											</DropdownMenuRadioItem>
										))}
									</DropdownMenuRadioGroup>
								</DropdownMenuContent>
							</DropdownMenu>
						</div>
					)}
					<div className="flex items-center justify-end gap-2">
						{status && (
							<Button
								type="button"
								variant="ghost"
								className="mr-auto"
								disabled={save.isPending}
								onClick={() => submit(null)}
							>
								Clear status
							</Button>
						)}
						<Button
							type="submit"
							loading={save.isPending}
							disabled={!trimmed && !status}
						>
							Save
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}
