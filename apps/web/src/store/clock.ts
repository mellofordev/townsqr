import { createStore, useStore } from "@tanstack/react-store";

const clock = createStore(Date.now());
setInterval(() => clock.setState(() => Date.now()), 30_000);

// React Compiler caches a clock read during render, so read the time here.
// The component renders again only when the value from `read` changes.
export function useNow<Value>(read: (now: number) => Value) {
	return useStore(clock, read);
}

export function useToday() {
	return useNow((now) => new Date(now).toDateString());
}
