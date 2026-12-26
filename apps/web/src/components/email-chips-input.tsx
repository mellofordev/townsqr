import { invitationEmail } from "@townsqr/contract/access";
import { useRef } from "react";
import { XIcon } from "#/components/icons.tsx";
import { cn } from "#/lib/utils.ts";

export type EmailEntries = { emails: string[]; text: string };
export const noEmailEntries: EmailEntries = { emails: [], text: "" };

const separator = /[\s,;]+/;

export function isEmailAddress(entry: string) {
	return invitationEmail.safeParse(entry).success;
}

function addEntries(emails: string[], text: string) {
	const next = [...emails];
	for (const entry of text.split(separator)) {
		if (!entry) continue;
		const email = invitationEmail.safeParse(entry).data ?? entry;
		if (!next.includes(email)) next.push(email);
	}
	return next;
}

export function allEmails({ emails, text }: EmailEntries) {
	return addEntries(emails, text);
}

export function EmailChipsInput({
	id,
	value,
	onChange,
	placeholder,
	disabled,
	invalid,
	describedBy,
	className,
}: {
	id: string;
	value: EmailEntries;
	onChange: (value: EmailEntries) => void;
	placeholder?: string;
	disabled?: boolean;
	invalid?: boolean;
	describedBy?: string;
	className?: string;
}) {
	const input = useRef<HTMLInputElement>(null);
	const commit = (text: string) =>
		onChange({ emails: addEntries(value.emails, text), text: "" });
	const remove = (email: string) => {
		onChange({
			...value,
			emails: value.emails.filter((item) => item !== email),
		});
		input.current?.focus();
	};
	return (
		<div
			className={cn(
				"flex min-h-24 cursor-text flex-wrap content-start items-center gap-1.5 rounded-xl bg-(--field) p-2 ui-control focus-within:bg-(--field-focus) focus-within:ring-2 focus-within:ring-ring/40",
				invalid && "bg-destructive/8",
				className,
			)}
			onPointerDown={(event) => {
				if (event.target !== event.currentTarget) return;
				event.preventDefault();
				input.current?.focus();
			}}
		>
			{value.emails.map((email) => (
				<EmailChip
					key={email}
					email={email}
					disabled={disabled}
					onRemove={() => remove(email)}
				/>
			))}
			<input
				ref={input}
				id={id}
				type="text"
				inputMode="email"
				autoComplete="off"
				autoCapitalize="none"
				spellCheck={false}
				enterKeyHint="enter"
				value={value.text}
				placeholder={value.emails.length ? undefined : placeholder}
				readOnly={disabled}
				aria-invalid={invalid || undefined}
				aria-describedby={describedBy}
				className="h-7 min-w-[12ch] flex-1 bg-transparent px-1.5 text-base outline-none placeholder:text-muted-foreground/70 md:text-md"
				onChange={(event) => {
					const parts = event.target.value.split(separator);
					if (parts.length === 1)
						return onChange({ ...value, text: event.target.value });
					const text = parts.pop() ?? "";
					onChange({
						emails: addEntries(value.emails, parts.join(" ")),
						text,
					});
				}}
				onPaste={(event) => {
					const pasted = event.clipboardData.getData("text");
					if (!separator.test(pasted.trim())) return;
					event.preventDefault();
					commit(`${value.text} ${pasted}`);
				}}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing) return;
					if (event.key === "Enter" && value.text.trim()) {
						event.preventDefault();
						commit(value.text);
					}
					if (event.key === "Backspace" && !value.text && value.emails.length)
						onChange({ ...value, emails: value.emails.slice(0, -1) });
				}}
				onBlur={() => {
					if (value.text.trim()) commit(value.text);
				}}
			/>
		</div>
	);
}

function EmailChip({
	email,
	disabled,
	onRemove,
}: {
	email: string;
	disabled?: boolean;
	onRemove: () => void;
}) {
	const valid = isEmailAddress(email);
	return (
		<span
			title={valid ? email : `${email} is not a valid email address`}
			className={cn(
				"group/chip relative inline-flex h-7 max-w-full min-w-0 items-center rounded-full px-2.5 text-sm",
				valid
					? "bg-foreground/8 text-foreground"
					: "bg-destructive/12 text-destructive-foreground",
			)}
		>
			<span className="truncate group-focus-within/chip:[mask-image:linear-gradient(to_left,transparent_1.25rem,black_2.25rem)] group-hover/chip:[mask-image:linear-gradient(to_left,transparent_1.25rem,black_2.25rem)] pointer-coarse:pr-4 pointer-coarse:[mask-image:none]">
				{email}
			</span>
			<button
				type="button"
				aria-label={`Remove ${email}`}
				disabled={disabled}
				onClick={onRemove}
				className="absolute inset-y-0 right-0 grid w-7 place-items-center rounded-full text-muted-foreground opacity-0 outline-none transition-opacity duration-150 group-hover/chip:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none pointer-coarse:opacity-100"
			>
				<XIcon className="size-3.5" weight="bold" />
			</button>
		</span>
	);
}
