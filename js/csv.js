/* 简单可靠的 CSV / TSV 解析（支持引号、BOM、自动识别逗号/制表符/分号） */
(function () {
  "use strict";
  function detectDelimiter(firstLine) {
    const counts = { ",": 0, "\t": 0, ";": 0 };
    for (const ch of firstLine) if (ch in counts) counts[ch]++;
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  }
  function parse(text) {
    text = text.replace(/^﻿/, "");
    const firstLine = text.split(/\r?\n/, 1)[0] || "";
    const d = detectDelimiter(firstLine);
    const rows = [];
    let row = [], field = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
        } else field += c;
      } else if (c === '"') q = true;
      else if (c === d) { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); field = "";
        if (row.some(v => v !== "")) rows.push(row);
        row = [];
      } else field += c;
    }
    row.push(field);
    if (row.some(v => v !== "")) rows.push(row);
    if (!rows.length) return { header: [], records: [] };
    const header = rows[0].map(h => h.trim());
    const records = rows.slice(1).map(r => {
      const o = {};
      header.forEach((h, j) => { o[h] = r[j] === undefined ? "" : r[j]; });
      return o;
    });
    return { header, records };
  }
  function toCSV(header, rows) {
    const esc = v => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return "﻿" + [header.map(esc).join(","), ...rows.map(r => header.map(h => esc(r[h])).join(","))].join("\r\n");
  }
  window.MMCSV = { parse, toCSV };
})();
