import { Link } from "@tanstack/react-router";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";
import { authClient } from "#/lib/auth-client.ts";
import { useAuthProviders } from "#/lib/auth-session.ts";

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

export function AuthForm({
	mode,
	inviteCode,
}: {
	mode: "login" | "signup";
	inviteCode?: string;
}) {
	const signup = mode === "signup";
	const { data: providers } = useAuthProviders();
	const [pending, setPending] = React.useState<"email" | "google">();
	const destination = inviteCode
		? `/join?inviteCode=${encodeURIComponent(inviteCode)}`
		: "/";
	async function authenticate(form?: FormData) {
		setPending(form ? "email" : "google");
		try {
			const email = String(form?.get("email") ?? "").trim();
			const password = String(form?.get("password") ?? "");
			const result = !form
				? await authClient.signIn.social({
						provider: "google",
						callbackURL: destination,
						requestSignUp: signup,
					})
				: signup
					? await authClient.signUp.email({
							email,
							password,
							name: String(form.get("name")).trim(),
						})
					: await authClient.signIn.email({ email, password });
			if (result.error)
				throw new Error(result.error.message || "Please try again.");
			if (form) window.location.assign(destination);
		} catch (cause) {
			toast.error(
				cause instanceof Error ? cause.message : "Could not sign in.",
				{ id: "auth" },
			);
			setPending(undefined);
		}
	}
	return (
		<main className="grid min-h-svh place-items-center px-5 py-10">
			<section className="w-full max-w-[22rem]">
				<h1 className="mb-6 text-xl font-semibold tracking-[-0.02em]">
					{signup ? "Create your account" : "Sign in to TownSqr"}
				</h1>
				{providers.google && (
					<Button
						className="mb-5 w-full"
						size="lg"
						variant="outline"
						loading={pending === "google"}
						disabled={!!pending}
						onClick={() => void authenticate()}
					>
						<GoogleIcon />
						Continue with Google
					</Button>
				)}
				<form
					className="grid gap-3.5"
					onSubmit={(event) => {
						event.preventDefault();
						void authenticate(new FormData(event.currentTarget));
					}}
				>
					{signup && (
						<div className="grid gap-2">
							<Label htmlFor="name">Name</Label>
							<Input
								id="name"
								name="name"
								autoComplete="name"
								required
								maxLength={80}
								pattern=".*\S.*"
							/>
						</div>
					)}
					<div className="grid gap-2">
						<Label htmlFor="email">Email</Label>
						<Input
							id="email"
							name="email"
							type="email"
							autoComplete="email"
							required
						/>
					</div>
					<div className="grid gap-2">
						<Label htmlFor="password">Password</Label>
						<Input
							id="password"
							name="password"
							type="password"
							autoComplete={signup ? "new-password" : "current-password"}
							required
							minLength={8}
						/>
					</div>
					<Button
						type="submit"
						size="lg"
						className="mt-1"
						disabled={!!pending}
						loading={pending === "email"}
					>
						{signup ? "Create account" : "Sign in"}
					</Button>
				</form>
				<p className="mt-6 text-center text-sm text-muted-foreground">
					{signup ? "Already have an account? " : "New to TownSqr? "}
					<Link
						className="font-medium text-foreground hover:underline"
						to={signup ? "/login" : "/signup"}
						search={{ inviteCode }}
					>
						{signup ? "Sign in" : "Sign up"}
					</Link>
				</p>
			</section>
		</main>
	);
}
