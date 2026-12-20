function main(config) {
  var nodes = config && config.proxies;
  if (!Array.isArray(nodes) || nodes.length !== 1) {
    throw new Error("此脚本仅适用于含有一个内联节点的美区订阅。");
  }
  var node = nodes[0];
  var nodeName = node && typeof node.name === "string" ? node.name.trim() : "";
  if (!nodeName || typeof node.type !== "string" || !node.type.trim() ||
      /^(DIRECT|REJECT|REJECT-DROP|REJECT-TINYGIF|REJECT-DICT|PASS|PASS-RULE|GLOBAL|COMPATIBLE|DNS|TAILSCALE)$/i.test(nodeName) ||
      /^(direct|reject|pass|dns|tailscale)$/i.test(node.type.trim())) {
    throw new Error("请检查订阅节点的名称和类型。");
  }

  // 直接引用订阅中的唯一节点，不重写协议、密钥或传输参数。
  var usa = nodeName === "USA" ? "USA-Only" : "USA";
  var groups = [{ name: usa, type: "select", proxies: [node.name] }];
  var rules = [];
  var policy = {};
  var local = "system://";
  var domestic = ["https://doh.pub/dns-query#DIRECT", "https://dns.alidns.com/dns-query#DIRECT"];
  var overseas = ["https://1.1.1.1/dns-query#" + usa, "https://8.8.8.8/dns-query#" + usa];
  var campus = ["edu.cn", "ustb.cn"];
  var realIP = [
    "*.lan", "*.local", "*.localhost", "*.test", "*.invalid", "*.localdomain", "WORKGROUP",
    "geosite:private", "+.stun.*.*", "+.stun.*.*.*", "stun.*.*",
    "+.pool.ntp.org", "time.*.com", "time.*.gov", "ntp.*.com",
    "+.music.163.com", "+.126.net", "*.mcdn.bilivideo.cn"
  ];
  campus.forEach(function (suffix) { realIP.push("+." + suffix); });

  // 用同一张有序清单生成流量和 DNS 策略，防止两者对重叠域名作出不同判断。
  function domainRule(condition, key, target, servers) {
    rules.push(condition + "," + target);
    policy[key] = servers;
    // @Concord
    if (target !== "DIRECT") {
    // @endConcord
    // @Mihomo
    if (target === usa) {
    // @endMihomo
      // 内核可能跳过不支持 UDP 的出口，不能再命中后面的国内直连规则。
      rules.push("AND,((NETWORK,udp),(" + condition + ")),REJECT");
    }
  }
  function domains(target, servers, suffixes, sites) {
    suffixes.forEach(function (suffix) {
      domainRule("DOMAIN-SUFFIX," + suffix, "+." + suffix, target, servers);
    });
    sites.forEach(function (site) {
      domainRule("GEOSITE," + site, "geosite:" + site, target, servers);
    });
  }

  // @Concord
  var localPolicy = { "geosite:private": local };
  campus.forEach(function (suffix) { localPolicy["+." + suffix] = local; });
  function keepRealIP(list, dnsServers) {
    list.forEach(function (item) {
      if (realIP.indexOf(item) === -1) realIP.push(item);
      policy[item] = dnsServers;
    });
  }
  // @Android
  keepRealIP(["+.use-application-dns.net"], "rcode://name_error");
  // @endAndroid
  keepRealIP(["+.resolver.arpa"], "rcode://name_error");
  keepRealIP(["time.*.com", "time.*.gov", "ntp.*.com"], domestic);
  // @endConcord
  domains("DIRECT", local, campus, ["private"]);
  [
    "127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
    "100.64.0.0/10", "169.254.0.0/16", "224.0.0.0/4", "255.255.255.255/32",
    "202.204.48.0/20", "::1/128", "fc00::/7", "fe80::/10", "ff00::/8", "2001:da8::/32"
  ].forEach(function (cidr) {
    var type = cidr.indexOf(":") === -1 ? "IP-CIDR" : "IP-CIDR6";
    rules.push(type + "," + cidr + ",DIRECT,no-resolve");
  });
  // NTP 走本地网络，避免系统时钟偏差导致节点 TLS/Reality 握手与校时互相死锁。
  rules.push("DST-PORT,123,DIRECT");
  domains("DIRECT", domestic, ["pool.ntp.org", "time.windows.com", "time.apple.com"], []);

  // Google 学术和中国域名也属于 Google，必须先于期刊和国内分类。
  domains(usa, overseas, [
    "google.com", "google.com.hk", "google.cn", "googleapis.cn", "gstatic.cn",
    "googleapis.com", "googleusercontent.com", "gstatic.com", "googlevideo.com"
  ], ["google", "google-gemini", "youtube"]);

  // @Windows
  if (nodeName === "CS2" || nodeName === "Academic Web") {
    throw new Error("请将节点改名以免与 " + nodeName + " 策略组重名。");
  }
  groups.push({ name: "CS2", type: "select", proxies: ["DIRECT", "PASS"] });
  // PASS 让游戏继续匹配后续域名和 IP 规则。Steam 主程序不在此列表中。
  [
    "cs2.exe", "5EClient.exe", "Bucky64.exe", "完美世界竞技平台.exe",
    "pwautil.exe", "pwautil64.exe", "WmgpOptimizer.exe", "WmgpOptimizer_x64.exe"
  ].forEach(function (name) { rules.push("PROCESS-NAME," + name + ",CS2"); });
  rules.push("PROCESS-PATH-REGEX,(?i)[\\\\/]vibran[\\\\/](steamlauncher|steamnet_check)\\.exe$,CS2");
  domains("DIRECT", domestic, [
    "windowsupdate.com", "windowsupdate.microsoft.com", "update.microsoft.com",
    "delivery.mp.microsoft.com", "msftconnecttest.com", "msftncsi.com"
  ], ["apple-cn"]);
  keepRealIP(["+.msftconnecttest.com", "+.msftncsi.com", "localhost.ptlogin2.qq.com", "localhost.sec.qq.com"], domestic);
  var skipDomains = ["Mijia Cloud", "+.push.apple.com", "+.edu.cn", "+.ustb.cn"];
  // @endWindows
  // @Android
  var skipDomains = ["Mijia Cloud", "+.edu.cn", "+.ustb.cn"];
  // @Concord
  if (nodeName === "Firefox" || nodeName === "Academic Web") {
    throw new Error("请将节点改名以免与 " + nodeName + " 策略组重名。");
  }
  groups.push({ name: "Firefox", type: "select", proxies: ["DIRECT", usa] });
  // 仅限 Mozilla 服务。默认直连，也可手动切到美区；浏览器中打开的其他站点按各自域名分流。
  domains("Firefox", domestic, [
    "firefox.com", "mozilla.org", "mozilla.com", "mozilla.net", "firefoxusercontent.com",
    "mozgcp.net", "mozaws.net", "mozit.cloud", "mozmail.com", "mozilla.ai", "getpocket.com"
  ], ["mozilla"]);
  keepRealIP([
    "connect.rom.miui.com", "connectivitycheck.platform.hicloud.com",
    "wifi.vivo.com.cn", "+.coloros.com", "+.allawnos.com", "+.heytapmobile.com"
  ], domestic);
  // @endConcord
  // @Mihomo
  // 仅限 Mozilla 服务。浏览器中打开的其他站点按各自域名分流。
  domains("DIRECT", domestic, [
    "firefox.com", "mozilla.org", "mozilla.com", "mozilla.net", "firefoxusercontent.com",
    "mozgcp.net", "mozaws.net", "mozit.cloud", "mozmail.com", "mozilla.ai", "getpocket.com"
  ], ["mozilla"]);
  realIP.push("connect.rom.miui.com", "connectivitycheck.platform.hicloud.com",
    "wifi.vivo.com.cn", "+.coloros.com", "+.allawnos.com", "+.heytapmobile.com");
  // @endMihomo
  // @endAndroid

  // 这两类也会被期刊库收录，按原有例外走美区。
  domains(usa, overseas, [], ["sci-hub", "z-library"]);
  // @Concord
  groups.push({ name: "Academic Web", type: "select", proxies: ["DIRECT", usa] });
  // 国内学术库保持直连；外文期刊与国际学术库默认直连，校外或受限时可切到美区。
  domains("DIRECT", domestic, ["cnki.net", "wanfangdata.com.cn", "cqvip.com"], ["category-scholar-cn"]);
  domains("Academic Web", domestic, [
    "nature.com", "springernature.com", "springer.com", "rsc.org", "sciencedirect.com",
    "elsevier.com", "els-cdn.com", "wiley.com", "acs.org", "ieee.org", "science.org",
    "cell.com", "tandfonline.com", "mdpi.com", "iop.org", "aip.org", "aps.org", "oup.com",
    "cambridge.org", "webofscience.com", "clarivate.com", "endnote.com", "arxiv.org", "researchgate.net"
  ], ["category-scholar-!cn"]);
  // @endConcord
  // @Mihomo
  // 学术数据库和外文期刊即使也在海外分类里，仍走本地网络。
  domains("DIRECT", domestic, [
    "cnki.net", "wanfangdata.com.cn", "cqvip.com", "nature.com", "springernature.com",
    "springer.com", "rsc.org", "sciencedirect.com", "elsevier.com", "els-cdn.com",
    "wiley.com", "acs.org", "ieee.org", "science.org", "cell.com", "tandfonline.com",
    "mdpi.com", "iop.org", "aip.org", "aps.org", "oup.com", "cambridge.org",
    "webofscience.com", "clarivate.com", "endnote.com", "arxiv.org", "researchgate.net"
  ], ["category-scholar-cn", "category-scholar-!cn"]);
  // @endMihomo

  domains("DIRECT", domestic, [
    // 通信、支付和购物
    "qq.com", "weixin.com", "wechat.com", "qpic.cn", "qlogo.cn", "gtimg.com",
    "weixinbridge.com", "weiyun.com", "alipay.com", "alipayobjects.com",
    "taobao.com", "tmall.com", "alicdn.com", "tbcdn.cn", "goofish.com",
    "jd.com", "360buyimg.com", "jdpay.com", "pinduoduo.com", "yangkeduo.com",
    // 视频、音乐、社区和内容分发
    "bilibili.com", "b23.tv", "biliapi.net", "biliapi.com", "hdslb.com",
    "bilivideo.com", "bilivideo.cn", "xiaohongshu.com", "xhscdn.com", "xhslink.com",
    "douyin.com", "douyincdn.com", "douyinpic.com", "douyinvod.com", "snssdk.com",
    "weibo.com", "sinaimg.cn", "zhihu.com", "zhimg.com", "iqiyi.com", "youku.com",
    "music.163.com", "126.net", "kuwo.cn", "kugou.com", "huya.com", "douyu.com",
    // 搜索、网盘、办公和学习平台
    "baidu.com", "bdimg.com", "bcebos.com", "baidupcs.com", "baidubce.com",
    "aliyundrive.com", "alipan.com", "aliyun.com", "aliyuncs.com", "quark.cn",
    "wps.cn", "kdocs.cn", "feishu.cn", "dingtalk.com", "amap.com", "meituan.com",
    "gewulab.com", "chaoxing.com", "xuetangx.com", "icourse163.org", "jinshuju.net",
    // 国产 AI 和国内 DNS
    "deepseek.com", "qianwen.com", "qianwenai.com", "tongyi.com", "kimi.com",
    "moonshot.cn", "doubao.com", "bigmodel.cn", "doh.pub", "alidns.com"
  ], ["microsoft@cn"]);

  // 显式例外之后先识别海外服务，最后再查国内域名库。
  domains(usa, overseas, [], ["geolocation-!cn"]);
  domains("DIRECT", domestic, [], ["cn"]);

  // 已有域名时即便内核同时知道大陆 IP，也不能按 IP 放行。
  rules.push("DOMAIN-REGEX,.+," + usa);
  rules.push("AND,((NETWORK,udp),(DOMAIN-REGEX,.+)),REJECT");
  rules.push("GEOIP,CN,DIRECT,no-resolve");
  rules.push("NETWORK,udp," + usa, "NETWORK,udp,REJECT", "MATCH," + usa);

  delete config["rule-providers"];
  delete config["sub-rules"];
  config.mode = "rule";
  config["proxy-groups"] = groups;
  config.rules = rules;
  config.dns = {
    enable: true,
    // @Concord
    "prefer-h3": false,
    // @endConcord
    ipv6: false,
    "enhanced-mode": "fake-ip",
    "fake-ip-range": "198.18.0.1/16",
    "fake-ip-filter": realIP,
    "use-hosts": false,
    "use-system-hosts": false,
    "respect-rules": false,
    // @Concord
    "default-nameserver": ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"],
    "proxy-server-nameserver": domestic.slice(),
    "proxy-server-nameserver-policy": localPolicy,
    "direct-nameserver": domestic.slice(),
    "direct-nameserver-follow-policy": true,
    // @endConcord
    // @Mihomo
    "default-nameserver": ["223.5.5.5", "119.29.29.29"],
    "proxy-server-nameserver": domestic.slice(),
    // @endMihomo
    "nameserver-policy": policy,
    nameserver: overseas
  };
  config.sniffer = {
    enable: true,
    "force-dns-mapping": true,
    "parse-pure-ip": true,
    "override-destination": false,
    sniff: {
      HTTP: { ports: [80, "8080-8880"] },
      TLS: { ports: [443, 8443] },
      QUIC: { ports: [443, 8443] }
    },
    "skip-domain": skipDomains
  };
  return config;
}
