import { linkOptions } from "@tanstack/react-router";
import type { PostId } from "@townsqr/contract/model";
import type { NodeId } from "@townsqr/contract/ontology";

export function channelLink(workspace: string, channelSlug: string) {
	return linkOptions({
		to: "/$workspace/channels/$channelSlug",
		params: { workspace, channelSlug },
	});
}

// Posts open inside the channel unless the reader is browsing the feed.
export function postLink(
	workspace: string,
	channelSlug: string | null,
	postId: PostId,
	comment?: PostId,
) {
	const hash = comment ? `comment-${comment}` : undefined;
	if (!channelSlug)
		return linkOptions({
			to: "/$workspace/posts/$postId",
			params: { workspace, postId },
			hash,
		});
	return linkOptions({
		to: "/$workspace/channels/$channelSlug/posts/$postId",
		params: { workspace, channelSlug, postId },
		hash,
	});
}

export function feedLink(workspace: string, channelSlug: string | null) {
	if (!channelSlug)
		return linkOptions({ to: "/$workspace", params: { workspace } });
	return channelLink(workspace, channelSlug);
}

export function directLink(workspace: string, memberId: string) {
	return linkOptions({
		to: "/$workspace/dm/{-$memberId}",
		params: { workspace, memberId },
	});
}

export function ontologyLink(workspace: string, nodeId?: NodeId) {
	return linkOptions({
		to: "/$workspace/ontology/{-$nodeId}",
		params: { workspace, nodeId },
	});
}

export function channelSettingsLink(
	workspace: string,
	channelSlug: string,
	section?: "access",
) {
	return linkOptions({
		to: "/$workspace/settings/channels/$channelSlug/{-$section}",
		params: { workspace, channelSlug, section },
	});
}
