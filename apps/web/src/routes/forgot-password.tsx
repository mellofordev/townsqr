import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
	CenteredStep,
	Field,
	fieldClass,
	stagger,
} from "#/features/onboarding/centered-step.tsx";
import { authClient } from "#/lib/auth-client.ts";

export const Route = createFileRoute("/forgot-password")({
	component: ForgotPassword,
	head: () => ({ meta: [{ title: "Reset your password | TownSqr" }] }),
});

const back =
	"ob-enter text-center text-sm text-muted-foreground hover:text-foreground";

function ForgotPassword() {
	const request = useMutation({
		mutationFn: async (email: string) => {
			const { error } = await authClient.requestPasswordReset({
				email,
				redirectTo: "/reset-password",
			});
			if (error) throw new Error(error.message);
			return email;
		},
		onError: () => {
			toast.error("Could not send the reset link. Try again.", {
				id: "forgot-password",
			});
		},
	});
	if (request.data)
		return (
			<CenteredStep
				logo
				title="Check your email"
				description={`If an account exists for ${request.data}, we sent a link to reset its password. It expires in 1 hour.`}
			>
				<div className="grid gap-4">
					<Button
						variant="secondary"
						className="ob-enter h-10 w-full text-md"
						style={stagger(3)}
						onClick={() => request.reset()}
					>
						Use a different email
					</Button>
					<Link to="/login" className={back} style={stagger(4)}>
						Back to log in
					</Link>
				</div>
			</CenteredStep>
		);
	return (
		<CenteredStep
			logo
			title="Reset your password"
			description="Enter your account email and we’ll send you a reset link"
		>
			<form
				className="grid gap-5"
				onSubmit={(event) => {
					event.preventDefault();
					request.mutate(
						String(new FormData(event.currentTarget).get("email")).trim(),
					);
				}}
			>
				<Field label="Email" htmlFor="email" index={3}>
					<Input
						id="email"
						name="email"
						type="email"
						className={fieldClass}
						placeholder="you@company.com"
						autoComplete="email"
						autoFocus
						required
						readOnly={request.isPending}
					/>
				</Field>
				<Button
					type="submit"
					className="ob-enter mt-2 h-10 w-full text-md"
					style={stagger(4)}
					loading={request.isPending}
				>
					Send reset link
				</Button>
				<Link to="/login" className={back} style={stagger(5)}>
					Back to log in
				</Link>
			</form>
		</CenteredStep>
	);
}
