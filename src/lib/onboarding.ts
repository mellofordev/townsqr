import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { canManageWorkspace } from "#/server/authorization/workspace.ts";
import {
	createRequestContext,
	getWorkspaceContext,
	requireSession,
} from "#/server/context.ts";
import { provisionWorkspace } from "#/server/provision-workspace.ts";
import { validateCompleteOnboarding } from "#/server/validators/onboarding.ts";
import type { OnboardingStatus } from "#/types/index.ts";

export const onboardingStatusQueryKey = ["onboarding", "status"] as const;

export const getOnboardingStatus = createServerFn({ method: "GET" }).handler(
	async (): Promise<OnboardingStatus> => {
		const ctx = await createRequestContext();

		if (!ctx.session) {
			return {
				isAuthenticated: false,
				organization: null,
			};
		}

		const workspace = await getWorkspaceContext(ctx);

		return {
			isAuthenticated: true,
			organization: workspace
				? {
						id: workspace.id,
						name: workspace.name,
						type: workspace.type,
						inviteCode: canManageWorkspace(workspace.memberRole)
							? workspace.inviteCode
							: "",
					}
				: null,
		};
	},
);

export const completeOnboarding = createServerFn({ method: "POST" })
	.validator(validateCompleteOnboarding)
	.handler(async ({ data }) => {
		const ctx = await createRequestContext();
		const session = requireSession(ctx);

		const current = await getWorkspaceContext(ctx);
		if (current) return { organizationId: current.id };
		const { workspace, inviteEmails } = await provisionWorkspace(ctx, data);
		if (inviteEmails.length) {
			const { sendWorkspaceInvites } = await import("#/lib/email.ts");
			await sendWorkspaceInvites({
				workspace,
				request: ctx.request,
				invitedByName: session.user.name,
				emails: inviteEmails,
			});
		}
		return { organizationId: workspace.id };
	});

export function onboardingStatusQueryOptions() {
	return queryOptions({
		queryKey: onboardingStatusQueryKey,
		queryFn: () => getOnboardingStatus(),
		staleTime: 15 * 1000,
	});
}

export function useOnboardingStatus() {
	return useSuspenseQuery(onboardingStatusQueryOptions());
}
