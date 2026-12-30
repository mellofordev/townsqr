import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { sessionOptions } from "@townsqr/client/session";
import { useEffect } from "react";
import { z } from "zod";
import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { CenteredStep, stagger } from "#/features/onboarding/centered-step.tsx";
import { api } from "#/lib/api.ts";
import { authClient } from "#/lib/auth-client.ts";

const search = z
	.object({
		port: z.int().min(1024).max(65535).optional(),
		challenge: z
			.string()
			.regex(/^[\w-]{43}$/)
			.optional(),
		result: z.enum(["signed-in", "failed"]).optional(),
		error: z.string().optional(),
	})
	.catch({});

export const Route = createFileRoute("/login_/desktop")({
	validateSearch: search,
	loader: ({ context }) =>
		context.queryClient.fetchQuery({ ...sessionOptions(api), staleTime: 0 }),
	component: DesktopSignIn,
	head: () => ({ meta: [{ title: "Sign in to the desktop app | Townsqr" }] }),
});

const startedKey = "townsqr-desktop-sign-in";

function DesktopSignIn() {
	const { port, challenge, result, error } = Route.useSearch();
	if (result === "signed-in")
		return (
			<CenteredStep
				brand={<Logo />}
				title="You’re signed in"
				description="You can close this tab and go back to the Townsqr app."
			>
				{null}
			</CenteredStep>
		);
	if (result === "failed" || !port || !challenge)
		return (
			<CenteredStep
				brand={<Logo />}
				title="This sign-in has expired"
				description="Go back to the Townsqr app and choose Continue with Google again."
			>
				{null}
			</CenteredStep>
		);
	return <HandOff port={port} challenge={challenge} failed={!!error} />;
}

function HandOff({
	port,
	challenge,
	failed,
}: {
	port: number;
	challenge: string;
	failed: boolean;
}) {
	const { data: user } = useQuery(sessionOptions(api));
	const { mutate: openGoogle, ...google } = useMutation({
		mutationFn: async () => {
			sessionStorage.setItem(startedKey, challenge);
			const page = `/login/desktop?port=${port}&challenge=${challenge}`;
			const { error } = await authClient.signIn.social({
				provider: "google",
				callbackURL: page,
				errorCallbackURL: page,
			});
			if (error) throw new Error(error.message);
		},
	});
	const { mutate: openApp, ...handOff } = useMutation({
		mutationFn: async () => {
			sessionStorage.removeItem(startedKey);
			const { data, error } = await authClient.$fetch<{ code: string }>(
				"/desktop/code",
				{ method: "POST", body: { challenge } },
			);
			if (error) throw new Error(error.message);
			window.location.replace(`http://127.0.0.1:${port}/?code=${data.code}`);
		},
	});
	const signedIn = !!user;
	useEffect(() => {
		if (failed) return;
		if (!signedIn) openGoogle();
		else if (sessionStorage.getItem(startedKey) === challenge) openApp();
	}, [failed, signedIn, challenge, openGoogle, openApp]);

	const stuck = failed || google.isError || handOff.isError;
	const busy = !stuck && (google.isPending || google.isSuccess);
	const opening = handOff.isPending || handOff.isSuccess;
	let title = "Opening Google…";
	if (stuck) title = "Couldn’t sign you in";
	else if (user) title = "Sign in to the Townsqr app";
	return (
		<CenteredStep
			brand={<Logo />}
			title={title}
			description={user ? `You’re signed in as ${user.email}.` : undefined}
		>
			<div className="grid gap-3">
				{user && (
					<Button
						className="ob-enter h-10 w-full text-md"
						style={stagger(3)}
						loading={opening}
						disabled={busy}
						onClick={() => openApp()}
					>
						Continue as {user.name}
					</Button>
				)}
				{(user || stuck) && (
					<Button
						variant={user ? "secondary" : "default"}
						className="ob-enter h-10 w-full text-md"
						style={stagger(4)}
						loading={busy}
						disabled={opening}
						onClick={() => openGoogle()}
					>
						{user ? "Use another Google account" : "Try Google again"}
					</Button>
				)}
			</div>
		</CenteredStep>
	);
}
