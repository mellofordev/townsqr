import { join } from "node:path";
import { app, BrowserWindow, nativeTheme, session, shell } from "electron";
import { browserSignIn } from "./browser-sign-in.ts";
import { showMenu } from "./menu.ts";
import { destination, pageAfterSignIn } from "./navigation.ts";
import { restrictPermissions } from "./permissions.ts";
import { startUpdates } from "./updates.ts";

const appUrl = app.isPackaged
	? "https://townsqr.boywithacap.com"
	: (process.env.TOWNSQR_URL ?? "http://localhost:3000");
const appOrigin = new URL(appUrl).origin;
const offlinePage = join(app.getAppPath(), "static/offline.html");
const cancelledLoad = -3;
let mainWindow: BrowserWindow | undefined;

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
			titleBarOverlay: { height: 40 },
			trafficLightPosition: { x: 16, y: 13 },
		}),
		backgroundColor: nativeTheme.shouldUseDarkColors ? "#111111" : "#ffffff",
		webPreferences: {
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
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
		showMenu({ updateReady: false });
		if (app.isPackaged) startUpdates(() => showMenu({ updateReady: true }));
		else app.dock?.setIcon(join(app.getAppPath(), "build/icon.png"));
		restrictPermissions(session.defaultSession, appOrigin);
		openWindow();
	});
} else app.quit();
