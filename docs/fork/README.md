# 个人 fork 维护手册（hkysj/hongguo-tv）

本仓库是 [aston314/hongguo-tv](https://github.com/aston314/hongguo-tv) 的个人 fork。
目标只有两个：**自己编译自己用**，以及**在自己的分支上改进遥控器体验**。
不分发、不提供下载、不向上游提交个人定制。

上游仓库没有声明开源协议（License = None）。本 fork 仅作个人使用；不要把这里
构建出的 APK 再分发出去。

## 上游流程里三个只有「自己 build」才会撞上的限制

上游的 `release.yml` 是为「打 tag → 直接发 Release」设计的，不是为「只构建」设计的：

1. **没有任何上传 artifact 的步骤。** 手动触发的构建会把 APK 编出来、验完签，
   然后随 runner 一起销毁——什么都不留下。
2. **Android 5 兼容线绑死在作者那里。** `scripts/verify_android5_apk.py` 写死了作者
   的证书指纹；composite action 要从「本仓库」下载一个 release 资产（fork 不复制
   release）；模拟器冒烟测试要用作者签名的旧包做覆盖安装。换了签名密钥后这条线
   必然失败，而它一失败，后面的步骤就都不跑了。
3. **手动构建只允许从 `main` 分支跑**（`scripts/verify_release_source.py`），
   个人定制分支因此无法构建。

三者都由仓库变量 **`HONGGUO_FORK_BUILD_ONLY`** 这一个开关处理，改动全部在
`release.yml` 内。没有这个变量时，按设计工作流应与上游行为一致（这一点是按代码
推断的，**没有实跑验证过**；真要恢复上游行为时，先跑一次再下结论）。

## 开关：`HONGGUO_FORK_BUILD_ONLY`

```sh
gh variable set HONGGUO_FORK_BUILD_ONLY --repo hkysj/hongguo-tv --body true
```

设为 `true` 时（本 fork 的常态）：

- 手动构建可以从**任意分支**触发；
- 签名校验通过后，把标准版和 MPV 版 APK、签名校验结果、`BUILD-INFO.txt`、
  `SHA256SUMS.txt` 打包成 artifact `fork-apk-v<版本>-<短 SHA>`，保留 14 天；
- 跳过只为发布而存在的部分：Android 5 兼容线、release bundle 的准备与校验、
  以及**全部**发布步骤（发布步骤的条件里显式排除了 build-only 模式，所以即使误推
  tag 或误勾发布重试，按设计也不会发布——这一条同样未实测）。

已实测（2026-12-05，提交 `8049ce3`，从 `main` 手动触发）：构建、签名校验、上传
artifact 全部通过，Android 5 及之后的步骤均被跳过。从其他分支触发目前只验证到
「Verify release source line」接受非 main 分支这一步。

注意：这是仓库级设置，**不在 git 里**。重建 fork 或换仓库后要重新设置；
漏设的症状是构建成功但拿不到 artifact，或者在 Android 5 一步失败。

## 分支模型

| 分支 | 用途 | 规则 |
| --- | --- | --- |
| `main` | 上游镜像 + 极少量 fork 基建 | 只允许「追加在 upstream/main 之上」的提交；对上游文件的改动仅限下文列出的位置 |
| `tv-ergonomics` | 个人遥控器/交互定制 | 所有改动以**独立提交**存在，一个主题一个提交，方便 rebase |

`main` 上允许存在的 fork 专属内容：

- `.github/workflows/signing-bootstrap.yml` —— 新增文件，一次性生成签名密钥
  （GitHub 要求 `workflow_dispatch` 的 workflow 必须存在于默认分支）
- `.github/workflows/release.yml` —— 顶部注释，加上 `HONGGUO_FORK_BUILD_ONLY`
  相关的几处小改动（共约 50 行）。**不要在这个文件里放别的定制。**
- `docs/fork/` —— 新增目录，本手册等

除此之外 `main` 与 `upstream/main` 的差异应当为空。检查：

```sh
git fetch upstream
git diff --stat upstream/main main
```

## 同步上游

上游非常活跃（几乎每天发版）。**作者发新版后只需要让 `main` 跟上**，个人定制
放在 `tv-ergonomics` 上 rebase。

```sh
# 1. 更新 main：把 fork 基建的提交重放到最新上游之上
git fetch upstream
git checkout main
git rebase upstream/main
git push --force-with-lease origin main

# 2. 把个人定制重放到新 main 上
git checkout tv-ergonomics
git rebase main
git push --force-with-lease origin tv-ergonomics
```

`main` 被 force-push 是**预期行为**（fork 不接受 PR，没有协作者）。
`git fetch upstream` 会把上游的 tag 拉到本地，**不要 `git push --tags`**——fork 不需要 tag。

### rebase 冲突怎么处理

- `main` 上的冲突只可能在 `release.yml`。处理原则：**采用上游的新内容，然后把
  `HONGGUO_FORK_BUILD_ONLY` 相关的几行原样加回去**（顶部注释、「Verify release
  source line」的 `--branch`、两个上传步骤、其余 6 处 `if:` 守卫）。
  上游若重排或重命名了步骤，守卫要跟着贴到对应的新位置上。
- `tv-ergonomics` 的改动集中在 `core/cmd/hongguotv/ui/app.js` 的 `handleKey()`，
  上游也常改这个函数。优先采用上游的新逻辑，再把本 fork 的改动以补丁形式加回去。
- rebase 完必须跑一次云端构建（它会执行 Go 测试、JS 测试、Android 单元测试和 lint），
  再装到电视。

## 构建与安装

```sh
# 构建（默认 main；定制分支换成 --ref tv-ergonomics）
gh workflow run release.yml --repo hkysj/hongguo-tv --ref tv-ergonomics
gh run list --repo hkysj/hongguo-tv --workflow release.yml --limit 1
gh run watch <run-id> --repo hkysj/hongguo-tv
gh run download <run-id> --repo hkysj/hongguo-tv -n fork-apk-v<版本>-<短SHA> -D out/
```

安装到电视（Android 9，32 位 ARM，只认 `armeabi-v7a`；使用 MPV 版）：

```sh
adb connect 192.168.31.123:5555
adb install -r -t out/hongguo-tv-mpv-<version>.apk
```

## 签名密钥

- 权威副本：`D:\hkysj-forks\secrets\hongguo-signing-key\`（在仓库之外，附带 README）
- 云端副本：仓库 Secrets `ANDROID_KEYSTORE_BASE64 / ANDROID_KEYSTORE_PASSWORD /
  ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD`
- 与上游官方包**签名不同**，所以本 fork 的包无法覆盖安装官方包，反之亦然。
  切换方向需要卸载重装；登录过账号的话收藏/历史会从云端同步回来。
- 丢失密钥 = 以后编译的新版无法覆盖安装到电视。请把权威副本另外备份到密码管理器或加密盘。

## Actions 额度

上游的 `CI` 与 `Android 5 compatibility` 是 `on: push`，每次推代码都会跑全平台
矩阵。本 fork 已在 GitHub 设置里把这两个 workflow **手动禁用**（仓库文件未改，
所以与上游无 diff），需要时可在 Actions 页面手动触发。

## GitHub Actions 的已知坑（都踩过）

- **fork 出来的仓库，GitHub 不会注册全部 workflow。** 只有随 push 出现/变更的
  文件才会被索引；`gh workflow run <file>` 报 `not found on the default branch`
  就是这个原因。办法：对该文件做一次真实改动并推到默认分支（内容完全相同的
  提交不算）。
- **`workflow_dispatch` 的文件必须在默认分支上**，否则 dispatch 返回 422。
- **YAML 的 `run: |` 块内不能出现比块基础缩进更浅的行**（例如 heredoc 正文顶格）。
  否则块被提前截断，workflow 解析失败——GitHub 的表现是把 workflow 名显示成
  文件路径、每次 push 都产生一个没有 job 的失败 run、dispatch 报
  `Workflow does not have 'workflow_dispatch' trigger`。排查办法：用对照实验
  （一个已知能解析的最小 workflow，逐步装入可疑内容）而不是靠猜。
- **`GITHUB_TOKEN` 无法写 Secrets**（`permissions` 没有 `secrets` 这一项）。
  要写 Secrets 只能用 PAT 或本地 `gh secret set`。
- **自定义环境变量和 workflow 输入会原样打印进步骤日志**（只有 Secrets 自动掩码
  为 `***`）。公开仓库里绝不要把密码通过 `inputs` 或普通 `env` 传入；万一泄露了，
  作废并更换该值，然后删除对应的 run。
