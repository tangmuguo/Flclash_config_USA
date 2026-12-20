// 用 FlClash 0.9.7-pre.2 自带的 Concord 内核检查两份 Concord 生成脚本（安卓版启用 --android），不启动代理或读取真实订阅。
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
  { label: "Android_Concord", file: "FlClash_USA_Android_Concord.js", flags: ["--android"] }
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flclash-usa-concord-"));
const profile = path.join(dir, "profile.json");
const rawSource = path.join(dir, "subscription.json");
const recipe = path.join(dir, "recipe.json");
try {
  for (const { label, flags, full, main } of targets) {
    for (const [caseName, proxy] of Object.entries(cases)) {
      const sub = {
        "mixed-port": 7890,
        proxies: [structuredClone(proxy)],
        "proxy-groups": [{ name: "PROXY", type: "select", proxies: [proxy.name, "DIRECT"] }],
        rules: ["MATCH,PROXY"]
      };
      // 1. 校验 Node VM 生成的完整配置
      fs.writeFileSync(profile, JSON.stringify(main(structuredClone(sub))));
      const directOut = execFileSync(core, ["-t", "-c", profile, ...flags], {
        encoding: "utf8",
        windowsHide: true,
        cwd: dir,
        timeout: 15000
      });
      assert.deepEqual(JSON.parse(directOut).warnings, [], label + " · " + caseName + " (direct) " + directOut);

      // 2. 校验 FlClash 0.9.7-pre.2 实际使用的 Concord compose 配方与内置 QuickJS 脚本引擎
      fs.writeFileSync(rawSource, JSON.stringify(sub));
      fs.writeFileSync(recipe, JSON.stringify({
        compose: {
          source: { path: rawSource, inbounds: false, system: false },
          script: full,
          providers: path.join(dir, "providers"),
          patch: [
            { op: "replace", path: "/mode", value: "rule" },
            { op: "replace", path: "/find-process-mode", value: label === "Windows" ? "always" : "off" },
            { op: "replace", path: "/profile/store-selected", value: false },
            { op: "delete", path: "/mesh" }
          ]
        }
      }));
      const recipeOut = execFileSync(core, ["-t", "-c", recipe, ...flags], {
        encoding: "utf8",
        windowsHide: true,
        cwd: dir,
        timeout: 15000
      });
      assert.deepEqual(JSON.parse(recipeOut).warnings, [], label + " · " + caseName + " (compose) " + recipeOut);
      console.log(label + " · " + caseName + " 通过（含 0.9.7-pre.2 compose 配方），零警告");
    }
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
