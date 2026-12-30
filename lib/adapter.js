/**
 * The DSH adapter for the AtomCode model route.
 *
 * `chat.js` runs the loopback OpenAI-compatible bridge over AtomCode's private
 * daemon protocol; this module only describes that route to pi-ai: an
 * `openai-completions` provider pointed at the bridge, with the model list
 * rebuilt per call so a daemon catalogue change needs no restart.
 *
 * @module dsh-connect-atomcode/adapter
 */

import { createProvider } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { LlmAdapter, resolveImageAttachmentAccess, resolveRetryPolicy } from "@deepseek-ai/dsh-llm";
import { PiAiAdapter } from "@deepseek-ai/dsh-llm-pi-ai";

import { BRIDGE_MODEL, toBridgeModels } from "./chat.js";
import { PACKAGE_NAME, PROVIDER_DISPLAY_NAME, PROVIDER_ID, STREAM_IDLE_TIMEOUT_MS } from "./constants.js";

/** CodingPlan quota is billed, not tokens, so the host must not price this route. */
const NO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** The OpenAI SDK refuses a request without a credential; the bridge ignores it. */
const BRIDGE_API_KEY = "atomcode-bridge";

/** The bridge reads the signed-in daemon itself, so pi-ai must not invent credentials. */
const INERT_AUTH = {
	credentials: {
		async read() {},
		async list() { return []; },
		async modify() { throw new Error("dsh-connect-atomcode: this route has no pi-ai credential lifecycle"); },
		async delete() {}
	},
	authContext: {
		async env() {},
		async fileExists() { return false; }
	}
};

/** Describe one bridge model to pi-ai. */
export function toPiModel(baseUrl, entry) {
	const thinkingLevelMap = entry.efforts && Object.keys(entry.efforts).length > 0 ? { ...entry.efforts } : undefined;
	return {
		id: entry.wire,
		name: entry.displayName,
		api: "openai-completions",
		provider: PROVIDER_ID,
		baseUrl,
		reasoning: thinkingLevelMap !== undefined,
		...(thinkingLevelMap === undefined ? {} : { thinkingLevelMap }),
		// The AtomCode daemon /chat protocol takes one plain `message` string and
		// has no image part, so the bridge stays text-only and never claims image
		// input it cannot forward.
		input: ["text"],
		cost: { ...NO_COST },
		contextWindow: entry.contextWindow ?? BRIDGE_MODEL.contextWindow,
		maxTokens: entry.maxTokens ?? BRIDGE_MODEL.maxTokens,
		compat: {
			supportsReasoningEffort: thinkingLevelMap !== undefined,
			supportsUsageInStreaming: false
		}
	};
}

class PassthroughAdapter extends LlmAdapter {
	#inner;
	constructor(inner) { super(); this.#inner = inner; }
	providerInfo(provider) { return this.#inner.providerInfo(provider); }
	providerRetryPolicy(provider) { return this.#inner.providerRetryPolicy(provider); }
	listModels(provider) { return this.#inner.listModels(provider); }
	resolveModel(provider, model, signal) { return this.#inner.resolveModel(provider, model, signal); }
	prepareCall(provider, model, signal) { return this.#inner.prepareCall(provider, model, signal); }
	stream(options) { return this.#inner.stream(options); }
}

/**
 * @param {object} options
 * @param {() => string | undefined} options.baseUrl
 * @param {() => boolean} options.enabled
 * @param {() => Array<object>} [options.catalog]
 * @param {() => Array<string>} [options.hidden]
 * @returns {{ adapter: LlmAdapter, piProvider: object, invalidate: () => void }}
 */
export function createAtomcodeAdapter({ baseUrl, enabled, catalog, hidden, resolveAttachments, resolveImageAccess }) {
	const buildModels = () => {
		const current = baseUrl();
		if (current === undefined || !enabled()) return [];
		const entries = typeof catalog === "function" ? toBridgeModels(catalog()) : toBridgeModels(undefined);
		const skip = new Set(typeof hidden === "function" ? (hidden() ?? []) : []);
		return entries.filter((entry) => !skip.has(entry.wire)).map((entry) => toPiModel(current, entry));
	};

	const provider = {
		...createProvider({
			id: PROVIDER_ID,
			name: PROVIDER_DISPLAY_NAME,
			baseUrl: baseUrl() ?? "http://127.0.0.1/v1",
			auth: {
				apiKey: {
					name: "AtomCode bridge",
					resolve: async () => ({ auth: { apiKey: BRIDGE_API_KEY }, source: PACKAGE_NAME })
				}
			},
			models: buildModels(),
			api: openAICompletionsApi()
		}),
		getModels: () => buildModels()
	};

	const buildProfiles = () => {
		const configuredMaxTokens = new Map(
			buildModels().map((model) => [model.id, model.maxTokens ?? BRIDGE_MODEL.maxTokens])
		);
		const route = {
			provider: PROVIDER_ID,
			displayName: PROVIDER_DISPLAY_NAME,
			streamIdleTimeoutMs: STREAM_IDLE_TIMEOUT_MS,
			retryPolicy: resolveRetryPolicy(undefined, `${PACKAGE_NAME} retryPolicy`),
			configuredMaxTokens,
			modelErrors: new Map(),
			piProvider: provider
		};
		return new Map([[PROVIDER_ID, route]]);
	};

	let profiles = buildProfiles();
	const inner = new PiAiAdapter({
		profiles: () => profiles,
		resolveApiKey: async () => BRIDGE_API_KEY,
		auth: INERT_AUTH,
		resolveAttachments,
		resolveImageAccess
	});

	return {
		adapter: new PassthroughAdapter(inner),
		piProvider: provider,
		invalidate: () => { profiles = buildProfiles(); }
	};
}
