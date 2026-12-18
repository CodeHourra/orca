---
name: local-mac-build
description: Builds and runs this Orca fork on macOS — pnpm dev for iteration, pnpm build:mac / build:mac:unsigned for AgentIDE.app. Use when the user asks to 打包, 构建, build, build:mac, pnpm dev, 本地包, AgentIDE, or to launch the local app.
---

# 本地 mac 构建

本 fork 日常只在 `fork` 上构建。未经用户明确要求，不要 `git commit` / `push`。

## 先确认

1. 当前分支是 `fork`。若在 `main`：先 `git switch fork`。AgentIDE 改名只存在于 `fork`。
2. 有 `node_modules`；没有则 `pnpm install`。
3. 本地打包还要 Xcode / Swift（`build:computer-macos`、notification-status、keyboard-layout）。
4. 终端里已有同名构建在跑：不要再开一份。

## 用户要打包时：先问签不签名

只要用户说「打包 / 构建 / build:mac / 重新构建一版」且目标是安装包或 `AgentIDE.app`（不是 `pnpm dev`），**先用 AskQuestion 让用户二选一**，再开跑：

| 选项 | 命令 | 何时用 |
|---|---|---|
| 正常签名 | `pnpm build:mac` | 想接近正式分发体验；会用钥匙串里的 Apple Development 证书深签，常卡几分钟 |
| 跳过签名（更快） | `pnpm build:mac:unsigned` | 本机个人验证；跳过 Development 证书深签，显著缩短 electron-builder 尾段 |

用户已经明确说「不要签名 / 跳过签名 / unsigned」时，直接跑 `build:mac:unsigned`，不必再问。

## 选哪条命令

| 用户要什么 | 命令 | 进程名 |
|---|---|---|
| 改代码、热更新 | `pnpm dev` | 仍是 `Electron` / Dock 显示 `Orca Dev` |
| 本地安装包（签名） | `pnpm build:mac` | `AgentIDE` + Helper |
| 本地安装包（跳过签名） | `pnpm build:mac:unsigned` | `AgentIDE` + Helper |

要进程名变成 AgentIDE，必须走 `build:mac` / `build:mac:unsigned`，不要用 `pnpm dev`。

不要主动跑 `pnpm build:mac:release`（官方名、要正式签名）或 `build:win` / `build:linux`。

## `pnpm build:mac` / `build:mac:unsigned`

整条链路：`build:desktop`（typecheck + relay + cli + electron-vite + web）→ 三个 mac native helper → `config/scripts/build-mac-local.mjs`。

`build-mac-local.mjs` 会写入 `ORCA_LOCAL_BUILD_VERSION`，electron-builder 据此把 `productName` 设为 **AgentIDE**。hourly/daily/adhoc/release 仍是 Orca。`appId` 保持 `com.stablyai.orca`，不要改。

- **默认只打本机 arch 的 DMG**（Apple Silicon → `dist/orca-macos-arm64.dmg` + `dist/mac-arm64/AgentIDE.app`），跳过 x64 与 zip。
- `build:mac:unsigned` 设置 `ORCA_LOCAL_MAC_SKIP_SIGN=1`（关闭 `CSC_IDENTITY_AUTO_DISCOVERY`）；本地包本就不做 notarize。
- 需要双架构/zip 时：`ORCA_LOCAL_MAC_FULL=1 pnpm build:mac`（或 unsigned 同理）。
- 耗时仍含 typecheck；`block_until_ms` 给足，不要中途当失败。
- 成功后打开本机产物，不要打开 `/Applications/Orca.app`：
  - Apple Silicon：`dist/mac-arm64/AgentIDE.app` 或 `dist/orca-macos-arm64.dmg`
  - Intel：`dist/mac/AgentIDE.app` 或 `dist/orca-macos-x64.dmg`
- 日志里应出现 `(productName=AgentIDE, dmg arm64, …)`；unsigned 还会带 `unsigned`。
- 跳过签名后首次打开若被 Gatekeeper 拦：右键 → 打开，或 `xattr -cr dist/mac-arm64/AgentIDE.app`。

签完 / 跳过签名后，不必等 DMG 也能先验证：直接开 `dist/mac-arm64/AgentIDE.app`。

## `pnpm dev`

```bash
pnpm dev
```

只在用户明确要「稳定 Electron 名」时才用 `pnpm dev-stable-name`。

## 禁止

- 把 AgentIDE 改名、本 skill、`.cursor/rules` 带进上游 PR
- 改完 `productName` 后继续用已安装的官方 `Orca.app` 验证
- 为了构建去改 git config、跳过 hook、force push
