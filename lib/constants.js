/**
 * Constants for the AtomCode model bridge.
 *
 * AtomCode's daemon is a local HTTP service (`atomcode daemon --port 13459`)
 * that exposes a private SSE protocol at POST /chat and a model catalogue at
 * GET /models. This plugin wraps that protocol in an OpenAI-compatible
 * loopback bridge so DSH can use AtomCode's signed-in CodingPlan models as an
 * ordinary model provider.
 *
 * @module dsh-connect-atomcode/constants
 */

/** The npm package name (used by the client module loader). */
export const PACKAGE_NAME = "@zjk01/dsh-connect-atomcode";

/** The runtime/plugin name. Kept bare: it is the settings namespace and the /plugins/<id>/ route prefix. */
export const PLUGIN_NAME = "dsh-connect-atomcode";

/** The llm provider id shown in the model picker. */
export const PROVIDER_ID = "atomcode";

/** Display name in the model picker. */
export const PROVIDER_DISPLAY_NAME = "AtomCode (CodingPlan)";

/** The local daemon port (AtomCode's default). */
export const DEFAULT_PORT = 13459;

/** How long (ms) the model catalogue is cached before a refresh is attempted. */
export const MODELS_TTL_MS = 10 * 60_000;

/**
 * The idle timeout for a daemon turn. AtomCode can run a multi-round agent
 * loop, so this is deliberately generous; the bridge streams text as it comes.
 */
export const STREAM_IDLE_TIMEOUT_MS = 180_000;

/** Names used by the local status/action routes. */
export const STATUS_PATH = `/plugins/${PLUGIN_NAME}/status`;
export const ACTION_PATH = `/plugins/${PLUGIN_NAME}/action`;

/** The settings section id in the web UI. */
export const SETTINGS_SECTION_ID = PLUGIN_NAME;
