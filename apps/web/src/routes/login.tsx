import { createFileRoute } from "@tanstack/react-router";
import { authProviderOptions } from "@townsqr/client/session";
import { AuthForm } from "#/components/auth/auth-form.tsx";
import { api } from "#/lib/api.ts";
import { inviteSearch } from "#/lib/search.ts";

export const Route = createFileRoute("/login")({
	validateSearch: inviteSearch,
	loader: ({ context }) =>
		context.queryClient.ensureQueryData(authProviderOptions(api)),
	component: LoginPage,
	head: () => ({ meta: [{ title: "Log in | TownSqr" }] }),
});

function LoginPage() {
	const { inviteCode } = Route.useSearch();
	return <AuthForm mode="login" inviteCode={inviteCode} />;
}
