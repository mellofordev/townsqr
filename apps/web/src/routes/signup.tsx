import { createFileRoute } from "@tanstack/react-router";
import { invitePreviewOptions } from "@townsqr/client/access";
import { authProviderOptions } from "@townsqr/client/session";
import { AuthForm } from "#/features/auth/auth-form.tsx";
import { api } from "#/lib/api.ts";
import { inviteSearch } from "#/lib/search.ts";

export const Route = createFileRoute("/signup")({
	validateSearch: inviteSearch,
	loaderDeps: ({ search }) => ({ inviteCode: search.inviteCode }),
	loader: async ({ context, deps }) => {
		const [, invite] = await Promise.all([
			context.queryClient.ensureQueryData(authProviderOptions(api)),
			deps.inviteCode
				? context.queryClient
						.ensureQueryData(invitePreviewOptions(api, deps.inviteCode))
						.catch(() => null)
				: null,
		]);
		return invite;
	},
	component: SignupPage,
	head: () => ({ meta: [{ title: "Create your workspace | TownSqr" }] }),
});

function SignupPage() {
	const { inviteCode } = Route.useSearch();
	const invite = Route.useLoaderData();
	return <AuthForm mode="signup" inviteCode={inviteCode} invite={invite} />;
}
