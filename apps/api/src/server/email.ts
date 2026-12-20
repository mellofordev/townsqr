import { waitUntil } from "cloudflare:workers";
import { getEnvValue } from "#/server/env.ts";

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

// Resolves to whether the provider accepted the message. Callers have already
// committed their write, so a delivery failure is reported, never thrown.
export async function sendEmail(email: Email): Promise<boolean> {
	const key = getEnvValue("RESEND_API_KEY");
	const from = getEnvValue("EMAIL_FROM");
	if (!key || !from) {
		console.info(
			`Email not sent (RESEND_API_KEY or EMAIL_FROM is unset)\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}`,
		);
		return false;
	}
	try {
		const response = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${key}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				from,
				to: [email.to],
				subject: email.subject,
				text: email.text,
				html: email.html,
				...(email.replyTo ? { reply_to: email.replyTo } : {}),
			}),
		});
		if (!response.ok)
			throw new Error(
				`Resend responded ${response.status}: ${await response.text()}`,
			);
		return true;
	} catch (error) {
		console.warn("Email delivery failed", error);
		return false;
	}
}

// Auth flows answer immediately, so response timing never reveals whether an
// address has an account.
export function sendInBackground(email: Email) {
	waitUntil(sendEmail(email));
}
