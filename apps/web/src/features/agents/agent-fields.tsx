import { type AgentKind, agentProducts } from "@townsqr/contract/agents";
import { type ReactNode, useEffect, useRef } from "react";
import { PhotoButton, usePhotoPicker } from "#/components/photo-picker.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";

// The default picture is the product's logo.
export function AgentFields({
	id,
	kind,
	label,
	name,
	image,
	error,
	disabled,
	focused = true,
	onNameChange,
	onPhotoChange,
	onEscape,
	children,
}: {
	id: string;
	kind: AgentKind;
	label: string;
	name: string;
	image?: string;
	error?: string;
	disabled: boolean;
	focused?: boolean;
	onNameChange: (name: string) => void;
	onPhotoChange: (photo: File | null) => void;
	onEscape: () => void;
	children?: ReactNode;
}) {
	const picker = usePhotoPicker(onPhotoChange);
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => {
		if (focused) input.current?.focus({ preventScroll: true });
	}, [focused]);
	return (
		<div className="flex min-w-0 flex-1 items-start gap-2.5">
			<PhotoButton
				label={`Choose a picture for ${name.trim() || `your ${agentProducts[kind]} agent`}`}
				picker={picker}
				disabled={disabled}
				name={name}
				image={image}
				agent={kind}
			/>
			{picker.field}
			<div className="min-w-0 flex-1">
				<div className="flex items-center gap-1.5">
					<Input
						ref={input}
						value={name}
						onChange={(event) => onNameChange(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Escape") onEscape();
						}}
						aria-label={label}
						aria-invalid={error ? true : undefined}
						aria-describedby={error ? `${id}-error` : undefined}
						placeholder="Name, such as Scout"
						className="h-10 rounded-xl px-3.5 pointer-coarse:h-11"
						maxLength={40}
						autoComplete="off"
						disabled={disabled}
					/>
					{children}
				</div>
				{error && (
					<p
						id={`${id}-error`}
						className="mt-1.5 px-1 text-sm text-destructive-foreground [overflow-wrap:anywhere]"
					>
						{error}
					</p>
				)}
				<Button
					variant="ghost"
					size="xs"
					className="mt-1 -ml-1 text-muted-foreground hover:text-foreground"
					disabled={disabled || picker.pending}
					onClick={() => (image ? onPhotoChange(null) : picker.open())}
				>
					{image ? "Use the default picture" : "Upload a picture"}
				</Button>
			</div>
		</div>
	);
}
