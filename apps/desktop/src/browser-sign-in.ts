import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export const signInPath = "/login/desktop";
const patience = 10 * 60 * 1000;

type Options = {
	appOrigin: string;
	open: (url: string) => void;
	redeem: (code: string, verifier: string) => Promise<boolean>;
};

// Google refuses to sign people in inside an app window. The system browser
// signs in instead and returns a single-use code to a temporary local address.
export function browserSignIn({ appOrigin, open, redeem }: Options) {
	let stop = () => {};
	return (onSignedIn: () => void) => {
		stop();
		const verifier = randomBytes(32).toString("base64url");
		const challenge = createHash("sha256").update(verifier).digest("base64url");
		const page = new URL(signInPath, appOrigin);
		let host = "";

		const server = createServer(async (request, response) => {
			const url = URL.parse(request.url ?? "", "http://127.0.0.1");
			const code = url?.pathname === "/" && url.searchParams.get("code");
			if (request.method !== "GET" || request.headers.host !== host || !code) {
				response.writeHead(404, { Connection: "close" }).end();
				return;
			}
			const signedIn = await redeem(code, verifier).catch(() => false);
			page.search = `?result=${signedIn ? "signed-in" : "failed"}`;
			response
				.writeHead(302, {
					Location: page.href,
					"Cache-Control": "no-store",
					Connection: "close",
				})
				.end();
			if (!signedIn) return;
			stop();
			onSignedIn();
		});
		const timeout = setTimeout(() => stop(), patience);
		stop = () => {
			clearTimeout(timeout);
			server.close();
		};
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address() as AddressInfo;
			host = `127.0.0.1:${port}`;
			page.search = `?port=${port}&challenge=${challenge}`;
			open(page.href);
		});
	};
}
