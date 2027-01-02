import type { DesktopBridge } from "@townsqr/contract/desktop";
import { contextBridge, ipcRenderer } from "electron";

const call =
	(channel: string) =>
	(...values: unknown[]) =>
		ipcRenderer.invoke(`agents:${channel}`, ...values);

const bridge: DesktopBridge = {
	agentFolder: call("folder"),
	chooseAgentFolder: call("choose-folder"),
	clearAgentFolder: call("clear-folder"),
	projects: call("projects"),
	addProject: call("add-project"),
	projectStatus: call("project-status"),
	sessionSetup: call("setup"),
	saveSessionSetup: call("save-setup"),
	caffeine: call("caffeine"),
	setCaffeine: call("set-caffeine"),
	onCaffeine(listener) {
		const heard = (_event: unknown, on: boolean) => listener(on);
		ipcRenderer.on("agents:caffeine-changed", heard);
		return () => ipcRenderer.off("agents:caffeine-changed", heard);
	},
};

contextBridge.exposeInMainWorld("townsqrDesktop", bridge);
