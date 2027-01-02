import {
	type AnyContractRouter,
	type ContractProcedure,
	type InferSchemaOutput,
	oc,
} from "@orpc/contract";
import { z } from "zod";
import {
	channelAccess,
	channelAccessInput,
	channelGrant,
	createdInvitations,
	invitationTarget,
	invitePreview,
	joinedWorkspace,
	joinWorkspace,
	memberRoleChange,
	memberTarget,
	newInvitation,
	sharedInviteChange,
	workspaceAccess,
} from "./access.ts";
import { agentRun, finishedRun, heldRun, reportedSteps } from "./agent-runs.ts";
import { toolResult, toolUse } from "./agent-tools.ts";
import {
	agentPhotoChange,
	agentRename,
	createdAgent,
	newAgent,
} from "./agents.ts";
import {
	contact,
	directHistory,
	directHistoryInput,
	directMessageInput,
} from "./direct-messages.ts";
import { customEmoji, customEmojiRef, newCustomEmoji } from "./emoji.ts";
import { files, filesPage } from "./files.ts";
import { channelTarget, messageId, postId, workspaceTarget } from "./model.ts";
import {
	channelPreference,
	channelPreferenceInput,
	markReadInput,
	notificationPage,
	notificationPageInput,
	ringInput,
	ringResult,
} from "./notifications.ts";
import {
	feed,
	feedPage,
	mentionCandidate,
	mentionSearch,
	newPost,
	postEdit,
	postRef,
	reactionChange,
	reactionTarget,
	reactor,
} from "./posts.ts";
import { presence, presenceChange } from "./presence.ts";
import { ticket, ticketRequest } from "./realtime.ts";
import {
	account,
	accountRemoval,
	authProviders,
	avatarChange,
	sessionUser,
} from "./session.ts";
import {
	newSession,
	newSessionMessage,
	runStep,
	runTarget,
	session,
	sessionDetail,
	sessionLookup,
	sessionProject,
	sessionRename,
	sessionTarget,
} from "./sessions.ts";
import {
	channelIconChange,
	channelRename,
	createdChannel,
	createdWorkspace,
	logoChange,
	newChannel,
	newWorkspace,
	person,
	workspace,
	workspaceList,
	workspaceLookup,
	workspaceRename,
} from "./workspace.ts";

// One contract for every client. Procedures read the workspace from their
// input; nothing depends on a server-side "current workspace".
export const contract = {
	session: {
		get: oc.output(sessionUser.nullable()),
		providers: oc.output(authProviders),
	},
	account: {
		get: oc.output(account),
		setAvatar: oc.input(avatarChange).output(z.void()),
		setPresence: oc.input(presenceChange).output(presence),
		remove: oc.input(accountRemoval).output(z.void()),
	},
	workspaces: {
		list: oc.output(workspaceList),
		get: oc.input(workspaceLookup).output(workspace),
		create: oc.input(newWorkspace).output(createdWorkspace),
		join: oc.input(joinWorkspace).output(joinedWorkspace),
		previewInvite: oc.input(joinWorkspace).output(invitePreview),
		setDefault: oc.input(workspaceTarget).output(z.void()),
		rename: oc.input(workspaceRename).output(z.void()),
		setLogo: oc.input(logoChange).output(z.void()),
		remove: oc.input(workspaceTarget).output(z.void()),
		people: oc.input(workspaceTarget).output(person.array()),
	},
	emoji: {
		list: oc.input(workspaceTarget).output(customEmoji.array()),
		add: oc.input(newCustomEmoji).output(customEmoji),
		remove: oc.input(customEmojiRef).output(z.void()),
	},
	members: {
		access: oc.input(workspaceTarget).output(workspaceAccess),
		invite: oc.input(newInvitation).output(createdInvitations),
		revokeInvitation: oc.input(invitationTarget).output(z.void()),
		changeSharedInvite: oc.input(sharedInviteChange).output(z.void()),
		changeRole: oc.input(memberRoleChange).output(z.void()),
		remove: oc.input(memberTarget).output(z.void()),
	},
	agents: {
		create: oc.input(newAgent).output(createdAgent),
		rename: oc.input(agentRename).output(z.void()),
		setPhoto: oc.input(agentPhotoChange).output(z.void()),
		remove: oc.input(memberTarget).output(z.void()),
		claimRun: oc.input(workspaceTarget).output(agentRun.nullable()),
		keepRun: oc.input(heldRun).output(z.void()),
		reportSteps: oc.input(reportedSteps).output(z.void()),
		finishRun: oc.input(finishedRun).output(z.void()),
		useTool: oc.input(toolUse).output(toolResult),
	},
	sessions: {
		list: oc.input(workspaceTarget).output(session.array()),
		get: oc.input(sessionLookup).output(sessionDetail),
		start: oc.input(newSession).output(z.void()),
		send: oc.input(newSessionMessage).output(z.void()),
		rename: oc.input(sessionRename).output(z.void()),
		setProject: oc.input(sessionProject).output(z.void()),
		markRead: oc.input(sessionTarget).output(z.void()),
		stop: oc.input(sessionTarget).output(z.void()),
		remove: oc.input(sessionTarget).output(z.void()),
		steps: oc.input(runTarget).output(runStep.array()),
	},
	channels: {
		create: oc.input(newChannel).output(createdChannel),
		rename: oc.input(channelRename).output(createdChannel),
		setIcon: oc.input(channelIconChange).output(z.void()),
		remove: oc.input(channelTarget).output(z.void()),
		access: oc.input(channelTarget).output(channelAccess),
		setMemberAccess: oc.input(channelGrant).output(z.void()),
		updateAccess: oc.input(channelAccessInput).output(z.void()),
	},
	posts: {
		feed: oc.input(feedPage).output(feed),
		create: oc.input(newPost).output(postId),
		edit: oc.input(postEdit).output(z.void()),
		remove: oc.input(postRef).output(z.void()),
		react: oc.input(reactionChange).output(z.void()),
		reactors: oc.input(reactionTarget).output(reactor.array()),
		mentionCandidates: oc.input(mentionSearch).output(mentionCandidate.array()),
		files: oc.input(filesPage).output(files),
	},
	dms: {
		inbox: oc.input(workspaceTarget).output(contact.array()),
		history: oc.input(directHistoryInput).output(directHistory),
		send: oc.input(directMessageInput).output(messageId),
	},
	notifications: {
		list: oc.input(notificationPageInput).output(notificationPage),
		markRead: oc.input(markReadInput).output(z.void()),
		preferences: oc.input(workspaceTarget).output(channelPreference.array()),
		setPreference: oc.input(channelPreferenceInput).output(z.void()),
	},
	town: {
		ring: oc.input(ringInput).output(ringResult),
	},
	realtime: {
		ticket: oc.input(ticketRequest).output(ticket),
	},
};

export type Contract = typeof contract;

// What each handler receives after the input schema has parsed the request.
type ParsedInputs<T extends AnyContractRouter> = {
	[K in keyof T]: T[K] extends ContractProcedure<
		infer Input,
		infer _Output,
		infer _Errors,
		infer _Meta
	>
		? InferSchemaOutput<Input>
		: T[K] extends AnyContractRouter
			? ParsedInputs<T[K]>
			: never;
};
export type ContractInputs = ParsedInputs<Contract>;
