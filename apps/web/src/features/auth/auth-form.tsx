import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import type { InvitePreview } from "@townsqr/contract/access";
import { links } from "@townsqr/contract/links";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useAuthProviders } from "#/features/auth/use-auth-providers.ts";
import {
	CenteredStep,
	Field,
	fieldClass,
	stagger,
} from "#/features/onboarding/centered-step.tsx";
import { authClient } from "#/lib/auth-client.ts";

function GoogleIcon() {
	return (
		<svg
			aria-hidden="true"
			focusable="false"
			viewBox="0 0 256 262"
			xmlns="http://www.w3.org/2000/svg"
		>
			<path
				d="M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622l38.755 30.023l2.685.268c24.659-22.774 38.875-56.282 38.875-96.027"
				fill="#4285f4"
			/>
			<path
				d="M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055c-34.523 0-63.824-22.773-74.269-54.25l-1.531.13l-40.298 31.187l-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1"
				fill="#34a853"
			/>
			<path
				d="M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82c0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602z"
				fill="#fbbc05"
			/>
			<path
				d="M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0C79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251"
				fill="#eb4335"
			/>
		</svg>
	);
}

const copy = {
	login: {
		title: "Log in to TownSqr",
		email: "Log in with email",
		submit: "Log in",
		switch: "Don’t have an account?",
		switchAction: "Sign up",
	},
	signup: {
		title: "Create your TownSqr account",
		email: "Sign up with email",
		submit: "Create account",
		switch: "Already have an account?",
		switchAction: "Log in",
	},
};

function inviteDescription(invite: InvitePreview) {
	return invite.inviter
		? `${invite.inviter} invited you to join ${invite.workspace}.`
		: `You’ve been invited to join ${invite.workspace}.`;
}

export function AuthForm({
	mode,
	inviteCode,
	invite,
}: {
	mode: "login" | "signup";
	inviteCode?: string;
	invite?: InvitePreview | null;
}) {
	const signup = mode === "signup";
	const text = copy[mode];
	const { data: providers } = useAuthProviders();
	const [stage, setStage] = React.useState<"choose" | "email">(
		providers.google ? "choose" : "email",
	);
	const [pending, setPending] = React.useState<"email" | "google">();
	const router = useRouter();
	const client = useQueryClient();
	const destination = inviteCode ? links.join(inviteCode) : "/";
	function signIn(form?: FormData) {
		if (!form)
			return authClient.signIn.social({
				provider: "google",
				callbackURL: destination,
				requestSignUp: signup,
			});
		const email = String(form.get("email") ?? "").trim();
		const password = String(form.get("password") ?? "");
		if (signup)
			return authClient.signUp.email({
				email,
				password,
				name: String(form.get("name")).trim(),
			});
		return authClient.signIn.email({ email, password });
	}

	async function authenticate(form?: FormData) {
		setPending(form ? "email" : "google");
		try {
			const result = await signIn(form);
			if (result.error)
				throw new Error(result.error.message || "Please try again.");
			if (form) {
				client.clear();
				await router.navigate({ href: destination, replace: true });
			}
		} catch (cause) {
			toast.error(
				cause instanceof Error ? cause.message : "Could not sign in.",
				{ id: "auth" },
			);
			setPending(undefined);
		}
	}
	const choosing = stage === "choose";
	let title = choosing ? text.title : text.email;
	if (invite && choosing) title = `Join ${invite.workspace} on TownSqr`;
	let description: string | undefined;
	if (invite) description = inviteDescription(invite);
	else if (inviteCode)
		description = "You’ve been invited to a workspace on TownSqr.";
	return (
		<CenteredStep
			key={stage}
			logo={choosing}
			title={title}
			description={description}
			footer={
				<p>
					{text.switch}{" "}
					<Link
						className="font-medium text-foreground hover:underline"
						to={signup ? "/login" : "/signup"}
						search={{ inviteCode }}
					>
						{text.switchAction}
					</Link>
				</p>
			}
		>
			{choosing ? (
				<div className="grid gap-3">
					<Button
						className="ob-enter h-10 w-full text-md"
						style={stagger(3)}
						loading={pending === "google"}
						disabled={!!pending}
						onClick={() => void authenticate()}
					>
						<GoogleIcon />
						Continue with Google
					</Button>
					<Button
						variant="secondary"
						className="ob-enter h-10 w-full text-md"
						style={stagger(4)}
						disabled={!!pending}
						onClick={() => setStage("email")}
					>
						Continue with email
					</Button>
				</div>
			) : (
				<form
					className="grid gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						void authenticate(new FormData(event.currentTarget));
					}}
				>
					{signup && (
						<Field label="Name" htmlFor="name" index={3}>
							<Input
								id="name"
								name="name"
								className={fieldClass}
								autoComplete="name"
								autoFocus
								required
								maxLength={80}
								pattern=".*\S.*"
							/>
						</Field>
					)}
					<Field label="Email" htmlFor="email" index={4}>
						<Input
							id="email"
							name="email"
							type="email"
							className={fieldClass}
							placeholder="you@company.com"
							defaultValue={invite?.email ?? undefined}
							autoComplete="email"
							autoFocus={!signup && !invite?.email}
							required
						/>
					</Field>
					<Field
						label="Password"
						htmlFor="password"
						index={5}
						aside={
							!signup && (
								<Link
									to="/forgot-password"
									className="text-sm text-muted-foreground hover:text-foreground"
								>
									Forgot password?
								</Link>
							)
						}
					>
						<Input
							id="password"
							name="password"
							type="password"
							className={fieldClass}
							autoComplete={signup ? "new-password" : "current-password"}
							required
							minLength={8}
						/>
					</Field>
					<Button
						type="submit"
						className="ob-enter mt-2 h-10 w-full text-md"
						style={stagger(6)}
						disabled={!!pending}
						loading={pending === "email"}
					>
						{text.submit}
					</Button>
					{providers.google && (
						<Button
							variant="ghost"
							className="ob-enter h-10 w-full text-md text-muted-foreground"
							style={stagger(7)}
							disabled={!!pending}
							onClick={() => setStage("choose")}
						>
							Back
						</Button>
					)}
				</form>
			)}
		</CenteredStep>
	);
}
