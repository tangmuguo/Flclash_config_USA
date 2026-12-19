const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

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
    dns: { nameserver: ["system://"], fallback: ["system://"] },
    tun: { enable: true }
  };
}

// 模拟规则的先后关系。GeoSite 分类和目的 IP 是否在中国由每个用例明确给出。
function route(cfg, { host = "", sites = [], cn = false, process = "", game = "DIRECT", udp = false }) {
  function hit(type, value) {
    switch (type) {
      case "DOMAIN-SUFFIX": return host === value || host.endsWith("." + value);
      case "GEOSITE": return sites.includes(value);
      case "PROCESS-NAME": return process === value;
      case "PROCESS-PATH-REGEX": return new RegExp(value.replace(/^\(\?i\)/, ""), "i").test(process);
      case "DOMAIN-REGEX": return new RegExp(value).test(host);
      case "GEOIP": return value === "CN" && cn;
      case "NETWORK": return value === "udp" && udp;
      case "IP-CIDR": case "IP-CIDR6": return false;
      case "MATCH": return true;
      default: throw new Error("缺少测试匹配器 " + type);
    }
  }
  for (const rule of cfg.rules) {
    const guard = /^AND,\(\(NETWORK,udp\),\(([^,]+),(.+)\)\),REJECT$/.exec(rule);
    if (guard) {
      if (udp && hit(guard[1], guard[2])) return "REJECT";
      continue;
    }
    const [type, value, target] = rule.split(",");
    if (!hit(type, value)) continue;
    const result = target === "CS2" ? game : target || value;
    if (result === "PASS" || (result === "USA" && udp && !cfg.proxies[0].udp)) continue;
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
    const renamed = main(profile("USA"));
    assert.equal(renamed.rules.at(-1), "MATCH,USA-Only");
    assert.ok(renamed.dns.nameserver.every(url => url.endsWith("#USA-Only")));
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
    assert.ok(cfg.rules.filter(r => r.startsWith("IP-CIDR")).every(r => r.endsWith(",DIRECT,no-resolve")));
  });

  test(platform + " 不支持 UDP 时拒绝代理请求，不落到后面的直连", () => {
    const noUdp = main(profile());
    noUdp.proxies[0].udp = false;
    assert.equal(route(noUdp, { host: "www.google.cn", sites: ["cn"], udp: true }), "REJECT");
    assert.equal(route(noUdp, { host: "unknown.org", cn: true, udp: true }), "REJECT");
    assert.equal(route(noUdp, { udp: true }), "REJECT");
    assert.equal(route(noUdp, { host: "bilibili.com", udp: true }), "DIRECT");
    assert.equal(route(noUdp, { host: "unknown.org" }), "USA");
  });

  test(platform + " DNS 分流与域名规则逐项对应且不沿用订阅的 fallback", () => {
    const dns = cfg.dns;
    const policy = dns["nameserver-policy"];
    assert.equal(dns["enhanced-mode"], "fake-ip");
    assert.equal(dns.fallback, undefined);
    assert.ok(dns.nameserver.length > 0 && dns.nameserver.every(u => /^https:.*#USA$/.test(u)));
    const keys = [];
    for (const rule of cfg.rules) {
      const [type, value, target] = rule.split(",");
      if (type !== "GEOSITE" && type !== "DOMAIN-SUFFIX") continue;
      const key = (type === "GEOSITE" ? "geosite:" : "+.") + value;
      keys.push(key);
      if (["+.edu.cn", "+.ustb.cn", "geosite:private"].includes(key)) {
        assert.equal(policy[key], "system://");
        assert.ok(dns["fake-ip-filter"].includes(key));
      } else if (target === "USA") {
        assert.deepEqual(policy[key], dns.nameserver);
      } else {
        assert.ok(policy[key].every(u => /^https:.*#DIRECT$/.test(u)), key);
      }
    }
    assert.deepEqual(Object.keys(policy), keys);
    assert.ok(cfg.sniffer["parse-pure-ip"]);
  });
}

test("Windows 的 CS2、完美、5E 共用开关，PASS 恢复后续分流", () => {
  const cfg = load("Windows")(profile());
  assert.deepEqual(Array.from(cfg["proxy-groups"][1].proxies), ["DIRECT", "PASS"]);
  for (const process of ["cs2.exe", "5EClient.exe", "完美世界竞技平台.exe", "C:\\5E\\vibran\\steamlauncher.exe"]) {
    assert.equal(route(cfg, { process, udp: true }), "DIRECT");
    assert.equal(route(cfg, { process, udp: true, game: "PASS" }), "USA");
    assert.equal(route(cfg, { process, game: "PASS", cn: true }), "DIRECT");
  }
  assert.equal(route(cfg, { process: "C:\\Steam\\steamlauncher.exe" }), "USA");
  assert.equal(route(cfg, { process: "steam.exe" }), "USA");
});

test("Windows 更新和苹果中国仅在桌面端额外放行，Mozilla 仅在 Android 额外放行", () => {
  const win = load("Windows")(profile());
  const android = load("Android")(profile());
  assert.equal(android["proxy-groups"].length, 1);
  assert.ok(android.rules.every(rule => !rule.startsWith("PROCESS-")));
  assert.equal(route(win, { host: "dl.delivery.mp.microsoft.com" }), "DIRECT");
  assert.equal(route(win, { host: "a1.mzstatic.com", sites: ["apple-cn", "geolocation-!cn"] }), "DIRECT");
  assert.equal(route(android, { host: "a1.mzstatic.com", sites: ["apple-cn", "geolocation-!cn"] }), "USA");
  assert.equal(route(win, { host: "addons.mozilla.org" }), "USA");
  assert.equal(route(android, { host: "addons.mozilla.org" }), "DIRECT");
  assert.equal(route(android, { host: "github.com", process: "org.mozilla.firefox" }), "USA");
});
