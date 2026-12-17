import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";

import { authSessionQueryOptions } from "#/lib/auth-session.ts";
import { onboardingStatusQueryOptions } from "#/lib/onboarding.ts";
import {
	workspaceSettingsQueryOptions,
	workspaceSummaryQueryOptions,
} from "#/lib/workspace.ts";

type PrivateRouteContext = {
	queryClient: QueryClient;
};

export async function requireWorkspaceRoute({
	context,
}: {
	context: PrivateRouteContext;
}) {
	const session = await context.queryClient.ensureQueryData(
		authSessionQueryOptions(),
	);

	if (!session) {
		throw redirect({ to: "/login" });
	}

	const onboarding = await context.queryClient.ensureQueryData(
		onboardingStatusQueryOptions(),
	);

	if (!onboarding.organization) {
		throw redirect({ to: "/onboarding" });
	}

	const scope = {
		userId: session.user.id,
		organizationId: onboarding.organization.id,
	};
	await context.queryClient.ensureQueryData(
		workspaceSummaryQueryOptions(scope),
	);
	return scope;
}

export async function requireWorkspaceSettingsRoute({
	context,
}: {
	context: PrivateRouteContext;
}) {
	const scope = await requireWorkspaceRoute({ context });

	const settings = await context.queryClient.ensureQueryData(
		workspaceSettingsQueryOptions(scope),
	);

	if (!settings) {
		throw redirect({ to: "/onboarding" });
	}
}
