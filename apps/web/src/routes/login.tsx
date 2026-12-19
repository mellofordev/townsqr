import { createFileRoute, Link } from "@tanstack/react-router";
import { authProviderOptions } from "@townsqr/client/session";
import { AuthForm } from "#/components/auth/auth-form.tsx";
import { api } from "#/lib/api.ts";
import { inviteSearch } from "#/lib/search.ts";

export const Route = createFileRoute("/login")({
	validateSearch: inviteSearch,
	loader: ({ context }) =>
		context.queryClient.ensureQueryData(authProviderOptions(api)),
	component: LoginPage,
	head: () => ({ meta: [{ title: "Sign in to TownSqr | TownSqr" }] }),
});

function LoginPage() {
	const { inviteCode } = Route.useSearch();
	return (
		<main className="grid min-h-svh place-items-center px-5 py-10">
			<section className="w-full max-w-[22rem]">
				<h1 className="mb-6 text-xl font-semibold tracking-[-0.02em]">
					Sign in to TownSqr
				</h1>
				<AuthForm mode="login" inviteCode={inviteCode} />
				<p className="mt-6 text-center text-sm text-muted-foreground">
					New to TownSqr?{" "}
					<Link
						className="font-medium text-foreground hover:underline"
						to="/signup"
						search={{ inviteCode }}
					>
						Sign up
					</Link>
				</p>
			</section>
		</main>
	);
}
