import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import type { InvitePreview } from "@townsqr/contract/access";
import { links } from "@townsqr/contract/links";
import * as React from "react";
import { toast } from "sonner";
import { Logo } from "#/components/logo.tsx";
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
import { inDesktopApp } from "#/lib/desktop.ts";

const nameLogo = <Logo className="inline h-[0.9em] align-[-0.045em]" />;

const copy = {
	login: {
		title: <>Log in to {nameLogo}</>,
		email: "Log in with email",
		submit: "Log in",
		switch: "Don’t have an account?",
		switchAction: "Sign up",
	},
	signup: {
		title: "Create your workspace",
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
	const [stage, setStage] = React.useState<"choose" | "email" | "browser">(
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
	function continueWithGoogle() {
		if (!inDesktopApp) return void authenticate();
		window.location.assign(
			`/login/desktop?next=${encodeURIComponent(destination)}`,
		);
		setStage("browser");
	}

	if (stage === "browser")
		return (
			<CenteredStep
				key={stage}
				brand={<Logo />}
				title="Continue in your browser"
				description="Sign in with Google there. This window opens your workspace when you’re done."
			>
				<div className="grid gap-3">
					<Button
						variant="secondary"
						className="ob-enter h-10 w-full text-md"
						style={stagger(3)}
						onClick={continueWithGoogle}
					>
						Open the browser again
					</Button>
					<Button
						variant="ghost"
						className="ob-enter h-10 w-full text-md text-muted-foreground"
						style={stagger(4)}
						onClick={() => setStage("choose")}
					>
						Back
					</Button>
				</div>
			</CenteredStep>
		);

	const choosing = stage === "choose";
	const logoInTitle = choosing && (!signup || !!invite);
	let title: React.ReactNode = choosing ? text.title : text.email;
	if (invite && choosing)
		title = (
			<>
				Join {invite.workspace} on {nameLogo}
			</>
		);
	let description: string | undefined;
	if (invite) description = inviteDescription(invite);
	else if (inviteCode)
		description = "You’ve been invited to a workspace on TownSqr.";
	return (
		<CenteredStep
			key={stage}
			brand={logoInTitle ? undefined : <Logo />}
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
						onClick={continueWithGoogle}
					>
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
