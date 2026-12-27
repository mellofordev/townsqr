import type { PresenceSnapshot } from "@townsqr/contract/presence";
import { expect, test, vi } from "vitest";
import {
	api,
	client,
	enableRoom,
	login,
	setup,
	summary,
	watchWorkspace,
} from "./fixtures.ts";

test("a status persists across workspaces, expires, and reaches members live", async () => {
	await enableRoom();
	const owner = await login("presence-owner");
	const { organizationId } = await setup("Presence");
	const team = await summary();
	expect.assert(team?.inviteCode);
	expect(team.user.presence).toEqual({ away: false, status: null });
	const guest = await login("presence-guest");
	await api.workspaces.join({ inviteCode: team.inviteCode });
	const guestView = await summary();
	expect.assert(guestView);

	const watcher = await watchWorkspace(owner, organizationId);
	const latest = () =>
		watcher.events.findLast((event) => event.type === "presence")?.members as
			| PresenceSnapshot
			| undefined;
	await vi.waitFor(() =>
		expect(Object.keys(latest() ?? {})).toEqual([team.user.memberId]),
	);

	const guestSocket = await watchWorkspace(guest, organizationId);
	await vi.waitFor(() =>
		expect(latest()?.[guestView.user.memberId]).toEqual({
			away: false,
			status: null,
		}),
	);

	client.cookie = guest;
	const status = { emoji: "🎧", text: "Focusing", clearAt: null };
	expect(await api.account.setPresence({ away: true, status })).toEqual({
		away: true,
		status,
	});
	await vi.waitFor(() =>
		expect(latest()?.[guestView.user.memberId]).toEqual({
			away: true,
			status,
		}),
	);
	expect((await summary())?.user.presence).toEqual({ away: true, status });

	client.cookie = owner;
	const people = await api.workspaces.people({ organizationId });
	expect(people.find((person) => person.name === "presence-guest")).toEqual(
		expect.objectContaining({ status }),
	);

	client.cookie = guest;
	expect(await api.account.setPresence({ away: false })).toEqual({
		away: false,
		status,
	});
	expect(
		await api.account.setPresence({
			status: { emoji: null, text: "Lunch", clearAt: Date.now() - 1 },
		}),
	).toEqual({ away: false, status: null });

	guestSocket.ws.close();
	await vi.waitFor(() =>
		expect(Object.keys(latest() ?? {})).toEqual([team.user.memberId]),
	);
});
