import { createHash, randomBytes } from "node:crypto";
import { expect, test, vi } from "vitest";
import { api, client, login } from "./fixtures.ts";

const origin = "http://localhost:3000";

function newVerifier() {
	const verifier = randomBytes(32).toString("base64url");
	const challenge = createHash("sha256").update(verifier).digest("base64url");
	return { verifier, challenge };
}

async function post(path: string, body: unknown, cookie = "") {
	const { auth } = await import("#/modules/auth/auth.ts");
	return auth.handler(
		new Request(`${origin}/api/auth/desktop/${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: origin, cookie },
			body: JSON.stringify(body),
		}),
	);
}

async function codeFor(challenge: string) {
	const response = await post("code", { challenge }, client.cookie);
	expect(response.status).toBe(200);
	return ((await response.json()) as { code: string }).code;
}

test("the desktop app redeems a browser sign-in for its own session", async () => {
	await login("desk");
	const browser = client.cookie;
	const { verifier, challenge } = newVerifier();
	const code = await codeFor(challenge);
	const response = await post("session", { code, verifier });
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ signedIn: true });

	const cookies = response.headers.getSetCookie();
	client.cookie = cookies.map((cookie) => cookie.split(";")[0]).join("; ");
	expect(client.cookie).not.toBe(browser);
	expect(await api.account.get()).toMatchObject({ hasPassword: true });

	expect((await post("session", { code, verifier })).status).toBe(400);
});

test("a desktop code is useless without its verifier", async () => {
	await login("desk");
	const { verifier, challenge } = newVerifier();
	const code = await codeFor(challenge);
	const stolen = await post("session", {
		code,
		verifier: newVerifier().verifier,
	});
	expect(stolen.status).toBe(400);
	expect(stolen.headers.getSetCookie()).toEqual([]);
	expect((await post("session", { code, verifier })).status).toBe(400);
});

test("a desktop code expires and needs a signed-in browser", async () => {
	const { verifier, challenge } = newVerifier();
	expect((await post("code", { challenge })).status).toBe(401);
	await login("desk");
	const code = await codeFor(challenge);
	vi.setSystemTime(Date.now() + 3 * 60 * 1000);
	expect((await post("session", { code, verifier })).status).toBe(400);
	vi.useRealTimers();
});
