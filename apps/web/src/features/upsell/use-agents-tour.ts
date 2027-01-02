import { useState } from "react";

const seenKey = "townsqr:agents-tour";

function wasSeen() {
	try {
		return localStorage.getItem(seenKey) !== null;
	} catch {
		return true;
	}
}

// The tour opens by itself the first time someone comes here, and on request
// after that.
export function useAgentsTour(ready: boolean) {
	const [open, setOpen] = useState<boolean>();
	const [first] = useState(() => !wasSeen());
	return {
		open: open ?? (ready && first),
		onOpenChange(next: boolean) {
			setOpen(next);
			if (next) return;
			try {
				localStorage.setItem(seenKey, "1");
			} catch {}
		},
	};
}
