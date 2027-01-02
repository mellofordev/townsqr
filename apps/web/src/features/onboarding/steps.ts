export const onboardingSteps = [
	"profile",
	"agents",
	"channels",
	"invite",
	"appearance",
] as const;
export type OnboardingStep = (typeof onboardingSteps)[number];

export function isOnboardingStep(value: string): value is OnboardingStep {
	return onboardingSteps.some((step) => step === value);
}

// Members who join an existing workspace skip the setup steps.
export function stepsFor(
	canManageWorkspace: boolean,
): readonly OnboardingStep[] {
	return canManageWorkspace
		? onboardingSteps
		: onboardingSteps.filter(
				(step) => step !== "channels" && step !== "invite",
			);
}
