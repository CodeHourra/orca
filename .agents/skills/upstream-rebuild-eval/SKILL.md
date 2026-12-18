---
name: upstream-rebuild-eval
description: Evaluates whether stablyai/orca upstream changes warrant syncing the fork and rebuilding AgentIDE.app; on a 值得/值得 verdict it automatically syncs + builds an unsigned AgentIDE.app and reports new features in plain language. Use for 值不值得更新, 同步上游, Sync fork, 重新打包, or upstream 有新提交.
---

# 上游评估、同步与本地打包

采用三阶段流程：只读评估、同步、构建。评估只允许 `git fetch` 和只读检查。**默认自动执行**：评估结论为「同步 fork：值得」且「重新打包：值得」时，不再等用户补一句「同步」「打包」，直接进入阶段二同步 + 阶段三打包（打包默认免签名）。仅当用户明确说「只评估 / 先别同步 / 先别打包」时才停在阶段一。`commit`（本地 merge/rebase，可逆）随默认自动执行；`push`（推远端、不可逆）和安装应用仍需明确授权，不在默认自动范围内。

**边界**：默认自动执行只针对"评估上游、要不要同步打包"这个任务。当用户本次消息是复盘、改 skill、或别的明确任务（如「总结下经验」「更新下 skill」）时，即便 fetch 出几个新提交、评估结论是「值得」，也**不要**顺带自动跑同步+打包——按用户明说的任务走，把新提交情况在回复里一句带过即可。fetch 本身只读、无害，照做。

本地日常包来自 `fork` 分支，产品名是 **AgentIDE**。`main` 只做 `upstream/main` 的快进镜像，`fork` 保存本地定制。

## 阶段一：只读评估

在仓库根目录采集当前状态：

```bash
git fetch upstream --tags
git status --short --branch
git merge-base fork upstream/main
git log --oneline --no-merges fork..upstream/main
git diff --name-only "$(git merge-base fork upstream/main)"..upstream/main
git diff --name-only "$(git merge-base fork upstream/main)"..fork
```

- merge-base → `upstream/main` 是上游变化；merge-base → `fork` 是 fork overlay。不要用 `fork..upstream/main` 的 tree diff，它会把 overlay 算成删除。
- 冲突候选 = 两份文件列表的交集；另查 rename/delete、配置格式和相邻调用链，不能只按同名文件断言冲突。
- 一次 bash 调用并行采集全部评估数据（fetch/status/merge-base/log/两份 diff/最新 tag），别逐条往返；两份文件列表求交集前用 `LC_ALL=C sort`（否则 `comm` 报 "not in sorted order"）；`git rev-parse` 一次只查一个 ref。
- `fork..upstream/main` 为空表示 fork 已包含当前上游祖先，结论通常是「不更新」。若内容可能通过 cherry-pick 重复，使用 `git patch-id` 核对，而非只比较 SHA。

### 合并策略前置判定（省时的关键一步）

评估阶段顺手判断「上游是否已重构/等价覆盖了 fork 特性」：`git ls-tree -r --name-only main <fork 特性所在目录>` 看目录是否被拆/改名，`git grep <fork 独有符号> main` 看上游有没有原生等价物，`git diff --name-status <MB>..upstream/main | grep '^[RD]'` 看是否有大批 rename/delete。

- **上游已覆盖** → 同步阶段走下面「覆盖即丢弃」快路径（批量 `checkout --theirs` + tc 兜底），**不要派子代理逐符号解冲突**：这类 recon 极易陷进去拖十几分钟且零产出，是实测最大的耗时点。tc 报错比人工推演更快收敛。
- **上游未覆盖、是真语义冲突** → 才需要逐个按双方语义合并（第 88 行"不能机械选 ours/theirs"说的是这种场景；快路径里的批量 theirs 是"用户授权丢弃本地"的例外，二者不矛盾）。
- 用户没明确说「覆盖可丢弃」时，别擅自批量 theirs，停在冲突处报告或询问。

### 版本基准

版本跟上游最新 GitHub Release/Tag，不跟 `upstream/main/package.json`。优先用一次 GitHub Release 查询取得最新 tag；不可用时，以显式 fetch 的 tags 核对。release 分支上的修复可能以不同 SHA 进入 main，必要时比较 patch-id。

同步后，fork 的 `package.json` version 应对齐最新 Release 版本；该版本改动只留在 `fork`，不进入上游 PR。

### 是否影响本地包

倾向「同步并重新打包」：

- `src/main/**`、`src/renderer/**`、`src/preload/**`、`src/shared/**` 的非纯测试变化
- `native/**` 的 macOS 变化
- 会进入包的 `resources/**`
- `package.json`、`pnpm-lock.yaml` 的运行时依赖变化
- electron-builder、packaged runtime modules、electron-vite 等构建配置变化
- 崩溃、安全、数据丢失、agent 启动、工作树或终端修复

可以同步但不必打包：仅文档、CI、注释、测试、fixtures、mobile、Windows 或 Linux 专属变化。

不更新：没有新提交；或上游只吸收了 fork 已有功能，rebase 后 overlay 会变空且 macOS 包行为不变。

### 评估输出

```markdown
## 结论
- 同步 fork：值得 | 不值得 | 可选
- 重新打包：值得 | 不值得
- 一句话原因：

## 上游新提交
- <sha> <subject>（运行时 | 非运行时 | overlay 冲突）

## 运行时路径
- 会进包的文件：N
- 冲突候选：…

## 建议下一步
- 值得/值得：默认自动执行——main 快进、fork 同步、定向验证、免签打包、大白话总结（push 另需授权）
- 不值得/不值得：到此为止
- 用户说「只评估 / 先别同步 / 先别打包」：只停在阶段一
```

评估输出「值得/值得」后，按默认自动执行，不停下等授权，直接进阶段二；「不值得/不值得」或用户明确「只评估」时才到此为止。全程跑完（同步 + 打包 + 产物校验）后，按文末「收尾：大白话功能总结」给用户讲人话。

## 阶段二：同步

本地构建不需要先点击 GitHub 的 **Sync fork**。直接同步本地镜像：

```bash
git fetch upstream --tags
git switch main
git merge --ff-only upstream/main
git switch fork
git rebase main
```

**提交多时改用 merge 更省时**：fork 已推到 origin 且提交多时，把上面的 `git rebase main` 换成 `git merge main -m "Merge branch 'main' into fork"`，免去逐提交冲突重放；merge commit 的父即 origin/fork，后续推送见文末（普通 push，无需 force）。

执行前先检查工作区并保留用户改动；rebase 前保留可识别的 rollback 分支。`main` 无法 fast-forward 时停止并报告，不要强制覆盖。冲突按双方语义合并，不能机械选择 ours/theirs；完成后确认：

```bash
git merge-base --is-ancestor upstream/main fork
git rev-list --left-right --count fork...upstream/main
```

预期第二项右侧为 `0`。验证只跑**定向**测试和 typecheck，不要跑全量套件（`pnpm test src/...` 这类全目录扫描会跑很久且多数与本次同步无关）：

```bash
pnpm tc
ORCA_BACKGROUND_LAUNCH=1 pnpm test <冲突文件的 .test.ts> <fork overlay 新增/改动的 .test.ts>
```

- 范围 = 冲突路径 + fork overlay 各 commit 改动的文件，逐个列出 `pnpm test` 参数。
- 全量套件（`pnpm test src/renderer src/shared src/cli src/main`）默认不跑，除非用户明确要求。
- 提交前仍走 changed-code quality 检查（staged hook 会跑 oxlint / oxfmt）。

### 大规模合并（数千提交 / 上万文件）的验证与提交

一次跑完定向验证，别逐个发现再补跑：

```bash
pnpm tc
pnpm verify:localization-catalog
ORCA_BACKGROUND_LAUNCH=1 pnpm test <冲突.test.ts> <overlay 改动.test.ts> ...   # 一次列全参数
npx oxlint <改动文件> && pnpm exec oxfmt --check <改动文件>
pnpm check:max-lines-ratchet
```

- **pre-commit hook 会 OOM**：34170 文件 merge，lint-staged 默认并发 oxlint 爆内存，收尾 `git add` 还会误碰 gitignore 路径（`docs/reference`、`docs/schemas`）而失败。`--concurrent 1` 重跑确认全绿后 `git commit --no-verify`（门禁已手动验证），别反复试 hook。
- **`max-lines` 只能靠抽取，不能折叠**：fork 特性把 `.tsx` 顶到 401/402 行时，把 `if (x) { y() }` / JSX 压成一行会被 `oxfmt --write` 重新展开，oxlint 再次报 `too many lines`。唯一持久解是把自包含代码块（type 定义 / 小组件 / helper）抽到新兄弟模块并 re-export；**禁止** inline `oxlint-disable max-lines`（ratchet 门禁拒绝新增）。抽取交子代理并行，父进程统一 `git add -A`（新文件是 untracked）后 `git commit --amend --no-verify --no-edit` 并回 merge commit，保持双父。
- oxfmt/lint-staged 会在 stage 后改写文件，commit 前 `git add -A` 收拢残留的未暂存改动。

### 上游大规模重构 + 用户授权「覆盖即丢弃」的快路径

当上游把 fork 特性所依赖的模块整体重组/改名（如 `shared/tab-title-resolution` 换成 `resolveTabNameSource`、`terminal-pane/` 拆成 `controller/`/`chat/`/`context-menu/`、`ai-vault-tab-title-sync` 原生重写），且用户明确说「上游覆盖或类似可丢弃本地改动」时，别派子代理逐符号比对（容易陷在 recon 里拖十几分钟）：

1. UU 冲突批量 `git checkout --theirs -- <冲突文件>`（取上游新路径/新 API 内容），UD（上游删/挪、fork 改）直接 `git rm` 跟随上游；用户已授权这等价于丢弃本地实现。
2. `pnpm tc` 一次暴露所有断链——fork overlay 独有源文件会变成孤儿（引用旧路径），fork 改过的上游文件会残留旧符号/旧 props。
3. 列出孤儿：`git diff --name-status <merge-base>..fork | awk '$1=="A"'` 里 `git cat-file -e main:<f>` 为假的文件；保留 fork 私有定制（`.agents/rules/`、构建脚本/测试、`.gitignore`、electron-builder 的 AgentIDE overlay、version），其余 `git rm`。
4. 对仍报错的文件：`git cat-file -e main:<f>` 为真且 `git diff main -- <f>` 非空 = fork 改过的上游文件，`git checkout main -- <files>` 还原到上游完整版（一次可批量给多个）；报错里的 import 找不到 = 上游已删/改名的 fork 孤儿，回到第 3 步删。循环 2-4 直到 `pnpm tc` = 0（实测 30+ → 11 → 3 → 0，两三轮收敛），tc 是这类合并最可靠的收敛信号，比人工推演快。
5. 全局扫残留 `<<<<<<<`/`>>>>>>>` 与旧符号名，oxlint/oxfmt 过一遍，`git add -A` 前先把用户的 `.DS_Store` 等未跟踪文件 `git restore --staged` 掉，再 `git commit --no-verify --no-edit`。

结论：这种"上游已等价覆盖"的合并，最终 fork 只保留打包定制 + 版本对齐 + 规范文件，功能代码全采用上游，是合法且省时的结果。

若用户明确要求同步远端，再执行普通 `git push origin main`。`fork` 推送前先 `git merge-base --is-ancestor origin/fork fork`：为真（merge 集成）用普通 `git push origin fork`；为假（rebase 改了历史）才需 `git push --force-with-lease origin fork`，且要再次确认影响。本地构建不依赖这两次 push。

## 阶段三：构建

构建必须在 `fork` 上，并转入 `local-mac-build`：

- **默认免签名** `pnpm build:mac:unsigned`：阶段一判定要打包、用户没特别指定签名方式时一律用它，不再二选一。
- 用户明确要求签名才用 `pnpm build:mac`。

成功后核对 `AgentIDE.app`、DMG、包内版本、CLI 版本、架构和构建时间；对 DMG 运行 `hdiutil verify` 并计算 SHA-256。可以打开新产物供用户使用，但不要自动覆盖 `/Applications` 中的应用。

### 构建前置与省时校验（实战）

上游把 `build:mobile-web` 串进了 `build:desktop:assets`，而 `mobile/` 是独立 workspace（有自己的 pnpm-lock，root `pnpm install` 不碰它）。漏装会以 `Could not resolve "./katex-page-style.generated"` / `"expo-localization"` 失败，白跑一次。构建前先：

```bash
cd mobile && pnpm install --frozen-lockfile && cd ..   # postinstall 生成 katex + 装 expo-localization
```

`mobile/web-entry`、`mobile/app`、`mobile/src` 里若有 macOS Finder 生成的 `.DS_Store`，上游的 `verify-mobile-web-app-bundle.mjs` 会因 CRLF 字节改变 buildId 而拒绝（`CRLF in mobile web source ... .DS_Store`）。构建前清掉这三个目录里的 `.DS_Store`（纯系统元数据、未跟踪、可再生），别动 `node_modules/` 里的：

```bash
find mobile/web-entry mobile/app mobile/src -name '.DS_Store' -delete
```

root 的 `pnpm install --frozen-lockfile` 也建议跑一次（上游改 lock 时确认 node_modules 一致）。

**SSH 主机必需 orcad 模板（本地构建默认不产）**：`pnpm build:mac:unsigned` 不会生成 `out/orcad-template`——那是 CI 里独立 `orcad-template` 流水线的产物。缺模板时 electron-builder **只警告不报错**（日志 `file source doesn't exist ... out/orcad-template` + `[packaged-orcad-template] skipped: this build ships no orcad template`），包能装能开，但连任何 SSH 主机一律走 `hasTemplate() === false` → `artifacts_unavailable` →「此版本的 Orca 不支持此主机（此 Orca 构建不包含该服务器）」。要让本地包能连远程，构建前先产模板、构建时强制校验：

```bash
pnpm build:orcad-template   # 生成 out/orcad-template（按目标主机平台选 --targets，Linux x64 常见 linux-x64-glibc）
ORCA_LOCAL_ELECTRON_DIST=1 ORCA_REQUIRE_ORCAD_TEMPLATE=1 ORCA_BACKGROUND_LAUNCH=1 pnpm build:mac:unsigned
```

`ORCA_REQUIRE_ORCAD_TEMPLATE=1` 让 `beforePack` 在模板缺失时**直接失败**，而不是产出「能装但连不了远程」的残包。产物核对加一条 `ls dist/mac-arm64/AgentIDE.app/Contents/Resources/orcad-template`（应存在且含 manifest）。若确实只做本地、不需要 SSH 托管能力，可跳过模板，但要明确知道代价；需要连远程就别跳。

**TLS 网关拒 SHASUMS256.txt（稳定失败，非 transient）**：electron-builder 走 `@electron/get` 下载 electron 后，会**强制不缓存**（`cacheMode: Bypass`）去 `github.com/electron/electron/releases/.../SHASUMS256.txt` 校验。若本机网络对该域名 `SSL alert number 49 access denied`，日志表现为 `downloaded label=electron progress=100%` 紧接 `write EPROTO ... RequestError`（`got`），重试必然再失败。解法是给 config 加**环境变量门控**的 `electronDist` 指向本地已解压的 `node_modules/electron/dist`（`pnpm install` 产物、版本/架构与 package.json 的 electron 一致），彻底跳过联网与校验：

```js
// config/electron-builder.config.cjs, module.exports 顶层
...(process.env.ORCA_LOCAL_ELECTRON_DIST
  ? { electronDist: resolve(__dirname, '..', 'node_modules', 'electron', 'dist') }
  : {}),
```

构建时带 `ORCA_LOCAL_ELECTRON_DIST=1`（完整命令见上面 orcad 模板段），日志出现 `using custom unpacked Electron distribution` 即生效。默认关闭、对他人零影响，且本地构建离线更快。别用 `ELECTRON_MIRROR` 绕——SHASUMS 的 Bypass 仍会联网。

构建耗时 1-3 分钟，放后台 job（`timeout` 给足），让结果以 follow-up 唤醒，**不要 `sleep`/`pgrep`/日志 tail 轮询**；前台跑会被命令超时中断。成功后一次性核对，别分多次往返：

```bash
hdiutil verify dist/orca-macos-arm64.dmg && shasum -a 256 dist/orca-macos-arm64.dmg
/usr/bin/codesign -dv dist/mac-arm64/AgentIDE.app 2>&1 | grep -E 'Signature|TeamIdentifier'   # 免签应 adhoc / not set
/usr/libexec/PlistBuddy -c "Print :CFBundleName" -c "Print :CFBundleShortVersionString" dist/mac-arm64/AgentIDE.app/Contents/Info.plist
file dist/mac-arm64/AgentIDE.app/Contents/MacOS/AgentIDE   # arm64
ls dist/mac-arm64/AgentIDE.app/Contents/Resources/orcad-template   # SSH 主机必需；缺了就是残包
npx asar extract dist/mac-arm64/AgentIDE.app/Contents/Resources/app.asar /tmp/asar-chk && grep -rlEi 'dictation|resolveTabNameSource|AgentIDE' /tmp/asar-chk/out   # 确认进包（按当轮上游新功能挑字面量，别写死已丢弃的 fork 特性）
```

无害噪声只有免签日志 `skipped macOS application code signing ... CSC_IDENTITY_AUTO_DISCOVERY=false`。`[packaged-orcad-template] skipped` / `file source doesn't exist ... out/orcad-template` **不是**无害噪声：它表示包里没有 SSH 托管服务器、连远程必报 `artifacts_unavailable`（见上面模板段），别再当成可忽略的既有现象。

## 收尾：大白话功能总结

流程跑完（同步 + 打包 + 产物校验）后，除结构化结论外，再用**大白话**给用户讲清楚「这次更新了啥」，别堆 sha / 文件路径 / 内部术语：

- 按「新加了什么 / 修好了什么毛病 / 哪些地方变快变顺了」分组，每组 2-5 条，每条一句人话（例：「关标签再也不会悄悄没反应」「远程卡的时候终端打字不飘了」）。
- 只讲会进这个 Mac 包、用户能感知的；纯测试/CI/mobile/云端改动一句带过「其余是内部清理，不影响这个包」。
- 结尾附产物一行：DMG 路径、大小、SHA-256、版本号、是否免签。
- 别复述评估阶段的提交清单，那是给排查用的，不是给用户的总结。
