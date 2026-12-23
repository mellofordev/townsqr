import { waitUntil } from "cloudflare:workers";
import { getEnv, getEnvValue } from "#/core/env.ts";

export type Email = {
	to: string;
	subject: string;
	text: string;
	html: string;
	replyTo?: string;
};

export function appOrigin() {
	return getEnvValue("BETTER_AUTH_URL")?.replace(/\/+$/, "");
}

function sender(from: string) {
	const [, name, email] = /^([^<>]+)<([^<>]+)>$/.exec(from) ?? [];
	return name && email ? { name: name.trim(), email: email.trim() } : from;
}

// Resolves to whether the provider accepted the message. Callers have already
// committed their write, so a delivery failure is reported, never thrown.
export async function sendEmail(email: Email): Promise<boolean> {
	const binding = getEnv().EMAIL;
	const from = getEnvValue("EMAIL_FROM");
	if (!binding || !from) {
		console.info("Email skipped because EMAIL or EMAIL_FROM is missing");
		return false;
	}
	try {
		await binding.send({ ...email, from: sender(from) });
		return true;
	} catch (error) {
		// Provider messages can contain recipient addresses. Log only the code.
		const code =
			error instanceof Error && "code" in error ? error.code : "unknown";
		console.warn("Email delivery failed", code);
		return false;
	}
}

// Auth flows answer immediately, so response timing never reveals whether an
// address has an account.
export function sendInBackground(email: Email) {
	waitUntil(sendEmail(email));
}
