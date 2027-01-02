import { createApi, realtimeUrl } from "@townsqr/client/api";
import { savedSetup } from "@townsqr/contract/desktop";
import {
	app,
	BrowserWindow,
	dialog,
	type IpcMainInvokeEvent,
	ipcMain,
	type MenuItemConstructorOptions,
	Notification,
	powerMonitor,
	session,
} from "electron";
import { z } from "zod";
import { openAwake } from "./awake.ts";
import { type Bridge, startBridge } from "./bridge.ts";
import { AgentProblem } from "./process.ts";
import { projectStatus } from "./project.ts";
import { runAgent } from "./run.ts";
import { openSettings, projectOf } from "./settings.ts";

const checkInterval = 10 * 60 * 1000;
const agentId = z.tuple([z.string().min(1).max(128)]);
const nothing = z.tuple([]);

type Options = {
	appOrigin: string;
	onChange: () => void;
	openPage: (path: string) => void;
};

export function startAgents({ appOrigin, onChange, openPage }: Options) {
	const api = createApi({
		baseUrl: appOrigin,
		fetch: (request, init) =>
			session.defaultSession.fetch(request, {
				...init,
				credentials: "include",
			}),
	});
	const settings = openSettings(app.getPath("userData"));
	const keepAwake = openAwake();
	let bridge: Bridge | undefined;

	const answer: Parameters<typeof startBridge>[0]["answer"] = async (
		run,
		actions,
		signal,
		workspace,
	) => {
		const page = `/${workspace}/agents/${run.conversation}`;
		function tell(title: string, body: string) {
			const notification = new Notification({ title, body });
			if (run.place === "session")
				notification.on("click", () => openPage(page));
			notification.show();
		}
		try {
			const memory = settings.memory(run.agent.memberId, run.conversation);
			const finish: typeof actions.finish = async (result) => {
				await actions.finish(result);
				if (
					run.place === "session" &&
					result.outcome === "answered" &&
					!BrowserWindow.getFocusedWindow()
				)
					tell(`${run.agent.name} replied`, result.body.slice(0, 140));
			};
			await runAgent(run, { ...actions, finish }, memory, signal);
		} catch (error) {
			if (!signal.aborted)
				tell(
					`${run.agent.name} couldn’t finish`,
					error instanceof AgentProblem
						? error.message
						: "It stopped before it finished.",
				);
			throw error;
		}
	};

	function update() {
		if (settings.isOn() && !bridge) {
			bridge = startBridge({
				api,
				answer,
				onActivity: (working) => keepAwake({ working }),
				// A session answers in order, next to other sessions. In channels, two
				// agents never change the same project at the same time.
				lane: ({ id, trusted, agent, place, conversation }) => {
					if (place === "session") return conversation;
					if (!trusted) return id;
					return settings.folder(agent.memberId) ?? agent.memberId;
				},
				connect: async (target) =>
					realtimeUrl(appOrigin, (await api.realtime.ticket(target)).ticket),
			});
			void bridge.refresh();
		}
		if (!settings.isOn()) {
			bridge?.close();
			bridge = undefined;
		}
		onChange();
	}

	function setCaffeine(on: boolean) {
		settings.caffeinate(on);
		keepAwake({ caffeine: on });
		for (const window of BrowserWindow.getAllWindows())
			window.webContents.send("agents:caffeine-changed", on);
		onChange();
	}

	// Only the app's own page may ask, and a folder is always picked by hand.
	function handle<Input extends unknown[]>(
		channel: string,
		input: z.ZodType<Input>,
		run: (event: IpcMainInvokeEvent, ...values: Input) => unknown,
	) {
		ipcMain.handle(`agents:${channel}`, (event, ...values: unknown[]) => {
			if (URL.parse(event.senderFrame?.url ?? "")?.origin !== appOrigin)
				throw new Error("Not allowed.");
			return run(event, ...input.parse(values));
		});
	}
	async function pickFolder(
		event: IpcMainInvokeEvent,
		message: string,
		start: string | null,
	) {
		const window = BrowserWindow.fromWebContents(event.sender);
		if (!window) return null;
		const { filePaths } = await dialog.showOpenDialog(window, {
			message,
			buttonLabel: "Choose",
			defaultPath: start ?? app.getPath("home"),
			properties: ["openDirectory", "createDirectory"],
		});
		return filePaths[0] ?? null;
	}
	handle("folder", agentId, (_event, id) => settings.folder(id));
	handle("clear-folder", agentId, (_event, id) => settings.setFolder(id, null));
	handle("choose-folder", agentId, async (event, id) => {
		const path = await pickFolder(
			event,
			"Choose the project this agent works in",
			settings.folder(id),
		);
		if (path) settings.setFolder(id, path);
		return settings.folder(id);
	});
	handle("projects", nothing, () => settings.projects().map(projectOf));
	handle("add-project", nothing, async (event) => {
		const path = await pickFolder(
			event,
			"Choose a project folder",
			settings.projects()[0] ?? null,
		);
		if (!path) return null;
		settings.addProject(path);
		return projectOf(path);
	});
	handle("project-status", z.tuple([z.string()]), (_event, path) =>
		settings.projects().includes(path) ? projectStatus(path) : null,
	);
	handle("setup", z.tuple([z.uuid().nullable()]), (_event, id) =>
		settings.setup(id),
	);
	handle("save-setup", savedSetup, (_event, id, setup) =>
		settings.setSetup(id, setup),
	);
	handle("caffeine", nothing, () => settings.isCaffeinated());
	handle("set-caffeine", z.tuple([z.boolean()]), (_event, on) =>
		setCaffeine(on),
	);

	const refresh = () => void bridge?.refresh();
	keepAwake({ caffeine: settings.isCaffeinated() });
	update();
	setInterval(refresh, checkInterval);
	powerMonitor.on("resume", refresh);
	app.once("before-quit", () => bridge?.close());

	return {
		refresh,
		menu: (): MenuItemConstructorOptions => ({
			label: "Agents",
			submenu: [
				{
					label: "Work on This Computer",
					type: "checkbox",
					checked: settings.isOn(),
					click({ checked }) {
						settings.turn(checked);
						update();
					},
				},
				{
					label: "Caffeine Mode",
					type: "checkbox",
					checked: settings.isCaffeinated(),
					click: ({ checked }) => setCaffeine(checked),
				},
				{ type: "separator" },
				{
					label: "Stop All Work",
					enabled: settings.isOn(),
					click: () => bridge?.stopWork(),
				},
			],
		}),
	};
}

export type Agents = ReturnType<typeof startAgents>;
