import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
	CenteredStep,
	Field,
	fieldClass,
	stagger,
} from "#/features/onboarding/centered-step.tsx";
import { authClient } from "#/lib/auth-client.ts";

// Better Auth returns here with ?token=… or ?error=INVALID_TOKEN.
const resetSearch = z.object({ token: z.string().min(1).optional() }).catch({});

export const Route = createFileRoute("/reset-password")({
	validateSearch: resetSearch,
	component: ResetPassword,
	head: () => ({ meta: [{ title: "Choose a new password | TownSqr" }] }),
});

const link =
	"ob-enter text-center text-sm text-muted-foreground hover:text-foreground";

function ResetPassword() {
	const { token } = Route.useSearch();
	const navigate = Route.useNavigate();
	const [mismatch, setMismatch] = useState(false);
	const reset = useMutation({
		mutationFn: async (newPassword: string) => {
			if (!token) throw new Error("Missing token");
			const { error } = await authClient.resetPassword({ newPassword, token });
			if (error) throw new Error(error.message);
		},
		onSuccess: async () => {
			toast.success("Password updated. Log in with your new password.", {
				id: "reset-password",
			});
			await navigate({ to: "/login", replace: true });
		},
	});
	if (!token || reset.isError)
		return (
			<CenteredStep
				logo
				title="This link has expired"
				description="Reset links work once and expire after 1 hour. Request a new one to continue."
			>
				<div className="grid gap-4">
					<Link
						to="/forgot-password"
						className={buttonVariants({
							className: "ob-enter h-10 w-full text-md",
						})}
						style={stagger(3)}
					>
						Request a new link
					</Link>
					<Link to="/login" className={link} style={stagger(4)}>
						Back to log in
					</Link>
				</div>
			</CenteredStep>
		);
	return (
		<CenteredStep
			logo
			title="Choose a new password"
			description="You’ll be signed out of your other devices"
		>
			<form
				className="grid gap-5"
				onSubmit={(event) => {
					event.preventDefault();
					const data = new FormData(event.currentTarget);
					const password = String(data.get("password"));
					if (password !== data.get("confirm")) return setMismatch(true);
					reset.mutate(password);
				}}
			>
				<Field label="New password" htmlFor="password" index={3}>
					<Input
						id="password"
						name="password"
						type="password"
						className={fieldClass}
						autoComplete="new-password"
						autoFocus
						required
						minLength={8}
						readOnly={reset.isPending}
					/>
				</Field>
				<Field label="Confirm new password" htmlFor="confirm" index={4}>
					<Input
						id="confirm"
						name="confirm"
						type="password"
						className={fieldClass}
						autoComplete="new-password"
						required
						minLength={8}
						readOnly={reset.isPending}
						onChange={() => setMismatch(false)}
						aria-invalid={mismatch || undefined}
						aria-describedby={mismatch ? "confirm-error" : undefined}
					/>
					{mismatch && (
						<p
							id="confirm-error"
							className="text-sm text-destructive-foreground"
						>
							The passwords don’t match.
						</p>
					)}
				</Field>
				<Button
					type="submit"
					className="ob-enter mt-2 h-10 w-full text-md"
					style={stagger(5)}
					loading={reset.isPending}
				>
					Update password
				</Button>
			</form>
		</CenteredStep>
	);
}
