export function onboardingReplayEnabled() {
	return (
		import.meta.env.DEV ||
		import.meta.env.VITE_ENABLE_ONBOARDING_REPLAY === "true"
	);
}
