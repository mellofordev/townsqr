import type { DesktopBridge } from "@townsqr/contract/desktop";

declare global {
	interface Window {
		// Added by the desktop app. Older versions of it lack this.
		townsqrDesktop?: DesktopBridge;
	}
}

export const inDesktopApp = navigator.userAgent.includes("Electron/");
