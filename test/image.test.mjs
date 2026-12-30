// AtomCode keeps the bridge text-only: the daemon /chat protocol takes one
// plain `message` string and has no image part. The host's durable attachment
// service is still wired into PiAiAdapter so the error is a clear model/route
// rejection instead of "durable attachment service missing". Localhost only.
import { createAtomcodeAdapter, toPiModel } from "../lib/adapter.js";

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
	if (cond) { passed += 1; console.log("  PASS", name); }
	else { failed += 1; console.log("  FAIL", name, detail ?? ""); }
};

const imageRef = { attachmentId: "att-1", mediaType: "image/png", name: "shot.png", size: 4 };
const fakeAttachments = {
	async readImageRequest(ref, target, signal) {
		signal?.throwIfAborted();
		return { data: Buffer.from("PNG1"), mediaType: ref.mediaType, width: 1, height: 1 };
	},
	imageHostPath(ref) {
		return `C:\\attachments\\${ref.attachmentId}.png`;
	}
};

const userText = { id: "u0", role: "user", content: [{ type: "text", text: "describe" }], source: { kind: "user" } };
const userImage = { id: "u1", role: "user", content: [
	{ type: "text", text: "look at this" },
	{ type: "image", attachment: imageRef }
], source: { kind: "user" } };
const history = [
	userText,
	userImage,
	{ id: "a1", role: "assistant", content: [{ type: "text", text: "seen" }], source: { kind: "assistant" } },
	{ id: "t1", role: "tool", name: "document_render", content: [{ type: "text", text: "rendered" }, { type: "image", attachment: imageRef }] }
];

let resolveAttachmentsCalls = 0;
const { adapter, invalidate } = createAtomcodeAdapter({
	baseUrl: () => "http://127.0.0.1:1/v1",
	enabled: () => true,
	catalog: () => [
		{ provider: "AtomGit-Qwen4-35B-A3B", model: "Qwen4", supports_vision: true, context_window: 128000, effort_levels: ["low", "high"] },
		{ provider: "AtomGit-glm5.3-flash", model: "GLM", supports_vision: false, context_window: 128000 }
	],
	hidden: () => [],
	resolveAttachments: () => {
		resolveAttachmentsCalls += 1;
		return fakeAttachments;
	},
	resolveImageAccess: (attachments, ref) => {
		const hostPath = attachments.imageHostPath(ref);
		return hostPath === undefined ? undefined : { readonlyPath: hostPath };
	}
});
invalidate();

{
	const plain = toPiModel("http://127.0.0.1:1/v1", { wire: "AtomGit-Qwen4-35B-A3B", displayName: "AP", efforts: {} });
	check("bridge models stay text-only", JSON.stringify(plain.input) === JSON.stringify(["text"]), JSON.stringify(plain.input));
}

const run = async (model, messages) => {
	resolveAttachmentsCalls = 0;
	const call = await adapter.prepareCall("atomcode", model);
	const options = { provider: "atomcode", model, messages, signal: AbortSignal.timeout(8000) };
	try {
		for await (const chunk of call.stream(options)) {
			if (chunk.type === "error") throw new Error(JSON.stringify(chunk));
		}
	} catch (error) {
		return { error: error instanceof Error ? error.message : String(error) };
	}
	return { error: undefined };
};

{
	const out = await run("AtomGit-Qwen4-35B-A3B", [userText, userImage]);
	check("image input is rejected for a text-only bridge", out.error !== undefined && /does not support image/i.test(out.error), out.error);
	check("the rejection is not the durable attachment error", out.error !== undefined && !/durable attachment service/i.test(out.error), out.error);
	check("attachments were not asked for because the model is text-only", resolveAttachmentsCalls === 0, String(resolveAttachmentsCalls));
}

{
	// Mapped models keep their declared multimodal flag; the bridge still never
	// advertises image input it cannot forward.
	const textOut = await run("AtomGit-glm5.3-flash", [userText]);
	check("plain text still works on the text-only bridge", textOut.error === undefined, textOut.error);
}

{
	const mixed = await run("AtomGit-Qwen4-35B-A3B", history);
	check("history replay rejects cleanly rather than claiming attachment service missing", mixed.error !== undefined && /does not support image/i.test(mixed.error), mixed.error);
}

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
