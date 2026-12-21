// 用 FlClash 0.9.7 自带的内核检查两端脚本，不启动代理或读取真实订阅。
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

if (!process.argv[2]) throw new Error("请传入 FlClashCore.exe 的路径");
const core = path.resolve(process.argv[2]);
const targets = [
  { label: "Windows", file: "FlClash_USA_Windows.js", flags: [] },
  { label: "Android", file: "FlClash_USA_Android.js", flags: ["--android"] }
].map(entry => {
  const full = path.join(__dirname, "..", entry.file);
  const main = vm.runInNewContext(fs.readFileSync(full, "utf8") + "\nmain", Object.create(null), { filename: full });
  return Object.assign({}, entry, { full, main });
});

const cases = {
  "VLESS Reality XHTTP 单节点": {
    name: "US-Reality",
    type: "vless",
    server: "192.0.2.10",
    port: 443,
    udp: true,
    tls: true,
    uuid: "00000000-0000-0000-0000-000000000000",
    "client-fingerprint": "chrome",
    servername: "example.com",
    network: "xhttp",
    "reality-opts": {
      "public-key": "hSDwCYkwp1R0i33ctD73Wg2_Og0mOBr066SpjqqbTmo",
      "short-id": "0000",
      "support-x25519mlkem768": true
    },
    "xhttp-opts": { mode: "auto", path: "/relay", "x-padding-bytes": "100-1000" }
  },
  "节点名为 USA 自动改组名": {
    name: "USA",
    type: "socks5",
    server: "127.0.0.1",
    port: 10000,
    udp: true
  },
  "域名服务器地址且禁用 UDP": {
    name: "US-TCP-Only",
    type: "socks5",
    server: "relay.example.net",
    port: 10001,
    udp: false
  }
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flclash-usa-"));
const profile = path.join(dir, "profile.json");
const rawSource = path.join(dir, "subscription.json");
const recipe = path.join(dir, "recipe.json");

function check(file, flags, description) {
  let output;
  try {
    output = execFileSync(core, ["-t", "-c", file, ...flags], {
      encoding: "utf8",
      windowsHide: true,
      cwd: dir,
      timeout: 15000
    });
  } catch (error) {
    throw new Error(description + " " + (error.stdout || error.message), { cause: error });
  }
  assert.deepEqual(JSON.parse(output).warnings, [], description + " " + output);
}

// -t 只返回校验结果。利用 compose 的条件读取前面补丁执行后的实际值，
// 仅在不匹配时引用不存在的出口，让内核拒绝这份临时测试配置。
function expectValue(path, expected, marker) {
  return {
    op: "prepend", path: "/rules", value: ["MATCH," + marker],
    if: { path, "is-not": expected }
  };
}

function checkDns(compose, flags, description, group) {
  const servers = "/dns/nameserver";
  const enabled = { path: "/dns/enable", is: true };
  const fill = { op: "fill", path: servers, if: enabled };
  const append = { op: "append", path: servers, value: ["system://"], if: enabled };
  const replace = { op: "replace", path: servers, value: ["9.9.9.9"] };
  const original = ["https://1.1.1.1/dns-query#" + group, "https://8.8.8.8/dns-query#" + group];
  const domestic = ["https://doh.pub/dns-query#DIRECT", "https://dns.alidns.com/dns-query#DIRECT"];
  // 对应 FlClash 0.9.7 lib/common/recipe.dart 的 _dnsAndNtpEntries。
  for (const [name, edits, expected] of [
    ["原配置", [], original],
    ["追加系统 DNS", [fill, append], [...original, "system://"]],
    ["覆写上游", [replace], ["9.9.9.9"]],
    ["覆写并追加", [replace, append], ["9.9.9.9", "system://"]]
  ]) {
    const patch = [
      ...compose.patch, ...edits,
      expectValue("/dns/enable", true, "DNS_DISABLED"),
      expectValue(servers, expected, "WRONG_NAMESERVER_LIST"),
      expectValue("/dns/nameserver-policy/+.nature.com", domestic, "WRONG_ACADEMIC_DNS"),
      expectValue("/dns/nameserver-policy/+.google.com", original, "WRONG_GOOGLE_DNS")
    ];
    if (flags.includes("--android")) {
      patch.push(expectValue("/dns/nameserver-policy/+.mozilla.org", domestic, "WRONG_FIREFOX_DNS"));
    }
    fs.writeFileSync(recipe, JSON.stringify({ compose: { ...compose, patch } }));
    check(recipe, flags, description + " (compose " + name + ")");
  }
}

try {
  for (const { label, flags, full, main } of targets) {
    for (const [caseName, proxy] of Object.entries(cases)) {
      const description = label + " · " + caseName;
      const sub = {
        "mixed-port": 7890,
        proxies: [structuredClone(proxy)],
        "proxy-groups": [{ name: "PROXY", type: "select", proxies: [proxy.name, "DIRECT"] }],
        // 原始订阅含失效的出口引用，必须先运行脚本再校验最终规则。
        rules: ["MATCH,OldGroup"],
        dns: { enable: true, nameserver: ["system://"], "append-system": true }
      };
      fs.writeFileSync(profile, JSON.stringify(main(structuredClone(sub))));
      check(profile, flags, description + " (direct)");

      // 通过 compose 让内核自己读取原始订阅并执行脚本。
      fs.writeFileSync(rawSource, JSON.stringify(sub));
      const compose = {
        source: { path: rawSource, inbounds: false, system: false },
        script: full,
        providers: path.join(dir, "providers"),
        patch: [
          { op: "replace", path: "/mode", value: "rule" },
          { op: "replace", path: "/find-process-mode", value: label === "Windows" ? "always" : "off" },
          { op: "replace", path: "/profile/store-selected", value: false },
          { op: "delete", path: "/mesh" }
        ]
      };
      checkDns(compose, flags, description, proxy.name === "USA" ? "USA-Only" : "USA");
      console.log(description + " 通过（直接配置及四种 compose DNS 组合），零警告");
    }
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
