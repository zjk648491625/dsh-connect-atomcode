# DSH Connect AtomCode

把本机已登录的 [AtomCode](https://atomgit.com) 的 **CodingPlan 模型**作为常规模型接入 DeepSeek Harness。

> 这不是"第二意见 / 独立代码审查"插件（那是另一个 `dsh-connect-atomcode`）。本插件只做一件事：让 AtomCode 的模型出现在 DSH 的模型选择器里，可以像其它模型一样用于对话、工具调用、技能与文件访问。

## 工作方式

AtomCode 桌面端会在本机运行一个守护进程：

```
atomcode daemon --port 13459 --no-telemetry
```

- 鉴权 token 由官方程序写入 `~/.atomcode/daemon-13459.json`，插件只读，不改你的 AtomCode 配置或凭据；
- 若守护进程未启动，插件会尝试用 `atomcode`（Windows 为 `%LOCALAPPDATA%\AtomCode\atomcode.exe`）自动拉起；
- `GET /models` 拉取模型目录（默认缓存 10 分钟），`POST /chat` 走私有 SSE 协议；
- 插件在本机 `127.0.0.1` 起一个 OpenAI 兼容桥（`/v1/chat/completions`），让 pi-ai / Harness 把 AtomCode 当成普通 OpenAI 模型驱动。

**能力分工**：AtomCode 负责推理；工具、技能、文件访问由 Harness 的调度层掌控（上下文由 Harness 以扁平化消息传入，`session_id` 留空，避免双重管理会话）。

## 安装

```bash
npx dsh plugin --profile desktop add @zjk01/dsh-connect-atomcode
```

本地源码安装：

```bash
npx dsh plugin --profile desktop add "<你的插件源码目录>/dsh-connect-atomcode"
```

## 前置条件

1. 已安装并登录 AtomCode 客户端（CodingPlan 有可用额度）；
2. Node.js `^24.22.3 || >=26.13.1`，DSH `>=0.2.1-rc.2 <0.4.0-0`。

## 设置页

设置 → **AtomCode**，三个标签页：

- **概览**：守护进程状态、版本、端口、可用模型数、桥接状态、启用开关；
- **模型**：可搜索的模型勾选列表（取消勾选即在模型选择器中隐藏该模型），可刷新模型目录；
- **设置**：守护进程端口、工作目录（AtomCode 工具的读写边界）、连通性测试与模型路由检查。

本地状态文件：`~/.dsh/state/dsh-connect-atomcode/settings.json`。

## 图片输入

当前**不支持图片输入**：AtomCode 守护进程的 `POST /chat` 协议只接受单个纯文本 `message` 字段，没有图片内容类型。桥接层因此把所有模型都声明为 `input: ["text"]`，即使 `/models` 返回了 `supports_vision: true` 也不会对 Harness 宣称图片能力。发送图片会被明确拒绝（`pi-ai model "…" does not support image input`），而不是报错成宿主附件服务缺失。插件仍把 `resolveAttachments` / `resolveImageAccess` 透传给 PiAiAdapter，未来协议支持图片时只需改桥接层。

## 注意事项

- AtomCode 的 daemon 是一个 agent，可能自行调用它自己的工具；插件把工作目录钉在 Harness 工作区，让外部工具能力最终由 Harness 掌控。
- 模型目录来自你账号的实际配置，不同账号看到的模型可能不同。
- 插件不读取、不上传你的 AtomCode token 到任何远端。

## 许可

MIT
