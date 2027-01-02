import { powerSaveBlocker } from "electron";

// Keeps the computer awake while agents work, and all the time in caffeine
// mode. The screen may still turn off. Closing a laptop's lid still sleeps.
export function openAwake() {
	let id: number | undefined;
	let wanted = { working: false, caffeine: false };
	return (change: Partial<typeof wanted>) => {
		wanted = { ...wanted, ...change };
		const on = wanted.working || wanted.caffeine;
		if (on && id === undefined)
			id = powerSaveBlocker.start("prevent-app-suspension");
		else if (!on && id !== undefined) {
			powerSaveBlocker.stop(id);
			id = undefined;
		}
	};
}
