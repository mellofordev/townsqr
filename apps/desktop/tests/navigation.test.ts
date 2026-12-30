import { expect, test } from "vitest";
import { destination, pageAfterSignIn } from "../src/navigation.ts";

const origin = "https://townsqr.example";

test.each([
	["https://townsqr.example/acme/channels/general", "app"],
	["https://townsqr.example/login/desktop?next=%2F", "sign-in"],
	["https://townsqr.example.evil.test/login/desktop", "browser"],
	["http://townsqr.example/acme", "browser"],
	["https://github.com/mellofordev", "browser"],
	["mailto:alex@example.com", "browser"],
	["file:///etc/passwd", "blocked"],
	["javascript:alert(1)", "blocked"],
	["vscode://file/tmp", "blocked"],
	["not a url", "blocked"],
])("%s opens in %s", (url, expected) => {
	expect(destination(url, origin)).toBe(expected);
});

test.each([
	["/join/abc", `${origin}/join/abc`],
	["https://evil.test/", origin],
	["//evil.test/", origin],
	["/login/desktop", origin],
])("signing in with next=%s opens %s", (next, expected) => {
	const url = `${origin}/login/desktop?next=${encodeURIComponent(next)}`;
	expect(pageAfterSignIn(url, origin)).toBe(expected);
});
