import { now } from "../data";

export function useNow<Value>(read: (now: number) => Value) {
	return read(now.getTime());
}

export const useToday = () => now.toDateString();
