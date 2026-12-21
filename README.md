# FlClash 美区单节点分流

适用于 [FlClash 0.9.7 正式版](https://github.com/concord-net/FlClash/releases/tag/v0.9.7) 和只有一个内联节点的美区订阅。Windows 和 Android 各提供一份独立脚本，无需安装依赖。国内常用网站、内网和学术期刊默认直连，其他请求默认交给唯一的美区节点。

## 用 URL 导入

已导入脚本的用户，请先将客户端升级到 0.9.7。

- **Windows** 地址不变，在脚本菜单点「同步」即可。
- **Android** 已停用带内核后缀的旧地址。在原脚本菜单点「URL」，换成下方 Android 地址并保存，即可保留订阅绑定。若列表仍显示旧名称，可点「编辑」将标题改为 `FlClash_USA_Android`。已经使用新地址的用户直接同步即可。

**Windows**

```text
https://raw.githubusercontent.com/tangmuguo/Flclash_config_USA/main/FlClash_USA_Windows.js
```

**Android**

```text
https://raw.githubusercontent.com/tangmuguo/Flclash_config_USA/main/FlClash_USA_Android.js
```

1. 保留原来的美区订阅。在 FlClash「配置」页顶栏打开「配置资源 → 脚本」，或从订阅的「扩展 → 脚本 → 前往配置脚本」进入。点 `+` 选「通过URL导入」，粘贴对应平台的地址并保存。
2. 打开该订阅的「扩展 → 脚本」，选中刚保存的脚本，应用配置并切换到**规则模式**。不要把 JS 地址填到订阅地址栏。
3. 检查「代理」里的 `USA` 组，里面应当只有原订阅节点。打开「连接」查看新连接命中的规则和出口。开启 GeoSite 和 GeoIP 资源更新，GeoIP 需更新 `GEOIP.metadb` 或 `Country.mmdb`，单独更新 `GeoIP.dat` 无效。
4. 后续更新时，在脚本菜单点「同步」。客户端会从本仓库的 `main` 分支下载脚本，并为使用它的当前订阅重新构建和校验配置。

## 分流结果

| 访问场景 | Windows | Android |
| --- | --- | --- |
| 微信、QQ、淘宝、京东、B 站、小红书、网盘、国产 AI、学习平台 | 直连 | 直连 |
| 内网、局域网广播、校园网（含北科大 IPv4 与教育网 IPv6）、NTP 校时、知网、万方、维普 | 直连 | 直连 |
| Nature、IEEE、ScienceDirect、arXiv 等外文期刊与国际学术库 | `Academic Web` 默认直连 | `Academic Web` 默认直连 |
| Google 学术、Google 中国域名、YouTube、ChatGPT、GitHub | 美区 | 美区 |
| 微软中国分类 | 直连 | 直连 |
| Windows 更新、系统网络连通性检测（NCSI）和苹果中国分类 | 额外直连 | 按通用规则 |
| CS2、完美世界竞技平台、5E | `CS2` 开关默认直连 | 按通用规则 |
| Mozilla 账号、同步和插件服务 | 按通用规则 | `Firefox` 默认直连 |
| 无分类的域名，即使同时拿到了大陆公网 IP | 美区 | 美区 |
| 只有目的 IP，没有可识别的域名 | 大陆 IP 直连，其余公网 IP 走美区 | 同左 |

Google 优先于学术和国内分类。Sci-Hub 和 Z-Library 走美区。明确的站点例外之后，先匹配海外域名库，再匹配国内域名库。微信、Firefox 等应用中打开的网页仍按目标站点分流。

只有在内核看不到域名时，才用 `GEOIP,CN,DIRECT,no-resolve` 判断大陆公网 IP。应用自带加密 DNS 且嗅探失败时，内核可能只看到 IP。代理节点不支持 UDP 时，需代理的 UDP 请求会被拒绝。

### 手动策略开关

- **Windows 游戏开关（`CS2`）** 默认选 `DIRECT`，让识别到的 CS2、完美、5E 及其专用辅助进程直连。Steam 主程序继续按目标站点分流。选择 `PASS` 可让游戏进程也继续匹配后续规则。请在「工具 → 核心 → 网络」开启 TUN，并在「工具 → 设置 → 常规」确认查找进程已开启（默认 `strict`，开启「始终查找进程」为 `always`）。在打开平台前选择策略，切换后用新连接验证。
- **外文期刊开关（`Academic Web`）** 在两端均默认选 `DIRECT`。校外访问受限或本地直连缓慢时，可切到 `USA` 强制走美区。知网、万方、维普等国内学术库仍保持直连。
- **Android 的 `Firefox` 开关** 仅控制 Mozilla 账号、同步与扩展服务，默认选 `DIRECT`，可切到 `USA`。Firefox 浏览器内访问的其他网站按各自域名分流。

### Android 应用范围

开启 VPN 和 DNS 劫持，检查「访问控制」和「允许应用绕过VPN」。脚本只处理客户端接管的流量。VPN 地址可保留默认设置，如需自定义 IPv4 地址，请避开脚本的 Fake-IP 网段 `198.18.0.0/16`。

## DNS 与节点

两端使用 Fake-IP 和域名嗅探（覆盖 80、8080–8880、443、8443 端口，跳过校园网、米家及 Windows 端苹果推送域名），并对局域网后缀、STUN、NTP、B 站 P2P MCDN、网易云音乐等保留真实 IP。

- 内网、`edu.cn` 和 `ustb.cn` 使用系统 DNS。国内站、期刊、NTP、平台服务和 `direct-nameserver` 使用腾讯或阿里加密 DNS。引导解析使用 `223.5.5.5` 和 `1.12.12.12` 的 DoH 服务。
- 其他域名需要真实解析时，经 `USA` 查询 Cloudflare 或 Google 加密 DNS，不设国内备用解析。脚本关闭 DoH HTTP/3 探测，避免 XHTTP 传输层下的 UDP 套 TCP 开销。
- 系统及手机厂商连通性检测域名固定走国内 DoH。两端对 `+.resolver.arpa` 返回 `rcode://name_error`，Android 也对 `+.use-application-dns.net` 做相同处理，减少内置加密 DNS 绕过 Fake-IP 的情况。

在「工具 → 设置 → 常规」关闭「追加系统DNS」。0.9.7 会在脚本运行后应用客户端设置，开启该选项会把 `system://` 加入上游列表。检查「工具 → 核心 → DNS / 网络」及订阅「扩展」，移除与脚本冲突的覆写项和附加规则。切换到全局或直连模式、绕过 VPN、使用应用自带 DNS 都可能改变结果。

脚本直接引用订阅的唯一节点，清理订阅可能残留的 `rule-providers` 与 `sub-rules`，保留原协议和传输参数，不按名称猜测地区。若节点名为 `USA`，主策略组及相关开关项会自动改名为 `USA-Only`。若节点与其他策略组或内核保留出口（含 `TAILSCALE` 等）重名会明确报错。组内没有直连备选，节点掉线时默认代理请求会失败。零节点、多节点或纯 Provider 订阅会提示错误，此时应检查客户端实际加载的配置。脚本无法验证出口所在国家。

## 修改与测试

编辑 [src/override.js](src/override.js) 后在仓库根目录运行以下命令。测试使用模拟节点，无需真实订阅。

```sh
node build.js
node build.js --check
node --test
```

若本机安装了 FlClash 0.9.7，可用自带的内核校验 Windows（`-t`）和 Android（`-t --android`）。每个模拟订阅分别校验直接生成的配置、内核执行脚本的 `compose` 配方，以及开启「追加系统DNS」时的配方。任何警告都会使校验失败。

```sh
node scripts/check-concord.js "E:\FlClash\FlClashCore.exe"
```

提交时保留根目录的 `FlClash_USA_Windows.js` 和 `FlClash_USA_Android.js`，供远程导入。不要提交订阅文件、节点凭据、客户端数据库或运行日志。
