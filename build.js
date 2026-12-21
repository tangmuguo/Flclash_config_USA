// 从同一份规则生成 Windows 和 Android 可独立导入的 FlClash 脚本。
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "src/override.js"), "utf8").replace(/\r\n/g, "\n");
const check = process.argv.includes("--check");
const directive = /^ *\/\/ @(Windows|Android)\n([\s\S]*?)^ *\/\/ @end\1\n/gm;

for (const platform of ["Windows", "Android"]) {
  const name = "FlClash_USA_" + platform + ".js";
  const file = path.join(__dirname, name);
  const body = source.replace(directive, (_, tag, code) => tag === platform ? code : "");
  if (/^ *\/\/ @\w+/m.test(body)) {
    throw new Error(name + " 平台标记不匹配");
  }
  const output = "// FlClash " + platform + " 0.9.7 | Single US node\n" +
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
