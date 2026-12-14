/**
 * The plugin's own settings, stored under the DSH home (never in AtomCode's
 * config, which the official binary owns).
 *
 * @module dsh-connect-atomcode/settings
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { stateDir } from "./paths.js";

/** Fresh-install defaults. */
export const DEFAULT_SETTINGS = {
	/** Whether the AtomCode provider is exposed to DSH at all. */
	enabled: true,
	/** The local daemon port. */
	port: 13459,
	/**
	 * Working directory for daemon turns. Empty = the DSH host's cwd. The
	 * daemon's tools use this as their read/write boundary.
	 */
	workingDir: "",
	/** Models hidden from the picker (blacklist, like the first-party connectors). */
	hiddenModelIds: []
};

export class SettingsStore {
	#file;
	#values = { ...DEFAULT_SETTINGS };
	#loaded = false;

	constructor(file = join(stateDir(), "settings.json")) {
		this.#file = file;
	}

	all() { return { ...this.#values }; }
	get(key) { return this.#values[key]; }

	/** Merge a patch, dropping unknown keys so a typo cannot stick. */
	async update(patch) {
		const next = { ...this.#values };
		for (const [key, value] of Object.entries(patch ?? {})) {
			if (!(key in DEFAULT_SETTINGS)) continue;
			next[key] = value;
		}
		this.#values = next;
		await this.#persist();
		return this.all();
	}

	async load() {
		if (this.#loaded) return this.all();
		this.#loaded = true;
		try {
			const parsed = JSON.parse(await readFile(this.#file, "utf8"));
			if (parsed && typeof parsed === "object") {
				for (const key of Object.keys(DEFAULT_SETTINGS)) {
					if (key in parsed) this.#values[key] = parsed[key];
				}
			}
		} catch {
			// No file yet: defaults are the configuration.
		}
		return this.all();
	}

	async #persist() {
		await mkdir(dirname(this.#file), { recursive: true });
		const temporary = `${this.#file}.tmp`;
		await writeFile(temporary, `${JSON.stringify(this.#values, null, 2)}\n`, "utf8");
		await rename(temporary, this.#file);
	}
}
