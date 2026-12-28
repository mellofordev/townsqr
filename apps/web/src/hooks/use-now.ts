import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(listener: () => void) {
	listeners.add(listener);
	timer ??= setInterval(() => {
		for (const notify of listeners) notify();
	}, 30_000);
	return () => {
		listeners.delete(listener);
		if (listeners.size) return;
		clearInterval(timer);
		timer = undefined;
	};
}

// React Compiler caches whatever a render computes, so a clock read during
// render never advances. `read` must return a primitive or a stable object.
export function useNow<Value>(read: (now: number) => Value): Value {
	return useSyncExternalStore(subscribe, () => read(Date.now()));
}

export function useToday() {
	return useNow((now) => new Date(now).toDateString());
}
