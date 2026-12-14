/**
 * A loopback OpenAI-compatible bridge in front of the AtomCode daemon.
 *
 * AtomCode's daemon is NOT an OpenAI endpoint: it posts
 * `{ message, provider, reasoning_effort, working_dir }` to `/chat` and reads a
 * private SSE stream (`text` deltas, `done`, …). DSH — and pi-ai underneath it —
 * speak `/v1/chat/completions`. This module closes the gap with a tiny HTTP
 * server bound to 127.0.0.1 that translates OpenAI requests into the daemon
 * protocol and the daemon stream back into OpenAI chunks. Nothing is exposed
 * off the machine.
 *
 * Context: the daemon keeps sessions server-side (`session_id`) and ignores a
 * multi-role messages array. DSH is a stateless model client and sends the full
 * history every turn, so the bridge flattens the whole conversation into one
 * labelled user turn and leaves `session_id` empty — the harness owns context.
 *
 * Tool calling (best-effort): AtomCode is an autonomous agent whose own tool
 * loop may run inside the daemon. When the harness supplies OpenAI `tools`, the
 * bridge presents them as a neutral "available functions" list; if the model
 * emits a parseable `{"name","arguments"}` call, it is returned as a standard
 * OpenAI `tool_calls` response for the harness to execute. A model that answers
 * directly is passed through as plain text — the protocol never breaks.
 *
 * @module dsh-connect-atomcode/chat
 */

import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";

import { DEFAULT_PORT, PLUGIN_NAME, PROVIDER_ID } from "./constants.js";
import { streamChat as daemonStream } from "./atom.js";

/** The models advertised before the first live /models fetch lands. */
export const FALLBACK_MODELS = [
	{
		wire: "AtomGit-Qwen4-35B-A3B",
		displayName: "AtomGit Qwen4-35B-A3B",
		contextWindow: 1_000_000,
		maxTokens: 8192,
		efforts: { low: "low", high: "high", max: "xhigh" }
	},
	{
		wire: "AtomGit-glm5.3-flash",
		displayName: "AtomGit GLM-5.3-Flash",
		contextWindow: 512_000,
		maxTokens: 8192,
		efforts: { low: "low", high: "high" }
	}
];

/** Keep for status/compat; the picker is driven by the live catalog. */
export const BRIDGE_MODEL = {
	id: FALLBACK_MODELS[0].wire,
	name: FALLBACK_MODELS[0].displayName,
	contextWindow: FALLBACK_MODELS[0].contextWindow,
	maxTokens: FALLBACK_MODELS[0].maxTokens
};

/** Translate a live AtomCode /models row into a bridge entry. */
export function toBridgeModels(rows) {
	const source = Array.isArray(rows) && rows.length > 0 ? rows : [];
	const seen = new Set();
	const models = [];
	for (const row of source) {
		const wire = typeof row?.provider === "string" ? row.provider.trim() : "";
		if (wire.length === 0 || seen.has(wire)) continue;
		seen.add(wire);
		const efforts = {};
		for (const level of row.effortLevels ?? []) {
			const key = level === "xhigh" ? "max" : level;
			if (["low", "medium", "high", "max"].includes(key)) efforts[key] = level;
		}
		models.push({
			wire,
			displayName: typeof row?.model === "string" && row.model.length > 0 ? `AtomCode · ${row.model}` : wire,
			contextWindow: row.contextWindow ?? BRIDGE_MODEL.contextWindow,
			maxTokens: BRIDGE_MODEL.maxTokens,
			efforts
		});
	}
	return models.length > 0 ? models : FALLBACK_MODELS;
}

const BRIDGE_PREFIX = "/v1";

/** Flatten one OpenAI message's content into text. */
function contentText(content) {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((part) => (typeof part === "string" ? part : typeof part?.text === "string" ? part.text : ""))
		.filter(Boolean)
		.join("\n");
}

/** Present the harness tools as a neutral function list. */
function toolCatalog(tools) {
	if (!Array.isArray(tools) || tools.length === 0) return "";
	const lines = [];
	for (const tool of tools) {
		const fn = tool?.function ?? tool;
		const name = typeof fn?.name === "string" ? fn.name.trim() : "";
		if (name.length === 0) continue;
		const description = typeof fn?.description === "string" ? fn.description.trim() : "";
		let params = "";
		if (fn?.parameters && typeof fn.parameters === "object") {
			try { params = JSON.stringify(fn.parameters); } catch { /* ignore */ }
		}
		lines.push(`- ${name}(${params || "无参数"})${description ? ` — ${description}` : ""}`);
	}
	if (lines.length === 0) return "";
	return [
		"下面有可用函数，供你在需要时使用：",
		...lines,
		"",
		"如果需要调用函数，请只输出一个 JSON 对象，格式为 {\"name\":\"函数名\",\"arguments\":{参数名:值}}；如果不需要，直接回答。"
	].join("\n");
}

/**
 * The DSH working-directory service injects a required system context of the
 * exact form `Current working directory: "<path>".`. Recover it so the AtomCode
 * daemon's tools run in the same directory as the harness Session (the user can
 * still override globally via the plugin's `workingDir` setting).
 */
function sessionWorkingDirectory(messages) {
	for (const message of messages) {
		if (message?.role !== "system" && message?.role !== "developer") continue;
		const text = contentText(message?.content);
		const match = text.match(/Current working directory:\s*("(?:[^"\\]|\\.)*")\s*\.?/);
		if (!match) continue;
		try {
			const dir = JSON.parse(match[1]);
			if (typeof dir === "string" && dir.length > 0) return dir;
		} catch { /* not a JSON string literal; ignore */ }
	}
	return "";
}

/**
 * Serialize the whole DSH conversation into the single user message the daemon
 * actually reads, with explicit role labels and any tool catalog prepended.
 * Also returns the Session working directory recovered from the system context.
 */
function foldSystem(messages, tools) {
	const parts = [];
	for (const message of messages) {
		const role = message?.role;
		const text = contentText(message?.content).trim();
		if (text.length === 0) continue;
		if (role === "tool") {
			const label = typeof message?.name === "string" && message.name.length > 0 ? message.name : "tool";
			parts.push(`[函数 ${label} 的返回结果]\n${text}`);
		} else if (role === "system" || role === "developer") parts.push(`[系统指令]\n${text}`);
		else if (role === "assistant") parts.push(`[助手]\n${text}`);
		else parts.push(`[用户]\n${text}`);
	}
	const catalog = toolCatalog(tools);
	const isPlainUserTurn =
		messages.length === 1 &&
		(messages[0]?.role === "user" || messages[0]?.role === undefined);
	const body = isPlainUserTurn ? contentText(messages[0]?.content) : parts.join("\n\n");
	const message = catalog.length > 0 ? `${catalog}\n\n${body}` : body;
	return { message, workingDir: sessionWorkingDirectory(messages) };
}

/**
 * Decide whether an accumulated prefix could still turn into a tool call.
 *
 * Tool calls come back as plain JSON text, so forwarding deltas immediately
 * would flash a raw `{"name":…}` blob in the conversation before the bridge
 * turns it into `tool_calls`. A short look-ahead keeps that off the screen while
 * ordinary prose still reaches the client on the first delta.
 */
function couldBeToolCall(text) {
	const trimmed = text.replace(/^\s+/, "");
	// Empty so far: keep waiting. A JSON object or fence may be a call.
	if (trimmed.length === 0) return true;
	if (trimmed.startsWith("{")) return true;
	if (trimmed.startsWith("```")) return true;
	return false;
}

/** Parse a tool call emitted as a bare or fenced JSON object. */
function parseToolCall(text, tools) {
	if (typeof text !== "string") return null;
	const offered = new Set(
		(Array.isArray(tools) ? tools : [])
			.map((t) => (t?.function ?? t)?.name)
			.filter((n) => typeof n === "string" && n.length > 0)
	);
	if (offered.size === 0) return null;
	let trimmed = text.trim();
	const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
	if (fenced) trimmed = fenced[1].trim();
	if (!(trimmed.startsWith("{") && trimmed.endsWith("}"))) {
		const start = trimmed.indexOf("{");
		const end = trimmed.lastIndexOf("}");
		if (start < 0 || end <= start) return null;
		trimmed = trimmed.slice(start, end + 1);
	}
	let parsed;
	try { parsed = JSON.parse(trimmed); } catch { return null; }
	const name = typeof parsed?.name === "string" ? parsed.name.trim() : "";
	if (!offered.has(name)) return null;
	const args = parsed?.arguments && typeof parsed.arguments === "object" && !Array.isArray(parsed.arguments)
		? parsed.arguments
		: {};
	return { name, arguments: args };
}

/** Yield text deltas from one daemon turn. */
export async function* streamChat({ messages, model, reasoningEffort, tools, workingDir, port = DEFAULT_PORT, signal, fetchImpl = globalThis.fetch, logger }) {
	const folded = foldSystem(messages, tools);
	const message = folded.message;
	// Precedence: explicit setting > Session's live working directory > caller default.
	const effectiveDir = workingDir || folded.workingDir || undefined;
	let toolCalls = 0;
	for await (const event of daemonStream({
		message,
		port,
		provider: model || undefined,
		reasoningEffort: reasoningEffort || undefined,
		workingDir: effectiveDir,
		signal,
		fetchImpl
	})) {
		if (event.type === "text") {
			const text = String(event.content ?? "");
			if (text.length > 0) yield text;
		} else if (event.type === "tool_start") {
			toolCalls += 1;
			logger?.info?.(`atomcode tool: ${event.name ?? "tool"}`);
		} else if (event.type === "error") {
			throw new Error(`AtomCode 对话出错：${String(event.message || "unknown error").slice(0, 200)}`);
		} else if (event.type === "rate_limited") {
			throw new Error("AtomCode CodingPlan 配额受限，请稍后再试");
		}
		// reasoning / tokens / done / session_assigned are not text; ignore here.
	}
}

/** Write one OpenAI-shaped SSE frame. */
function writeChunk(res, payload) {
	res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

/**
 * Start the loopback bridge.
 * @returns {Promise<{ baseUrl: string, close: () => Promise<void> }>}
 */
export async function startChatBridge({ models, port = DEFAULT_PORT, workingDir, logger, fetch: fetchImpl = globalThis.fetch }) {
	const catalog = () => {
		try {
			const next = models?.();
			return Array.isArray(next) && next.length > 0 ? next : FALLBACK_MODELS;
		} catch {
			return FALLBACK_MODELS;
		}
	};

	const routeOf = (requested) => {
		const wanted = typeof requested === "string" ? requested.trim() : "";
		const match = catalog().find((entry) => entry.wire === wanted);
		return match ?? { wire: wanted, displayName: wanted || BRIDGE_MODEL.name, efforts: {} };
	};

	const effortOf = (model, requested) => {
		const level = typeof requested === "string" ? requested : "";
		if (level.length === 0 || level === "off") return "";
		const declared = model?.efforts ?? {};
		if (typeof declared[level] === "string") return declared[level];
		if (typeof declared.high === "string") return declared.high;
		return "";
	};

	const server = createServer(async (req, res) => {
		try {
			if (req.method === "GET" && req.url?.startsWith(`${BRIDGE_PREFIX}/models`)) {
				res.statusCode = 200;
				res.setHeader("content-type", "application/json; charset=utf-8");
				res.end(JSON.stringify({
					object: "list",
					data: catalog().map((entry) => ({ id: entry.wire, object: "model", owned_by: PROVIDER_ID }))
				}));
				return;
			}
			if (req.method !== "POST" || !req.url?.startsWith(`${BRIDGE_PREFIX}/chat/completions`)) {
				res.statusCode = 404;
				res.end(JSON.stringify({ error: { message: "not found" } }));
				return;
			}

			const chunks = [];
			for await (const chunk of req) chunks.push(chunk);
			let body = {};
			try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
			catch {
				res.statusCode = 400;
				res.end(JSON.stringify({ error: { message: "invalid json" } }));
				return;
			}

			const messages = Array.isArray(body.messages) ? body.messages : [];
			const tools = Array.isArray(body.tools) ? body.tools : [];
			const created = Math.floor(Date.now() / 1000);
			const id = `chatcmpl-${randomUUID().replace(/-/g, "").slice(0, 24)}`;
			const stream = body.stream !== false;
			const route = routeOf(body.model);
			const requestedEffort = typeof body.reasoning_effort === "string"
				? body.reasoning_effort
				: body.reasoning === true ? "high" : "";
			const wireEffort = effortOf(route, requestedEffort);
			const reportedModel = route.wire || BRIDGE_MODEL.id;
			const wd = typeof workingDir === "function" ? workingDir() : workingDir;
			// An explicit setting pins the daemon's tools there; otherwise the
			// Session's live working directory (recovered from system context) wins,
			// falling back to the process cwd only when neither is available.
			const callArgs = {
				messages,
				model: route.wire,
				reasoningEffort: wireEffort,
				tools,
				workingDir: wd,
				port,
				logger,
				fetchImpl
			};

			if (!stream) {
				let text = "";
				for await (const delta of streamChat(callArgs)) text += delta;
				const call = parseToolCall(text, tools);
				const message = call
					? { role: "assistant", content: null, tool_calls: [{
							id: `call_${randomUUID().replace(/-/g, "").slice(0, 24)}`,
							type: "function",
							function: { name: call.name, arguments: JSON.stringify(call.arguments) }
						}] }
					: { role: "assistant", content: text };
				res.statusCode = 200;
				res.setHeader("content-type", "application/json; charset=utf-8");
				res.end(JSON.stringify({
					id, object: "chat.completion", created, model: reportedModel,
					choices: [{ index: 0, message, finish_reason: call ? "tool_calls" : "stop" }],
					usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
				}));
				return;
			}

			res.statusCode = 200;
			res.setHeader("content-type", "text/event-stream; charset=utf-8");
			res.setHeader("cache-control", "no-cache");
			res.setHeader("connection", "keep-alive");
			writeChunk(res, {
				id, object: "chat.completion.chunk", created, model: reportedModel,
				choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }]
			});

			let emitted = 0;
			const full = [];
			// Forward every delta as it arrives. Only while the reply could still be
			// a tool-call JSON object do we hold it back, so ordinary prose streams
			// with first-token latency instead of landing in one block at the end.
			let forwarding = tools.length === 0;
			for await (const delta of streamChat(callArgs)) {
				emitted += delta.length;
				full.push(delta);
				if (!forwarding && !couldBeToolCall(full.join(""))) forwarding = true;
				if (forwarding) {
					writeChunk(res, {
						id, object: "chat.completion.chunk", created, model: reportedModel,
						choices: [{ index: 0, delta: { content: delta }, finish_reason: null }]
					});
				}
			}

			const call = tools.length > 0 ? parseToolCall(full.join(""), tools) : null;
			if (call) {
				const callId = `call_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
				writeChunk(res, {
					id, object: "chat.completion.chunk", created, model: reportedModel,
					choices: [{ index: 0, delta: { tool_calls: [{
						index: 0, id: callId, type: "function",
						function: { name: call.name, arguments: JSON.stringify(call.arguments) }
					}] }, finish_reason: null }]
				});
				writeChunk(res, {
					id, object: "chat.completion.chunk", created, model: reportedModel,
					choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
					usage: { prompt_tokens: 0, completion_tokens: emitted, total_tokens: emitted }
				});
			} else {
				// Nothing was forwarded yet (a held-back prefix turned out to be plain
				// text after all): flush it now so the reply is never lost.
				if (!forwarding) {
					writeChunk(res, {
						id, object: "chat.completion.chunk", created, model: reportedModel,
						choices: [{ index: 0, delta: { content: full.join("") }, finish_reason: null }]
					});
				}
				writeChunk(res, {
					id, object: "chat.completion.chunk", created, model: reportedModel,
					choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
					usage: { prompt_tokens: 0, completion_tokens: emitted, total_tokens: emitted }
				});
			}
			res.write("data: [DONE]\n\n");
			res.end();
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			logger?.warn?.(`dsh-connect-atomcode: bridge failed: ${message}`);
			if (!res.headersSent) {
				res.statusCode = 502;
				res.setHeader("content-type", "application/json; charset=utf-8");
				res.end(JSON.stringify({ error: { message } }));
				return;
			}
			writeChunk(res, { error: { message } });
			res.end();
		}
	});

	await new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	const address = server.address();
	const listenPort = typeof address === "object" && address !== null ? address.port : 0;
	return {
		baseUrl: `http://127.0.0.1:${listenPort}${BRIDGE_PREFIX}`,
		async close() { await new Promise((resolve) => server.close(() => resolve())); }
	};
}

export { DEFAULT_PORT, PLUGIN_NAME };
