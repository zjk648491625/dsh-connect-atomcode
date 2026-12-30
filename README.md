# DSH Connect AtomCode

Exposes the **CodingPlan models** of your signed-in local [AtomCode](https://atomgit.com) account as ordinary models in DeepSeek Harness.

> This is *not* the "second opinion / independent code review" plugin (that is a different `dsh-connect-atomcode`). This plugin does one thing: make AtomCode's models appear in the DSH model picker, usable for conversation, tool calls, skills and file access like any other model.

## How it works

The AtomCode desktop app runs a local daemon:

```
atomcode daemon --port 13459 --no-telemetry
```

- The bearer token is written by the official binary to `~/.atomcode/daemon-13459.json`; the plugin only reads it and never edits your AtomCode config or credentials.
- If no daemon is listening, the plugin tries to start one with `atomcode` (`%LOCALAPPDATA%\AtomCode\atomcode.exe` on Windows).
- `GET /models` supplies the catalogue (cached 10 minutes); `POST /chat` speaks a private SSE protocol.
- A tiny loopback OpenAI-compatible bridge (`/v1/chat/completions` on `127.0.0.1`) lets pi-ai / the harness drive AtomCode like a normal OpenAI model.

**Division of labour**: AtomCode reasons; the harness keeps tools, skills and file access. Context is flattened from the full DSH conversation into one message and `session_id` is left empty, so the harness — not the daemon — owns conversation state.

## Install

```bash
npx dsh plugin --profile desktop add @zjk01/dsh-connect-atomcode
```

From local source:

```bash
npx dsh plugin --profile desktop add "<your plugin source dir>/dsh-connect-atomcode"
```

## Requirements

1. AtomCode installed and signed in (with CodingPlan quota);
2. Node.js `^24.22.3 || >=26.13.1`, DSH `>=0.2.1-rc.2 <0.4.0-0`.

## Settings page

Settings → **AtomCode**, three tabs:

- **Overview**: daemon state, version, port, available model count, bridge state, enable switch;
- **Models**: searchable checkbox list (uncheck to hide a model from the picker), with a catalogue reload button;
- **Settings**: daemon port, working directory (the read/write boundary for AtomCode's tools), connectivity test and model-route check.

Local state: `~/.dsh/state/dsh-connect-atomcode/settings.json`.

## Image input

Image input is **not supported** right now: the AtomCode daemon's `POST /chat` protocol takes one plain-text `message` field and has no image content type. The bridge therefore declares every model as `input: ["text"]`, even when `/models` reports `supports_vision: true`. Sending an image is rejected explicitly (`pi-ai model "…" does not support image input`) instead of surfacing the host attachment-service error. `resolveAttachments` / `resolveImageAccess` are still wired into PiAiAdapter so the bridge only needs a protocol change if image support lands later.

## Notes

- The AtomCode daemon is an agent and may invoke its own tools; the plugin pins the working directory to the harness workspace so tool capability ultimately stays under harness control.
- The catalogue reflects your account's actual configuration; different accounts may see different models.
- The plugin never uploads your AtomCode token anywhere.

## License

MIT
