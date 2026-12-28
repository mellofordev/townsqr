import { expect, test, vi } from "vitest";
import { env, login } from "./fixtures.ts";

const origin = "http://localhost:3000";
const unexpected = {
	code: "INTERNAL_SERVER_ERROR",
	message: "Something went wrong. Please try again.",
};

async function post(path: string, body: object) {
	const { default: worker } = await import("#/index.ts");
	return worker.fetch(
		new Request(`${origin}/api${path}`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: origin,
				"x-csrf-token": "orpc",
			},
			body: JSON.stringify(body),
		}),
		env,
	);
}

const signIn = (email: string) =>
	post("/auth/sign-in/email", { email, password: "example-passphrase" });

function breakTable(name: string) {
	return env.CORE_DB.prepare(
		`ALTER TABLE "${name}" RENAME TO "${name}_missing"`,
	).run();
}

function captureErrors() {
	return vi.spyOn(console, "error").mockImplementation(() => {});
}

test("signing in to an unknown account is refused, not a server error", async () => {
	await login("ana");
	const response = await signIn("nobody@example.com");
	expect(response.status).toBe(401);
	expect(await response.json()).toMatchObject({
		code: "INVALID_EMAIL_OR_PASSWORD",
	});
});

test("a database failure during sign-in returns a readable error and logs no email", async () => {
	const errors = captureErrors();
	await breakTable("user");
	const response = await signIn("nobody@example.com");
	expect(response.status).toBe(500);
	expect(await response.json()).toEqual(unexpected);
	const logged = errors.mock.calls.flat().map(String).join("\n");
	expect(logged).toContain("no such table: user");
	expect(logged).not.toContain("nobody@example.com");
});

test("an unexpected procedure failure is logged and hides its details", async () => {
	const errors = captureErrors();
	await breakTable("organization");
	const response = await post("/rpc/workspaces/previewInvite", {
		json: { inviteCode: "ABCDEF" },
	});
	expect(response.status).toBe(500);
	expect(await response.json()).toMatchObject({ json: unexpected });
	expect(errors.mock.calls.flat().map(String).join("\n")).toContain(
		"no such table: organization",
	);
});

test("expected procedure errors keep their code and stay out of the log", async () => {
	const errors = captureErrors();
	const response = await post("/rpc/workspaces/previewInvite", {
		json: { inviteCode: "ABCDEF" },
	});
	expect(response.status).toBe(404);
	expect(await response.json()).toMatchObject({
		json: { code: "INVITE_NOT_FOUND" },
	});
	expect(errors).not.toHaveBeenCalled();
});
