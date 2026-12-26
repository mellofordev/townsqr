import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { notificationsOptions } from "@townsqr/client/notifications";
import type { Notification, ReadTarget } from "@townsqr/contract/notifications";
import type { Workspace } from "@townsqr/contract/workspace";
import { useEffect } from "react";
import { api } from "#/lib/api.ts";

export function useUnread(workspace: Workspace) {
	const { data } = useInfiniteQuery({
		...notificationsOptions(api, workspace),
		select: (pages) => pages.pages[0]?.unread ?? 0,
	});
	return data ?? 0;
}

export function useDirectUnread(workspace: Workspace) {
	const { data } = useInfiniteQuery({
		...notificationsOptions(api, workspace),
		select: (pages) => {
			const counts = new Map<string, number>();
			for (const page of pages.pages)
				for (const item of page.items)
					if (item.kind === "dm" && !item.read)
						counts.set(
							item.actor.memberId,
							(counts.get(item.actor.memberId) ?? 0) + 1,
						);
			return counts;
		},
	});
	return data ?? new Map<string, number>();
}

export function useMarkRead(workspace: Workspace) {
	return useMutation({
		mutationFn: (target: ReadTarget) =>
			api.notifications.markRead({ organizationId: workspace.id, target }),
	});
}

function matches(item: Notification, target: ReadTarget) {
	switch (target.kind) {
		case "dm":
			return item.kind === "dm" && item.actor.memberId === target.peerId;
		case "thread":
			return item.rootId === target.rootId || item.postId === target.rootId;
		default:
			return false;
	}
}

let onScreen: Extract<ReadTarget, { kind: "dm" | "thread" }> | null = null;

export function isOnScreen(item: Notification) {
	return onScreen !== null && matches(item, onScreen);
}

// What is on screen counts as read, including notifications that arrive
// while the reader is looking at it.
export function useReadOnView(
	workspace: Workspace,
	target: Extract<ReadTarget, { kind: "dm" | "thread" }> | null,
) {
	const { data: pending } = useInfiniteQuery({
		...notificationsOptions(api, workspace),
		select: (pages) =>
			target
				? pages.pages.reduce(
						(total, page) =>
							total +
							page.items.filter((item) => !item.read && matches(item, target))
								.length,
						0,
					)
				: 0,
	});
	const { mutate } = useMarkRead(workspace);
	const key = target ? JSON.stringify(target) : null;
	useEffect(() => {
		if (!key) return;
		const current = JSON.parse(key);
		onScreen = current;
		return () => {
			if (onScreen === current) onScreen = null;
		};
	}, [key]);
	useEffect(() => {
		if (!key || !pending) return;
		const read = () => {
			if (document.visibilityState === "visible") mutate(JSON.parse(key));
		};
		read();
		document.addEventListener("visibilitychange", read);
		return () => document.removeEventListener("visibilitychange", read);
	}, [key, pending, mutate]);
}
