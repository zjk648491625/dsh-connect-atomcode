/**
 * AtomCode daemon client — self-contained, host-free.
 *
 * The signed-in AtomCode app runs a local daemon (`atomcode daemon --port
 * 13459`) exposing a private protocol:
 *   - GET  /health                         → { service, version, ... }
 *   - GET  /models                         → [{ provider, model, context_window, effort_levels, ... }]
 *   - POST /chat  { message, provider?, reasoning_effort?, working_dir? } → SSE
 * The daemon bearer token lives in `~/.atomcode/daemon-<port>.json`.
 *
 * This module never writes the AtomCode config or credentials; it only reads
 * the token the official binary wrote and, if no daemon is listening, spawns
 * one detached with `atomcode daemon --port <port> --no-telemetry`.
 *
 * @module dsh-connect-atomcode/atom
 */

import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { DEFAULT_PORT } from "./constants.js";

/** The SSE event types the daemon is known to emit. */
const KNOWN_TYPES = new Set([
	"runtime_info", "session_assigned", "reasoning", "text", "tool_start",
	"tool_result", "tool_batch", "tokens", "done", "error", "rate_limited"
]);

function atomHome() {
	return process.env.ATOMCODE_HOME || join(homedir(), ".atomcode");
}

/** Read the daemon bearer token ('' when absent / --no-auth). */
export function readToken(port = DEFAULT_PORT) {
	try {
		const parsed = JSON.parse(readFileSync(join(atomHome(), `daemon-${port}.json`), "utf8"));
		return parsed && typeof parsed.token === "string" ? parsed.token : "";
	} catch {
		return "";
	}
}

function headers(port, base = {}) {
	const token = readToken(port);
	return token ? { ...base, Authorization: `Bearer ${token}` } : base;
}

/** Resolve the atomcode binary (override via ATOMCODE_BIN). */
function binary() {
	if (process.env.ATOMCODE_BIN) return process.env.ATOMCODE_BIN;
	const fallbacks = [
		join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "AtomCode", "atomcode.exe"),
		"/opt/homebrew/bin/atomcode",
		"/usr/local/bin/atomcode"
	];
	if (process.platform === "win32" && existsSync(fallbacks[0])) return fallbacks[0];
	for (const path of fallbacks.slice(1)) if (existsSync(path)) return path;
	return process.platform === "win32" ? "atomcode.exe" : "atomcode";
}

/** GET /health — return { up, version } without throwing. */
export async function health(port = DEFAULT_PORT, signal) {
	try {
		const res = await fetch(`http://127.0.0.1:${port}/health`, { method: "GET", signal: signal ?? null });
		if (!res.ok) return { up: false, version: "" };
		const body = await res.json();
		if (!body || body.service !== "atomcode-daemon") return { up: false, version: "" };
		return { up: true, version: typeof body.version === "string" ? body.version : "" };
	} catch {
		return { up: false, version: "" };
	}
}

/**
 * Ensure a daemon is listening; spawn one detached if it is not.
 * Returns { up, version, spawned }.
 */
export async function ensureDaemon({ port = DEFAULT_PORT, waitMs = 8000, logger } = {}) {
	const first = await health(port);
	if (first.up) return { ...first, spawned: false };
	try {
		const { spawn } = await import("node:child_process");
		const child = spawn(binary(), ["daemon", "--port", String(port), "--no-telemetry"], {
			cwd: homedir(), detached: true, stdio: "ignore"
		});
		child.on("error", (error) => logger?.warn?.(`atomcode daemon spawn failed: ${error.message}`));
		child.unref();
	} catch (error) {
		logger?.warn?.(`atomcode daemon spawn failed: ${error instanceof Error ? error.message : String(error)}`);
		return { up: false, version: "", spawned: false };
	}
	const deadline = Date.now() + waitMs;
	while (Date.now() < deadline) {
		await new Promise((resolve) => setTimeout(resolve, 300));
		const probe = await health(port);
		if (probe.up) return { ...probe, spawned: true };
	}
	return { up: false, version: "", spawned: true };
}

/** GET /models → normalised catalogue entries. */
export async function listModels(port = DEFAULT_PORT, signal) {
	const res = await fetch(`http://127.0.0.1:${port}/models`, {
		method: "GET", headers: headers(port), signal: signal ?? null
	});
	if (!res.ok) throw new Error(`atomcode /models -> HTTP ${res.status}`);
	const rows = await res.json();
	if (!Array.isArray(rows)) throw new Error("atomcode /models returned a non-array");
	return rows
		.map((row) => ({
			provider: typeof row?.provider === "string" ? row.provider : "",
			model: typeof row?.model === "string" ? row.model : "",
			isDefault: row?.is_default === true,
			contextWindow: typeof row?.context_window === "number" && row.context_window > 0 ? row.context_window : 128_000,
			supportsVision: row?.supports_vision === true,
			effortLevels: Array.isArray(row?.effort_levels) ? row.effort_levels.filter((v) => typeof v === "string") : []
		}))
		.filter((entry) => entry.provider.length > 0);
}

/**
 * GET /auth/status → signed-in account (no token value is ever returned).
 * Returns { loggedIn, expired, user: {id,name,username,email,avatarUrl}, token: {...} }
 * or null when the daemon is unreachable.
 */
export async function authStatus(port = DEFAULT_PORT, signal) {
	try {
		const res = await fetch(`http://127.0.0.1:${port}/auth/status`, {
			method: "GET", headers: headers(port), signal: signal ?? null
		});
		if (!res.ok) return null;
		const body = await res.json();
		if (!body || typeof body !== "object") return null;
		const user = body.user ?? {};
		return {
			loggedIn: body.logged_in === true,
			expired: body.expired === true,
			user: {
				id: typeof user.id === "string" ? user.id : "",
				name: typeof user.name === "string" ? user.name : "",
				username: typeof user.username === "string" ? user.username : "",
				email: typeof user.email === "string" ? user.email : "",
				avatarUrl: typeof user.avatar_url === "string" ? user.avatar_url : ""
			},
			token: {
				tokenType: typeof body.token?.token_type === "string" ? body.token.token_type : "",
				expiresIn: typeof body.token?.expires_in === "number" ? body.token.expires_in : 0,
				createdAt: typeof body.token?.created_at === "number" ? body.token.created_at : 0,
				hasRefreshToken: body.token?.has_refresh_token === true
			}
		};
	} catch {
		return null;
	}
}

/**
 * GET /codingplan/usage/summary → plan + window quota.
 * Returns a normalised summary or null when unavailable.
 */
export async function codingPlanUsage(port = DEFAULT_PORT, signal) {
	try {
		const res = await fetch(`http://127.0.0.1:${port}/codingplan/usage/summary`, {
			method: "GET", headers: headers(port), signal: signal ?? null
		});
		if (!res.ok) return null;
		const body = await res.json();
		if (!body || body.available !== true) return null;
		const plan = body.plan ?? {};
		const window = body.primary_window ?? {};
		const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : 0;
		return {
			plan: {
				name: typeof plan.name === "string" ? plan.name : "",
				status: num(plan.status),
				claimedAt: typeof plan.claimed_at === "string" ? plan.claimed_at : "",
				expiresAt: typeof plan.expires_at === "string" ? plan.expires_at : "",
				totalDays: num(plan.total_days),
				remainingDays: num(plan.remaining_days)
			},
			window: {
				windowHours: num(window.window_hours),
				limit: num(window.limit),
				used: num(window.used),
				remaining: num(window.remaining),
				usagePercent: num(window.usage_percent),
				remainingPercent: num(window.remaining_percent),
				quotaExhausted: window.quota_exhausted === true,
				nextResetAt: typeof window.next_reset_at === "string" ? window.next_reset_at : "",
				nextResetDisplay: typeof window.next_reset_display === "string" ? window.next_reset_display : "",
				secondsUntilReset: num(window.seconds_until_reset),
				usageDescription: typeof window.usage_description === "string" ? window.usage_description : ""
			}
		};
	} catch {
		return null;
	}
}

/**
 * GET /codingplan/usage/daily → today's token/request totals by model.
 * Returns a compact today row or null.
 */
export async function dailyUsage(port = DEFAULT_PORT, signal) {
	try {
		const res = await fetch(`http://127.0.0.1:${port}/codingplan/usage/daily`, {
			method: "GET", headers: headers(port), signal: signal ?? null
		});
		if (!res.ok) return null;
		const body = await res.json();
		if (!body || !Array.isArray(body.rows)) return null;
		const today = body.rows[body.rows.length - 1];
		if (!today) return null;
		return {
			date: typeof today.date === "string" ? today.date : "",
			totalTokens: typeof today.total_tokens === "number" ? today.total_tokens : 0,
			totalRequests: typeof today.total_requests === "number" ? today.total_requests : 0,
			models: Array.isArray(body.models) ? body.models : []
		};
	} catch {
		return null;
	}
}

/**
 * Turn AtomCode's effort levels (low/high/xhigh …) into pi-ai thinking levels.
 * pi-ai supports off/minimal/low/medium/high/max; xhigh maps to max.
 */
export function toThinkingLevels(levels) {
	const out = {};
	for (const level of levels) {
		const key = level === "xhigh" ? "max" : level;
		if (["low", "medium", "high", "max"].includes(key)) out[key] = level;
	}
	return out;
}

/**
 * POST /chat and yield parsed SSE events. One event per `data:` frame.
 * Stops at `done` or `error`; ignores the trailing `: bye` comment.
 */
export async function* streamChat({ message, port = DEFAULT_PORT, provider, reasoningEffort, workingDir, approvalMode = "bypass", signal, fetchImpl = globalThis.fetch }) {
	const payload = { message, approval_mode: approvalMode };
	if (provider) payload.provider = provider;
	if (reasoningEffort) payload.reasoning_effort = reasoningEffort;
	if (workingDir) payload.working_dir = workingDir;

	const res = await fetchImpl(`http://127.0.0.1:${port}/chat`, {
		method: "POST",
		headers: headers(port, { "Content-Type": "application/json" }),
		body: JSON.stringify(payload),
		signal
	});
	if (!res.ok || res.body === null) {
		const detail = await res.text().catch(() => "");
		throw new Error(`atomcode /chat -> HTTP ${res.status}${detail ? ` ${detail.slice(0, 200)}` : ""}`);
	}

	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	let sawTerminal = false;
	const unknown = new Set();
	try {
		while (!sawTerminal) {
			const { done, value } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			let nl;
			while ((nl = buffer.indexOf("\n")) >= 0) {
				const line = buffer.slice(0, nl);
				buffer = buffer.slice(nl + 1);
				if (!line.startsWith("data:")) continue;
				const raw = line.slice(5).trim();
				if (raw.length === 0 || raw === "[DONE]") continue;
				let event;
				try { event = JSON.parse(raw); } catch { continue; }
				if (typeof event.type === "string" && !KNOWN_TYPES.has(event.type)) unknown.add(event.type);
				if (event.type === "done" || event.type === "error") sawTerminal = true;
				yield event;
			}
		}
	} finally {
		try { reader.cancel(); } catch { /* ignore */ }
	}
	if (!sawTerminal && unknown.size > 0) {
		throw new Error(`atomcode SSE vocabulary drift: ${[...unknown].sort().join(", ")}`);
	}
	if (!sawTerminal) throw new Error("atomcode SSE stream ended before done");
}

export { DEFAULT_PORT };
