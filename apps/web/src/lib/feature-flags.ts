// The lock affects navigation and routing only. Existing knowledge stays indexed.
export function ontologyEnabled() {
	return import.meta.env.VITE_ENABLE_ONTOLOGY === "true";
}

export function onboardingReplayEnabled() {
	return (
		import.meta.env.DEV ||
		import.meta.env.VITE_ENABLE_ONBOARDING_REPLAY === "true"
	);
}
