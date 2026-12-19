import { createFileRoute, redirect } from "@tanstack/react-router";
import { defaultWorkspace } from "#/lib/route-guards.ts";

export const Route = createFileRoute("/")({
	beforeLoad: async ({ context }) => {
		const slug = await defaultWorkspace({ context });
		if (!slug) throw redirect({ to: "/onboarding" });
		throw redirect({ to: "/$workspace", params: { workspace: slug } });
	},
});
