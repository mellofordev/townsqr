import { app, Menu, type MenuItemConstructorOptions } from "electron";
import { checkForUpdates, restartToUpdate } from "./updates.ts";

export function showMenu({ updateReady }: { updateReady: boolean }) {
	const update: MenuItemConstructorOptions = updateReady
		? { label: "Restart to Update", click: restartToUpdate }
		: {
				label: "Check for Updates…",
				enabled: app.isPackaged,
				click: () => void checkForUpdates(),
			};
	const appMenu: MenuItemConstructorOptions = {
		label: app.name,
		submenu: [
			{ role: "about" },
			update,
			{ type: "separator" },
			{ role: "services" },
			{ type: "separator" },
			{ role: "hide" },
			{ role: "hideOthers" },
			{ role: "unhide" },
			{ type: "separator" },
			{ role: "quit" },
		],
	};
	Menu.setApplicationMenu(
		Menu.buildFromTemplate([
			appMenu,
			{ role: "fileMenu" },
			{ role: "editMenu" },
			{ role: "viewMenu" },
			{ role: "windowMenu" },
		]),
	);
}
