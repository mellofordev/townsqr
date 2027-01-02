import { createStore, useStore } from "@tanstack/react-store";

type OpenProfile = { memberId: string; trigger?: HTMLElement };

const profile = createStore<OpenProfile | null>(null);

export function useOpenProfile() {
	return useStore(profile, (state) => state);
}

export function openProfile(memberId: string, trigger?: HTMLElement) {
	profile.setState((current) => ({
		memberId,
		trigger: trigger ?? current?.trigger,
	}));
}

export function closeProfile() {
	profile.setState(() => null);
}
