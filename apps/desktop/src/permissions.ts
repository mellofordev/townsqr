import { type Session, systemPreferences } from "electron";

const allowed = new Set([
	"clipboard-sanitized-write",
	"display-capture",
	"fullscreen",
	"media",
	"notifications",
	"speaker-selection",
]);

async function hasDeviceAccess(kinds: readonly string[]) {
	if (process.platform !== "darwin") return true;
	for (const kind of kinds) {
		const device = kind === "video" ? "camera" : "microphone";
		if (!(await systemPreferences.askForMediaAccess(device))) return false;
	}
	return true;
}

export function restrictPermissions(session: Session, appOrigin: string) {
	const permitted = (permission: string, url: string) =>
		allowed.has(permission) && URL.parse(url)?.origin === appOrigin;

	session.setPermissionCheckHandler((_contents, permission, origin) =>
		permitted(permission, origin),
	);
	session.setPermissionRequestHandler(
		(_contents, permission, respond, details) => {
			if (!permitted(permission, details.requestingUrl)) return respond(false);
			const kinds = "mediaTypes" in details ? (details.mediaTypes ?? []) : [];
			if (permission !== "media") return respond(true);
			hasDeviceAccess(kinds).then(respond, () => respond(false));
		},
	);
	session.setDisplayMediaRequestHandler((_request, respond) => respond({}), {
		useSystemPicker: true,
	});
}
