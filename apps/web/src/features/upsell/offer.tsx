import { Link } from "@tanstack/react-router";
import type { Workspace } from "@townsqr/contract/workspace";
import { toast } from "sonner";
import { AppleIcon } from "#/components/icons.tsx";
import { Button, buttonVariants } from "#/components/ui/button.tsx";
import { inDesktopApp } from "#/lib/desktop.ts";

const downloadPage = "https://townsqr.work/download/";
const macApp =
	"https://github.com/mellofordev/townsqr/releases/latest/download/Townsqr-arm64.dmg";

const onMac = () =>
	/Mac/.test(navigator.platform) && navigator.maxTouchPoints < 2;

// What is missing before agents can work: the app, a version of it that runs
// them, or the agents themselves.
type Need = "download" | "update" | "setup";

export function currentNeed(): Need {
	if (window.townsqrDesktop) return "setup";
	return inDesktopApp ? "update" : "download";
}

export const details: Record<Need, string> = {
	download: "Run Claude Code and Codex from the desktop app.",
	update: "Choose Check for Updates in the Townsqr menu, then restart.",
	setup: "Add Claude Code or Codex and give each one a name.",
};

function copyLink() {
	void navigator.clipboard.writeText(downloadPage).then(
		() => toast.success("Link copied. Open it on your Mac."),
		() => toast.error("Couldn’t copy the link"),
	);
}

// The one step that gets someone closer to using agents.
export function OfferAction({
	workspace,
	onLeave,
}: {
	workspace: Workspace;
	onLeave?: () => void;
}) {
	const need = currentNeed();
	if (need === "update") return null;
	if (need === "setup")
		return (
			<Link
				data-main
				to="/$workspace/settings/agents"
				params={{ workspace: workspace.slug }}
				onClick={onLeave}
				className={buttonVariants({ size: "lg" })}
			>
				Add your first agent
			</Link>
		);
	if (!onMac())
		return (
			<Button size="lg" data-main onClick={copyLink}>
				Copy download link
			</Button>
		);
	return (
		<a data-main href={macApp} className={buttonVariants({ size: "lg" })}>
			<AppleIcon className="-mt-0.5" />
			Download for Mac
		</a>
	);
}
