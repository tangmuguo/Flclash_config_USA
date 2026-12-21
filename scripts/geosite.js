// 仅供离线测试，读取 V2Ray GeoSiteList 的 varint 和长度限定字段。
// 只保留脚本用到的分类，不把 GeoSite 数据或读取器打包到客户端。
const fs = require("node:fs");

function* fields(bytes) {
  let offset = 0;
  function uint() {
    let value = 0;
    for (let shift = 0; shift <= 28 && offset < bytes.length; shift += 7) {
      const byte = bytes[offset++];
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
    throw new Error("GeoSite 整数字段损坏");
  }
  while (offset < bytes.length) {
    const tag = uint();
    if ((tag & 7) === 0) {
      yield [tag >>> 3, uint()];
    } else if ((tag & 7) === 2) {
      const length = uint();
      if (length > bytes.length - offset) throw new Error("GeoSite 字段被截断");
      const start = offset;
      offset += length;
      yield [tag >>> 3, bytes.subarray(start, offset)];
    } else {
      throw new Error("不支持的 GeoSite 字段 " + tag);
    }
  }
}

function readGroup(entries, attribute) {
  const suffix = new Set(), exact = new Set(), keywords = [], patterns = [];
  for (const [field, data] of entries) {
    if (field !== 2) continue;
    let type = 0, text, include = !attribute;
    for (const [key, value] of fields(data)) {
      if (key === 1) type = value;
      if (key === 2) text = value.toString();
      if (key === 3 && attribute) {
        for (const [id, name] of fields(value)) {
          if (id === 1 && name.toString() === attribute) include = true;
        }
      }
    }
    if (!include) continue;
    switch (type) {
      case 0: keywords.push(text); break;
      case 1: patterns.push(new RegExp(text)); break;
      case 2: suffix.add(text); break;
      case 3: exact.add(text); break;
      default: throw new Error("未知 GeoSite 域名类型 " + type);
    }
  }
  return host => {
    if (exact.has(host)) return true;
    for (let part = host; ; part = part.slice(part.indexOf(".") + 1)) {
      if (suffix.has(part)) return true;
      if (!part.includes(".")) break;
    }
    return keywords.some(word => host.includes(word)) || patterns.some(re => re.test(host));
  };
}

module.exports = function loadGeoSite(file, names) {
  const groups = new Map();
  for (const [field, data] of fields(fs.readFileSync(file))) {
    if (field !== 1) continue;
    const entries = Array.from(fields(data));
    const code = entries.find(([id]) => id === 1)[1].toString().toLowerCase();
    for (const name of names) {
      const [category, attribute] = name.split("@");
      if (code === category) groups.set(name, readGroup(entries, attribute));
    }
  }
  for (const name of names) {
    if (!groups.has(name)) throw new Error("GeoSite 缺少分类 " + name);
  }
  return host => Array.from(groups.keys()).filter(name => groups.get(name)(host));
};
