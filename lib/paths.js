/**
 * Filesystem locations the plugin reads. Resolved lazily so the plugin mounts
 * even where AtomCode is absent — the failure becomes a status message.
 *
 * @module dsh-connect-atomcode/paths
 */

import { homedir } from "node:os";
import { join } from "node:path";

/** Root of the DSH home directory. */
export function dshHome() {
	return process.env.DSH_HOME ?? join(homedir(), ".dsh");
}

/** Directory this plugin owns for its own state files. */
export function stateDir() {
	return join(dshHome(), "state", "dsh-connect-atomcode");
}
