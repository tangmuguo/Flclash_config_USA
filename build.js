// 从同一份规则生成三个可独立导入的 FlClash 脚本（Windows Concord、Android Mihomo 与 Android Concord）。
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "src/override.js"), "utf8").replace(/\r\n/g, "\n");
const check = process.argv.includes("--check");
const directive = /^ *\/\/ @(Windows|Android|Concord|Mihomo)\n([\s\S]*?)^ *\/\/ @end\1\n/gm;
const targets = [
  { name: "Windows", header: "Windows 0.9.7-pre.2", tags: new Set(["Windows", "Concord"]) },
  { name: "Android", header: "Android 0.9.5", tags: new Set(["Android", "Mihomo"]) },
  { name: "Android_Concord", header: "Android (Concord) 0.9.7-pre.2", tags: new Set(["Android", "Concord"]) }
];

for (const target of targets) {
  const name = "FlClash_USA_" + target.name + ".js";
  const file = path.join(__dirname, name);
  let body = source;
  let prev;
  do {
    prev = body;
    body = body.replace(directive, (_, tag, code) => target.tags.has(tag) ? code : "");
  } while (body !== prev);
  if (/^ *\/\/ @(end)?(Windows|Android|Concord|Mihomo)\b/m.test(body)) {
    throw new Error(name + " 平台或内核标记不匹配");
  }
  const output = "// FlClash " + target.header + " | Single US node\n" +
    "// 从 src/override.js 生成。直接导入此文件即可。\n" + body;
  new vm.Script(output, { filename: name });
  if (check) {
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") !== output) {
      throw new Error(name + " 已过期，请运行 node build.js");
    }
  } else {
    fs.writeFileSync(file, output);
  }
  console.log((check ? "已校验 " : "已生成 ") + name);
}
