const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { BlockList, isIP } = require("node:net");

function load(platform) {
  const file = path.join(__dirname, "..", "FlClash_USA_" + platform + ".js");
  const source = fs.readFileSync(file, "utf8");
  return vm.runInNewContext(source + "\nmain", Object.create(null), { filename: file });
}

function profile(name = "Single relay") {
  return {
    proxies: [{
      name, type: "vless", server: "192.0.2.10", port: 443, udp: true, tls: true,
      network: "xhttp", "reality-opts": { "short-id": "0000" }, "xhttp-opts": { mode: "auto" }
    }],
    "proxy-groups": [{ name: "PROXY", type: "select", proxies: [name, "DIRECT"] }],
    rules: ["MATCH,PROXY"],
    dns: { nameserver: ["system://"], fallback: ["system://"], "append-system": true },
    tun: { enable: true }
  };
}

// 模拟规则的先后关系。GeoSite 分类和目的 IP 是否在中国由每个用例明确给出。
function route(cfg, {
  host = "", sites = [], cn = false, process = "", port = 443, ip = "",
  game, firefox, academic, udp = false
}) {
  function hit(type, value) {
    switch (type) {
      case "DOMAIN-SUFFIX": return host === value || host.endsWith("." + value);
      case "DOMAIN": return host === value;
      case "GEOSITE": return sites.includes(value);
      case "PROCESS-NAME": return process === value;
      case "PROCESS-PATH-REGEX": return new RegExp(value.replace(/^\(\?i\)/, ""), "i").test(process);
      case "DOMAIN-REGEX": return new RegExp(value).test(host);
      case "DST-PORT": return String(port) === value;
      case "GEOIP": return value === "CN" && cn;
      case "NETWORK": return value === "udp" && udp;
      case "IP-CIDR": case "IP-CIDR6": {
        const family = type === "IP-CIDR" ? 4 : 6;
        if (isIP(ip) !== family) return false;
        const [network, prefix] = value.split("/");
        const block = new BlockList();
        const addressType = family === 4 ? "ipv4" : "ipv6";
        block.addSubnet(network, Number(prefix), addressType);
        return block.check(ip, addressType);
      }
      case "MATCH": return true;
      default: throw new Error("缺少测试匹配器 " + type);
    }
  }
  const toggles = { CS2: game, Firefox: firefox, "Academic Web": academic };
  for (const rule of cfg.rules) {
    const guard = /^AND,\(\(NETWORK,udp\),\(([^,]+),(.+)\)\),(DIRECT|REJECT)$/.exec(rule);
    if (guard) {
      if (udp && hit(guard[1], guard[2])) return guard[3];
      continue;
    }
    const [type, value, target] = rule.split(",");
    if (!hit(type, value)) continue;
    let result = target || value;
    if (Object.hasOwn(toggles, target)) {
      const group = cfg["proxy-groups"].find(g => g.name === target);
      result = toggles[target] ?? group.proxies[0];
      assert.ok(group.proxies.includes(result), target + " 没有出口 " + result);
    }
    if (result === "PASS" || ((result === "USA" || result === "USA-Only") && udp && !cfg.proxies[0].udp)) continue;
    return result;
  }
  throw new Error("没有兜底规则");
}

for (const platform of ["Windows", "Android"]) {
  const main = load(platform);
  const cfg = main(profile());
  test(platform + " 只引用唯一节点，不沿用旧组或覆盖协议和 TUN", () => {
    const initial = profile();
    const actual = main(structuredClone(initial));
    assert.deepEqual(actual.proxies, initial.proxies);
    assert.deepEqual(actual.tun, initial.tun);
    assert.equal(actual.mode, "rule");
    assert.deepEqual(Array.from(actual["proxy-groups"][0].proxies), ["Single relay"]);
    assert.equal(actual["proxy-groups"][0].name, "USA");
    assert.equal(actual.rules.at(-1), "MATCH,USA");
    const first = JSON.stringify(actual);
    assert.equal(JSON.stringify(main(actual)), first);
    assert.throws(() => main({ proxies: [] }));
    assert.throws(() => main({ proxies: initial.proxies.concat(initial.proxies) }));
    assert.throws(() => main(profile("DIRECT")));
    assert.throws(() => main(profile("TAILSCALE")));
    assert.throws(() => main(profile("REJECT-TINYGIF")));
    assert.throws(() => main(profile(" DIRECT ")));
    assert.throws(() => main({ proxies: [{ name: "ts", type: "tailscale" }] }));
    const polluted = Object.assign(profile(), {
      "rule-providers": { old: { type: "http", url: "https://example.com/r.yaml" } },
      "sub-rules": { old: ["MATCH,DIRECT"] }
    });
    const cleaned = main(polluted);
    assert.equal(cleaned["rule-providers"], undefined);
    assert.equal(cleaned["sub-rules"], undefined);
    const renamed = main(profile("USA"));
    assert.equal(renamed.rules.at(-1), "MATCH,USA-Only");
    assert.ok(renamed.dns.nameserver.every(url => url.endsWith("#USA-Only")));
    const academic = renamed["proxy-groups"].find(g => g.name === "Academic Web");
    assert.deepEqual(Array.from(academic.proxies), ["DIRECT", "USA-Only"]);
    if (platform === "Android") {
      const firefox = renamed["proxy-groups"].find(g => g.name === "Firefox");
      assert.deepEqual(Array.from(firefox.proxies), ["DIRECT", "USA-Only"]);
    }
  });

  test(platform + " 国内站、学术期刊、Google 及域名库交叉分类", () => {
    for (const host of ["open.weixin.qq.com", "img.alicdn.com", "www.jd.com", "www.bilibili.com",
      "a.xhscdn.com", "pan.baidu.com", "chat.deepseek.com", "portal.ustb.edu.cn", "www.cnki.net"]) {
      assert.equal(route(cfg, { host }), "DIRECT", host);
    }
    assert.equal(route(cfg, { host: "www.nature.com", sites: ["cn", "geolocation-!cn"] }), "DIRECT");
    assert.equal(route(cfg, { host: "journal.org", sites: ["category-scholar-!cn", "geolocation-!cn"] }), "DIRECT");
    assert.equal(route(cfg, { host: "scholar.google.com", sites: ["category-scholar-!cn"] }), "USA");
    assert.equal(route(cfg, { host: "scholar.google.fr", sites: ["google", "category-scholar-!cn"] }), "USA");
    assert.equal(route(cfg, { host: "fonts.googleapis.cn", sites: ["cn"] }), "USA");
    assert.equal(route(cfg, { host: "a.cn", sites: ["cn"] }), "DIRECT");
    assert.equal(route(cfg, { host: "cn.bing.com", sites: ["microsoft@cn", "geolocation-!cn"] }), "DIRECT");
    assert.equal(route(cfg, { host: "sci-hub.se", sites: ["sci-hub", "category-scholar-!cn"] }), "USA");
  });

  test(platform + " 已识别的域名优先于大陆 IP，裸 IP 不触发解析", () => {
    for (const udp of [false, true]) {
      assert.equal(route(cfg, { host: "unlisted.com", cn: true, udp }), "USA");
      assert.equal(route(cfg, { host: "qq.com.unlisted.com", cn: true, process: "Weixin.exe", udp }), "USA");
      assert.equal(route(cfg, { cn: true, udp }), "DIRECT");
      assert.equal(route(cfg, { udp }), "USA");
    }
    assert.ok(cfg.rules.includes("GEOIP,CN,DIRECT,no-resolve"));
    assert.ok(cfg.rules.includes("IP-CIDR,255.255.255.255/32,DIRECT,no-resolve"));
    assert.ok(cfg.rules.includes("IP-CIDR,202.204.48.0/20,DIRECT,no-resolve"));
    assert.ok(cfg.rules.includes("IP-CIDR6,2001:da8::/32,DIRECT,no-resolve"));
    assert.ok(cfg.rules.filter(r => r.startsWith("IP-CIDR")).every(r => r.endsWith(",DIRECT,no-resolve")));
    assert.equal(route(cfg, { ip: "255.255.255.255", udp: true }), "DIRECT");
  });

  test(platform + " 校园网、教育网和私网 CIDR 边界", () => {
    for (const ip of [
      "202.204.48.0", "202.204.63.255", "2001:da8::", "2001:da8:ffff:ffff:ffff:ffff:ffff:ffff",
      "10.0.0.1", "172.16.0.0", "172.31.255.255", "192.168.1.1", "100.64.0.0",
      "100.127.255.255", "127.0.0.1", "169.254.1.1", "::1", "fc00::1", "fdff::1", "fe80::1", "ff02::1"
    ]) {
      assert.equal(route(cfg, { ip }), "DIRECT", ip);
      assert.equal(route(cfg, { ip, udp: true }), "DIRECT", ip);
    }
    for (const ip of [
      "202.204.47.255", "202.204.64.0", "2001:da7:ffff::1", "2001:da9::1",
      "172.15.255.255", "172.32.0.0", "100.63.255.255", "100.128.0.0", "fbff::1", "fe00::1"
    ]) {
      assert.equal(route(cfg, { ip }), "USA", ip);
    }
  });

  test(platform + " NTP 仅放行 UDP 123，其他端口及 TCP 按规则分流", () => {
    assert.ok(cfg.rules.includes("AND,((NETWORK,udp),(DST-PORT,123)),DIRECT"));
    assert.ok(!cfg.rules.includes("DST-PORT,123,DIRECT"));
    assert.equal(route(cfg, { host: "unknown.org", port: 123, udp: true }), "DIRECT");
    assert.equal(route(cfg, { host: "unknown.org", port: 123 }), "USA");
    assert.equal(route(cfg, { host: "unknown.org", port: 124, udp: true }), "USA");
    assert.equal(route(cfg, { host: "www.google.com", port: 123 }), "USA");
    assert.equal(route(cfg, { host: "time.windows.com", port: 123 }), "DIRECT");
  });

  test(platform + " 未命中域名库时仅安卓对三个检测主机额外直连", () => {
    for (const host of [
      "connect.rom.miui.com", "connectivitycheck.platform.hicloud.com", "wifi.vivo.com.cn"
    ]) {
      assert.equal(route(cfg, { host }), platform === "Android" ? "DIRECT" : "USA", host);
      assert.equal(route(cfg, { host: "sub." + host }), "USA", host);
    }
    for (const sites of [[], ["geolocation-!cn"]]) {
      assert.equal(route(cfg, { host: "connectivitycheck.gstatic.com", sites }), "USA");
    }
    for (const host of ["api.coloros.com", "api.allawnos.com", "api.heytapmobile.com"]) {
      assert.equal(route(cfg, { host }), "USA");
      assert.equal(route(cfg, { host, sites: ["cn"] }), "DIRECT");
    }
  });

  test(platform + " 不支持 UDP 时拒绝代理请求，不落到后面的直连", () => {
    const noUdp = main(profile());
    noUdp.proxies[0].udp = false;
    assert.equal(route(noUdp, { host: "www.google.cn", sites: ["cn"], udp: true }), "REJECT");
    assert.equal(route(noUdp, { host: "unknown.org", cn: true, udp: true }), "REJECT");
    assert.equal(route(noUdp, { udp: true }), "REJECT");
    assert.equal(route(noUdp, { host: "bilibili.com", udp: true }), "DIRECT");
    assert.equal(route(noUdp, { host: "time.windows.com", sites: ["geolocation-!cn"], port: 123, udp: true }), "DIRECT");
    assert.equal(route(noUdp, { port: 123, udp: true }), "DIRECT");
    assert.equal(route(noUdp, { host: "unknown.org" }), "USA");
    assert.equal(route(noUdp, { host: "www.nature.com", sites: ["cn"], udp: true }), "DIRECT");
    assert.equal(route(noUdp, { host: "www.nature.com", sites: ["cn"], academic: "USA", udp: true }), "REJECT");
  });

  test(platform + " DNS 分流与域名规则逐项对应，清除订阅的备用和追加解析", () => {
    const dns = cfg.dns;
    const policy = dns["nameserver-policy"];
    assert.equal(dns["enhanced-mode"], "fake-ip");
    assert.equal(dns["fake-ip-range"], "198.18.0.1/16");
    assert.equal(dns.fallback, undefined);
    assert.equal(dns["append-system"], undefined);
    assert.ok(dns.nameserver.length > 0 && dns.nameserver.every(u => /^https:.*#USA$/.test(u)));
    for (const rule of cfg.rules) {
      const [type, value, target] = rule.split(",");
      if (!["GEOSITE", "DOMAIN-SUFFIX", "DOMAIN"].includes(type)) continue;
      const key = (type === "GEOSITE" ? "geosite:" : type === "DOMAIN" ? "" : "+.") + value;
      if (["+.edu.cn", "+.ustb.cn", "geosite:private"].includes(key)) {
        assert.equal(policy[key], "system://");
        assert.ok(dns["fake-ip-filter"].includes(key));
      } else if (target === "USA") {
        assert.deepEqual(policy[key], dns.nameserver);
      } else {
        assert.ok(policy[key].every(u => /^https:.*#DIRECT$/.test(u)), key);
      }
    }
    assert.equal(dns["prefer-h3"], false);
    assert.deepEqual(Array.from(dns["default-nameserver"]), [
      "https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"
    ]);
    assert.ok(dns["direct-nameserver"].every(u => /^https:.*#DIRECT$/.test(u)));
    assert.equal(dns["direct-nameserver-follow-policy"], true);
    assert.deepEqual(Object.assign({}, dns["proxy-server-nameserver-policy"]), {
      "geosite:private": "system://",
      "+.edu.cn": "system://",
      "+.ustb.cn": "system://"
    });
    const policyKeys = Object.keys(policy);
    assert.equal(policy["+.resolver.arpa"], "rcode://name_error");
    assert.ok(dns["fake-ip-filter"].includes("+.resolver.arpa"));
    assert.ok(policyKeys.indexOf("+.resolver.arpa") < policyKeys.indexOf("geosite:geolocation-!cn"));
    if (platform === "Android") {
      assert.equal(policy["+.use-application-dns.net"], "rcode://name_error");
      assert.ok(dns["fake-ip-filter"].includes("+.use-application-dns.net"));
      assert.ok(policyKeys.indexOf("+.use-application-dns.net") < policyKeys.indexOf("geosite:mozilla"));
    }
    const extraChecks = platform === "Windows"
      ? ["+.msftconnecttest.com", "+.msftncsi.com", "localhost.ptlogin2.qq.com", "localhost.sec.qq.com"]
      : ["connect.rom.miui.com", "connectivitycheck.platform.hicloud.com",
        "wifi.vivo.com.cn", "+.coloros.com", "+.allawnos.com", "+.heytapmobile.com"];
    for (const checkKey of extraChecks) {
      assert.ok(dns["fake-ip-filter"].includes(checkKey), checkKey);
      assert.ok(policy[checkKey].every(u => /^https:.*#DIRECT$/.test(u)), checkKey);
      assert.ok(policyKeys.indexOf(checkKey) < policyKeys.indexOf("geosite:geolocation-!cn"), checkKey);
    }
    assert.ok(cfg.sniffer["parse-pure-ip"]);
  });
}

test("切换期刊和 Mozilla 出口后，真实解析策略仍指定国内 DoH，节点重名也能切回直连", () => {
  for (const platform of ["Windows", "Android"]) {
    const cfg = load(platform)(profile("USA"));
    const checks = [["academic", "www.nature.com", "+.nature.com"], ["academic", "ieeexplore.ieee.org", "+.ieee.org"]];
    if (platform === "Android") checks.push(["firefox", "addons.mozilla.org", "+.mozilla.org"]);
    for (const [toggle, host, key] of checks) {
      for (const selected of [undefined, "USA-Only", "DIRECT"]) {
        assert.equal(route(cfg, { host, [toggle]: selected }), selected ?? "DIRECT", host);
        assert.deepEqual(Array.from(cfg.dns["nameserver-policy"][key]), [
          "https://doh.pub/dns-query#DIRECT", "https://dns.alidns.com/dns-query#DIRECT"
        ]);
      }
    }
  }
});

test("Windows 的 CS2、完美、5E 共用开关，PASS 恢复后续分流", () => {
  const main = load("Windows");
  const cfg = main(profile());
  assert.throws(() => main(profile("CS2")));
  assert.throws(() => main(profile("Academic Web")));
  assert.deepEqual(Array.from(cfg["proxy-groups"], g => g.name), ["USA", "CS2", "Academic Web"]);
  assert.deepEqual(Array.from(cfg["proxy-groups"][1].proxies), ["DIRECT", "PASS"]);
  for (const process of ["cs2.exe", "5EClient.exe", "完美世界竞技平台.exe", "C:\\5E\\vibran\\steamlauncher.exe"]) {
    assert.equal(route(cfg, { process, udp: true }), "DIRECT");
    assert.equal(route(cfg, { process, udp: true, game: "PASS" }), "USA");
    assert.equal(route(cfg, { process, game: "PASS", cn: true }), "DIRECT");
  }
  assert.equal(route(cfg, { process: "C:\\Steam\\steamlauncher.exe" }), "USA");
  assert.equal(route(cfg, { process: "steam.exe" }), "USA");
});

test("两端的 Academic Web 与安卓 Firefox 支持手动切换，知网等国内学术库保持直连", () => {
  const win = load("Windows")(profile());
  const androidMain = load("Android");
  const android = androidMain(profile());
  assert.throws(() => androidMain(profile("Firefox")));
  assert.throws(() => androidMain(profile("Academic Web")));
  assert.deepEqual(Array.from(android["proxy-groups"], g => g.name), ["USA", "Firefox", "Academic Web"]);
  for (const cfg of [win, android]) {
    assert.equal(route(cfg, { host: "www.nature.com", sites: ["cn", "geolocation-!cn"] }), "DIRECT");
    assert.equal(route(cfg, { host: "www.nature.com", sites: ["cn", "geolocation-!cn"], academic: "USA" }), "USA");
    assert.equal(route(cfg, { host: "www.cnki.net", sites: ["category-scholar-cn"], academic: "USA" }), "DIRECT");
  }
  assert.equal(route(android, { host: "addons.mozilla.org", firefox: "USA" }), "USA");
  const noUdp = androidMain(profile());
  noUdp.proxies[0].udp = false;
  assert.equal(route(noUdp, { host: "addons.mozilla.org", udp: true }), "DIRECT");
  assert.equal(route(noUdp, { host: "addons.mozilla.org", firefox: "USA", udp: true }), "REJECT");
});

test("Windows 更新和苹果中国仅在桌面端额外放行，Mozilla 仅在 Android 额外放行", () => {
  const win = load("Windows")(profile());
  const android = load("Android")(profile());
  assert.ok(android.rules.every(rule => !rule.startsWith("PROCESS-")));
  assert.equal(route(win, { host: "dl.delivery.mp.microsoft.com" }), "DIRECT");
  assert.equal(route(win, { host: "www.msftconnecttest.com", sites: ["geolocation-!cn"] }), "DIRECT");
  assert.equal(route(win, { host: "dns.msftncsi.com", sites: ["geolocation-!cn"] }), "DIRECT");
  assert.equal(route(win, { host: "a1.mzstatic.com", sites: ["apple-cn", "geolocation-!cn"] }), "DIRECT");
  assert.equal(route(android, { host: "a1.mzstatic.com", sites: ["apple-cn", "geolocation-!cn"] }), "USA");
  assert.equal(route(win, { host: "addons.mozilla.org" }), "USA");
  assert.equal(route(android, { host: "addons.mozilla.org" }), "DIRECT");
  assert.equal(route(android, { host: "github.com", process: "org.mozilla.firefox" }), "USA");
});

test("本地 GeoSite 分类与两端规则顺序", { skip: !process.env.FLCLASH_GEOSITE }, () => {
  const win = load("Windows")(profile());
  const android = load("Android")(profile());
  const names = new Set([...win.rules, ...android.rules]
    .filter(rule => rule.startsWith("GEOSITE,")).map(rule => rule.split(",")[1]));
  const classify = require("../scripts/geosite")(process.env.FLCLASH_GEOSITE, names);
  // 主机、应存在的分类、默认出口、切到美区后的出口、适用平台。
  for (const [host, category, expected, switched = expected, targets = [win, android]] of [
    ["www.nature.com", "category-scholar-!cn", "DIRECT", "USA"],
    ["ieeexplore.ieee.org", "category-scholar-!cn", "DIRECT", "USA"],
    ["www.cnki.net", "category-scholar-cn", "DIRECT"],
    ["www.10086.cn", "cn", "DIRECT"],
    ["cn.bing.com", "microsoft@cn", "DIRECT"],
    ["scholar.google.com", "google", "USA"],
    ["connectivitycheck.android.com", "google", "USA"],
    ["github.com", "geolocation-!cn", "USA"],
    ["addons.mozilla.org", "mozilla", "USA", "USA", [win]],
    ["addons.mozilla.org", "mozilla", "DIRECT", "USA", [android]],
    ["connect.rom.miui.com", null, "DIRECT", "DIRECT", [android]],
    ["connectivitycheck.platform.hicloud.com", null, "DIRECT", "DIRECT", [android]],
    ["wifi.vivo.com.cn", null, "DIRECT", "DIRECT", [android]]
  ]) {
    const sites = classify(host);
    const message = host + " 命中 " + sites.join(", ");
    if (category) assert.ok(sites.includes(category), message);
    for (const cfg of targets) {
      assert.equal(route(cfg, { host, sites }), expected, message);
      assert.equal(route(cfg, { host, sites, academic: "USA", firefox: "USA" }), switched, message);
    }
  }
});
