import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import {
	type AgentTool,
	type AgentToolCall,
	agentToolCall,
	agentTools,
	type ToolResult,
} from "@townsqr/contract/agent-tools";
import { z } from "zod";

export const serverName = "townsqr";
export type UseTool = (call: AgentToolCall) => Promise<ToolResult>;

const maxRequest = 64 * 1024;
const message = z.object({
	id: z.union([z.string(), z.number()]).optional(),
	method: z.string(),
	params: z.record(z.string(), z.unknown()).optional(),
});

async function read(request: IncomingMessage) {
	let text = "";
	for await (const chunk of request.setEncoding("utf8")) {
		text += chunk;
		if (text.length > maxRequest) return null;
	}
	try {
		return message.safeParse(JSON.parse(text)).data ?? null;
	} catch {
		return null;
	}
}

// An MCP server on this computer for a single run. It holds no login of its
// own: each call goes to TownSqr, which checks it against the run.
export async function serveTools(names: readonly AgentTool[], use: UseTool) {
	const token = randomBytes(32).toString("base64url");
	const secret = Buffer.from(`Bearer ${token}`);
	const tools = names.map((name) => ({
		name,
		description: agentTools[name].description,
		inputSchema: z.toJSONSchema(agentTools[name].input, { io: "input" }),
	}));

	async function call(params: Record<string, unknown> = {}) {
		const parsed = agentToolCall.safeParse({
			tool: params.name,
			input: params.arguments ?? {},
		});
		const known = names.some((name) => name === params.name);
		const result =
			known && parsed.success
				? await use(parsed.data).catch(() => ({
						ok: false,
						text: "TownSqr could not be reached.",
					}))
				: {
						ok: false,
						text: parsed.error
							? z.prettifyError(parsed.error)
							: "There is no such tool.",
					};
		return {
			content: [{ type: "text", text: result.text }],
			isError: !result.ok,
		};
	}

	const server = createServer(async (request, response) => {
		const given = Buffer.from(request.headers.authorization ?? "");
		if (given.length !== secret.length || !timingSafeEqual(given, secret))
			return void response.writeHead(401).end();
		if (request.method !== "POST") return void response.writeHead(405).end();
		const received = await read(request).catch(() => null);
		if (!received) return void response.writeHead(400).end();
		const { id, method, params } = received;
		if (id === undefined) return void response.writeHead(202).end();
		const answer = async () => {
			switch (method) {
				case "initialize":
					return {
						protocolVersion: params?.protocolVersion,
						capabilities: { tools: {} },
						serverInfo: { name: serverName, version: "1" },
					};
				case "ping":
					return {};
				case "tools/list":
					return { tools };
				case "tools/call":
					return call(params);
				default:
					return null;
			}
		};
		const result = await answer();
		response.writeHead(200, { "Content-Type": "application/json" }).end(
			JSON.stringify({
				jsonrpc: "2.0",
				id,
				...(result
					? { result }
					: { error: { code: -32601, message: "Method not found" } }),
			}),
		);
	});
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	const { port } = server.address() as AddressInfo;
	return {
		url: `http://127.0.0.1:${port}/`,
		token,
		close() {
			server.close();
			server.closeAllConnections();
		},
	};
}
