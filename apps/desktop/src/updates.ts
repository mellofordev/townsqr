import { app, dialog, Notification } from "electron";
import { autoUpdater } from "electron-updater";

const checkInterval = 4 * 60 * 60 * 1000;

export const restartToUpdate = () => autoUpdater.quitAndInstall();

export function startUpdates(onReady: () => void) {
	autoUpdater.on("error", (error) => console.warn("Update failed", error));
	autoUpdater.on("update-downloaded", ({ version }) => {
		onReady();
		const notification = new Notification({
			title: `TownSqr ${version} is ready`,
			body: "Restart TownSqr to finish updating.",
		});
		notification.on("click", restartToUpdate);
		notification.show();
	});
	const check = () => void autoUpdater.checkForUpdates().catch(() => {});
	check();
	setInterval(check, checkInterval);
}

export async function checkForUpdates() {
	try {
		const result = await autoUpdater.checkForUpdates();
		await dialog.showMessageBox(
			result?.isUpdateAvailable
				? {
						message: `Downloading TownSqr ${result.updateInfo.version}`,
						detail: "You can keep working. We’ll tell you when it’s ready.",
					}
				: {
						message: "TownSqr is up to date",
						detail: `You have version ${app.getVersion()}.`,
					},
		);
	} catch {
		await dialog.showMessageBox({
			type: "warning",
			message: "Couldn’t check for updates",
			detail: "Check your connection, then try again.",
		});
	}
}
