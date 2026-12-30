/**
 * dsh-connect-atomcode
 *
 * Exposes the signed-in AtomCode daemon's CodingPlan models as an ordinary DSH
 * model provider. The daemon speaks a private SSE protocol; `chat.js` bridges it
 * to OpenAI's chat-completions shape so pi-ai and the harness can drive it like
 * any other model — including harness-side tools, skills and file access.
 *
 * @module dsh-connect-atomcode
 */

import {
	ACTION_PATH, PLUGIN_NAME, PROVIDER_DISPLAY_NAME, PROVIDER_ID,
	STATUS_PATH, MODELS_TTL_MS
} from "./constants.js";
import { createAtomcodeAdapter } from "./adapter.js";
import { resolveImageAttachmentAccess } from "@deepseek-ai/dsh-llm";
import { BRIDGE_MODEL, FALLBACK_MODELS, startChatBridge, toBridgeModels } from "./chat.js";
import { ensureDaemon, health, listModels, authStatus, codingPlanUsage, dailyUsage } from "./atom.js";
import { SettingsStore } from "./settings.js";

export const name = PLUGIN_NAME;
export const inject = ["llm"];

function json(res, status, body) {
	res.statusCode = status;
	res.setHeader("content-type", "application/json; charset=utf-8");
	res.setHeader("cache-control", "no-store");
	res.end(JSON.stringify(body));
}

function queryOf(url) {
	try { return new URL(url ?? "", "http://127.0.0.1").searchParams; }
	catch { return new URLSearchParams(); }
}

function actionOf(url) { return queryOf(url).get("action") ?? ""; }

async function readBody(req) {
	const chunks = [];
	for await (const chunk of req) chunks.push(chunk);
	if (chunks.length === 0) return {};
	try {
		const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch { return {}; }
}

const PROVIDER_UNAVAILABLE =
	"AtomCode 提供器未开启：到设置里打开开关后，AtomCode 的 CodingPlan 模型即可用于对话与工具调用。";

export function apply(ctx) {
	const settings = new SettingsStore();

	/** Live model catalogue from the daemon; falls back to a built-in list. */
	let catalog = FALLBACK_MODELS;
	let catalogReadAt = 0;
	let catalogLoading;
	let daemonInfo = { up: false, version: "", spawned: false };

	const loadCatalog = async ({ force = false } = {}) => {
		if (!force && Date.now() - catalogReadAt < MODELS_TTL_MS) return catalog;
		if (catalogLoading !== undefined) return catalogLoading;
		catalogLoading = (async () => {
			try {
				const port = Number(settings.get("port")) || 13459;
				daemonInfo = await ensureDaemon({ port, logger: ctx.logger });
				if (!daemonInfo.up) throw new Error("AtomCode daemon 未启动，且无法自动拉起");
				const rows = await listModels(port);
				const next = toBridgeModels(rows);
				if (next.length > 0) { catalog = next; catalogReadAt = Date.now(); }
			} catch (error) {
				ctx.logger?.warn?.(
					`dsh-connect-atomcode: 读取模型目录失败，继续使用上一份：${error instanceof Error ? error.message : String(error)}`
				);
			} finally {
				catalogLoading = undefined;
			}
			return catalog;
		})();
		return catalogLoading;
	};

	const currentCatalog = () => catalog;
	const enabled = () => settings.get("enabled") === true;

	/** Account + CodingPlan quota, cached briefly to avoid hammering the daemon. */
	let accountCache = { readAt: 0, data: { account: null, plan: null, today: null } };
	const ACCOUNT_TTL_MS = 30_000;
	const loadAccount = async ({ force = false } = {}) => {
		if (!force && Date.now() - accountCache.readAt < ACCOUNT_TTL_MS) return accountCache.data;
		const port = Number(settings.get("port")) || 13459;
		const [account, plan, today] = await Promise.all([
			authStatus(port), codingPlanUsage(port), dailyUsage(port)
		]);
		accountCache = { readAt: Date.now(), data: { account, plan, today } };
		return accountCache.data;
	};

	let chatBridge;
	let chatBaseUrl;
	const port = () => Number(settings.get("port")) || 13459;
	const workingDir = () => {
		// Empty means "follow the Session's live working directory" (recovered by
		// chat.js from the working-directory system context). A configured path
		// pins the daemon's tools there regardless of the Session.
		const configured = settings.get("workingDir");
		return typeof configured === "string" && configured.trim().length > 0 ? configured.trim() : "";
	};

	const bridgeStarted = startChatBridge({
		models: () => currentCatalog(),
		port: port(),
		workingDir,
		logger: ctx.logger
	})
		.then((bridge) => { chatBridge = bridge; chatBaseUrl = bridge.baseUrl; return bridge; })
		.catch((error) => {
			ctx.logger?.warn?.(
				`dsh-connect-atomcode: 桥接启动失败：${error instanceof Error ? error.message : String(error)}`
			);
			return undefined;
		});

	const { adapter, invalidate } = createAtomcodeAdapter({
		baseUrl: () => chatBaseUrl,
		enabled,
		catalog: () => currentCatalog(),
		hidden: () => settings.get("hiddenModelIds"),
		// Lazy per-request reads: the host's attachment service and read-only image
		// path mapping are looked up when a request is made, never cached at load.
		resolveAttachments: () => ctx.get("attachments"),
		resolveImageAccess: (attachments, ref) => resolveImageAttachmentAccess(
			attachments,
			(hostPath) => ctx.get("fs")?.processPathFromHostPath(hostPath),
			ref
		)
	});
	const release = ctx.llm.registerAdapter([PROVIDER_ID], adapter);

	const announceModels = () => {
		invalidate();
		try { release.replace([PROVIDER_ID]); }
		catch (error) {
			ctx.logger?.warn?.(
				`dsh-connect-atomcode: 通知宿主模型变更失败：${error instanceof Error ? error.message : String(error)}`
			);
		}
	};

	ctx.effect(() => () => { void chatBridge?.close?.(); });

	void Promise.all([settings.load(), bridgeStarted])
		.then(() => loadCatalog())
		.then(() => announceModels())
		.catch(() => {});

	const status = async () => {
		const h = await health(port());
		const acct = h.up ? await loadAccount().catch(() => accountCache.data) : accountCache.data;
		return {
			ok: true,
			plugin: PLUGIN_NAME,
			provider: PROVIDER_ID,
			displayName: PROVIDER_DISPLAY_NAME,
			settings: settings.all(),
			daemon: { up: h.up, version: h.version, port: port(), autoStarted: daemonInfo.spawned },
			bridgeReady: chatBaseUrl !== undefined,
			enabled: enabled(),
			account: acct.account,
			codingPlan: acct.plan,
			todayUsage: acct.today,
			capabilities: {
				models: enabled() ? currentCatalog().map((entry) => entry.wire) : undefined,
				modelCount: enabled() ? currentCatalog().length : 0,
				chatModel: enabled() ? (currentCatalog()[0]?.wire ?? BRIDGE_MODEL.id) : undefined,
				chatCatalog: enabled()
					? currentCatalog().map((entry) => ({
							id: entry.wire,
							name: entry.displayName,
							contextWindow: entry.contextWindow,
							maxTokens: entry.maxTokens,
							efforts: Object.keys(entry.efforts ?? {})
						}))
					: undefined,
				chatHidden: enabled() ? (settings.get("hiddenModelIds") ?? []) : undefined,
				reason: enabled() ? undefined : PROVIDER_UNAVAILABLE
			}
		};
	};

	ctx.inject(["webServer"], (webCtx) => {
		webCtx.effect(() => {
			const disposeStatus = webCtx.webServer.register({
				kind: "exact", path: STATUS_PATH,
				handler: async (req, res) => {
					if (req.method !== "GET") { json(res, 405, { error: "method not allowed" }); return; }
					try { json(res, 200, await status()); }
					catch (error) { json(res, 500, { error: error instanceof Error ? error.message : String(error) }); }
				}
			});
			const disposeAction = webCtx.webServer.register({
				kind: "exact", path: ACTION_PATH,
				handler: async (req, res) => {
					if (req.method !== "POST") { json(res, 405, { error: "method not allowed" }); return; }
					const action = actionOf(req.url);
					const body = await readBody(req);
					const startedAt = Date.now();
					try {
						switch (action) {
							case "refresh-models": {
								await loadCatalog({ force: true });
								announceModels();
								json(res, 200, {
									ok: true, action,
									message: `模型目录已刷新，共 ${currentCatalog().length} 个模型`,
									models: currentCatalog().map((entry) => ({
										id: entry.wire, name: entry.displayName, efforts: Object.keys(entry.efforts ?? {})
									})),
									daemon: await health(port()),
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
								case "refresh-account": {
								const acct = await loadAccount({ force: true });
								json(res, 200, {
									ok: true, action,
									message: "账号与配额已刷新",
									account: acct.account, codingPlan: acct.plan, todayUsage: acct.today,
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "update-settings": {
								const before = settings.all();
								const next = await settings.update(body);
								const toggled = before.enabled !== next.enabled;
								const hiddenChanged =
									JSON.stringify(before.hiddenModelIds ?? []) !== JSON.stringify(next.hiddenModelIds ?? []);
								if (toggled) void loadCatalog({ force: true }).then(() => announceModels()).catch(() => {});
								else if (hiddenChanged) announceModels();
								json(res, 200, { ok: true, action, message: "设置已保存", settings: next, elapsedMs: Date.now() - startedAt });
								return;
							}
							case "route-check": {
								const routes = await ctx.llm.listModels(PROVIDER_ID).catch((error) => ({
									error: error instanceof Error ? error.message : String(error)
								}));
								json(res, 200, {
									ok: true, action, enabled: enabled(), bridgeReady: chatBaseUrl !== undefined,
									baseUrl: chatBaseUrl, routes, elapsedMs: Date.now() - startedAt
								});
								return;
							}
							case "self-test": {
								if (!enabled()) {
									json(res, 400, { ok: false, action, error: "AtomCode 提供器未开启，请先到设置里打开开关。" });
									return;
								}
								const probeModel = queryOf(req.url).get("model") ?? currentCatalog()[0]?.wire ?? BRIDGE_MODEL.id;
								let reply = "", failure, kinds = [];
								try {
									for await (const chunk of ctx.llm.stream({
										provider: PROVIDER_ID, model: probeModel,
										systemPrompt: "你是一个简洁的助手。",
										messages: [{ role: "user", content: [{ type: "text", text: "只回复两个字：通了" }], source: { kind: "user" } }],
										maxTokens: 512
									})) {
										kinds.push(chunk.type);
										if (chunk.type === "text-delta" && typeof chunk.delta === "string") reply += chunk.delta;
										if (chunk.type === "text-delta" && typeof chunk.text === "string") reply += chunk.text;
										if (chunk.type === "finish" && chunk.reason?.kind === "error") {
											failure = chunk.reason.failure?.message ?? "stream finished with an error";
										}
									}
								} catch (error) { failure = error instanceof Error ? error.message : String(error); }
								const ok = failure === undefined && reply.length > 0;
								json(res, 200, {
									ok, action, model: probeModel,
									reply: reply.length > 0 ? reply : undefined,
									chunks: kinds.join(","), error: ok ? undefined : failure ?? "没有收到文本回复",
									elapsedMs: Date.now() - startedAt
								});
								return;
							}
							default:
								json(res, 400, { ok: false, action, error: `未知操作：${action}` });
						}
					} catch (error) {
						json(res, 500, { ok: false, action, error: error instanceof Error ? error.message : String(error), elapsedMs: Date.now() - startedAt });
					}
				}
			});
			return () => { disposeStatus(); disposeAction(); };
		});
	});

	ctx.logger?.info?.(`${PLUGIN_NAME}: 已挂载 AtomCode 模型提供器`);
}

export { PROVIDER_UNAVAILABLE };
