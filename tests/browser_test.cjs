/*
 * 浏览器端到端测试：打开网站 -> 上传 CSV -> 读出预测结果，并检查页面有没有向本网站以外的地址发请求。
 * 用法：
 *   1) 在 website/ 文件夹运行：python3 -m http.server 8765
 *   2) npm i playwright-core   （需要本机有 Chrome）
 *   3) node tests/browser_test.cjs  <csv文件>  [full|clin|auto]  [截图文件.png]
 * 输出 JSON：每位患者的预测天数和分类概率，可与 mm_model_pipeline 的 step5_predict_example.py 结果对照。
 */
const { chromium } = require("playwright-core");

(async () => {
  const [csv, mode = "auto", shot] = process.argv.slice(2);
  const base = process.env.SITE_URL || "http://localhost:8765/";
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [], external = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", e => errors.push(String(e)));
  page.on("request", r => { if (!r.url().startsWith(base) && !r.url().startsWith("blob:") && !r.url().startsWith("data:")) external.push(r.url()); });

  await page.goto(base);
  await page.waitForSelector("#banner-model", { state: "hidden", timeout: 60000 });
  const loaded = await page.evaluate(() => document.querySelector("#footer-model").textContent);
  let requestsAfterLoad = 0;
  page.on("request", () => requestsAfterLoad++);

  if (mode !== "auto") await page.check(`input[name=mc][value=${mode}]`);
  await page.setInputFiles("#file-input", csv);
  await page.waitForSelector("#step2:not([hidden])");
  await page.waitForTimeout(500);
  const rows = await page.$$eval("#patient-list tbody tr", trs => trs.map(tr => [...tr.children].map(td => td.textContent.trim())));

  // 读取内部结果（精确数值）用于对照
  const results = [];
  const n = Math.max(rows.length, 1);
  for (let i = 0; i < n; i++) {
    if (rows.length) { await page.click(`[data-view="${i}"]`); await page.waitForTimeout(300); }
    const r = await page.evaluate(() => ({
      id: document.querySelector(".pid")?.textContent,
      days: document.querySelector(".hero-number")?.childNodes[0].textContent,
      probs: [...document.querySelectorAll(".hero-side .bar-value")].map(e => e.textContent),
      compare: [...document.querySelectorAll(".cmp .bar-row")].map(e => e.querySelector(".bar-label").childNodes[0].textContent.trim() + " = " + e.querySelector(".bar-value").textContent),
      factors: [...document.querySelectorAll(".factors li")].map(e => e.textContent.replace(/\s+/g, " ").trim()),
      explain: document.querySelector(".explain")?.textContent,
    }));
    results.push(r);
  }
  if (shot) {
    await page.screenshot({ path: shot, fullPage: true });
  }
  console.log(JSON.stringify({ loaded, table: rows, results, consoleErrors: errors, externalRequests: external, requestsAfterLoad }, null, 2));
  await browser.close();
})();
