import type { ChannelId, MessageId, PostId } from "@townsqr/contract/model";
import type {
	Notification,
	NotificationId,
	NotificationLevel,
} from "@townsqr/contract/notifications";
import type {
	Emoji,
	Mention,
	Post,
	TownSummary,
} from "@townsqr/contract/posts";
import type { TownSnapshot } from "@townsqr/contract/realtime";
import { type Change, catchUpLimit } from "@townsqr/contract/sync";
import { and, asc, eq, gt, lt, sql } from "drizzle-orm";
import {
	changeLog,
	channelMember,
	organizationChannel,
} from "#/db/schema/workspace.ts";
import type { WorkspaceDb } from "#/engine/storage.ts";
import { townStatusFor } from "#/modules/posts/feed.ts";

export type PostRecord = Omit<
	Post,
	"isAuthor" | "canDelete" | "reactions" | "town" | "createdAt" | "editedAt"
> & { createdAt: number; authorMemberId: string; town: boolean };

// What the log stores. Viewer-specific fields are derived when each socket
// receives the change.
export type Recorded =
	| { kind: "post.created"; post: PostRecord }
	| {
			kind: "post.edited";
			postId: PostId;
			channelId: ChannelId;
			body: string;
			mentions: Mention[];
			editedAt: number;
	  }
	| {
			kind: "post.deleted";
			postId: PostId;
			channelId: ChannelId;
			removed: PostId[];
	  }
	| {
			kind: "reaction.changed";
			postId: PostId;
			channelId: ChannelId;
			emoji: Emoji;
			count: number;
			memberId: string;
			active: boolean;
	  }
	| {
			kind: "town.changed";
			postId: PostId;
			channelId: ChannelId;
			count: number;
			summary?: TownSummary;
	  }
	| {
			kind: "dm.created";
			message: {
				id: MessageId;
				body: string;
				createdAt: number;
				senderId: string;
				recipientId: string;
			};
	  }
	| {
			kind: "notification.created";
			memberId: string;
			notification: Notification;
			unread: number;
	  }
	| {
			kind: "notifications.changed";
			memberId: string;
			read: NotificationId[] | "all";
			removed: NotificationId[];
			unread: number;
	  }
	| {
			kind: "notification.preference";
			memberId: string;
			channelId: ChannelId;
			level: NotificationLevel;
	  }
	| { kind: "session.changed"; memberId: string; sessionId: string }
	| { kind: "workspace.changed"; channelId?: ChannelId };

export type Audience = {
	memberId: string;
	manager: boolean;
	sessions?: boolean;
};

// A reset hint on a workspace change goes to everyone, including the members
// who just lost access to that channel.
function scope(change: Recorded) {
	switch (change.kind) {
		case "post.created":
			return { channelId: change.post.channelId, members: null };
		case "dm.created":
			return {
				channelId: null,
				members: [change.message.senderId, change.message.recipientId],
			};
		case "notification.created":
		case "notifications.changed":
		case "notification.preference":
		case "session.changed":
			return { channelId: null, members: [change.memberId] };
		case "workspace.changed":
			return { channelId: null, members: null };
		default:
			return { channelId: change.channelId, members: null };
	}
}

const retention = { rows: 50_000, ms: 30 * 24 * 60 * 60 * 1000 };

export function appendChange(db: WorkspaceDb, change: Recorded) {
	const { kind, ...data } = change;
	const at = Date.now();
	const row = db
		.insert(changeLog)
		.values({ at, kind, ...scope(change), data })
		.returning({ seq: changeLog.seq })
		.get();
	if (row.seq % 1000 === 0)
		db.delete(changeLog)
			.where(
				and(
					lt(changeLog.seq, row.seq - retention.rows),
					lt(changeLog.at, at - retention.ms),
				),
			)
			.run();
	return row.seq;
}

export function latestSeq(db: WorkspaceDb) {
	return (
		db
			.select({ seq: sql<number | null>`max(${changeLog.seq})` })
			.from(changeLog)
			.get()?.seq ?? 0
	);
}

// Null means the caller must reload what it shows: it has no position, its
// position is ahead of this log, or the rows it needs are pruned or too many.
export function changesSince(db: WorkspaceDb, since: number | null) {
	if (since === null) return null;
	const bounds = db
		.select({
			first: sql<number | null>`min(${changeLog.seq})`,
			last: sql<number | null>`max(${changeLog.seq})`,
		})
		.from(changeLog)
		.get();
	const last = bounds?.last ?? 0;
	if (since > last || (bounds?.first != null && since < bounds.first - 1))
		return null;
	const rows = db
		.select()
		.from(changeLog)
		.where(gt(changeLog.seq, since))
		.orderBy(asc(changeLog.seq))
		.limit(catchUpLimit + 1)
		.all();
	if (rows.length > catchUpLimit) return null;
	return rows.map((row) => ({
		seq: row.seq,
		change: { kind: row.kind, ...(row.data as object) } as Recorded,
	}));
}

type Channel = { restricted: boolean; members: Set<string> } | null;

// Channel permissions for one delivery, read once however many sockets receive it.
export function channelAccess(db: WorkspaceDb) {
	const cache = new Map<ChannelId, Channel>();
	const load = (id: ChannelId): Channel => {
		const rows = db
			.select({
				restricted: organizationChannel.restricted,
				member: channelMember.memberId,
			})
			.from(organizationChannel)
			.leftJoin(
				channelMember,
				eq(channelMember.channelId, organizationChannel.id),
			)
			.where(eq(organizationChannel.id, id))
			.all();
		const first = rows[0];
		if (!first) return null;
		return {
			restricted: first.restricted,
			members: new Set(rows.flatMap((row) => (row.member ? [row.member] : []))),
		};
	};
	return (viewer: Audience, id: ChannelId) => {
		let channel = cache.get(id);
		if (channel === undefined) {
			channel = load(id);
			cache.set(id, channel);
		}
		return (
			channel !== null &&
			(!channel.restricted ||
				viewer.manager ||
				channel.members.has(viewer.memberId))
		);
	};
}

export type ChannelAccess = ReturnType<typeof channelAccess>;

export function visibleTo(
	viewer: Audience,
	change: Recorded,
	canRead: ChannelAccess,
) {
	if (change.kind === "session.changed" && !viewer.sessions) return false;
	const { channelId, members } = scope(change);
	if (members) return members.includes(viewer.memberId);
	return channelId === null || canRead(viewer, channelId);
}

export function present(
	change: Recorded,
	viewer: Audience,
	towns: () => TownSnapshot,
): Change {
	switch (change.kind) {
		case "post.created": {
			const { town, ...post } = change.post;
			const isAuthor = post.authorMemberId === viewer.memberId;
			return {
				kind: change.kind,
				post: {
					...post,
					isAuthor,
					canDelete: isAuthor || viewer.manager,
					town: town ? townStatusFor(towns(), post.id) : undefined,
					reactions: [],
				},
			};
		}
		case "reaction.changed": {
			const { memberId, active, ...reaction } = change;
			return memberId === viewer.memberId
				? { ...reaction, mine: active }
				: reaction;
		}
		case "dm.created": {
			const { senderId, recipientId, ...message } = change.message;
			const mine = senderId === viewer.memberId;
			const peer = mine ? recipientId : senderId;
			return {
				kind: change.kind,
				peerId: peer === viewer.memberId ? null : peer,
				message: { ...message, mine },
			};
		}
		case "notification.created":
		case "notifications.changed":
		case "notification.preference":
		case "session.changed": {
			const { memberId: _, ...rest } = change;
			return rest;
		}
		default:
			return change;
	}
}
