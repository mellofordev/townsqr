import { join } from "node:path";
import { app, BrowserWindow, nativeTheme, session, shell } from "electron";
import { type Agents, startAgents } from "./agents/index.ts";
import { browserSignIn } from "./browser-sign-in.ts";
import { showMenu } from "./menu.ts";
import { destination, pageAfterSignIn } from "./navigation.ts";
import { restrictPermissions } from "./permissions.ts";
import { startUpdates } from "./updates.ts";

const appUrl = app.isPackaged
	? "https://app.townsqr.work"
	: (process.env.TOWNSQR_URL ?? "http://localhost:3000");
const appOrigin = new URL(appUrl).origin;
const offlinePage = join(app.getAppPath(), "static/offline.html");
const cancelledLoad = -3;
let mainWindow: BrowserWindow | undefined;
let agents: Agents | undefined;
let updateReady = false;

const refreshMenu = () => showMenu({ updateReady, agents: agents?.menu() });

const signIn = browserSignIn({
	appOrigin,
	open: (url) => void shell.openExternal(url),
	async redeem(code, verifier) {
		const response = await session.defaultSession.fetch(
			`${appOrigin}/api/auth/desktop/session`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json", Origin: appOrigin },
				body: JSON.stringify({ code, verifier }),
			},
		);
		return response.ok;
	},
});

function openElsewhere(url: string) {
	const place = destination(url, appOrigin);
	if (place === "browser") void shell.openExternal(url);
	if (place === "sign-in")
		signIn(() => {
			showWindow(pageAfterSignIn(url, appOrigin));
			app.focus({ steal: true });
		});
}

function openWindow(url = appUrl) {
	const window = new BrowserWindow({
		width: 1280,
		height: 820,
		minWidth: 420,
		minHeight: 560,
		show: false,
		...(process.platform === "darwin" && {
			titleBarStyle: "hidden" as const,
			titleBarOverlay: { height: 56 },
			trafficLightPosition: { x: 20, y: 21 },
		}),
		backgroundColor: nativeTheme.shouldUseDarkColors ? "#111111" : "#ffffff",
		webPreferences: {
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
			preload: join(app.getAppPath(), "dist/preload.cjs"),
		},
	});
	const { webContents } = window;
	mainWindow = window;
	window.once("closed", () => {
		mainWindow = undefined;
	});
	window.once("ready-to-show", () => window.show());
	webContents.on("did-change-theme-color", (_event, color) => {
		if (color) window.setBackgroundColor(color);
	});
	// Signing in or out and opening another workspace all change this part.
	let workspace = "";
	const visited = (url: string) => {
		const next = URL.parse(url)?.pathname.split("/")[1] ?? "";
		if (next === workspace) return;
		workspace = next;
		agents?.refresh();
	};
	webContents.on("did-navigate", (_event, url) => visited(url));
	webContents.on("did-navigate-in-page", (_event, url) => visited(url));
	webContents.on("will-navigate", (event) => {
		if (destination(event.url, appOrigin) === "app") return;
		event.preventDefault();
		openElsewhere(event.url);
	});
	webContents.on("will-redirect", (event) => {
		if (!event.isMainFrame || destination(event.url, appOrigin) === "app")
			return;
		event.preventDefault();
		openElsewhere(event.url);
	});
	webContents.setWindowOpenHandler(({ url }) => {
		if (destination(url, appOrigin) === "app") void webContents.loadURL(url);
		else openElsewhere(url);
		return { action: "deny" };
	});
	webContents.on("did-fail-load", (_event, code, _reason, url, isMainFrame) => {
		if (!isMainFrame || code === cancelledLoad || url.startsWith("file:"))
			return;
		void window.loadFile(offlinePage, { query: { url } });
	});
	window.loadURL(url).catch(() => {});
}

function showWindow(url?: string) {
	if (!mainWindow) return openWindow(url);
	if (url) mainWindow.loadURL(url).catch(() => {});
	if (mainWindow.isMinimized()) mainWindow.restore();
	mainWindow.focus();
}

if (!app.isPackaged)
	app.setPath("userData", join(app.getPath("appData"), "Townsqr Dev"));

if (app.requestSingleInstanceLock()) {
	app.on("second-instance", () => showWindow());
	app.on("activate", () => showWindow());
	app.on("window-all-closed", () => {
		if (process.platform !== "darwin") app.quit();
	});
	void app.whenReady().then(() => {
		agents = startAgents({
			appOrigin,
			onChange: () => refreshMenu(),
			openPage(path) {
				showWindow(new URL(path, appOrigin).href);
				app.focus({ steal: true });
			},
		});
		refreshMenu();
		if (app.isPackaged)
			startUpdates(() => {
				updateReady = true;
				refreshMenu();
			});
		else app.dock?.setIcon(join(app.getAppPath(), "build/icon.png"));
		restrictPermissions(session.defaultSession, appOrigin);
		openWindow();
	});
} else app.quit();
