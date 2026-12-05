# 个人 fork 维护手册（hkysj/hongguo-tv）

本仓库是 [aston314/hongguo-tv](https://github.com/aston314/hongguo-tv) 的个人 fork。
目标只有两个：**自己编译自己用**，以及**在自己的分支上改进遥控器体验**。
不分发、不提供下载、不向上游提交个人定制。

上游仓库没有声明开源协议（License = None）。本 fork 仅作个人使用；不要把这里
构建出的 APK 再分发出去。

## 一句话理解这个 fork

设置仓库变量 **`HONGGUO_FORK_BUILD_ONLY=true`** 之后，这里构建出来的是**另一个应用**：

| | 官方包 | 本 fork 构建出来的包 |
| --- | --- | --- |
| 应用 ID（MPV 版） | `rocks.aston.hongguotv.mpv` | `rocks.aston.hongguotv.mpv.fork` |
| 应用 ID（标准版） | `rocks.aston.hongguotv` | `rocks.aston.hongguotv.fork` |
| 桌面上的名字 | 红果短剧 | 红果短剧 · 定制版 |
| 签名 | 作者的密钥 | 本 fork 自己的密钥 |
| APK 自更新 | 每天检查作者仓库 | **关闭**（设置页显示说明，按钮禁用） |
| 协议脚本热更新 | 开 | 开（原样继承，不受影响） |

所以两者**并排安装、互不覆盖、各存各的数据**：官方包原封不动地留着当退路，
fork 包可以随时卸载。fork 包自己升级（v1 → v2）是同一 ID、同一签名，**原地覆盖、
数据保留**。

不设这个变量时，工作流和应用都按设计回到上游行为（这一点是按代码推断的，
**没有实跑验证过**；真要恢复上游行为时，先跑一次再下结论）。

## 开关：`HONGGUO_FORK_BUILD_ONLY`

```sh
gh variable set HONGGUO_FORK_BUILD_ONLY --repo hkysj/hongguo-tv --body true
```

它同时控制三件事：

1. **流水线**（`release.yml`）：手动构建可以从任意分支触发；签名校验后把 APK 打包成
   artifact `fork-apk-v<版本>-<短 SHA>`（保留 14 天）；跳过只为发布而存在的部分——
   Android 5 兼容线、release bundle 的准备与校验、以及全部发布步骤。
2. **应用身份**（`android/app/build.gradle`，读环境变量 `HONGGUO_FORK_BUILD`）：
   应用 ID 加 `.fork` 后缀、应用名改为「红果短剧 · 定制版」、生成 `BuildConfig.FORK_BUILD`。
3. **关闭 APK 自更新**（`AppUpdater.java`）：复用上游给调试版准备的「不更新」路径。
4. **打开 WebView 调试通道**（`MainActivity.java`）：用来在真机上读页面焦点、测按键响应
   耗时。该通道只能经 ADB 访问（电视上要自己开 ADB 调试才连得上），不新增暴露面；
   只在 `FORK_BUILD` 下生效。

注意：这是仓库级设置，**不在 git 里**。重建 fork 或换仓库后要重新设置；
漏设的症状是构建成功但拿不到 artifact，或者在 Android 5 一步失败。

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

## 另外两个来自「换了签名密钥」的问题

4. **签名不同的包装不进已装了官方包的电视。** Android 直接拒绝安装（不是覆盖）。
   → fork 包改用独立的应用 ID，与官方包并存。
5. **APK 自更新会一直失败。** 更新器写死指向作者的发布仓库，并且要求下载包的签名
   与已安装应用一致（`AppUpdater.verifyArchive()`）。fork 包去拉官方包，每次都会在
   校验签名时被拦下，而上游几乎天天发版。→ fork 包关闭 APK 自更新，新版本通过电脑
   用 ADB 安装。

协议脚本的热更新（`core/internal/jsupdate`，从作者仓库拉取并用内置公钥验签）**不动**：
红果改接口时作者的修复照常生效，不需要新 APK。

## 分支模型

| 分支 | 用途 | 规则 |
| --- | --- | --- |
| `main` | 上游镜像 + 少量 fork 基建 | 只允许「追加在 upstream/main 之上」的提交；对上游文件的改动仅限下文列出的位置 |
| `tv-ergonomics` | 个人遥控器/交互定制 | 所有改动以**独立提交**存在，一个主题一个提交，方便 rebase |

`main` 上允许存在的 fork 专属内容（全部默认关闭，不设变量即上游行为）：

- `.github/workflows/signing-bootstrap.yml` —— 新增文件，一次性生成签名密钥
- `.github/workflows/release.yml` —— 顶部注释 + `HONGGUO_FORK_BUILD_ONLY` 相关的小改动
- `android/app/build.gradle` —— `forkBuild` 开关：应用 ID 后缀、应用名、`FORK_BUILD` 字段
- `android/.../AppUpdater.java` —— `SELF_UPDATE_DISABLED` 常量（= DEBUG 或 FORK_BUILD）
- `android/.../MainActivity.java` —— 一行 `if (BuildConfig.FORK_BUILD) WebView.setWebContentsDebuggingEnabled(true)`
- `scripts/verify_apks.py` —— fork 构建按 fork 的 ID 和名字校验（校验本身不放松）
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

原则都一样：**采用上游的新内容，再把 fork 的开关相关几行原样加回去。**

- `build.gradle`：上游每次发版会改顶部的版本号行，fork 的改动在别处，通常不冲突。
- `AppUpdater.java`、`verify_apks.py`：把 `SELF_UPDATE_DISABLED` / `FORK_BUILD` 相关行贴回。
- `MainActivity.java`：把 `setWebContentsDebuggingEnabled` 那四行贴回（紧跟
  `settings.setAllowContentAccess(false)`）。
- `release.yml`：顶部注释、「Verify release source line」的 `--branch`、job 级
  `HONGGUO_FORK_BUILD` 环境变量、两个上传步骤、其余 6 处 `if:` 守卫。
- `tv-ergonomics` 的交互改动放在**独立文件** `core/cmd/hongguotv/ui/fork-tv.js`，在
  `index.html` 末尾 `app.js` 之后加一行 `<script src="/fork-tv.js">` 引入（`//go:embed ui`
  会自动带上新文件）。这样上游天天改的 `app.js` 基本不用动，rebase 时只有
  `index.html` 末尾那一行需要贴回。挂接点有两个：按键拦截用 `window` 上的**捕获阶段**
  `keydown` 监听（上游的 `handleKey` 挂在 `document` 的捕获阶段，晚于它执行）；安卓上的
  上/下键不产生 DOM 按键事件，而是经 `window.HongguoTV.remoteKey()` 桥进入页面，所以要
  同时包装这个函数。确实需要 `app.js` 的内部函数时，才在 `window.HongguoTV = {...}`
  那一行导出——那是唯一需要改 `app.js` 的地方。
- 另外注意：安卓上内核每次重启都换端口，网页的 `localStorage` 不保证保留，定制版里
  新增的设置要经 `window.HongguoTVPreferences`（原生）保存，参照 `startup-page.js`。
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

artifact 里有 `hongguo-tv-fork-mpv-<版本>.apk`、`hongguo-tv-fork-standard-<版本>.apk`、
`apk-verification.json`、`BUILD-INFO.txt`（含提交号和应用 ID）、`SHA256SUMS.txt`。

安装到电视（Android 9，32 位 ARM，只认 `armeabi-v7a`；使用 MPV 版）：

```sh
adb connect 192.168.31.123:5555
adb install -r -t out/hongguo-tv-fork-mpv-<version>.apk     # 与官方包并存
adb uninstall rocks.aston.hongguotv.mpv.fork                # 不想要了就卸掉，官方包不受影响
```

从 GitHub 下载 artifact 在这个网络上很慢（直连实测单连接 20–35 KB/s，整个 artifact 约
79 MB）。产物服务器支持 HTTP Range，所以可以只取需要的成员并用多连接分段下载，实测
能快到 4 倍左右（约 150 KB/s）：用 `docs/fork/tools/fetch_artifact.py`
（`python -I docs/fork/tools/fetch_artifact.py hkysj/hongguo-tv <run-id> <artifact名> <输出目录> "hongguo-tv-fork-mpv-*.apk,SHA256SUMS.txt,apk-verification.json,BUILD-INFO.txt"`，
每个成员下载后都会对照 zip 自带的 CRC）。
拿回后务必对照 `SHA256SUMS.txt` 校验。

真机上按键、截图走 `docs/fork/tools/tv_drive.py`（`key:DOWN@3 shot:名字 focus`
这样的步骤串；`keys:<秒>` 会录下遥控器的原始按键码，只在愿意配合按键时使用）。
读页面状态、测按键耗时走 `docs/fork/tools/tv_probe.py`（`state` / `eval` / `shot` /
`keytime`；经调试通道，需要应用在前台运行）。

校验下载回来的包（不依赖 apksigner / aapt / keytool）：

```sh
python -I docs/fork/tools/verify_fork_apk.py <apk> SHA256SUMS.txt apk-verification.json
```

它按**精确值**比对包名、authority、应用名、ABI、SHA-256，并从 v1（JAR）和 v2
（APK Signing Block）两处签名里取出证书指纹，要求都等于本 fork 的密钥、且不含上游
作者的证书。任何一项不符都会以非零退出。解析器已用电视上拉下来的官方包对照验证
（两处签名都读出上游脚本里写死的作者指纹）。

## 签名密钥

- 权威副本：`D:\hkysj-forks\secrets\hongguo-signing-key\`（在仓库之外，附带 README）
- 云端副本：仓库 Secrets `ANDROID_KEYSTORE_BASE64 / ANDROID_KEYSTORE_PASSWORD /
  ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD`
- fork 包之间互相覆盖升级靠的就是这把密钥不变。丢失 = 以后的新包装不到已装了
  旧 fork 包的电视上（需要先卸载）。请把权威副本另外备份到密码管理器或加密盘。

## Actions 额度

上游的 `CI` 与 `Android 5 compatibility` 是 `on: push`，每次推代码都会跑全平台
矩阵。本 fork 已在 GitHub 设置里把这两个 workflow **手动禁用**（仓库文件未改，
所以与上游无 diff），需要时可在 Actions 页面手动触发。

## 实测记录

- 2026-12-05，提交 `8049ce3`：分别从 `main` 和 `tv-ergonomics` 手动触发，两次都是
  构建、签名校验、上传 artifact 全部通过，Android 5 及之后的步骤均被跳过，每次约 5 分钟。
- 独立应用 ID + 关闭自更新（`38aea90`，从 `main` 触发，构建通过）：云端
  `apk-verification.json` 记录两个包的 ID 为 `rocks.aston.hongguotv.fork` /
  `rocks.aston.hongguotv.mpv.fork`，签名均为本 fork 密钥。
- 2026-12-05，提交 `e16d5ec`（上一条 + WebView 调试通道，从 `tv-ergonomics` 触发）：构建通过
  （run 47531871839，约 4.5 分钟）。`hongguo-tv-fork-mpv-0.2.188.apk` 用 `fetch_artifact.py`
  10 连接 2.5 分钟取回（单连接要 25 分钟以上）。`verify_fork_apk.py` 本机校验**全部通过**：
  清单字符串池里包名精确为 `rocks.aston.hongguotv.mpv.fork`、不含官方包名；authority 为
  `…mpv.fork.updates` / `…mpv.fork.recommendedapps`；应用名「红果短剧 · 定制版」；ABI 含
  `armeabi-v7a`；SHA-256 `9ed16565…` 与 `SHA256SUMS.txt` 一致；v1（`META-INF/CERT.RSA`）
  和 v2（APK Signing Block）两处签名的证书指纹都是 `790fe187…`（本 fork 密钥），不含上游
  作者的证书；包大小、版本号与云端记录一致。
- 2026-12-05 22:58（电视时间），`e16d5ec` 的 MPV 包已用 `adb install -r -t` 装到电视（11 秒，
  `Success`）：`pm list packages` 同时列出 `rocks.aston.hongguotv.mpv`（官方，仍在前台播放，
  进程号未变）和 `rocks.aston.hongguotv.mpv.fork`（versionName 0.2.188，versionCode 138，
  `primaryCpuAbi=armeabi-v7a`）。**与官方包并存安装成立**，安装不改变前台、不启动应用。
- **尚未实测**：定制包还没有在电视上启动过（当晚电视一直在使用）。所以「应用内不再提示
  更新」「登录后云端数据回来」「调试通道可用」「两个包同时运行」目前只在代码和校验层面
  成立；遥控器走查也还没做。做完后把结果补记在这里。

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
- **不要在多层引号里写带 `\1` 这类反斜杠转义的正则。** 这次 `\1` 被当成八进制转义，
  变成了 `\x01` 控制字符写进了文件。改用 `grep | cut -d"'" -f2` 这种无需转义的写法，
  并在落盘后扫一遍控制字符。
- **`GITHUB_TOKEN` 无法写 Secrets**（`permissions` 没有 `secrets` 这一项）。
  要写 Secrets 只能用 PAT 或本地 `gh secret set`。
- **自定义环境变量和 workflow 输入会原样打印进步骤日志**（只有 Secrets 自动掩码
  为 `***`）。公开仓库里绝不要把密码通过 `inputs` 或普通 `env` 传入；万一泄露了，
  作废并更换该值，然后删除对应的 run。
