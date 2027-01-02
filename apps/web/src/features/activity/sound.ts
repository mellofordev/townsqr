import type { Notification } from "@townsqr/contract/notifications";
import { playInOneTab } from "#/lib/sounds.ts";
import { isOnScreen } from "./use-activity.ts";

export function alertNotification(notification: Notification) {
	if (document.hasFocus() && isOnScreen(notification)) return;
	playInOneTab(notification.kind === "dm" ? "message" : "notification");
}
