import { createFileRoute } from "@tanstack/react-router";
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
	return <AuthForm mode="signup" inviteCode={inviteCode} />;
}
