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
   应用 ID 加 `.fork` 后缀、应用名改为「红果短剧 · 定制版」、生成 `BuildConfig.FORK_BUILD`；
   并把 `android/app/src/fork/res/` 加进两个 flavor 的资源目录。那里的启动图标（2 个矢量图）、
   启动图、电视横幅与上游同名，于是盖掉上游的红色版本——电视应用列表里一眼能和官方包分开。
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
- `android/app/build.gradle` —— `forkBuild` 开关：应用 ID 后缀、应用名、`FORK_BUILD` 字段；
  `if (forkBuild)` 里把 `src/fork/res` 加进两个 flavor 的资源目录
- `android/app/src/fork/res/` —— 新增目录：蓝色的启动图标、启动图、电视横幅（见下文「换色」）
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
- `app.js` 只有三处小改（都在 `tv-ergonomics` 上，见下文）：`scheduleControlsHide()` 里的
  延迟改成 `(typeof window !== 'undefined' && window.HongguoForkControlsIdleMs) || 4000`；
  `window.HongguoTV = {...}` 的末尾多导出一个 `fork: { goFocus, revealControls, hideControls,
  state }`（`state()` 报告当前页面、是否播放页、是否全屏、控制栏是否收起、有没有面板开着）；
  以及 `switchPlayerEpisode()` 里 `playFeedItem(...)` 之前的一行：页面上定义了
  `window.HongguoForkEpisodeSwitch` 就把目标集数通报给它。上游测试会断言默认延迟仍是 4000
  （`tests/recommendation-focus.test.cjs`，沙箱里没有 `window`），所以那个 `typeof` 保护不能省。
- `AppUpdater.java`、`verify_apks.py`：把 `SELF_UPDATE_DISABLED` / `FORK_BUILD` 相关行贴回。
- `MainActivity.java`：把 `setWebContentsDebuggingEnabled` 那四行贴回（紧跟
  `settings.setAllowContentAccess(false)`）。
- `release.yml`：顶部注释、「Verify release source line」的 `--branch`、job 级
  `HONGGUO_FORK_BUILD` 环境变量、两个上传步骤、其余 6 处 `if:` 守卫。
- `tv-ergonomics` 的交互改动放在**独立文件** `core/cmd/hongguotv/ui/fork-tv.js`，在
  `index.html` 末尾 `app.js` 之后加一行 `<script src="/fork-tv.js"></script>` 引入
  （`//go:embed ui` 会自动带上新文件）。这样上游天天改的 `app.js` 只有上面三处要贴回。
  挂接点都在 `fork-tv.js` 里：按键拦截用 `window` 上的**捕获阶段** `keydown` 监听（上游的
  `handleKey` 挂在 `document` 的捕获阶段，晚于它执行）；安卓上的上/下键不产生 DOM 按键事件，
  而是经 `window.HongguoTV.remoteKey()` 桥进入页面，所以同时包装了这个函数；返回键是安卓壳
  直接调用 `window.HongguoTV.requestBack()`，所以也包装了它。榜单雷达行的「落到表头下面」
  挂在同一个 `focusin` 监听里，延后一拍执行（等上游自己的滚动做完）。
- `tests/fork-tv.test.cjs` 是 `fork-tv.js` 的测试，随上游的 `node --test tests/*.test.cjs`
  一起跑：既测按键规则，也核对它用到的选择器还在 `index.html` / `app.js` 里。rebase 后
  这份测试变红，多半是上游改了按钮名字或结构——先弄清上游的新结构再改 `fork-tv.js`，
  不要只改测试里的选择器让它变绿。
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
每个成员下载后都会对照 zip 自带的 CRC。连接数用 `--jobs=10` 这种写法，**要带等号**：写成
`--jobs 10` 时那个数字被当成多余的参数，脚本只打印用法就退出）。
拿回后务必对照 `SHA256SUMS.txt` 校验。

真机上按键、截图走 `docs/fork/tools/tv_drive.py`（`key:DOWN@3 shot:名字 focus`
这样的步骤串；`keys:<秒>` 会录下遥控器的原始按键码，只在愿意配合按键时使用）。
读页面状态、测按键耗时走 `docs/fork/tools/tv_probe.py`（`state` / `eval` / `shot` /
`keytime`；经调试通道，需要应用在前台运行）。
走查用 `docs/fork/tools/tv_walk.py`：一条命令发一串按键，每步留一张 960×540 的整屏截图
并打印那一刻的页面状态（`python -I tv_walk.py --out <目录> "名字:OK,DOWN@2,+1" ...`）。
它按这台电视的两个事实安排时序：控制栏会在最后一次按键后自动收起，所以相邻两步要控制在
3.5 秒内，否则量到的是自动收起而不是想测的那个键；`screencap` 要阻塞约 3.5 秒但画面在
调用一开始就取好了（这个 WebView 上页面自己的截图命令永远不回包），所以先发按键、再开
截图线程、随后立刻读状态。

**遥控器有人在用时不要注入按键。** 12-05 晚走查播放页时对方正拿着遥控器，系统日志里
两分钟内有 57 次真实按键，注入的键和真实的键混在一起，那一段的结论全部作废。
12-06 又犯了一次：装完新包顺手启动 app 并开始自动按键，对方正要自己试新版。规矩补上两条：
**「可以安装了」只是同意安装，不是同意自动按键**——只有对方明确说「电视给你两分钟」才跑；
`adb shell getevent` 不带伪终端时输出是整块缓冲的，拿它做「检测到真实按键就停」会晚几十秒，
要用 `adb shell -t -t`。只读的测量（`docs/fork/tools/tv_radar_fit.py` 这样只读页面、不发按键的）
不受这条限制。

**推送之前，本机先跑一遍 JS 测试**（这台电脑没有 Node）：云端在构建前会用 Node 跑
`tests/*.test.cjs`，任何一条不过整个构建就停了，一次来回约 5 分钟。

```sh
python -I docs/fork/tools/run_js_tests.py . fork-tv.test.cjs
```

它用无头 Edge 加四个模块的替身跑单个测试文件，打印和 Node 一样的一行一个结果；只覆盖
用到 `node:test` / `node:assert/strict` / `node:fs` / `node:vm` 的测试（fork 自己的那个）。
本机预览界面同样走无头 Edge，工具在 `docs/fork/tools/preview/`：

```sh
python -I docs/fork/tools/preview/preview_server.py core/cmd/hongguotv/ui      # 打印 PORT=<n>，一直运行
powershell -File docs/fork/tools/preview/shot.ps1 -Url "http://127.0.0.1:<n>/__preview?state=radar&focus=0" -Out <png> -Scale 1   # 截 960x540
python -I docs/fork/tools/preview/measure.py <n> radar 30 <名字> 27      # 量元素位置（DOM 导出），focus2=27 是第二步聚焦的行
python -I docs/fork/tools/preview/probe.py <n> "state=tvrail&debug=1"    # 加载一个状态，打印它写进页面的量到的数字
python -I docs/fork/tools/preview/probe.py <n> "state=tvme&debug=1&walk=ok,back"   # 用遥控器的键走一遍：在「设置」上按确定，再按返回，打印每一步焦点在哪
```

`/__preview` 把真实的 `index.html` 装进 iframe 并维持一个状态（状态清单写在 `wrapper.html`
开头）：`radar` / `radar-growth` 是填了 100 行的榜单雷达，`cinema` 是全屏布局加切集提示，
`cinemaback` 让返回键经 `HongguoTV.requestBack()` 走一遍真实的 app 代码，`tvrail` 是带
「继续观看」卡片的侧边栏（量每一行的位置；带 `walk=` 时先按三次上，从「推荐」一路走到「我的」，
和电视上一样每一步都会切页，再从那里按键），`tvme` / `tvmeout` / `tvmeqr` 是登录 / 未登录 /
未登录且可扫码三种样子的「我的」页，名字以 `tv` 或 `radar` 开头的状态会带上电视页面才有的
类名（`tv-shell`、`legacy-flex-gap` 等）。`walk=right,up,ok,back` 让它用遥控器的键走一遍
（方向 up / down / left / right，确定 ok，返回 back）：一步 80 ms，方向键和确定经
`HongguoTV.remoteKey`、返回经 `HongguoTV.requestBack`，都是页面里真实的处理代码，每一步记下
焦点落在哪个元素、侧边栏高亮哪一行。`tvme` 几个状态下 `/api/v1/account` 由 `preview_server.py`
直接应答（文件里的 `ACCOUNT`；静态服务器没有后端）。放在服务器这一侧是因为页面一启动就查账号，
比包装页里任何脚本都早，而这一次查询还在路上时上游不再发新的——当初用脚本在页面里替换 `fetch`
去伪造，机器一忙就赶不上，「我的」在预览里显示成「账号状态读取失败」。包装页等页面渲染成要的
样子、焦点进了页面才起走。`tvme` 几个状态是用「我的」那一行的点击打开这一页的（遥控器把光标落到
这一行、或者在它上面按确定，走的都是这一下）。第五批起，用脚本把焦点直接放到某个导航行上不再切页
（只有上 / 下键才算），焦点会被放回当前页那一行；要在预览里看“电视启动时发生的事”，用 `js=` 照
`openStartupPage` 的做法点开一页，再 `.focus()` 页面上第一个能聚焦的元素，读 `data-mode` 和
`document.activeElement`。第六批起，`tvme`（已登录）是新布局（上表 13），光标从「设置」那一格起走，日志里
入口记成 `settings (entry)`、`history (entry)` 这样，和侧边栏里同名的行分得开；`walk=right,up,down` 是走到
「观看历史」、上到「退出账号」、再下回「设置」，`walk=ok,back` 是进「设置」页再回来。上游每秒把「我的」重绘
一次，所以用 `js=` 改页面上的字会在一秒内被改回去：要截图，就在表达式里 `setInterval` 反复写回去，读数则在
写完之后当场读。
`debug=1` 再加 `js=<表达式>`（配合 `wait=<毫秒>`）可以在页面里求一个值并打印，`d` 代表页面的
document——量状态清单里没有的东西用；表达式里有空格或特殊字符时要先做 URL 编码（服务器按
`unquote_plus` 解码，原样传过去无头浏览器拿到的是空页面）。页面里的资源都是绝对路径，所以要本地 HTTP 服务，
`file://` 打不开。每次用一个新的浏览器配置目录，否则量到的是缓存里的旧 `app.js`。Edge 必须
用 PowerShell 的 `Start-Process -Wait` 启动版本号目录里的 `msedge.exe`（直接从 Git Bash 或
Python 调用会立刻返回、什么都不写）。`shot.ps1` 的窗口写 `960,540` 时真正能画的区域只有
934×447，截图右下一条是黑的；要一张完整的 960×540，用 `-Size '986,633'` 再用 `crop.ps1`
裁掉多余的边。

校验下载回来的包（不依赖 apksigner / aapt / keytool）：

```sh
python -I docs/fork/tools/verify_fork_apk.py <apk> SHA256SUMS.txt apk-verification.json
```

它按**精确值**比对包名、authority、应用名、ABI、SHA-256，并从 v1（JAR）和 v2
（APK Signing Block）两处签名里取出证书指纹，要求都等于本 fork 的密钥、且不含上游
作者的证书；另外确认启动图标、启动图、电视横幅是 fork 的蓝色而不是上游的红色。任何一项
不符都会以非零退出。解析器已用电视上拉下来的官方包对照验证
（两处签名都读出上游脚本里写死的作者指纹）。

## 换色

上游的启动图标（`ic_launcher.xml`、`ic_launcher_round.xml`）、启动图（`startup_mark.xml`）
和电视横幅（`drawable-xhdpi/tv_banner.png`）都是红色 `#DB411E`。fork 在
`android/app/src/fork/res/` 里放了同名文件，把红换成蓝 `#2563EB`，形状和描边原样不动：

- 三个矢量图直接改颜色值。
- 横幅是位图，由 `python -I docs/fork/tools/recolor_banner.py <上游png> <目标png> "#DB411E" "#2563EB"`
  生成：每个像素按「品牌色到白色的混合比例」读出来，再用新颜色按同样比例写回去，所以抗锯齿
  边缘不变。上游换了横幅图就重新生成一次。
- 构建出来的 APK 里资源文件名被打乱（图标可能叫 `res/BJ.xml`），所以 `verify_fork_apk.py`
  按内容找它们：矢量图靠路径数据的开头，横幅靠 320×180 的尺寸；再数蓝色/红色出现的次数。

## 定制版改了什么（`tv-ergonomics`）

全部在 `core/cmd/hongguotv/ui/fork-tv.js` 里，外加 `app.js` 的三处小改（控制栏空闲时间那一行、
给 fork 用的导出、切集函数里的一行通报）。第 1–5 项对应 2026-12-05 真机走查看出来的问题和当天
提出的两项要求；第 6–8 项对应 2026-12-06 使用中提出的三条；第 9–10 项对应 2026-12-09 提出的
「侧边栏照腾讯视频 TV 的排法」；第 11 项对应同一天晚上对方在电视上看过第 9–10 项后的三条反馈；第 12 项对应对方
用过第 11 项后的两条反馈（启动页面、选中样式）；第 13 项对应同一天晚上对方看过两张效果图后选定的「我的」页新布局。

| # | 走查时看到的 | 改法 |
| --- | --- | --- |
| 1 | 播放页右侧的 点赞 / 收藏 / 评论 用遥控器够不到：焦点进了底部控制栏就出不来，左右键落在视频上是快退 / 快进 | 焦点在控制栏右端三个键（弹幕、发弹幕、全屏）上按「上」、在最右一个键上按「右」、或全屏状态下在最左一个键（播放）上按「左」，焦点跳到 评论（那一列最下面一个）。之后上/下在这一列里移动、左键回视频、下键回全屏键，都是上游原有的行为。跳过去时顺带把控制栏重新唤出并重新计时。有面板打开（选集、倍速、清晰度、诊断、评论……）或在别的页面时，按键一律交给上游 |
| 2 | 控制栏 4 秒就自动收起并把焦点丢回视频，遥控器稍一犹豫就得重按 | 空闲时间改为 10 秒（`window.HongguoForkControlsIdleMs`）。暂停时本来就不计时，不变 |
| 3 | 找剧页一进去焦点就落在搜索框，电视键盘立刻弹出并把下键吃掉；海报区被“猜你想搜 / 热门搜索”挤到首屏之外 | 从侧边栏进找剧页时焦点改落到第一张海报，键盘不弹（列表还在加载就等第一张海报出现）。“猜你想搜 / 热门搜索”一栏隐藏，筛选行和海报上到首屏。想用搜索框：从海报或筛选行一路往上走，这是有意进去的，不会被拉走；中途按了任何方向键也会取消跳转 |
| 4 | 侧边栏 200px，占了两成屏幕 | 默认模式改成窄的文字栏（先是 108px，2026-12-09 起是 120px，见第 9 项），主内容区随之变宽。「继续观看」只留海报，标题在聚焦时以气泡显示（借用上游的气泡逻辑）。「设置 → 侧边栏显示」里的“仅图标”仍是上游的 104px 图标栏，不受影响 |
| 5 | 不要「打赏」「应用」 | 侧边栏这两项，以及播放诊断面板里的打赏入口，都 `display: none`。元素还留在页面里，上游代码不会因为找不到它们而出错；它们也拿不到焦点，所以没有别的路能进到那两页 |
| 6 | 榜单雷达（排行榜 › 榜单雷达）的表在电视上放不下：「评分」「在榜」被切掉，遥控器怎么按都滚不动 | 原因有三：上游给这张表定了最小宽度 860px，屏幕不够宽时靠手指左右滑；表里按右没有任何功能、按左直接跳出表格，遥控器没办法横滑；电视的旧内核还给每一列多加了一份间距（compat.js 的外边距叠在网格间距上，13px 变成 26px）。改法：两张表（官方榜 9 列、飙升榜 8 列）的列宽按电视上主内容区的宽度重排（当时 806px；侧边栏加宽到 120px 后是 794px，测试里钉着这个数），所有列一屏放得下、不再横向滚动；往下翻时表头固定在顶部，100 行的表翻到后面也知道哪列是哪列；被表头盖住的那一行会自动挪到表头下面（这个内核不支持 `scroll-margin`） |
| 7 | 全屏播放时按返回直接退出全屏，哪怕控制条、菜单还开着 | 全屏下按返回：屏幕上有控制条就先收起控制条，屏幕干净了才退出全屏。打开的面板（选集、倍速、清晰度、评论……）仍由上游逐个关闭，顺序不变。返回键经 `HongguoTV.requestBack`（安卓壳）和 Escape / Backspace（键盘）两条路进来，两条都接了 |
| 8 | 全屏下按上/下切集，不知道切到了第几集 | 上游只在加载框里写集数，下一集已预取时加载框是隐藏的。现在切集时屏幕上方显示「第N集 · 共N集」（借用上游自己的多语言文案），2.6 秒后淡出。上游自己的提示（如“已经是第一集”）从 12px 放大到 18px、不再半透明 |
| 9 | 侧边栏要照腾讯视频 TV 的排法：「设置」并进顶部的「我的」，头像用红果图标；搜索、历史紧跟在下面；原来底部那一块看着像黑色占位 | 只挪上游原有的按钮，不新建，上游的点击处理和上下顺序照旧：从上到下是 我的 → 搜索 → 历史 → 一条横线 → 推荐、排行榜、新剧、收藏、追更 → 继续观看在最底部（它下面什么都没有）；底部那一块撤掉，顶部的红果标志让位给头像。栏宽 108 → 120px，行高 44、字号 21（按对方点头的效果图）。「我的」一行的头像就是定制版的图标（蓝色圆盘、白色圆环、叶子、播放三角），搜索、历史两行带线条图标。「找剧」在栏里叫「搜索」，繁体 / 日文跟应用的语言走（它的 span 去掉 `data-i18n`，不然上游会翻译回「找剧」）。「我的」一行里标签后面不能再放东西：上游每次渲染都把「我的」写进这一行的最后一个 span。设置行上的未读公告红点改挂到「我的」上（栏里一个绝对定位的小点，跟着上游的红点走）。「继续观看」的海报从 36×46 放大到 66×90，去掉卡片边框。（行高 44、字号 21 是当时的效果图的尺寸；当晚按对方在电视上看到的改成行高 38、字号 17，见第 11 项。） |
| 10 | 「设置」不再单独占一行 | 「设置」那一行 `display: none`（元素还在，上游自己的代码仍能打开它），入口是「我的」页面右上角的「设置 ›」。那一页本来就比屏幕高（登录状态 704px，未登录 755px，可扫码时 907px，可见 468px），放在卡片底部一进去看不见，所以放页首、吸附在滚动区的右上角（未登录时一进去页面就滚下去了 340px，按钮仍停在原位）。这个按钮故意不带上游的 `.account-action` 类：进「我的」时上游把焦点给页面上第一个 `.account-action`，账号请求进行期间又把它们全部禁用。遥控器（账号状态已知时——电视上的常态——进入「我的」后焦点先落在「退出账号」上，这是上游给第一个 `.account-action` 焦点的做法，按确定会先弹确认框；按右到「立即同步」）：登录状态下从「立即同步」按上或右、从「合并登录前记录」按右 → 设置；未登录时云同步那一列没有可聚焦的东西，从账号卡片里一行的最右端按右 → 设置（行的判断照上游 `moveGrid` 的：同一行上下差 ≤ 16px，右侧至少 8px）。在设置按钮上：下 = 回到来的地方，左 = 来的方向是右键就原路退回、否则和上一样回侧边栏，右 = 不动。按确定进设置页，此时侧边栏高亮的是「我的」（上游找的是第一个 `is-active` 的侧边栏行，设置行是隐藏的）；在设置页按返回回到「我的」，焦点停在设置按钮上。从别处进的设置页（如上游自己的“播放保障”入口），返回仍是上游的行为 |
| 11 | 对方在电视上看过第 9–10 项后的三条：「我的」离顶部太近，选中时边框和顶部贴在一起；左侧导航的字比腾讯视频的大；左侧导航要像腾讯视频那样，光标移到哪就选中并直接切页，只有右侧内容才需要再按一次确定（右侧不用改） | 三处，都只动左侧：① 「贴在一起」其实是被裁掉了——装导航行的那个容器（`.side-nav`）自己会滚动，会裁掉伸出到它外面的东西，原作者给它留了上下内边距，第 9 项为了对齐把这段清成了 0，第一行选中框上面那 2px 白边就被裁平了。恢复 6px 内边距，并把「我的」离屏幕顶的距离从 12px 加到 26px（白框离顶 24px）。② 按腾讯视频 TV 在同一台电视上的截图量的：未选中的字约 14px、行距 38px、文字离左 32px、选中的是一块 32px 高的白底。这里改成行高 44 → 38px、字号 21 → 17px（取中间值，没照搬到 14）、文字离左 15 → 22px，头像 24 → 22、搜索 / 历史的图标 22 → 20px。选中样式当时没动（上游的粉字；光标停上去时再盖一层白框，这层白框从第 12 项起没有了）。③ 光标落到导航的某一行上就立刻触发那一行的点击——上游开页面靠的就是这一下——所以右边马上换成那一页、这一行同时是选中状态；上游开完页面会把焦点放进页面，这里再把焦点放回那一行，于是光标留在左侧，按右（或确定）才进右侧内容。整个过程发生在同一次焦点事件里，中间不会闪一帧。右侧内容区一行代码没动。两个例外：「继续观看」是直接播放上次的剧的按钮，不是页面，光标停在它上面什么都不发生，按确定才播；切到「搜索」那一下先把搜索框设成不可用、页面打开后马上恢复，否则上游一开页就把焦点放进搜索框，电视键盘会弹出来（之后按右或确定进页面时，走的还是第 3 项的路：焦点落到第一张海报） |
| 12 | 对方在电视上用过第 11 项之后的两条：① 设置里选的启动页面不生效，怎么设都是一启动就在「我的」；② 左侧的选中样式不好看——光标停的那一行是浅色带白边，不是原来粉色的那种 | 两条都出在第 11 项的“光标落到哪一行就切到哪”上；右侧内容区没有动。① 原因查实了：安卓外壳（`MainActivity.java` 的 `grantWebViewFocus`）每当窗口拿到焦点——页面加载完的那一刻，以及每次从别的应用切回来——都会先清空再重新申请 WebView 的焦点，这台电视的内核随后把焦点放到页面上**第一个能聚焦的元素**上。原版里那是「推荐」，正好是当前页，所以从没出过事；第 9 项把「我的」挪到第一位以后它成了第一个，被当成了“光标移到了这一行”。电视上只读核对过：设置是新剧，页面却是「我的」，焦点正好停在「我的」那一行上。现在只有遥控器的上 / 下（键盘的上 / 下也一样）把光标移到某一行时才切页；不是按键落上去的焦点（启动、切回来时内核放的那个）什么都不打开，光标放回当前页那一行，也就是启动页自己那一行——上游启动时本来就是把焦点放在那里的。“从别的应用切回来”是同一个原因，以前同样会跳到「我的」，现在也不会了。② 导航里光标停的那一行就是当前页，所以它直接显示上游的粉色选中样式（粉字、淡粉底），不再盖白边。上游是白边盖在粉色上面（它的“聚焦”规则写在“选中”规则后面），那是“按确定才打开一行”时的做法；两个颜色用的就是上游自己的值，测试里从 `app.css` 读出来核对。右侧内容区的白边焦点框没有动 |
| 13 | 对方在电视上看过第 12 项之后：「我的」页要改——云同步和用户信息放一排（“位置好像也够”），“更多”那一栏没必要（这个版本没有这些功能）；两张效果图里选了左边那张（A），并且第二排图标把「设置」放第一位，图标要精心设计 | 登录后的「我的」页换成一条横带加一行四个入口。横带：左边头像、昵称、手机号、「退出账号」，中间一条细竖线，右边「云同步」——标题、状态、说明一行、「立即同步」「合并登录前记录」两个按钮、按钮下的一行说明；横带下面一行四个入口：设置、观看历史、我的收藏、我的追更，按确定进对应的页（点的是上游自己导航里的那一行，开页、焦点都是上游的路数），从「设置」返回时回到「我的」，光标在「设置」那一格上。原版的标题和两张卡片不显示。横带里放的是**上游自己的元素**：按 id 找到后挪过来，不是复制，所以按钮的禁用、状态文字、提示、每秒一次的重绘都是上游照常在做。上游把「我的」里显示不显示账号信息记在那个块的类名上，fork 盯着这个类名：类名一变就挪进去或放回去（放回的顺序和挪出来时相反，每个元素都回到原来的邻居之间）。所以退出登录后这一页就是上游的样子，右上角的「设置 ›」（第 10 项）照旧；未登录、扫码登录两种样子都没动。按键：入口行左右走，左到头、横带里任何一个按钮上按上，都回侧边栏的「我的」；横带里「退出账号」→「立即同步」→「合并登录前记录」左右相连；入口上按上去到正上方（左右重叠最多）的那个按钮，按钮下按下去到正下方的入口。进这一页光标落在「设置」那一格——上游本来把它放在「退出账号」上，一按确定就弹出退出的确认框；「立即同步」「合并」做完、手机或扫码登录刚成功，上游也会把光标丢到「退出账号」上，fork 等一轮再把它挪回：从按钮来的回按钮，否则回上次离开的那一格（第一次是「设置」）；从「退出账号」的确认框退出来时光标落在哪就留在哪，不管。设置图标是照着旁边三个上游图标画的齿轮：六个齿，线和它们的一样粗（上游那三个是 1.7–1.8，齿轮 1.9），齿少而高，隔着屋子看还是个齿轮；「云同步」标题前有一个带箭头的云。尺寸：横带 194px 高、入口 86px 高，一屏放下不用滚；账号下面给提示留了两行、云同步下面给说明留了两行（「最近同步」的时间一出来就是两行），来提示或同步完，下面的入口行都不动 |

`fork-tv.js` 不含上游逻辑：`app.js` 没有导出 `window.HongguoTV.fork` 时它什么都不做
（比如哪天只部署了上游页面）。样式全部挂在 `<html class="is-fork-tv">` 之下。

下一批（计划中）：腾讯视频 TV 那样的首页——顶部导航、大海报、横向海报行。效果图
（`home-v1`）已出，等对方反馈，定了再做。

「我的」页的新布局（上表 13）是 2026-12-09 晚做的，经过：对方先说想让云同步做成一个大图标放在账号信息
面板下面，让这一页像腾讯视频的「我的」那样由三部分组成。先照爱奇艺的布局出了效果图 v1（上面一条账号带、
中间一行大图标、下面一栏“更多”），对方否了：云同步应该在账号信息旁边或下面，不要“更多”。于是出两张：
A 是账号和云同步并排成一条横带，下面一行四个入口；B 是账号一条、云同步再一条、入口一行。对方选了 A，
并要「设置」放第一位、图标单独设计。效果图在 `D:\hkysj-share\hongguo-home-mockup\`（`me-a-1080p.png`、
`me-b-1080p.png`、`me-ab-compare.png`，被否的 v1 是 `me-v1-1080p.png`），图里的头像、昵称、手机号一律是占位。
做参考用的三家在电视上的「我的」页（爱奇艺 / 腾讯视频 / 优酷，2026-12-09 晚看的）只记了布局——爱奇艺是
一整页分三段：上面一条宽的账号带，中间一行大图标，下面一栏“更多”图标；腾讯视频是金色渐变的账号带加几个
大按钮、四个图标、一条横幅，再往下接着历史海报；优酷按「我的」不换页，左侧滑出一块面板，在某一项上按确定
才进整页。那几张截图里有对方的个人资料，留在本机 `%TEMP%\home-mock\`，不进仓库、不进文档，**等对方在电视上
看过新布局、设计定稿之后删掉**。

## 签名密钥

- 权威副本：`D:\hkysj-forks\secrets\hongguo-signing-key\`（在仓库之外，附带 README）
- 云端副本：仓库 Secrets `ANDROID_KEYSTORE_BASE64 / ANDROID_KEYSTORE_PASSWORD /
  ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD`
- fork 包之间互相覆盖升级靠的就是这把密钥不变。丢失 = 以后的新包装不到已装了
  旧 fork 包的电视上（需要先卸载）。请把权威副本另外备份到密码管理器或加密盘。

## Actions 额度

仓库里从上游带来 16 个 workflow 文件，GitHub 的 Actions 页面上只列得出 5 个（只有默认分支
`main` 上有的才会被注册）。这个 fork 只用得上「打包」那一条：

| Actions 页面上的名字 | 文件 | 来路 | 干什么 | 本 fork 的状态 |
| --- | --- | --- | --- | --- |
| Release APK | `release.yml` | 上游 | 打 APK 包（外加推 `v*` 标签时发布，fork 从不推标签） | **启用**，手动触发 |
| Signing bootstrap | `signing-bootstrap.yml` | 本 fork 自己加的 | 一次性：在构建机上生成签名密钥、输出一份加密备份；密钥进 Secrets 是在本机手动做的。再跑一次只会生成一把**不一样的**新钥匙，容易拿错 | 停用 |
| CI | `ci.yml` | 上游 | 每次 push / PR 跑全平台测试矩阵 | 停用 |
| Android 5 compatibility | `android5-compat.yml` | 上游 | 每次 push / PR 构建、检查 Android 5 专用包 | 停用 |
| Android update export checks | `update-export-checks.yml` | 上游 | 改到自更新相关的 Java 文件时做检查；fork 的应用内更新是关掉的 | 停用 |

其余 11 个是桌面版、Linux 包、webOS、Windows / WASM 解码验证这类，只在手动触发、上游自己的
分支名（`codex/…`）、`v*` 标签，或特定目录有改动时才会跑。其中 9 个在 fork 上根本没注册，页面上
看不到；另外 2 个（`mpv-software-check.yml`、`desktop-window-checks.yml`）只在同步上游时恰好改到
它们盯的那几个文件才会跑一次，到目前为止一次都没跑过。文件都留在仓库里没有删：删掉就成了和上游
的差异，以后每次同步上游版本都要多处理一遍冲突，而不删它们不花任何额度（GitHub 停的是“跑”，
不是“文件在”）。同理，上游为别的平台和用途准备的目录和脚本（桌面版、webOS、Linux 包、
WASM 解码诊断、测试、文档、宣传图等，合计约占仓库的三分之二）也不删：它们不会被打进 APK
（包里只有 `android/` 的 app 模块和 `core/` 编出来的东西），删了只会在同步上游时添麻烦。

页面左边标 **Disabled** 的四条是故意停的，**不要点启用**。每次推送前先看一眼状态，只有
Release APK 该是 `active`：

```sh
gh workflow list --all -R hkysj/hongguo-tv
gh workflow disable ci.yml -R hkysj/hongguo-tv          # 其余三条同理：
gh workflow disable android5-compat.yml -R hkysj/hongguo-tv
gh workflow disable update-export-checks.yml -R hkysj/hongguo-tv
gh workflow disable signing-bootstrap.yml -R hkysj/hongguo-tv
```

停用是 GitHub 那边的设置，不改仓库文件，所以与上游没有 diff。Actions 页面上的运行记录不用清：
里面存着历次打包的安装包；缓存（约 1.5 GB）公共仓库不计费，7 天不用自动清空。

## 仓库是公开的

公开项目的 fork 只能是公开的，GitHub 不允许转私有（2026-12-06 核实）。所以：

- 代码、构建记录、日志任何人不登录都能看；构建出的安装包（artifact）任何登录了
  GitHub 的人都能下载，构建后保留 14 天自动删除。
- **不要在这个仓库上发布 Release**——那是正式对外提供下载，与「只自己用」相反。
  安装包走 artifact 就够了。
- 2026-12-06 问过是否要改成私有副本（不再是 fork，作者更新照样同步）：决定**保持
  公开**，安装包也照常留在 artifact 里不删。更新不是从 GitHub 装的，是电脑经网络直接
  装到电视，定制版里的应用内更新本来就是关掉的，所以留不留 artifact 都不影响安装。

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
- 2026-12-05 晚，`e16d5ec` 的定制版第一次在电视上启动（用遥控器从桌面打开，与官方包
  并存运行）。**调试通道可用**：`adb forward tcp:<端口> localabstract:webview_devtools_remote_<进程号>`
  之后能读页面状态和焦点元素、注入按键。两个限制：页面自己的截图命令（DevTools
  `Page.captureScreenshot`）在这个 WebView 上永远不回包，改用 `screencap`；`screencap`
  会阻塞约 3.5 秒。
- 真机走查结论（`e16d5ec`，即不含任何交互定制的版本）：按键响应正常——焦点切换 8–30 ms，
  主线程每个键 15–45 ms；视频上左/右 = 快退/快进 10 秒，上/下 = 切集，菜单键 = 唤出
  控制栏，长按连发能移动焦点。看出来的问题就是上表 1–3。另外记下、暂未处理：侧边栏
  焦点到顶会回绕、到底不回绕；选集面板是 4 列网格，310 集要滚很久；倍速、清晰度面板正常。
- 走查播放页那一轮，对方正拿着遥控器在操作（系统日志两分钟内 57 次真实按键），注入的键
  和真实的键混在一起，那一轮里“右键从播放跳到点赞”等几条结论是错的，已用 100 ms 采样的
  时间线重测推翻。此后的规矩：遥控器有人在用就不注入按键。
- **第一批交互定制（上表 1–5）**，提交 `4d518f7`：云端构建第一次失败在 Gradle 那一行
  （见下文已知坑），改成 `res.srcDirs("src/fork/res")` 后 run 47544686704 通过（约 4.5
  分钟）。`verify_fork_apk.py` 17 项全部通过，SHA-256 `478cd846…`。2026-12-06 01:03（电视
  时间）`adb install -r -t` 覆盖安装成功，桌面图标变蓝（在官方红色图标旁边）。只读核对：
  `is-fork-tv` 生效、fork 导出在、空闲 10000 ms、侧边栏 108px、主内容区 852px、打赏/应用
  隐藏、图标隐藏、「继续观看」只剩海报。按键规则（上表 1、3）当时遥控器有人在用，没有注入
  按键，**还没在电视上实际走过**。
- **第二批（上表 6–8）**，提交 `f1252c6` + `a0c40c3`，25 条测试。本机预览（无头 Edge，加上
  电视才有的类名）量过：两张表 `clientWidth = scrollWidth`（不再超宽）、表头是
  `position: sticky`、行落到表头下面；返回键经 `HongguoTV.requestBack()` 走真实 app 代码：
  控制栏开着时返回 → 只收起控制栏、仍在全屏，屏幕干净时返回 → 退出全屏、焦点回侧边栏。
  云端三次：run 47549942620 测试沙箱缺 `clearTimeout` 失败；run 47550438193 打包
  OOM 失败；run 47551008953 通过。`verify_fork_apk.py` 全部通过，SHA-256 `30c871e2…`，
  49,040,589 字节。2026-12-06 02:55（电视时间）覆盖安装，电视上安装文件的 SHA-256 与之一致，
  启动后读到新代码都在（切集提示 30px、提示文字 18px）。随后的自动按键核对**作废**：装完
  我直接开始按键，而对方正拿着遥控器试新版，两边各按各的混了约 45 秒。从对方真实的按键里
  看到：按下/上切集时出现「第869集 · 共1000集」「第868集 · 共1000集」并自行消失；全屏且
  屏幕干净时按返回，退出全屏、焦点回侧边栏。最后由对方自己按清单试过（榜单雷达的列和
  表头、全屏时返回先收控制栏、切集提示），回复「都正常了」。第一批的上表 1、3 两项没有
  单独确认。
- 2026-12-06，「弹幕不显示」。只读探查（调试通道，不按键，当时电视停在别的 app 里）：
  定制版保存的播放设置是 `danmaku: false`——弹幕开关**每个 app 各记各的，新装的 app 默认
  是关的**，官方 app 里开过不会带过来；定制版没有改过任何弹幕代码。同一时刻用定制版自己的
  `/api/v1/danmaku` 查最近看过的剧：《万妖图录传第十五季》第 2 集共 19 条（前 18 秒 6 条），
  《灵葫仙缘：凡夫问道第二季》第 21 集只有 1 条（第 15 秒），《凡人修仙…第二十季》第 399 集
  一条都没有——接口是通的，只是有的剧集开头本来就没有弹幕。随后在后台页面里点了一下控制条的
  弹幕按钮（与按确定等价），设置变成 `danmaku: true`。对方随后在电视上播第 2 集，回复
  「你现在一操作又有了」——**开关打开后弹幕能在 MPV 画面上画出来，由对方亲眼确认**
  （画面我没有看到）。开关位置：播放时按菜单键 → 控制条「诊断」右边的「弹幕 关/开」。
  新装或数据被清空后开关会回到「关」。
- 写只读探查脚本时注意：原生播放（MPV）下 `document.getElementById('hero-video')` 返回的是
  `native-player.js` 的替身对象（只有时间、暂停这些属性，没有 `getBoundingClientRect`）；要量
  真实视频框用 `document.querySelector('#hero-video')`。
- **第三批（上表 9–10）**，提交 `a9a78f0`，39 条测试。动手前查过上游：没有新版本（仍是 0.2.188 /
  `89fec52`，2026-12-05），所以直接在原基础上做。对方先看过效果图（侧边栏 120、头像缩到和字差不多高、
  「我的」左右留白对称、继续观看的海报在最底部），回复「可以开工」。本机预览（无头 Edge，加上电视才有
  的类名），按键走的都是页面里真实的处理代码：
  - 侧边栏：焦点在「我的」上连按下 8 次 → 搜索、历史、推荐、排行榜、新剧、收藏、追更、继续观看，再往上
    逐个回到「我的」，在「我的」上按上绕到「继续观看」；隐藏的设置行被跳过。量到：栏 120px、主内容区
    840px，行高 44、行距 50，「我的」一行左右各留 15px，横线在 y=164，继续观看的海报 66×90、底边在
    530，栏内没有溢出（nav 的 scrollHeight = clientHeight = 417）。
  - 「我的」页（登录）：进入后焦点在「立即同步」→ 右 → 设置 → 确定 → 设置页（侧边栏高亮「我的」）→
    返回 → 回到「我的」、焦点在设置按钮上 → 下 → 回到「立即同步」。未登录：手机号输入框或「获取验证码」
    上按右 → 设置；「登录」按钮在同一行右侧时，右键仍归上游。
    （「进入后焦点在立即同步」是当时预览的假象：账号状态是晚一步才伪造进去的。账号状态已知时——
    电视上的常态——进入「我的」后焦点先在「退出账号」上，按右才到「立即同步」，见第四批。）
  - 设置按钮：登录状态在 (816, 96)，右边和卡片齐平；可扫码的未登录页面一进去就下滚了 340px，按钮仍停在
    y=96（吸附在滚动区里）。
  - 「仅图标」模式：头像在最上，其余是上游的图标栏，没受影响。
  - 榜单雷达：主内容区 794px 下 `clientWidth = scrollWidth`，剧名列 211 / 221px，表头照常吸顶。
  - 做的过程中改掉的两处：第一版给「我的」加高亮用的是 `toggle`，从设置返回「我的」时会被自己的监听
    擦掉（走出来的记录是 `rail none`），改成只加不擦；底部那一块第一版没真删掉——判断“空”的方法在真实
    页面里遇到换行文本节点就不成立（还占着 8px），改成按子元素个数判断。
  **电视上的实际效果还没看**，装好后由对方来试。
- 2026-12-09 推送 `a9a78f0` / `ec4f6a8` 之后触发构建，GitHub 拒绝：`gh workflow run release.yml
  --ref tv-ergonomics` 回 **HTTP 422「Actions has been disabled for this repository」**（12-05、12-06
  同一条命令是通的，run 47544686704、47551008953）。只读核对：仓库的 Actions 权限接口回
  `enabled: true`、`allowed_actions: all`，`release.yml` 的状态是 `active`，仓库未归档未停用，上游
  仓库正常，GitHub 状态页 Actions 正常、没有事故；账号的账单接口要 `user` 权限（gh 没有，没去要）。
  自上次构建成功以来，`.github`、`scripts`、`android`、gradle、`go.mod` 下一个字都没改过。
  设置里是开的而 GitHub 拒绝触发：GitHub 社区里 10 月底以来的同类报告（都是 fork 仓库）指向同一个机制
  ——**GitHub 会自动停用 fork 仓库的 Actions**，仓库的 Actions 页面上有一条横幅「GitHub disabled workflows
  on this forked repository to reduce the amount of compute that is wasted」；这个状态不反映在设置接口里，
  `gh workflow enable`、改权限接口（回 204）都不起作用。解除办法是 Actions 页面上的「重新启用 workflows」
  按钮，自己点；个别账号一开始没有这个按钮，要找 Support 开通，之后也能自己点（会再次被停用）。
  **这个判断来自社区帖子的转述，横幅我本人没见过**，以仓库 Actions 页面实际显示的为准；个人账号没有
  “账号级 Actions 设置”页（`github.com/settings/actions` 是 404，别去那里找）。
  **第三批因此一度没有安装包。** 随后对方在仓库的 Actions 页面点了「I understand my workflows, go
  ahead and re-enable them」（横幅原文见下文已知坑的最后一条），再触发一次就通过了：run 48283541713，
  提交 `7678728`，10:40:27–10:44:58 UTC，约 4.5 分钟，artifact `fork-apk-v0.2.188-7678728`
  （78,945,457 字节，保留到 2026-12-23）。`fetch_artifact.py` 约 4 分半取回 MPV 包（49,049,270
  字节，CRC 通过），`verify_fork_apk.py` **全部通过**（`FAILURES: []`）：包名
  `rocks.aston.hongguotv.mpv.fork`、不含官方包名、应用名「红果短剧 · 定制版」、v1 / v2 签名都是本
  fork 密钥、不含上游作者证书、图标为蓝色、包大小和版本与云端记录一致；SHA-256 `d13cfd0a…` 与
  `SHA256SUMS.txt` 一致。另外用 Python 的 `zipfile` 直接查过包：三种 ABI 的 `libhongguotv.so`
  里都有 `fork-rail-divider`、`fork-account-settings`、`icon-fork-avatar`、`flex-basis: 120px`，
  没有旧的 `flex-basis: 108px`——新代码确实打进了包。APK 在 `D:\hkysj-forks\builds\7678728\`。
  2026-12-09 19:00:16（电视时间）对方说「安装」后 `adb install -r -t` 覆盖安装成功，电视上安装文件的
  SHA-256 与校验值一致（`d13cfd0a…`）。安装时电视前台是别的 app；定制版没有被启动，也没有注入
  任何按键，留给对方自己试。对方看过后对侧边栏提了三条，见下一条；`main` 等这一批也在电视上
  看过之后再并。
- **第四批（上表 11）**，提交 `a24dec8`（预览工具 `b2b0910`），45 条测试。对方在电视上看过第三批后
  提的三条：「我的」离顶太近、选中时边框贴顶；字比腾讯视频的大；导航要像腾讯视频那样光标移到哪就
  切到哪，只有右侧才需要再按确定（右侧不用改）。动手前把腾讯视频 TV 的截图（同一台电视，1920×1080）
  逐行量了一遍：未选中的字约 14px 高、行距 38px、文字离左 32px，选中的是一块 32px 高的白底；改之前
  这里是字 21px、行高 44。还查出“贴顶”的真相是裁切（上表 11）。本机预览，按键走的都是真实处理代码：
  - 光标在「我的」上连按下：搜索、历史、推荐、排行榜、新剧、收藏、追更——每一步右侧都立刻换成那一页，
    光标一直在左侧那一行上；到「继续观看」停住、不切页；按上逐个退回，退到哪一行就切回哪一页。
  - 在导航行上按右 → 进入右侧内容（焦点落在那一页自己的第一个位置），按确定才操作；从内容回到导航行时，
    这一行本来就已选中，不切页。
  - 切到「搜索」那一下搜索框没有被聚焦（临时设成不可用，页面打开后即恢复），光标停在「搜索」行上。
  - 「我的 / 设置」那条路重走：进入「我的」→ 焦点在「退出账号」→ 右「立即同步」→ 右「设置」→ 确定 →
    设置页（侧边栏高亮「我的」）→ 返回 → 「我的」，焦点在设置按钮上。在设置页把光标移回导航：停在「我的」
    上不切页（设置页还开着），往下到「搜索」才切页。
  - 量到：「我的」一行在 y=26（原来 12），行高 38、行距 44，横线在 y=160，文字离左 32px；导航容器上下
    各留 6px，第一行选中时白框四角完整（改前改后各截了一张对照）。
  - 预览环境顺手修了一处（`b2b0910`）：「我的」页的模拟账号数据原先是在页面里用脚本伪造的，机器一忙就
    赶不上程序启动时的第一次查询；改成由预览服务器直接应答。
  - 云端：推送前查过 workflow 状态（四条仍是停用，这次推送没有带起任何自动运行）。run 48294530895，提交
    `de9f4da`（代码在 `a24dec8`），11:45:00–11:49:27 UTC，约 4.5 分钟，Node 测试那一步通过；artifact
    `fork-apk-v0.2.188-de9f4da`（78,952,560 字节，保留到 2026-12-23）。`fetch_artifact.py --jobs=10` 约 3 分钟
    取回 MPV 包（49,052,076 字节，CRC 通过），`verify_fork_apk.py` **全部通过**（`FAILURES: []`）：包名
    `rocks.aston.hongguotv.mpv.fork`、应用名「红果短剧 · 定制版」、v1 / v2 签名都是本 fork 密钥、不含上游作者
    证书、图标为蓝色、包大小和版本与云端记录一致；SHA-256 `61a7e66d…` 与 `SHA256SUMS.txt` 一致。三种 ABI 的
    `libhongguotv.so` 里都有 `font-size: 17px`、`height: 38px`、`padding: 6px 4px`、`followRow`，没有旧的
    `height: 44px` / `padding: 0 4px`。APK 在 `D:\hkysj-forks\builds\de9f4da\`。2026-12-09 20:14:17（电视时间）
    对方说「赶紧安装」后 `adb install -r -t` 覆盖安装成功（`Success`），电视上安装文件的 SHA-256 读回来是
    `61a7e66d…`，与校验值一致；安装时电视前台是腾讯视频，定制版没有被启动，也没有注入任何按键。
  **电视上的实际效果**：对方用过之后提了两条（启动页面、选中样式），见第五批；看过之后 `tv-ergonomics` 已并入
  `main`。
- **第五批（上表 12）**，48 条测试。对方在电视上用过第四批后提的两条：设置里的启动页面不生效（怎么设都是
  一进「我的」）；左侧光标停的那一行是浅色白边，不是原来的粉色选中样式。
  - 先只读查电视：定制版当时停在「我的」，`document.activeElement` 是导航里「我的」那一行，按文档顺序第一个
    能聚焦的元素也是它，而设置里选的是「新剧」。原版 `app.js` 里所有“回侧边栏”的地方找的都是当前页那一行
    （`activeSidebar`），没有哪一处会去碰第一行；再看安卓外壳：`grantWebViewFocus` 在页面加载完
    （`onPageFinished`）和每次窗口拿回焦点（`onWindowFocusChanged`）时都会 `clearFocus()` 再
    `requestFocus(FOCUS_DOWN)`。结论就是上表 12 说的那一条。对方把设置改成新剧后重启应用，现象照旧。
  - 改法：`followRow` 只在“上 / 下键正在被处理”的那一小段时间里才切页（桥接 `HongguoTV.remoteKey` 外面
    包一层；键盘的方向键是在窗口的捕获监听里做一个 30 ms 后过期的标记）；不是按键落上去的焦点，把光标
    放回 `document.querySelector('.side-item.is-active')`。fork 监听焦点的那一个监听改成不捕获：原版自己的
    焦点监听在 `document` 上，最后一步是给它拿到的元素画上焦点，fork 要排在它后面才有“最后发言权”，
    否则放回去之后原版又把「我的」那一行画成焦点（它记的焦点和 `document.activeElement` 对不上，之后
    按下键会从「我的」那一行往下数）。
  - 样式：给导航里“既是当前页、又被聚焦”的行补一条规则，用上游 `.side-item.is-active` 的两个颜色，去掉
    白边和放大；右侧内容区的规则没有碰。
  - 测试：按键路径都改成真的经 `remoteKey` 按键（替身 app 在门里做 `moveWithinZone` 那一下）；新增“没有
    按键落上来的焦点不切页、回到当前页那一行”（启动时的样子、从空处来、设置页打开时、没有活动行时）和
    “键盘的上 / 下也只在那一瞬间算”。反向验证：把 `fork-tv.js` 换回上一版的，48 条里 6 条失败（正是
    这两处）；换回修好的，48 条全过。
  - 预览：用 `js=` 按电视上的顺序模拟——照 `openStartupPage` 打开新剧，再给第一个可聚焦的元素
    `.focus()`。旧代码下第二步页面立刻变成 `account`（和电视上一致）；新代码下页面仍是 `new`，光标
    回到「新剧」那一行，当前页那一行的计算样式是 `rgb(243, 93, 123)` /
    `rgba(243, 93, 123, 0.22)`，没有阴影和缩放。之后按下 → 收藏、按右进页面、按左回到导航行。
    `tvrail` 的走查（先上三次到「我的」）和「我的 → 设置 → 返回」那条路重走，结果和第四批一致；
    截图里「我的」「推荐」两行的选中样式是粉色，没有白边。
  - 预览工具跟着改了：`tvrail` 带 `walk=` 时改成先按三次上（脚本直接聚焦某个导航行已经不切页）；
    `tvme` 几个状态改成点那一行打开。
  - 云端：推送前查过 workflow 状态（只有 Release APK 是开的，这次推送没有带起任何自动运行）。第一次触发
    run 48308644573 在“Build release APK”一步失败，是下面“已知坑”里那条偶发（`OutOfMemoryError: Java heap
    space`，打包时构建机内存不够）；那一次的 Go 和 JavaScript 测试是过的（1131 条全过）。原样再触发一次：
    run 48309603815，提交 `f813104`（代码在 `8712daf`），13:11:46–13:16:47 UTC，artifact `fork-apk-v0.2.188-f813104`
    （保留到 2026-12-23）。`fetch_artifact.py --jobs=10` 取回 MPV 包（49,057,711 字节，CRC 通过），
    `verify_fork_apk.py` **全部通过**（`FAILURES: []`）：签名是本 fork 密钥、不含上游作者证书、大小和版本与云端
    记录一致；SHA-256 `29420f51…` 与 `SHA256SUMS.txt` 一致。三种 ABI 的 `libhongguotv.so` 里都有 `cursorByKey`、
    `armCursor`、`.side-item.is-active.is-focused`，旧的捕获式写法已经不在。APK 在 `D:\hkysj-forks\builds\f813104\`。
  - 2026-12-09 21:22:04（电视时间）安装。这一次对方事先说过“打包安装你直接一条龙下去……这次安装你就别问我了”
    （对方在看别的视频），所以没有再问，直接 `adb install -r -t`（`Success`）；电视上安装文件的 SHA-256 读回来是
    `29420f51…`，与校验值一致。安装时电视前台是别的 app；定制版没有被启动，也没有注入任何按键。
    **电视上的实际效果**：对方后来打开看过，说「一切正常」；`tv-ergonomics` 已并入 `main`（快进到 `a4fcf78`）。
- **第六批（上表 13）**，60 条测试。对方看过第五批之后提的：「我的」页——云同步和用户信息放一排，“更多”
  那些没必要；两张效果图里选了左边的 A，「设置」放第一位，图标要精心设计。对方事先说过后面不用再介入
  （改、测、提交、推送、打包、校验、安装、收尾一条龙），所以安装没有再问；应用没有被启动，也没有按键。
  - 图标：候选分齿轮和滑杆两类，在 28px（电视上的实际大小，1080p 的两倍）和 1x（“隔着屋子看”）下并排比。
    细齿的齿轮和滑杆缩到 1x 都糊成一团；六个高齿、每个转角同样圆的齿轮最清楚，线的粗细又和旁边三个上游
    图标一致，选了它：在 24 的方框里环的内径 6、齿顶到 9、转角 0.9、线宽 1.9，中间一个半径 2.5 的孔，路径存成
    一段字符串（`ME_GEAR`，测试里数过：6 段外弧、6 段内弧）。
  - 做法：横带和入口行是 fork 自己建的空壳，上游的元素在“登录后”那一刻按 id 挪进来，每挪一个记下它原来
    的父元素和前后的邻居；上游把“登录了没有”记在 `#account-profile` 的 `is-hidden` 上（`renderAccount`），
    fork 用 `MutationObserver` 盯这个类名。放回去时按挪出来的相反顺序，所以每个元素都找到了它离开时的邻居
    （上游自己也会挪它的提示框：登录后放进账号信息里，这个不归 fork 管，fork 只保证它还在上游放的那个父元素里）。
  - 光标：上游进「我的」、同步或合并做完、登录刚成功，都把光标放到「退出账号」上。fork 的规则是“光标落在
    「退出账号」上、而且不是 fork 自己用方向键挪过去的”才管，并且等一轮（`setTimeout(…, 0)`）：上游设完焦点
    还要在同一个调用里画它的焦点框，这时改焦点会被它盖回去；上 / 下键从侧边栏进页时，侧边栏也在同一口气里把
    光标收回去。挪的时候再看一眼：光标还在「退出账号」上、没有面板开着，才挪。
  - 测试：从 48 条加到 60 条，新布局的每一条都写上了（结构、齿轮、名字随语言、入口开的是上游的行、每一组方向键、
    禁用的按钮、进页落点、同步后留在原地、确认框不管、等一轮再挪、布局开和关后的还原、从「设置」返回、尺寸够不够），
    加上钉住上游代码里 fork 依赖的那几行（`renderAccount` 改类名、挪提示框，同步后
    `goFocus(account-logout)`，`closeConfirmation` 收尾时设焦点）——上游哪天改了这些，测试会先报出来。测试替身的
    `insertBefore` 补了一条：挪动的元素里如果有带着焦点的，焦点掉到 `body`（Chrome 就是这样，fork 的光标处理
    正是为它写的）。
  - 反向检查：把 `fork-tv.js` 一次改坏一处、跑一遍测试，共 23 处（从「设置」返回落点、每个方向、等一轮、
    还原顺序、不还原、齿轮的孔和线宽、名字、语言切换、横带高度、提示留位、布局开关时的光标……），每处都
    有测试报出来。只有“提示框独占一行”那条样式起初没有测试盯着，补了一条钉住它的。
  - 预览（真实页面，无头 Edge）：`tvme` 横带 766.4×194 在 (156.8, 96)，账号块 280 宽、云同步块 369.4 宽，
    入口行在 y=314、四格各 179.6×86，页面不滚动（468/468）；光标进页落在「设置」。用遥控器的键走：入口行
    右四次停在「我的追更」、左四次回「设置」再左回侧边栏；「观看历史」上 → 退出账号 → 上回侧边栏 → 右回到
    「设置」；「我的收藏」上到「立即同步」、「我的追更」上到「合并登录前记录」，下回各自那一格；横带里
    「退出账号」→「立即同步」→「合并登录前记录」→ 原路返回 → 左回侧边栏；在「立即同步」上按确定，光标留在
    按钮上；在「设置」上按确定进设置页、返回回到「设置」那一格；「退出账号」按确定弹出确认框（光标在
    「取消」），按返回关掉，光标回到「退出账号」，fork 没有插手。提示两行加「最近同步」时间（说明两行）时
    横带仍是 194、入口行仍在 y=314。`tvmeout`、`tvmeqr` 和第五批一样（原版的页 + 右上角「设置 ›」）。用 `js=`
    把 `#account-profile` 的 `is-hidden` 加上、在微任务里立刻读：账号块、云同步卡片、合并框里的子元素顺序和
    `index.html` 一致；去掉类名后又都回到横带里。
  - 预览工具：`accountMetrics` 多量横带和入口行的元素；`walk` 的日志里入口带 `(entry)`。
  - 云端：推送前查过 workflow 状态（只有 Release APK 是开的，这次推送没有带起任何自动运行）。触发一次就成功：
    run 48329715962，提交 `9cef485`（代码在 `4484035`），14:54:58–14:59:40 UTC；Go 和 JavaScript 测试通过
    （Node 测试 1143 条全过，比第五批多 12 条）。artifact `fork-apk-v0.2.188-9cef485`（保留到 2026-12-23）。
    `fetch_artifact.py --jobs=10` 约 2.5 分钟取回 MPV 包（49,077,178 字节，CRC 通过），`verify_fork_apk.py`
    **全部通过**（`FAILURES: []`）：包名 `rocks.aston.hongguotv.mpv.fork`、签名是本 fork 密钥、不含上游作者证书、
    大小和版本与云端记录一致；SHA-256 `06455a69…` 与 `SHA256SUMS.txt` 一致。三种 ABI 的 `libhongguotv.so` 里都有
    `fork-me-band`、`fork-me-tile`、`answerMeKey`、`landMe` 和齿轮路径里的 `A9.00 9.00`。APK 在
    `D:\hkysj-forks\builds\9cef485\`。
  - 2026-12-09 23:04:24（电视时间）安装。对方事先说过这一批后面不用再介入（“后续不需要我介入了把，你会直接
    修改提交推送发版安装收尾吧”），所以没有再问，直接 `adb install -r -t`（`Success`）；电视上安装文件的 SHA-256
    读回来是 `06455a69…`，与校验值一致。安装时电视前台是爱奇艺（`app.orchard.tv`），定制版在后台，装完没有被
    启动，也没有注入任何按键。**电视上的实际效果待对方看**：进「我的」应当是新布局（横带 + 四个入口，「设置」在
    第一位），光标落在「设置」上；未登录的样子不变。看过之后再把 `tv-ergonomics` 并入 `main`。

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
  作废并更换该值，然后删除对应的 run。（查过一次 run 47544686704 的日志：6652 行里
  66 处是密钥相关的行，全部是 `***`，没有明文。）
- **AGP 8.13.2 里，一个 source set 的 `res.srcDirs` 是只读视图。** 在 `build.gradle`
  里写 `res.srcDirs.add(...)` 不会报在那一行，而是评估脚本时抛
  `java.lang.UnsupportedOperationException`，整个 job 失败（run 47543471139）。往里加
  目录用 `res.srcDirs("目录")`（追加），`setSrcDirs(...)` 是替换。没有本地 Gradle
  可以试的时候，可以从 `dl.google.com/android/maven2` 下载 `gradle-api-<版本>.jar`
  用 Python 读类文件来核对接口。
- **本机跑 JS 测试用的替身必须像 Node 的 `vm` 一样隔离全局变量。** 第一版本机替身
  让被测脚本看得到浏览器自己的全局函数，于是测试沙箱里漏掉的 `clearTimeout` 在本机
  通过、在云端（真 Node）失败，白费一次构建（run 47549942620）。现在的
  `docs/fork/tools/run_js_tests.py` 把未知名字当 `undefined`，并用「去掉沙箱里的某个
  全局函数 → 对应测试必须失败」验证过它确实拦得住。
- **云端打包会偶发 `OutOfMemoryError: Java heap space`**（`packageMpvRelease`，run
  47550438193）：同一个提交、同一个步骤上一次是好的，纯粹是那台构建机当时的内存状况。
  表现是 Go 和 JavaScript 测试都通过、约 4 分半后在「Build release APK」失败。直接重新
  触发一次即可，不要去改构建脚本。
- **GitHub 会自己把 fork 仓库的 Actions 停掉，仓库设置里看不出来。** 2026-12-09 触发构建时回
  `HTTP 422: Actions has been disabled for this repository`，而 `/actions/permissions` 仍是
  `enabled: true`、workflow 状态仍是 `active`，GitHub 状态页也没有事故。原因写在仓库 Actions
  页面的横幅上：「Workflows on this fork have been disabled — GitHub disabled workflows on
  this forked repository to reduce the amount of compute that is wasted. Workflows inherited
  from the upstream repository often run on schedules or events that aren't needed on a fork…」。
  解除只能在该页面（`https://github.com/<owner>/<repo>/actions`）点「I understand my workflows,
  go ahead and re-enable them」，点完显示「Actions Enabled」；`gh workflow enable`、改权限接口
  都不起作用。停用是批量扫的，哪天轮到没规律（12-05、12-06 还能跑），以后可能再来——
  **dispatch 回这条 422 时，先请仓库主人去 Actions 页面点那个按钮**；不是仓库设置的问题，
  也不是账号的问题（个人账号没有 `github.com/settings/actions` 这个页面，是 404，别让人去那里找）。
  12-05 当天上游的 CI、Android 5 compatibility、Android update export checks 三条 workflow 曾随
  每次 push 自动跑了 31 次，之后已手动停用；现在只有手动触发的 Release APK 会跑。
  **解除停用之后要再看一眼 workflow 的状态**：2026-12-09 晚查到五条全是 `active`——对方在
  Actions 页面上不清楚各条是干嘛的，把停用的几条也点了启用。已重新停用四条（见「Actions 额度」
  里那张表）。`gh workflow list --all` 回的都是 `active` 而其中有 CI，就说明又被放开了。
