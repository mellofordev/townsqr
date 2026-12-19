export const onboardingSteps = ["profile", "invite", "appearance"] as const;
export type OnboardingStep = (typeof onboardingSteps)[number];

export function isOnboardingStep(value: string): value is OnboardingStep {
	return onboardingSteps.some((step) => step === value);
}
