import { createHash } from "node:crypto";
import { get } from "node:http";
import { expect, test, vi } from "vitest";
import { browserSignIn } from "../src/browser-sign-in.ts";

const appOrigin = "https://townsqr.example";

async function start(
	redeem: (code: string, verifier: string) => Promise<boolean>,
) {
	const onSignedIn = vi.fn();
	const page = await new Promise<URL>((resolve) => {
		browserSignIn({
			appOrigin,
			open: (url) => resolve(new URL(url)),
			redeem,
		})(onSignedIn);
	});
	const port = page.searchParams.get("port");
	const visit = (path: string, host = `127.0.0.1:${port}`) =>
		new Promise<{ status?: number; location?: string }>((resolve, reject) => {
			get({ host: "127.0.0.1", port, path, headers: { host } }, (response) => {
				response.resume();
				resolve({
					status: response.statusCode,
					location: response.headers.location,
				});
			}).on("error", reject);
		});
	return { page, visit, onSignedIn };
}

test("the browser's code signs the app in once", async () => {
	const redeem = vi.fn(async () => true);
	const { page, visit, onSignedIn } = await start(redeem);
	expect(page.origin + page.pathname).toBe(`${appOrigin}/login/desktop`);
	expect(await visit("/?code=abc")).toEqual({
		status: 302,
		location: `${appOrigin}/login/desktop?result=signed-in`,
	});
	expect(onSignedIn).toHaveBeenCalledOnce();
	const [code, verifier] = redeem.mock.calls[0] as unknown as [string, string];
	expect(code).toBe("abc");
	expect(createHash("sha256").update(verifier).digest("base64url")).toBe(
		page.searchParams.get("challenge"),
	);
	await expect(visit("/?code=abc")).rejects.toThrow();
});

test("a rejected code leaves the app waiting for the real one", async () => {
	const { visit, onSignedIn } = await start(async (code) => code === "real");
	expect((await visit("/?code=forged")).location).toBe(
		`${appOrigin}/login/desktop?result=failed`,
	);
	expect((await visit("/")).status).toBe(404);
	expect((await visit("/?code=real", "evil.test")).status).toBe(404);
	expect(onSignedIn).not.toHaveBeenCalled();
	await visit("/?code=real");
	expect(onSignedIn).toHaveBeenCalledOnce();
});
