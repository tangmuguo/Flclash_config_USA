# FlClash 美区单节点分流

适用于只有一个内联节点的美区订阅。国内常用网站、内网和学术期刊默认直连，其他请求默认交给唯一的美区节点。Windows 与 Android（Concord / Mihomo）三份脚本均可单独使用，无需安装依赖；Android 同时保留 Concord 与 Mihomo 两套独立远程地址，升级客户端时互不影响远程同步。

## 用 URL 导入

**Windows（Concord）· [FlClash 0.9.7-pre.2](https://github.com/concord-net/FlClash/releases/tag/v0.9.7-pre.2)**

```text
https://raw.githubusercontent.com/tangmuguo/Flclash_config_USA/main/FlClash_USA_Windows.js
```

**Android（Concord）· [FlClash 0.9.7-pre.2](https://github.com/concord-net/FlClash/releases/tag/v0.9.7-pre.2)**

```text
https://raw.githubusercontent.com/tangmuguo/Flclash_config_USA/main/FlClash_USA_Android_Concord.js
```

**Android（Mihomo）· [FlClash 0.9.5](https://github.com/concord-net/FlClash/releases/tag/v0.9.5)**

```text
https://raw.githubusercontent.com/tangmuguo/Flclash_config_USA/main/FlClash_USA_Android.js
```

1. 保留原来的美区订阅。在 FlClash 0.9.7-pre.2 的「配置」页点击右上角「配置资源 → 脚本」（或直接进入订阅的「扩展 → 脚本 → 前往配置脚本」；0.9.5 旧版在「工具 → 进阶配置 → 脚本」），点 `+` 选「从 URL 导入」，粘贴对应平台和内核版本的地址并保存。
2. 打开该订阅的「扩展 → 脚本」，选中刚保存的脚本，应用配置并切换到**规则模式**。不要把 JS 地址填到订阅地址栏。
3. 检查「代理」里的 `USA` 组，里面应当只有原订阅节点。打开「连接」查看新连接命中的规则和出口（0.9.7-pre.2 中「请求」用于 MITM 抓包）。开启 GeoSite 和 GeoIP 资源更新（Concord 仅读取 MMDB，需更新 `GEOIP.metadb` / `Country.mmdb`，单独更新 `GeoIP.dat` 无效）。
4. 更新脚本时，在脚本列表菜单点「同步」即可触发内核按配方重新构建并校验配置。URL 始终指向本仓库的 `main` 分支。

## 分流结果

| 访问场景 | Windows（Concord） | Android（Concord） | Android（Mihomo） |
| --- | --- | --- | --- |
| 微信、QQ、淘宝、京东、B 站、小红书、网盘、国产 AI、学习平台 | 直连 | 直连 | 直连 |
| 内网、局域网广播、校园网（含北科大 IPv4 与教育网 IPv6）、NTP 校时、知网、万方、维普 | 直连 | 直连 | 直连 |
| Nature、IEEE、ScienceDirect、arXiv 等外文期刊与国际学术库 | `Academic Web` 默认直连 | `Academic Web` 默认直连 | 直连 |
| Google 学术、Google 中国域名、YouTube、ChatGPT、GitHub | 美区 | 美区 | 美区 |
| 微软中国分类 | 直连 | 直连 | 直连 |
| Windows 更新、系统网络连通性检测（NCSI）和苹果中国分类 | 额外直连 | 按通用规则 | 按通用规则 |
| CS2、完美世界竞技平台、5E | `CS2` 开关默认直连 | 按通用规则 | 按通用规则 |
| Mozilla 账号、同步和插件服务 | 按通用规则 | `Firefox` 默认直连 | 直连 |
| 无分类的域名，即使同时拿到了大陆公网 IP | 美区 | 美区 | 美区 |
| 只有目的 IP，没有可识别的域名 | 大陆 IP 直连，其余公网 IP 走美区 | 同左 | 同左 |

Google 优先于学术和国内分类。Sci-Hub 和 Z-Library 走美区。明确的站点例外之后，先匹配海外域名库，再匹配国内域名库。微信、Firefox 等应用中打开的网页仍按目标站点分流。

只有在内核看不到域名时，才用 `GEOIP,CN,DIRECT,no-resolve` 判断大陆公网 IP。应用自带加密 DNS 且嗅探失败时，内核可能只看到 IP。代理节点不支持 UDP 时，需代理的 UDP 请求会被拒绝。

### 手动策略开关

- **Windows 游戏开关（`CS2`）**：在「工具 → 核心 → 网络」开启 TUN，并在「工具 → 设置 → 常规」确保查找进程开启（默认 `strict`，开启「始终查找进程」为 `always`）。在打开平台前选择 `CS2` 组，切换后用新连接验证。`DIRECT` 让识别到的 CS2、完美、5E 及其专用辅助进程直连，Steam 主程序继续按目标站点分流；`PASS` 让这些进程继续匹配后面的规则，访问大陆服务器可直连，海外服务器走美区。
- **Concord 外文期刊开关（`Academic Web`）**：在 Windows 与 Android（Concord）提供 `DIRECT` 和 `USA` 两个选项，默认 `DIRECT`。校外访问受限或本地直连缓慢时可手动切到 `USA` 强制走美区，知网、万方、维普等国内学术库仍保持直连。
- **Android（Concord）Mozilla 开关（`Firefox`）**：提供 `DIRECT` 和 `USA` 两个选项，默认 `DIRECT`，仅控制 Mozilla 账号、同步与扩展服务，不影响 Firefox 浏览器内访问的其他网站。

### Android 应用范围

开启 VPN 和 DNS 劫持，让需要分流的应用经过 FlClash。检查访问控制和「允许应用绕过 VPN」。脚本只处理客户端接管的流量。

## DNS 与节点

各端使用 Fake-IP 和域名嗅探（覆盖 80、8080–8880、443、8443 端口，跳过校园网、米家及 Windows 端苹果推送域名），并对局域网后缀、STUN、NTP、B 站 P2P MCDN、网易云音乐等保留真实 IP。内网、`edu.cn` 和 `ustb.cn` 使用系统 DNS。国内站与直连的期刊、NTP、平台服务使用腾讯或阿里加密 DNS。其他域名需要真实解析时，经 `USA` 查询 Cloudflare 或 Google 加密 DNS（禁用 DoH HTTP/3 探测，避免 XHTTP 传输层下的 UDP 套 TCP 开销），未设置国内备用解析。Concord 版引导解析采用阿里与腾讯双厂商无明文 IP DoH（`223.5.5.5`、`1.12.12.12`），系统及手机厂商连通性检测域名与 `direct-nameserver` 固定走国内 DoH，并对 `+.resolver.arpa`（及安卓 `+.use-application-dns.net`）返回 `rcode://name_error` 以防内置加密 DNS 绕过 Fake-IP。

在「工具 → 设置 → 常规」关闭「追加系统DNS」，并在「工具 → 核心 → DNS / 网络」及订阅「扩展」中移除与脚本冲突的覆写项和附加规则。切换到全局或直连模式、绕过 VPN、使用应用自带 DNS 都可能改变结果。

脚本直接引用订阅的唯一节点，清理订阅可能残留的 `rule-providers` 与 `sub-rules`，保留原协议和传输参数，不按名称猜测地区。若节点名为 `USA`，主策略组及相关开关项会自动改名为 `USA-Only`；若节点与其他策略组或内核保留出口（含 `TAILSCALE` 等）重名会明确报错。组内没有直连备选，节点掉线时默认代理请求会失败。零节点、多节点或纯 Provider 订阅会提示错误，此时应检查客户端实际加载的配置。脚本无法验证出口所在国家。

## 修改与测试

编辑 [src/override.js](src/override.js) 后在仓库根目录运行以下命令。测试使用模拟节点，无需真实订阅。

```sh
node build.js
node build.js --check
node --test
```

若本机安装了 FlClash 0.9.7-pre.2，还可用自带的 Concord 内核同时校验直接配置与 0.9.7-pre.2 `compose` 配方脚本模式（Windows `-t` 与 Android Concord `-t --android`），出现任何警告即失败：

```sh
node scripts/check-concord.js "E:\FlClash\FlClashCore.exe"
```

提交时保留根目录的三份 JS，供远程导入。不要提交订阅文件、节点凭据、客户端数据库或运行日志。
