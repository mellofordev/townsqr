import { createFileRoute, Link } from "@tanstack/react-router";
import { authProviderOptions } from "@townsqr/client/session";
import { AuthForm } from "#/components/auth/auth-form.tsx";
import { api } from "#/lib/api.ts";
import { inviteSearch } from "#/lib/search.ts";

export const Route = createFileRoute("/signup")({
	validateSearch: inviteSearch,
	loader: ({ context }) =>
		context.queryClient.ensureQueryData(authProviderOptions(api)),
	component: SignupPage,
	head: () => ({ meta: [{ title: "Create your account | TownSqr" }] }),
});

function SignupPage() {
	const { inviteCode } = Route.useSearch();
	return (
		<main className="grid min-h-svh place-items-center px-5 py-10">
			<section className="w-full max-w-[22rem]">
				<h1 className="mb-6 text-xl font-semibold tracking-[-0.02em]">
					Create your account
				</h1>
				<AuthForm mode="signup" inviteCode={inviteCode} />
				<p className="mt-6 text-center text-sm text-muted-foreground">
					Already have an account?{" "}
					<Link
						className="font-medium text-foreground hover:underline"
						to="/login"
						search={{ inviteCode }}
					>
						Sign in
					</Link>
				</p>
			</section>
		</main>
	);
}
