/**
 * dsh-connect-atomcode — browser bundle.
 *
 * A single settings section ("AtomCode") showing the local daemon state and
 * the CodingPlan models it exposes, plus the plugin's own page. Unlike the
 * first-party chat clients this route has no account/points/check-in UI — the
 * plugin is a model provider: AtomCode does the reasoning, the harness keeps
 * the tools, skills and file access.
 *
 * The bundle is a classic script loaded through the host module loader; it only
 * requires services the host injects, so nothing is bundled here.
 *
 * @module dsh-connect-atomcode/client
 */

(function () {
	(function () {
		const loader = globalThis.__ModuleLoader__;
		if (loader === undefined) return;
		loader.load({ id: "@zjk01/dsh-connect-atomcode", factory });
	})()

	function factory(require) {
		const React = require("react");
		const h = React.createElement;

		const NAMESPACE = "dsh-connect-atomcode";
		/** npm package name: the Loader entry id and the host's style-ownership tag. */
		const PACKAGE_NAME = "@zjk01/dsh-connect-atomcode";
		const SETTINGS_SECTION_ID = NAMESPACE;
		const STATUS_PATH = "/plugins/dsh-connect-atomcode/status";
		const ACTION_PATH = "/plugins/dsh-connect-atomcode/action";
		const STYLE_ID = "dsh-connect-atomcode/client.css";

		const ACTIONS = {
			updateSettings: "update-settings",
			refreshModels: "refresh-models",
			refreshAccount: "refresh-account",
			routeCheck: "route-check",
			selfTest: "self-test"
		};

		const DEFAULT_POLL_MS = 15_000;

		/** Brand icon (the same atom+prompt mark as the plugin card), as a data URI. */
		const BRAND_ICON = "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%20width%3D%2264%22%20height%3D%2264%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22bg%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%221%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%232B3A67%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%235B4FD8%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Crect%20x%3D%222%22%20y%3D%222%22%20width%3D%2260%22%20height%3D%2260%22%20rx%3D%2214%22%20fill%3D%22url(%23bg)%22%2F%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%238FE3FF%22%20stroke-opacity%3D%220.55%22%20stroke-width%3D%222%22%3E%3Cellipse%20cx%3D%2232%22%20cy%3D%2232%22%20rx%3D%2220%22%20ry%3D%229%22%2F%3E%3Cellipse%20cx%3D%2232%22%20cy%3D%2232%22%20rx%3D%2220%22%20ry%3D%229%22%20transform%3D%22rotate(60%2032%2032)%22%2F%3E%3Cellipse%20cx%3D%2232%22%20cy%3D%2232%22%20rx%3D%2220%22%20ry%3D%229%22%20transform%3D%22rotate(120%2032%2032)%22%2F%3E%3C%2Fg%3E%3Cg%20stroke%3D%22%23FFFFFF%22%20stroke-width%3D%222.4%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20fill%3D%22none%22%3E%3Cpolyline%20points%3D%2222%2C26%2030%2C32%2022%2C38%22%2F%3E%3Cline%20x1%3D%2234%22%20y1%3D%2238%22%20x2%3D%2242%22%20y2%3D%2238%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E";

		const CARD_CSS = `
	.lb-root { box-sizing: border-box; }
	.lb-page { display: flex; flex-direction: column; gap: 8px; padding: 2px 0; }
	.lb-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
	.lb-head-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
	.lb-title { font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary, CanvasText); }
	.lb-sub { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, #888); }
	.lb-tabs { display: flex; gap: 6px; padding: 3px; border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-bg-layer-1, rgba(127,127,127,.08)); }
	.lb-tab { flex: 1; padding: 5px 10px; border: 0; border-radius: calc(var(--dsw-radius-lg, 12px) - 3px); background: transparent; color: var(--dsw-alias-label-tertiary, #888); font-size: 13px; font-weight: 500; line-height: 1.3; cursor: pointer; transition: background-color .12s ease, color .12s ease; }
	.lb-tab:hover { color: var(--dsw-alias-label-primary, CanvasText); }
	.lb-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #5686fe); outline-offset: 1px; }
	.lb-tab[aria-selected="true"] { background: var(--dsw-alias-bg-layer-3, Canvas); color: var(--dsw-alias-label-primary, CanvasText); box-shadow: var(--dsw-elevation-soft, 0 1px 3px rgba(0,0,0,.14)); }
	.lb-panel { display: flex; flex-direction: column; gap: 7px; }
	.lb-card { display: flex; flex-direction: column; gap: 6px; padding: 9px 12px; border: 1px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l1, rgba(127,127,127,.22))); border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-1, Canvas)); }
	.lb-card-body { display: flex; flex-direction: column; gap: 6px; }
	.lb-card-title { font-size: 12px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-secondary, #666); }
	.lb-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 12px; line-height: 1.4; }
	.lb-row-label { flex: none; color: var(--dsw-alias-label-tertiary, #888); }
	.lb-row-value { min-width: 0; color: var(--dsw-alias-label-primary, CanvasText); text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.lb-muted { font-size: 12px; line-height: 1.4; color: var(--dsw-alias-label-tertiary, #888); }
	.lb-num { font-size: 17px; font-weight: 600; line-height: 1.1; color: var(--dsw-alias-label-primary, CanvasText); font-variant-numeric: tabular-nums; }
	.lb-btn-row { display: flex; flex-wrap: wrap; gap: 8px; }
	.lb-btn { padding: 4px 11px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3)); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-primary, CanvasText); font-size: 12px; font-weight: 500; line-height: 1.5; cursor: pointer; transition: background-color .12s ease, border-color .12s ease; }
	.lb-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.1)); }
	.lb-btn:active { background: var(--dsw-alias-interactive-bg-active, rgba(127,127,127,.16)); }
	.lb-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #5686fe); outline-offset: 1px; }
	.lb-btn:disabled { opacity: .55; cursor: default; }
	.lb-btn-primary { border-color: var(--dsw-alias-label-primary, CanvasText); background: var(--dsw-alias-label-primary, CanvasText); color: var(--dsw-alias-bg-layer-3, Canvas); }
	.lb-input { box-sizing: border-box; padding: 5px 9px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.3)); border-radius: var(--dsw-radius-md, 8px); background: var(--dsw-alias-bg-layer-1, Canvas); color: var(--dsw-alias-label-primary, CanvasText); font-size: 12px; line-height: 1.5; }
	.lb-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #5686fe); box-shadow: 0 0 0 3px rgba(86,134,254,.16); }
	.lb-check { display: flex; align-items: center; gap: 7px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-primary, CanvasText); cursor: pointer; }
	.lb-check input { flex: none; margin: 0; accent-color: var(--dsw-alias-brand-primary, #5686fe); }
	.lb-models { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; max-height: clamp(132px, calc(100vh - 520px), 360px); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
	.lb-model { display: flex; align-items: flex-start; gap: 9px; padding: 5px 8px; border-radius: var(--dsw-radius-md, 8px); transition: background-color .12s ease; }
	.lb-model:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); }
	.lb-model[data-off="true"] { opacity: .55; }
	.lb-model-main { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
	.lb-model-name { font-size: 12px; font-weight: 500; line-height: 1.45; color: var(--dsw-alias-label-primary, CanvasText); }
	.lb-model-id { margin-left: 6px; font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-tertiary, #888); }
	.lb-model-meta { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-tertiary, #888); }
	.lb-banner { padding: 7px 10px; border-radius: var(--dsw-radius-md, 8px); background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.1)); color: var(--dsw-alias-label-secondary, #666); font-size: 12px; line-height: 1.5; }
	.lb-banner-error { background: rgba(214,64,64,.12); color: var(--dsw-alias-state-error-primary, #d64040); }
	.lb-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; margin-right: 5px; background: var(--dsw-alias-state-success-primary, #2ea44f); }
	.lb-dot-off { background: var(--dsw-alias-state-error-primary, #d64040); }
	.lb-dot-warn { background: var(--dsw-alias-state-warning-primary, #e0a419); }
	.lb-quota-track { position: relative; height: 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2, rgba(127,127,127,.16)); overflow: hidden; }
	.lb-quota-fill { height: 100%; border-radius: 999px; background: var(--dsw-alias-brand-primary, #5686fe); transition: width .2s ease; }
	.lb-quota-fill-warn { background: var(--dsw-alias-state-warning-primary, #e0a419); }
	.lb-quota-fill-full { background: var(--dsw-alias-state-error-primary, #d64040); }
	`;

		function installStyles() {
			try {
				const document = globalThis.document;
				if (document === undefined || document.head === undefined) return;
				const existing = document.querySelector(`style[data-plugin-css="${STYLE_ID}"]`);
				if (existing !== null && existing !== undefined) { existing.textContent = CARD_CSS; return; }
				const tag = document.createElement("style");
				tag.dataset.plugin = PACKAGE_NAME;
				tag.dataset.pluginCss = STYLE_ID;
				tag.textContent = CARD_CSS;
				document.head.appendChild(tag);
			} catch { /* a host without a DOM still renders */ }
		}
		installStyles();

		const zh = {
			title: "AtomCode",
			navPanel: "AtomCode",
			tabsOverview: "概览",
			tabsModels: "模型",
			tabsSettings: "设置",
			overviewIntro: "把本机 AtomCode 的 CodingPlan 模型作为常规模型接入。AtomCode 负责推理，工具、技能与文件访问由 Harness 调度。",
			daemonTitle: "本地守护进程",
			daemonRunning: "运行中",
			daemonStopped: "未运行",
			daemonVersion: "版本",
			daemonPort: "端口",
			daemonAuto: "自动拉起",
			accountTitle: "登录账号",
			accountSignedIn: "已登录",
			accountSignedOut: "未登录",
			accountExpired: "登录已过期",
			accountName: "账号",
			accountEmail: "邮箱",
			accountTokenExpiry: "凭据有效期",
			accountRefresh: "刷新账号与配额",
			accountRefreshed: "账号与配额已刷新",
			notSignedInHint: "请先在 AtomCode 客户端登录，模型与配额才会显示。",
			planTitle: "CodingPlan 套餐",
			planName: "套餐",
			planStatus: "状态",
			planActive: "生效中",
			planInactive: "未生效",
			planExpires: "到期",
			planRemainingDays: "剩余天数",
			quotaTitle: "当前窗口配额",
			quotaUsed: "已用 / 上限",
			quotaRemaining: "剩余",
			quotaReset: "重置时间",
			quotaExhausted: "配额已用尽",
			quotaBarHint: "当前时间窗口用量",
			todayTitle: "今日用量",
			todayRequests: "请求数",
			todayTokens: "Token 数",
			todayDate: "日期",
			modelsTitle: "可用模型",
			modelsCount: "模型数量",
			bridgeTitle: "模型桥接",
			bridgeReady: "已就绪",
			bridgeWait: "启动中",
			enabledTitle: "启用模型提供器",
			enabledHint: "关闭后 AtomCode 模型不会出现在模型选择器中。",
			modelSearchPlaceholder: "搜索模型…",
			modelToggleAll: "全选",
			modelToggleNone: "全不选",
			reloadModels: "刷新模型目录",
			modelEfforts: "推理档位",
			modelsEmpty: "暂无模型，请确认 AtomCode 已登录并启动了守护进程。",
			modelsHint: "取消勾选即可在模型选择器中隐藏该模型；目录刷新后新增模型默认显示。",
			settingsTitle: "连接设置",
			portLabel: "守护进程端口",
			portHint: "默认 13459。修改后需刷新模型目录。",
			workingDirLabel: "工作目录",
			workingDirHint: "留空则使用 Harness 当前目录；这是 AtomCode 工具的读写边界。",
			portPlaceholder: "13459",
			workingDirPlaceholder: "留空 = Harness 当前目录",
			save: "保存设置",
			selfTest: "连通性测试",
			selfTestOk: "连通正常",
			selfTestFail: "连通失败",
			routeCheck: "检查模型路由",
			settingsSaved: "设置已保存",
			refreshed: "模型目录已刷新",
			loading: "加载中…",
			pollError: "状态读取失败",
			noModels: "未启用"
		};
		const en = {
			title: "AtomCode",
			navPanel: "AtomCode",
			tabsOverview: "Overview",
			tabsModels: "Models",
			tabsSettings: "Settings",
			overviewIntro: "Exposes your local AtomCode CodingPlan models as regular models. AtomCode reasons; the harness keeps tools, skills and file access.",
			daemonTitle: "Local daemon",
			daemonRunning: "Running",
			daemonStopped: "Stopped",
			daemonVersion: "Version",
			daemonPort: "Port",
			daemonAuto: "Auto-started",
			accountTitle: "Signed-in account",
			accountSignedIn: "Signed in",
			accountSignedOut: "Not signed in",
			accountExpired: "Session expired",
			accountName: "Account",
			accountEmail: "Email",
			accountTokenExpiry: "Credential valid for",
			accountRefresh: "Refresh account & quota",
			accountRefreshed: "Account & quota refreshed",
			notSignedInHint: "Sign in to the AtomCode client first; models and quota will then appear.",
			planTitle: "CodingPlan",
			planName: "Plan",
			planStatus: "Status",
			planActive: "Active",
			planInactive: "Inactive",
			planExpires: "Expires",
			planRemainingDays: "Days left",
			quotaTitle: "Current window quota",
			quotaUsed: "Used / limit",
			quotaRemaining: "Remaining",
			quotaReset: "Resets at",
			quotaExhausted: "Quota exhausted",
			quotaBarHint: "Usage in the current window",
			todayTitle: "Today's usage",
			todayRequests: "Requests",
			todayTokens: "Tokens",
			todayDate: "Date",
			modelsTitle: "Available models",
			modelsCount: "Model count",
			bridgeTitle: "Model bridge",
			bridgeReady: "Ready",
			bridgeWait: "Starting",
			enabledTitle: "Enable model provider",
			enabledHint: "When off, AtomCode models disappear from the model picker.",
			modelSearchPlaceholder: "Search models…",
			modelToggleAll: "Select all",
			modelToggleNone: "Select none",
			reloadModels: "Reload catalogue",
			modelEfforts: "Reasoning efforts",
			modelsEmpty: "No models yet — make sure AtomCode is signed in and its daemon is running.",
			modelsHint: "Uncheck a model to hide it from the picker; newly added catalogue entries show by default.",
			settingsTitle: "Connection",
			portLabel: "Daemon port",
			portHint: "Default 13459. Reload the catalogue after changing.",
			workingDirLabel: "Working directory",
			workingDirHint: "Empty uses the harness's current directory; bounds AtomCode's tool access.",
			portPlaceholder: "13459",
			workingDirPlaceholder: "empty = harness current directory",
			save: "Save settings",
			selfTest: "Connectivity test",
			selfTestOk: "Connected",
			selfTestFail: "Failed",
			routeCheck: "Check model routes",
			settingsSaved: "Settings saved",
			refreshed: "Catalogue reloaded",
			loading: "Loading…",
			pollError: "Status read failed",
			noModels: "Disabled"
		};

		// ---------------------------------------------------------------- store ---

		const listeners = new Set();
		let snapshot;
		let fetchedAt;
		let transportError;
		let actionState;
		let timer;

		function view() {
			return { status: snapshot, fetchedAt, transportError, actionState };
		}
		function publish() {
			for (const listener of [...listeners]) listener(view());
		}
		async function load() {
			try {
				const response = await fetch(STATUS_PATH, { headers: { accept: "application/json" } });
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				snapshot = await response.json();
				fetchedAt = Date.now();
				transportError = undefined;
			} catch (error) {
				transportError = error instanceof Error ? error.message : String(error);
			}
			publish();
		}
		function subscribe(listener) {
			listeners.add(listener);
			listener(view());
			if (listeners.size === 1) {
				timer = setInterval(() => void load(), DEFAULT_POLL_MS);
				if (typeof timer.unref === "function") timer.unref();
				void load();
			}
			return () => { listeners.delete(listener); };
		}
		function useStatus() {
			const [state, setState] = React.useState(() => view());
			React.useEffect(() => subscribe(setState), []);
			return [state, load];
		}

		async function act(action, body) {
			actionState = { phase: "pending", action };
			publish();
			let outcome;
			try {
				const response = await fetch(`${ACTION_PATH}?action=${encodeURIComponent(action)}`, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body ?? {})
				});
				const payload = await response.json().catch(() => undefined);
				const ok = response.ok && payload?.ok !== false;
				outcome = { ok, action, payload, message: payload?.message };
				actionState = {
					phase: ok ? "ok" : "failed", action,
					message: payload?.message ?? payload?.error ?? (ok ? undefined : `HTTP ${response.status}`)
				};
			} catch (error) {
				outcome = { ok: false, action, error };
				actionState = { phase: "failed", action, message: error instanceof Error ? error.message : String(error) };
			}
			publish();
			void load();
			return outcome;
		}

		// -------------------------------------------------------------- components

		function checkbox(checked, onChange, label, disabled) {
			return h("label", { className: "lb-check" },
				h("input", { type: "checkbox", checked: checked === true, disabled: disabled === true, onChange: (e) => onChange(e.target.checked) }),
				label
			);
		}

		function statusLine(t, state) {
			if (state.transportError !== undefined) {
				return h("div", { className: "lb-banner lb-banner-error" }, `${t("pollError")}: ${state.transportError}`);
			}
			return null;
		}

		function formatCount(value) {
			if (typeof value !== "number" || !Number.isFinite(value)) return "—";
			if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
			if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
			return String(value);
		}

		/** Signed-in account: id/name/email + credential validity. No token value shown. */
		function AccountCard({ t, state }) {
			const account = state.status?.account;
			const signedIn = account?.loggedIn === true;
			const expired = account?.expired === true;
			const user = account?.user ?? {};
			const token = account?.token ?? {};
			const hours = typeof token.expiresIn === "number" && token.expiresIn > 0
				? Math.round(token.expiresIn / 3600 * 10) / 10 : 0;
			return h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("accountTitle")),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("planStatus")),
					h("span", { className: "lb-row-value" },
						h("span", { className: `lb-dot ${signedIn && !expired ? "" : (expired ? "lb-dot-warn" : "lb-dot-off")}` }),
						!signedIn ? t("accountSignedOut") : (expired ? t("accountExpired") : t("accountSignedIn"))
					)
				),
				signedIn ? h("div", { className: "lb-card-body" },
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("accountName")),
						h("span", { className: "lb-row-value" }, user.name || user.username || user.id || "—")
					),
					user.email ? h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("accountEmail")),
						h("span", { className: "lb-row-value" }, user.email)
					) : null,
					hours > 0 ? h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("accountTokenExpiry")),
						h("span", { className: "lb-row-value" }, `${hours}h`)
					) : null
				) : h("div", { className: "lb-muted" }, t("notSignedInHint")),
				h("div", { className: "lb-btn-row" },
					h("button", {
						type: "button", className: "lb-btn",
						 onClick: () => void act(ACTIONS.refreshAccount, {})
					}, t("accountRefresh"))
				)
			);
		}

		/** CodingPlan quota: plan window + current quota bar + today's usage. */
		function PlanCard({ t, state }) {
			const plan = state.status?.codingPlan;
			const today = state.status?.todayUsage;
			const p = plan?.plan ?? {};
			const w = plan?.window ?? {};
			const pct = typeof w.usagePercent === "number" && Number.isFinite(w.usagePercent)
				? w.usagePercent : (w.limit > 0 ? Math.round((w.used / w.limit) * 1000) / 10 : 0);
			const fillClass = `lb-quota-fill${w.quotaExhausted || pct >= 100 ? " lb-quota-fill-full" : (pct >= 80 ? " lb-quota-fill-warn" : "")}`;
			return h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("planTitle")),
				p.name ? h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("planName")),
					h("span", { className: "lb-row-value" }, p.name)
				) : null,
				p.name ? h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("planStatus")),
					h("span", { className: "lb-row-value" }, p.status === 1 ? t("planActive") : t("planInactive"))
				) : null,
				p.expiresAt ? h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("planExpires")),
					h("span", { className: "lb-row-value" }, `${p.expiresAt}${p.remainingDays > 0 ? ` (${t("planRemainingDays")} ${p.remainingDays})` : ""}`)
				) : null,
				w.limit > 0 ? h("div", { className: "lb-card-body" },
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("quotaUsed")),
						h("span", { className: "lb-row-value" }, `${formatCount(w.used)} / ${formatCount(w.limit)} (${pct}%)`)
					),
					h("div", { className: "lb-quota-track", title: t("quotaBarHint") },
						h("div", { className: fillClass, style: { width: `${Math.min(100, Math.max(0, pct))}%` } })
					),
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("quotaRemaining")),
						h("span", { className: "lb-row-value" }, w.quotaExhausted ? t("quotaExhausted") : formatCount(w.remaining))
					),
					w.nextResetDisplay ? h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("quotaReset")),
						h("span", { className: "lb-row-value" }, w.nextResetDisplay)
					) : null
				) : null,
				today ? h("div", { className: "lb-card-body" },
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("todayDate")),
						h("span", { className: "lb-row-value" }, today.date || "—")
					),
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("todayRequests")),
						h("span", { className: "lb-row-value" }, formatCount(today.totalRequests))
					),
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("todayTokens")),
						h("span", { className: "lb-row-value" }, formatCount(today.totalTokens))
					)
				) : null
			);
		}

		/** Overview: daemon health + signed-in account + CodingPlan quota. */
		function Overview({ t, state, reload }) {
			const status = state.status;
			const daemon = status?.daemon ?? {};
			return h("div", { className: "lb-panel" },
				statusLine(t, state),
				h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, t("daemonTitle")),
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("daemonRunning")),
						h("span", { className: "lb-row-value" },
							h("span", { className: `lb-dot ${daemon.up ? "" : "lb-dot-off"}` }),
							daemon.up ? t("daemonRunning") : t("daemonStopped")
						)
					),
					daemon.up ? h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("daemonVersion")),
						h("span", { className: "lb-row-value" }, daemon.version || "—")
					) : null,
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("daemonPort")),
						h("span", { className: "lb-row-value" }, String(daemon.port ?? status?.settings?.port ?? "—"))
					)
				),
				h(AccountCard, { t, state }),
				h(PlanCard, { t, state })
			);
		}

		/**
		 * Provider summary: model count, bridge state and the enable switch.
		 * Sits at the top of the Models tab, where it belongs next to the list it
		 * governs, instead of cluttering the Overview.
		 */
		function ProviderCard({ t, state }) {
			const status = state.status;
			const caps = status?.capabilities ?? {};
			const enabled = status?.settings?.enabled === true;
			return h("div", { className: "lb-card" },
				h("div", { className: "lb-card-title" }, t("modelsTitle")),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("modelsCount")),
					h("span", { className: "lb-num" }, String(caps.modelCount ?? 0))
				),
				h("div", { className: "lb-row" },
					h("span", { className: "lb-row-label" }, t("bridgeTitle")),
					h("span", { className: "lb-row-value" }, status?.bridgeReady ? t("bridgeReady") : t("bridgeWait"))
				),
				h("div", { className: "lb-muted" }, t("overviewIntro")),
				h("div", { className: "lb-card-body" },
					checkbox(enabled, (v) => void act(ACTIONS.updateSettings, { enabled: v }), t("enabledTitle")),
					h("div", { className: "lb-muted" }, t("enabledHint"))
				)
			);
		}

		/** Models: searchable checkbox list with a draft + save/discard, like lobster/quwork. */
		function Models({ t, state, reload }) {
			const caps = state.status?.capabilities ?? {};
			const catalog = Array.isArray(caps.chatCatalog) ? caps.chatCatalog : [];
			const hidden = Array.isArray(caps.chatHidden) ? caps.chatHidden : [];
			const ownKey = "dsh-connect-atomcode:model-draft";
			const [query, setQuery] = React.useState("");
			const [draft, setDraft] = React.useState(undefined);
			const effective = draft ?? hidden;
			const isHidden = (id) => effective.includes(id);

			const filtered = catalog.filter((m) => {
				if (query.trim().length === 0) return true;
				const q = query.trim().toLowerCase();
				return `${m.id ?? ""} ${m.name ?? ""}`.toLowerCase().includes(q);
			});
			const save = async () => {
				const result = await act(ACTIONS.updateSettings, { hiddenModelIds: draft ?? [] });
				if (result?.ok) setDraft(undefined);
			};

			return h("div", { className: "lb-panel" },
				statusLine(t, state),
				h(ProviderCard, { t, state }),
				catalog.length === 0
					? h("div", { className: "lb-banner" }, t("modelsEmpty"))
					: h("div", { className: "lb-card" },
						h("div", { className: "lb-btn-row" },
							h("input", {
								className: "lb-input lb-search", type: "search", placeholder: t("modelSearchPlaceholder"),
								value: query, onChange: (e) => setQuery(e.target.value)
							}),
							h("button", { className: "lb-btn", onClick: () => void reload() }, t("reloadModels"))
						),
						h("div", { className: "lb-btn-row" },
							h("button", { className: "lb-btn", onClick: () => setDraft(catalog.map((m) => m.id)) }, t("modelToggleNone")),
							h("button", { className: "lb-btn", onClick: () => setDraft([]) }, t("modelToggleAll"))
						),
						h("ul", { className: "lb-models" },
							filtered.map((m) => h("li", { className: "lb-model", key: m.id, "data-off": isHidden(m.id) ? "true" : "false" },
								checkbox(!isHidden(m.id), (checked) => {
									const next = new Set(effective);
									if (checked) next.delete(m.id); else next.add(m.id);
									setDraft([...next]);
								}, h("span", { className: "lb-model-main" },
									h("span", { className: "lb-model-name" }, m.name || m.id, h("span", { className: "lb-model-id" }, m.id)),
									m.efforts?.length ? h("span", { className: "lb-model-meta" }, `${t("modelEfforts")}: ${m.efforts.join(" / ")}`) : null
								))
							))
						),
						h("div", { className: "lb-muted" }, t("modelsHint")),
						draft !== undefined ? h("div", { className: "lb-draft" },
							h("span", null, `${draft.length} hidden`),
							h("span", { className: "lb-btn-row" },
								h("button", { className: "lb-btn lb-btn-primary", onClick: () => void save() }, t("save")),
								h("button", { className: "lb-btn", onClick: () => setDraft(undefined) }, "↺")
							)
						) : null
					)
			);
		}

		/** Settings: enable, port, working dir, diagnostics. */
		function SettingsTab({ t, state }) {
			const settings = state.status?.settings ?? {};
			const [portValue, setPortValue] = React.useState(String(settings.port ?? 13459));
			const [dirValue, setDirValue] = React.useState(String(settings.workingDir ?? ""));
			React.useEffect(() => {
				setPortValue(String(settings.port ?? 13459));
				setDirValue(String(settings.workingDir ?? ""));
			}, [settings.port, settings.workingDir]);
			const [diag, setDiag] = React.useState(undefined);

			const save = async () => {
				const port = Number(portValue) || 13459;
				await act(ACTIONS.updateSettings, { port, workingDir: dirValue.trim() });
			};
			const runTest = async () => {
				const result = await act(ACTIONS.selfTest, {});
				setDiag({ kind: "test", ok: result?.ok, reply: result?.payload?.reply, error: result?.payload?.error });
			};
			const runRoute = async () => {
				const result = await act(ACTIONS.routeCheck, {});
				setDiag({ kind: "route", routes: result?.payload?.routes });
			};

			return h("div", { className: "lb-panel" },
				statusLine(t, state),
				h("div", { className: "lb-card" },
					h("div", { className: "lb-card-title" }, t("settingsTitle")),
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("portLabel")),
						h("input", { className: "lb-input", style: { width: "90px", textAlign: "right" }, value: portValue, onChange: (e) => setPortValue(e.target.value), placeholder: t("portPlaceholder") })
					),
					h("div", { className: "lb-muted" }, t("portHint")),
					h("div", { className: "lb-row" },
						h("span", { className: "lb-row-label" }, t("workingDirLabel")),
						h("input", { className: "lb-input", style: { flex: "1", minWidth: 0 }, value: dirValue, onChange: (e) => setDirValue(e.target.value), placeholder: t("workingDirPlaceholder") })
					),
					h("div", { className: "lb-muted" }, t("workingDirHint")),
					h("div", { className: "lb-btn-row" },
						h("button", { className: "lb-btn lb-btn-primary", onClick: () => void save() }, t("save"))
					)
				),
				h("div", { className: "lb-card" },
					h("div", { className: "lb-btn-row" },
						h("button", { className: "lb-btn", onClick: () => void runTest() }, t("selfTest")),
						h("button", { className: "lb-btn", onClick: () => void runRoute() }, t("routeCheck"))
					),
					diag !== undefined ? h("div", { className: "lb-banner" }, diag.kind === "test"
						? (diag.ok ? `${t("selfTestOk")}${diag.reply ? ` — ${diag.reply}` : ""}` : `${t("selfTestFail")}: ${diag.error ?? "—"}`)
						: JSON.stringify(diag.routes)
					) : null
				)
			);
		}

		function SettingsPanel({ t }) {
			const [state, reload] = useStatus();
			const [tab, setTab] = React.useState("overview");
			const tabs = [
				["overview", t("tabsOverview")],
				["models", t("tabsModels")],
				["settings", t("tabsSettings")]
			];
			const body = tab === "models"
				? h(Models, { t, state, reload })
				: tab === "settings"
					? h(SettingsTab, { t, state })
					: h(Overview, { t, state, reload });
			return h("div", { className: "lb-root lb-page" },
				h("div", { className: "lb-head" },
					h("div", { className: "lb-head-text" },
						h("div", { className: "lb-title" }, t("title")),
						h("div", { className: "lb-sub" }, state.status?.daemon?.up ? t("daemonRunning") : t("daemonStopped"))
					)
				),
				h("div", { className: "lb-tabs", role: "tablist" },
					tabs.map(([id, label]) => h("button", {
						key: id, className: "lb-tab", role: "tab", "aria-selected": tab === id ? "true" : "false",
						onClick: () => setTab(id)
					}, label))
				),
				body
			);
		}

		function PluginPage({ t }) {
			return h(SettingsPanel, { t });
		}

		// ------------------------------------------------------------------- apply

		return {
			inject: ["slots", "locale"],
			apply(context) {
				context.effect(() => context.locale.register(NAMESPACE, { zh, en }), "dsh-connect-atomcode locale");
				const t = context.locale.bind(NAMESPACE);

				try {
					context.slots.inject("settings.section", () =>
						context.slots.register(
							{ name: "settings.section", id: SETTINGS_SECTION_ID, order: 45, label: () => t("navPanel"), locale: NAMESPACE, inject: () => ({ t }) },
							SettingsPanel
						)
					);
				} catch (error) {
					console.error("[dsh-connect-atomcode] settings section failed to register:", error);
				}

				try {
					context.slots.inject("settings.section.icon", () =>
						context.slots.register(
							{ name: "settings.section.icon", id: SETTINGS_SECTION_ID, order: 45 },
							(props) => {
								const size = typeof props?.size === "number" && props.size > 0 ? props.size : 16;
								return h("img", {
									src: BRAND_ICON, alt: "", width: size, height: size, "aria-hidden": "true",
									style: { width: `${size}px`, height: `${size}px`, display: "block", borderRadius: "4px", objectFit: "contain", opacity: props?.active === false ? 0.75 : 1 }
								});
							}
						)
					);
				} catch (error) {
					console.error("[dsh-connect-atomcode] settings icon failed to register:", error);
				}

				try {
					context.slots.inject("plugins.bundle.config", () =>
						context.slots.register(
							{ name: "plugins.bundle.config", id: `${SETTINGS_SECTION_ID}-page`, key: NAMESPACE, locale: NAMESPACE, inject: () => ({ t }) },
							PluginPage
						)
					);
				} catch (error) {
					console.error("[dsh-connect-atomcode] plugin page failed to register:", error);
				}
			}
		};
	}
})();
