import { links } from "@townsqr/contract/links";
import type { Email } from "#/modules/email/send.ts";

const escapes: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&#39;",
};
function escapeHtml(value: string) {
	return value.replace(/[&<>"']/g, (char) => escapes[char] ?? char);
}

type Message = {
	to: string;
	subject: string;
	heading: string;
	paragraphs: string[];
	action?: { label: string; url: string };
	footnote?: string;
	replyTo?: string;
};

// One plain-text and one HTML rendering from the same copy. Every value is
// escaped, so names and workspace titles can never inject markup.
function compose({
	to,
	subject,
	heading,
	paragraphs,
	action,
	footnote,
	replyTo,
}: Message): Email {
	const text = [
		heading,
		"",
		...paragraphs.flatMap((paragraph) => [paragraph, ""]),
		...(action ? [`${action.label}: ${action.url}`, ""] : []),
		...(footnote ? [footnote] : []),
	]
		.join("\n")
		.trim();
	const body = [
		`<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;font-weight:600;">${escapeHtml(heading)}</h1>`,
		...paragraphs.map(
			(paragraph) =>
				`<p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#52525b;">${escapeHtml(paragraph)}</p>`,
		),
		action
			? `<p style="margin:24px 0 0;"><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#18181b;color:#ffffff;font-size:14px;font-weight:500;text-decoration:none;">${escapeHtml(action.label)}</a></p>`
			: "",
		footnote
			? `<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#8a8a85;">${escapeHtml(footnote)}</p>`
			: "",
		action
			? `<p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#a1a1aa;word-break:break-all;">${escapeHtml(action.url)}</p>`
			: "",
	].join("\n");
	const html = `<!doctype html>
<html>
<body style="margin:0;padding:32px 16px;background:#f6f6f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#ffffff;border:1px solid #e7e7e4;border-radius:16px;">
<tr><td style="padding:32px;">${body}</td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:#8a8a85;">TownSqr</p>
</td></tr></table>
</body>
</html>`;
	return { to, subject, text, html, replyTo };
}

export function welcomeEmail({
	origin,
	to,
	name,
}: {
	origin: string;
	to: string;
	name: string;
}) {
	return compose({
		to,
		subject: "Welcome to TownSqr",
		heading: `Welcome to TownSqr, ${name}`,
		paragraphs: [
			"TownSqr brings your team’s posts, conversations and calls into one place.",
			"Create a workspace and invite your teammates, or open an invite link from your team to join theirs.",
		],
		action: { label: "Open TownSqr", url: `${origin}/` },
		footnote: `You’re receiving this because ${to} was used to create a TownSqr account.`,
	});
}

export function invitationEmail({
	origin,
	to,
	code,
	workspace,
	inviter,
}: {
	origin: string;
	to: string;
	code: string;
	workspace: string;
	inviter: { name: string; email: string };
}) {
	return compose({
		to,
		replyTo: inviter.email,
		subject: `${inviter.name} invited you to ${workspace} on TownSqr`,
		heading: `Join ${workspace} on TownSqr`,
		paragraphs: [
			`${inviter.name} (${inviter.email}) invited you to collaborate in ${workspace}.`,
		],
		action: { label: "Join workspace", url: `${origin}${links.join(code)}` },
		footnote: `Sign in or create an account with ${to} to accept. The link works once and expires in 7 days.`,
	});
}

export function resetPasswordEmail({ to, url }: { to: string; url: string }) {
	return compose({
		to,
		subject: "Reset your TownSqr password",
		heading: "Reset your password",
		paragraphs: [
			"We received a request to reset the password for your TownSqr account.",
		],
		action: { label: "Choose a new password", url },
		footnote:
			"This link expires in 1 hour and works once. If you didn’t ask to reset your password, you can ignore this email.",
	});
}

export function passwordChangedEmail({
	origin,
	to,
}: {
	origin: string;
	to: string;
}) {
	return compose({
		to,
		subject: "Your TownSqr password was changed",
		heading: "Your password was changed",
		paragraphs: [
			`The password for ${to} was just changed.`,
			"If you didn’t do this, reset your password right away to secure your account.",
		],
		action: { label: "Reset password", url: `${origin}/forgot-password` },
	});
}
