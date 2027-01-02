import { maxBodyLength } from "@townsqr/contract/model";
import { includesMention, type Mention } from "@townsqr/contract/posts";
import type { Workspace } from "@townsqr/contract/workspace";
import { type ReactNode, useRef, useState } from "react";
import { ArrowUpIcon, StopIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { RichEditor } from "#/features/composer/rich-editor.tsx";
import type { Worker } from "./use-sessions.ts";

export type Message = { body: string; mentions: Mention[] };

export function SessionComposer({
	workspace,
	agents,
	placeholder,
	tools,
	disabled = false,
	onSend,
	onStop,
}: {
	workspace: Workspace;
	agents: readonly Worker[];
	placeholder: string;
	tools: ReactNode;
	disabled?: boolean;
	// Resolves to whether it was sent. A draft that was not stays.
	onSend: (message: Message) => Promise<boolean>;
	// Present while an agent works.
	onStop?: () => void;
}) {
	const [body, setBody] = useState("");
	const [people, setPeople] = useState<Mention[]>([]);
	const [isPending, setPending] = useState(false);
	const field = useRef<HTMLElement>(null);
	const empty = !body.trim();
	const blocked = disabled || empty || isPending || body.length > maxBodyLength;

	async function submit() {
		if (blocked) return;
		setPending(true);
		const mentions = people.filter((person) => includesMention(body, person));
		const sent = await onSend({ body, mentions });
		setPending(false);
		if (!sent) return;
		setBody("");
		setPeople([]);
		requestAnimationFrame(() => field.current?.focus());
	}

	return (
		<form
			className="ui-control rounded-2xl bg-(--composer-surface) p-2 shadow-(--composer-shadow) transition-shadow duration-150 focus-within:shadow-(--composer-shadow-focus)"
			onSubmit={(event) => {
				event.preventDefault();
				void submit();
			}}
		>
			<RichEditor
				size="comment"
				sendOnEnter
				draft={{
					workspace,
					body,
					setBody,
					people,
					setPeople,
					send: { isPending },
				}}
				candidates={agents.map(({ memberId, name, image, agent }) => ({
					memberId,
					name,
					image,
					agent: agent.kind,
				}))}
				field={field}
				label="Message your agents"
				placeholder={placeholder}
				tools={tools}
				actions={
					onStop && empty ? (
						<Button
							key="stop"
							type="button"
							size="icon"
							aria-label="Stop working"
							onClick={onStop}
						>
							<StopIcon weight="fill" />
						</Button>
					) : (
						<Button
							key="send"
							type="submit"
							size="icon"
							aria-label="Send"
							disabled={blocked}
							loading={isPending}
						>
							<ArrowUpIcon />
						</Button>
					)
				}
			/>
		</form>
	);
}
