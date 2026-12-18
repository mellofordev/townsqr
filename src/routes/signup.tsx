import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "#/components/auth/auth-form.tsx";
import { inviteSearch } from "#/types/model.ts";

export const Route = createFileRoute("/signup")({
	validateSearch: inviteSearch,
	component: Page,
});

function Page() {
	const { inviteCode } = Route.useSearch();
	return <AuthForm mode="signup" inviteCode={inviteCode} />;
}
