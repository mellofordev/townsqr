import { signInPath } from "./browser-sign-in.ts";

export type Destination = "app" | "sign-in" | "browser" | "blocked";

export function destination(url: string, appOrigin: string): Destination {
	const target = URL.parse(url);
	if (!target) return "blocked";
	if (target.origin === appOrigin)
		return target.pathname === signInPath ? "sign-in" : "app";
	return ["https:", "http:", "mailto:"].includes(target.protocol)
		? "browser"
		: "blocked";
}

export function pageAfterSignIn(url: string, appOrigin: string) {
	const next = URL.parse(url)?.searchParams.get("next") ?? "/";
	const page = URL.parse(next, appOrigin)?.href ?? appOrigin;
	return destination(page, appOrigin) === "app" ? page : appOrigin;
}
