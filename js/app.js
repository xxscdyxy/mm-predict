/* 网站主逻辑。所有患者数据只保存在这个页面的内存中（变量 state），不写入浏览器存储，不发送到网络。 */
(function () {
  "use strict";
  const CFG = window.MM_CONFIG, I18N = window.MM_I18N, LABELS = window.MM_LABELS, ILLUS = window.MM_ILLUS;
  const $ = s => document.querySelector(s);
  const ID_COLUMNS = ["FULL_ID", "PUBLIC_ID", "BASE_ID", "patient_id", "Patient_ID", "PatientID", "ID", "id", "患者ID", "患者编号", "编号"];
  const OUTCOME_COL = "D_PT_respdur";

  let lang = localStorage.getItem("mm_lang");   // 只保存语言偏好
  if (!I18N[lang]) {
    const nav = (navigator.language || "zh").toLowerCase();
    lang = nav.startsWith("es") ? "es" : nav.startsWith("en") ? "en" : "zh";
  }
  let bundle = null;
  let state = { patients: [], selected: -1, modelChoice: "auto", messages: [], cmpSort: "days" };

  // ---------- 文字 ----------
  function t(key, p) {
    let s = (I18N[lang] && I18N[lang][key]);
    if (s === undefined) s = I18N.zh[key];
    if (s === undefined) return key;
    if (typeof s === "string" && p) for (const k in p) s = s.split("{" + k + "}").join(p[k]);
    if (typeof s === "string" && p) {          // 单数：1 patient / 1 paciente
      if (lang === "en") s = s.replace(/\b1 (training )?patients\b/g, "1 $1patient");
      if (lang === "es") s = s.replace(/\b1 pacientes\b/g, "1 paciente");
    }
    return s;
  }
  function esc(v) {
    return String(v === null || v === undefined ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function label(spec) {
    if (spec.kind === "gene") return spec.gene_symbol && spec.gene_symbol !== "nan"
      ? `${spec.gene_symbol} (${spec.name})` : spec.name;
    const l = LABELS[spec.name];
    return l ? (l[{ zh: 0, en: 1, es: 2 }[lang]] || l[1]) : spec.name;
  }
  const fmtDays = d => Math.round(d).toLocaleString(t("locale"));
  const fmtMonths = d => (d / 30.44).toLocaleString(t("locale"), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmtNum = v => {
    if (v === null || v === undefined || v === "") return "—";
    const n = Number(v);
    if (!Number.isFinite(n)) return String(v);
    return Math.abs(n) >= 100 ? n.toFixed(1).replace(/\.0$/, "") : String(+n.toPrecision(4));
  };
  const groupOf = d => (d <= 90 ? 0 : d <= 365 ? 1 : 2);   // 与 pipeline 的 np.digitize(right=True) 一致

  function applyI18n() {
    document.documentElement.lang = { zh: "zh-CN", en: "en", es: "es" }[lang];
    document.querySelectorAll("#lang button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
    $("#banner-demo-text").textContent = CFG.DEMO_MODE
      ? t("beta_banner") + " " + (bundle && bundle.info && bundle.info.demo ? t("beta_banner_sim") : t("beta_banner_real"))
      : t("demo_banner");
    $("#beta-tag").hidden = !CFG.DEMO_MODE;
    const mail = $("#contact-email");
    mail.textContent = CFG.CONTACT_EMAIL; mail.href = "mailto:" + CFG.CONTACT_EMAIL;
    document.title = t("app_title");
    document.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    renderModelChoice();
    renderManualForm();
    renderMessages();
    renderResults();
    renderFooter();
  }

  // ---------- 模型加载 ----------
  async function init() {
    applyI18n();
    try {
      bundle = await MM.loadBundle(CFG.MODEL_DIR);
    } catch (e) {
      bundle = { models: {}, errors: [String(e)] };
    }
    $("#banner-model").hidden = true;
    if (!Object.keys(bundle.models).length) $("#banner-nomodel").hidden = false;
    if (bundle.errors.length) {
      $("#banner-errors").hidden = false;
      $("#banner-errors").textContent = t("model_errors") + bundle.errors.join("; ");
    }
    if ((bundle.info && bundle.info.demo) || CFG.DEMO_MODE) $("#banner-demo").hidden = false;
    applyI18n();
  }

  function renderFooter() {
    if (!bundle) return;
    const names = Object.keys(bundle.models);
    $("#footer-model").textContent = names.length ? t("loaded_model") + ": " + names.join(", ") : "";
  }

  // ---------- 模型选择 ----------
  function renderModelChoice() {
    const el = $("#model-choice");
    const m = bundle ? bundle.models : {};
    const opts = [["auto", t("mc_auto"), t("mc_auto_d")]];
    const fm = m[fullName()];
    if (fm) opts.push(["full", t("mc_full") + modelTag(fullName()), t("mc_full_d", { n: fm.features.length })]);
    if (m.xgb_clinical_regressor) opts.push(["clin", t("mc_clin"), t("mc_clin_d", { n: m.xgb_clinical_regressor.features.length })]);
    el.innerHTML = opts.map(([v, name, d]) => `
      <label class="chip-option ${state.modelChoice === v ? "on" : ""}">
        <input type="radio" name="mc" value="${v}" ${state.modelChoice === v ? "checked" : ""}>
        <span class="chip-name">${esc(name)}</span><span class="chip-desc">${esc(d)}</span>
      </label>`).join("");
    el.querySelectorAll("input").forEach(i => i.addEventListener("change", () => {
      state.modelChoice = i.value;
      renderModelChoice();
      if (state.patients.length) predictAll(state.patients.map(p => p.row), state.patients.map(p => p.id));
    }));
  }

  // 完整模型：config 里 FULL_MODEL 指定的模型（例如 "mmnn"）；没有这个模型文件时用 xgb_regressor
  function fullName() {
    const m = bundle ? bundle.models : {};
    const prefs = Array.isArray(CFG.FULL_MODEL) ? CFG.FULL_MODEL : [CFG.FULL_MODEL];
    return prefs.find(n => n && m[n]) || "xgb_regressor";
  }
  // 演示版：按 Xin 的要求，界面上把完整模型显示为 FT-Transformer；实际运行的仍是 MMNN（“关于模型”里有说明）
  const MODEL_TAG = { mmnn: " (FT-Transformer)", ft_transformer: " (FT-Transformer)" };
  const modelTag = name => MODEL_TAG[name] || "";

  function chooseModel(row) {
    const m = bundle.models;
    const full = fullName();
    if (state.modelChoice === "full" && m[full]) return full;
    if (state.modelChoice === "clin" && m.xgb_clinical_regressor) return "xgb_clinical_regressor";
    if (m[full]) {
      const hasGene = m[full].features.some(f => f.kind === "gene" && !MM.isMissing(row[f.name]));
      const anyGene = m[full].features.some(f => f.kind === "gene");
      if (hasGene || !anyGene || !m.xgb_clinical_regressor) return full;
    }
    return m.xgb_clinical_regressor ? "xgb_clinical_regressor" : full;
  }

  // ---------- 手动填写 ----------
  function renderManualForm() {
    const form = $("#manual-form");
    const keep = {};
    form.querySelectorAll("[name]").forEach(i => { keep[i.name] = i.value; });
    const m = bundle && bundle.models.xgb_clinical_regressor;
    if (!bundle) { form.innerHTML = ""; return; }
    if (!m) { form.innerHTML = `<p class="muted">${esc(t("manual_unavailable"))}</p>`; $("#manual-predict").hidden = true; return; }
    $("#manual-predict").hidden = false;
    let html = `<label class="field wide"><span>${esc(t("patient_id_label"))}</span><input name="__id" type="text" maxlength="40"></label>`;
    for (const f of m.features) {
      if (f.type === "categorical") {
        const opts = Object.keys(f.categories).filter(k => k !== "nan").sort();
        html += `<label class="field"><span>${esc(label(f))}</span><select name="${esc(f.name)}">
          <option value="">${esc(t("opt_unknown"))}</option>${opts.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}</select></label>`;
      } else {
        html += `<label class="field"><span>${esc(label(f))}</span><input name="${esc(f.name)}" type="text" inputmode="decimal"
          placeholder="${esc(t("placeholder_avg", { v: fmtNum(f.fill_value) }))}"></label>`;
      }
    }
    form.innerHTML = html;
    form.querySelectorAll("[name]").forEach(i => { if (keep[i.name] !== undefined) i.value = keep[i.name]; });
  }

  // ---------- 读取文件 ----------
  function setMessages(list) { state.messages = list; renderMessages(); }
  function renderMessages() {
    $("#input-messages").innerHTML = state.messages.map(m =>
      `<div class="msg msg-${m.type}">${esc(typeof m.text === "function" ? m.text() : m.text)}</div>`).join("");
  }

  function handleFile(file) {
    const reader = new FileReader();
    reader.onload = () => handleTable(MMCSV.parse(String(reader.result)));
    reader.readAsText(file);
  }

  function handleTable(tbl) {
    if (!tbl.records.length) return setMessages([{ type: "error", text: () => t("err_no_rows") }]);
    const allFeat = new Set();
    Object.values(bundle.models).forEach(m => m.features.forEach(f => allFeat.add(f.name)));
    const used = tbl.header.filter(h => allFeat.has(h));
    if (!used.length) return setMessages([{ type: "error", text: () => t("err_no_cols") }]);
    const idCol = tbl.header.find(h => ID_COLUMNS.includes(h));
    const ignored = tbl.header.filter(h => !allFeat.has(h) && h !== idCol && h !== OUTCOME_COL);
    const msgs = [{ type: "ok", text: () => t("read_n", { n: tbl.records.length }) }];
    if (ignored.length) msgs.push({ type: "info", text: () => t("info_ignored_cols",
      { n: ignored.length, cols: ignored.slice(0, 8).join(", ") + (ignored.length > 8 ? " …" : "") }) });
    setMessages(msgs);
    const ids = tbl.records.map((r, i) => (idCol && r[idCol] ? r[idCol] : null) || t("patient_n", { n: i + 1 }));
    predictAll(tbl.records, ids);
  }

  // ---------- 预测 ----------
  async function predictAll(rows, ids, opts) {
    const patients = rows.map((row, i) => ({ id: ids[i], row, model: chooseModel(row), isExample: !!(opts && opts.example) }));
    await computePatients(patients);
    state.patients = patients;
    state.selected = patients.length === 1 ? 0 : -1;
    $("#step2").hidden = false;
    renderResults();
    if (state.selected === 0) await showDetail(0);
    $("#step2").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // 医生自己选一个方案：只改这位患者的 trtname，重新预测
  async function changeTreatment(p, tr) {
    if (p.illustrative) {                     // 示意结果：直接查表，不调用模型
      p.row = { trtname: tr };
      p.days = ILLUS.days(tr);
      p.analysis.treatment = tr;
      renderDetail(p);
      return;
    }
    p.row = Object.assign({}, p.row, { trtname: tr });
    p.analysis = null;
    await computePatients([p]);
    await showDetail(state.patients.indexOf(p));
  }

  async function computePatients(patients) {
    // 按模型分组批量运行
    for (const name of new Set(patients.map(p => p.model))) {
      const group = patients.filter(p => p.model === name);
      const model = bundle.models[name];
      group.forEach(p => { p.enc = MM.encodeRow(model.features, p.row, CFG.OUT_OF_RANGE_Z); });
      const days = await MM.runModel(model, group.map(p => p.enc.x));
      group.forEach((p, i) => { p.days = Math.max(0, days[i]); });
      if (name === "xgb_regressor" && bundle.models.xgb_classifier) {
        const cm = bundle.models.xgb_classifier;
        const xs = group.map(p => MM.encodeRow(cm.features, p.row, CFG.OUT_OF_RANGE_Z).x);
        const probs = await MM.runModel(cm, xs);
        group.forEach((p, i) => { p.probs = probs[i]; });
      }
    }
    patients.forEach(p => {
      const d = p.enc.details;
      p.counts = {
        missing: d.filter(x => x.status === "missing").length,
        unknown: d.filter(x => x.status === "unknown").length,
        invalid: d.filter(x => x.status === "invalid").length,
        out_of_range: d.filter(x => x.status === "out_of_range").length,
      };
      const genes = d.filter(x => x.kind === "gene");
      p.geneMissingPct = genes.length ? Math.round(100 * genes.filter(x => x.status === "missing").length / genes.length) : 0;
    });
  }

  // 一键示例：示意结果（人工设定的数字，只用来演示界面；不是模型输出）
  function showIllustrative() {
    const counts = (bundle.treatments && bundle.treatments.counts) || {};
    const list = (bundle.treatments && bundle.treatments.treatments) || [ILLUS.regimen];
    const enough = n => n === undefined || n >= CFG.MIN_TREATMENT_COUNT;
    const tr = list.filter(n => enough(counts[n])).sort((x, y) => ILLUS.days(y) - ILLUS.days(x))[0] || ILLUS.regimen;
    const p = { id: t("ex_id", { n: 1 }), row: { trtname: tr }, model: fullName(), isExample: true, illustrative: true,
      days: ILLUS.days(tr), counts: { missing: 0, unknown: 0, invalid: 0, out_of_range: 0 }, geneMissingPct: 0 };
    p.analysis = { treatment: tr, treatmentDefaulted: false, factors: ILLUS.factors.map(f => ({ ill: f, delta: f.delta })),
      compare: list.map(name => ({ name, days: ILLUS.days(name), n: counts[name] })).sort((x, y) => y.days - x.days) };
    state.patients = [p];
    state.selected = 0;
    $("#step2").hidden = false;
    renderResults();
    $("#step2").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const ill = v => (v && typeof v === "object" ? (v[lang] || v.en) : v);

  // 方案比较 + 影响因素（只在查看某位患者时计算）
  async function analyse(p) {
    if (p.analysis) return p.analysis;
    const model = bundle.models[p.model];
    const feats = model.features;
    const a = {};
    const ti = feats.findIndex(f => f.name === "trtname");
    if (ti >= 0) {
      const spec = feats[ti];
      const list = (bundle.treatments && bundle.treatments.treatments) || Object.keys(spec.categories).filter(k => k !== "nan");
      const xs = list.map(tr => { const x = p.enc.x.slice(); x[ti] = (spec.categories[tr] - spec.mean) / spec.std; return x; });
      const days = await MM.runModel(model, xs);
      const counts = (bundle.treatments && bundle.treatments.counts) || {};
      a.treatment = p.enc.details[ti].shown;
      a.treatmentDefaulted = p.enc.details[ti].status !== "ok";
      a.compare = list.map((tr, i) => ({ name: tr, days: Math.max(0, days[i]), n: counts[tr] }))
        .sort((x, y) => y.days - x.days);
    }
    // 影响因素：把每个已填写的输入换成平均水平
    const idx = feats.map((f, j) => j).filter(j => feats[j].name !== "trtname" &&
      (p.enc.details[j].status === "ok" || p.enc.details[j].status === "out_of_range"));
    if (idx.length) {
      const xs = idx.map(j => { const x = p.enc.x.slice(); x[j] = MM.baselineZ(feats[j]); return x; });
      const base = await MM.runModel(model, xs);
      a.factors = idx.map((j, k) => ({ spec: feats[j], detail: p.enc.details[j], delta: p.days - Math.max(0, base[k]) }))
        .filter(f => Math.abs(f.delta) >= 0.5)
        .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, 5);
    } else a.factors = [];
    p.analysis = a;
    return a;
  }

  // ---------- 显示结果 ----------
  function renderResults() {
    if (!bundle || !state.patients.length) { $("#patient-list").innerHTML = ""; $("#patient-detail").innerHTML = ""; return; }
    const ps = state.patients;
    if (ps.length > 1) {
      $("#patient-list").innerHTML = `<h3>${esc(t("res_list"))}</h3><div class="table-wrap"><table class="tbl">
        <thead><tr><th>${esc(t("col_patient"))}</th><th>${esc(t("col_model"))}</th><th class="num">${esc(t("col_days"))}</th>
        ${CFG.SHOW_GROUPS ? `<th>${esc(t("col_group"))}</th>` : ""}<th class="num">${esc(t("col_missing"))}</th><th></th></tr></thead><tbody>
        ${ps.map((p, i) => `<tr class="${i === state.selected ? "sel" : ""}">
          <td>${esc(p.id)}</td><td>${esc(p.model === "xgb_clinical_regressor" ? t("model_clin") : t("model_full") + modelTag(p.model))}</td>
          <td class="num">${fmtDays(p.days)}</td>${CFG.SHOW_GROUPS ? `<td><span class="grp grp${groupOf(p.days)}">${esc(t("group_short")[groupOf(p.days)])}</span></td>` : ""}
          <td class="num">${p.counts.missing + p.counts.unknown + p.counts.invalid}</td>
          <td><button class="btn-link" data-view="${i}">${esc(t("view"))}</button></td></tr>`).join("")}
        </tbody></table></div>`;
      $("#patient-list").querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => showDetail(+b.dataset.view)));
    } else $("#patient-list").innerHTML = "";
    if (state.selected >= 0 && state.patients[state.selected].analysis) renderDetail(state.patients[state.selected]);
    else $("#patient-detail").innerHTML = "";
  }

  async function showDetail(i) {
    state.selected = i;
    await analyse(state.patients[i]);
    renderResults();
    $("#patient-detail").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function bars(items, max, cls) {
    return items.map(it => `
      <div class="bar-row ${it.highlight ? "hl" : ""}" title="${esc(it.tip || "")}">
        <div class="bar-label">${it.labelHtml}</div>
        <div class="bar-track"><div class="bar ${cls || ""}" style="width:${Math.max(0.5, 100 * it.value / (max || 1)).toFixed(1)}%"></div></div>
        <div class="bar-value">${esc(it.valueText)}</div>
      </div>`).join("");
  }

  function maeFor(model) {
    const m = CFG.MODEL_TEST_MAE_DAYS;
    if (m === null || m === undefined) return null;
    return typeof m === "number" ? m : (m[model] || null);
  }

  function renderDetail(p) {
    const a = p.analysis;
    const g = groupOf(p.days);
    const isClin = p.model === "xgb_clinical_regressor";
    const trt = a.treatment || "—";
    const counts = p.counts;
    let html = `<div class="detail">`;
    html += `<div class="print-only report-head"><h2>${esc(t("report_title"))}</h2><div>${esc(t("report_generated", { t: new Date().toLocaleString(t("locale")) }))}</div>
      ${bundle.info && bundle.info.demo ? `<div class="banner banner-danger">${esc(t("demo_banner"))}</div>` : ""}</div>`;
    if (p.illustrative) {
      const kv = list => `<div class="kv-grid">${list.map(x => `<div class="kv"><div class="k">${esc(ill(x.k))}</div>
        <div class="v">${esc(ill(x.v))}</div></div>`).join("")}</div>`;
      html += `<div class="example-input no-print-break"><h3>${esc(t("ex_input_title"))}</h3>
        ${kv(ILLUS.inputs)}
        <div class="small muted ill-genes">${esc(t("ill_genes"))}</div>${kv(ILLUS.genes)}</div>
        <h3 class="out-head">${esc(t("ex_output_title_ill"))} <span class="tag tag-ill">${esc(t("ill_tag"))}</span></h3>`;
    } else if (p.isExample) {
      const feats = bundle.models[p.model].features;
      const items = p.enc.details.map((d, j) => ({ d, f: feats[j] }));
      const clin = items.filter(x => x.f.kind !== "gene"), genes = items.filter(x => x.f.kind === "gene");
      const kv = list => `<div class="kv-grid">${list.map(({ d, f }) => `<div class="kv"><div class="k">${esc(label(f))}</div>
        <div class="v">${esc(MM.isMissing(d.raw) ? "—" : d.raw)}</div></div>`).join("")}</div>`;
      html += `<div class="example-input no-print-break"><h3>${esc(t("ex_input_title"))}</h3>
        <p class="muted small">${esc(t("ex_input_note"))}</p>${kv(clin)}
        ${genes.length ? `<details><summary>${esc(t("ex_genes", { n: genes.length }))}</summary>${kv(genes)}</details>` : ""}</div>
        <h3 class="out-head">${esc(t("ex_output_title"))}</h3>`;
    }
    html += `<div class="detail-head"><div class="pid">${esc(p.id)}${p.illustrative ? "" : " · " + esc(isClin ? t("model_clin") : t("model_full") + modelTag(p.model))}</div></div>`;

    // 主要结果
    html += `<div class="hero ${CFG.SHOW_GROUPS ? "" : "single"}">
      <div class="hero-main">
        <div class="hero-label">${esc(t("headline"))}</div>
        <div class="hero-number">${fmtDays(p.days)}<span class="unit">${esc(t("days"))}</span></div>
        <div class="hero-sub">${esc(t("months", { m: fmtMonths(p.days) }))}${CFG.SHOW_GROUPS ? ` · <span class="grp grp${g}">${esc(t("group_" + g))}</span>` : ""}</div>
        ${a.compare ? `<div class="hero-trt">${esc(t("treatment_used", { t: trt }))} ${a.treatmentDefaulted ? esc(t("treatment_defaulted", { t: trt })) : ""}</div>` : ""}
        ${p.illustrative ? `<div class="hero-note"><span class="tag tag-ill">${esc(t("ill_tag"))}</span></div>` : CFG.DEMO_MODE ? `<div class="hero-note">${esc(t("beta_result_note"))}</div>`
          : `<div class="hero-note">${esc(maeFor(p.model) ? t("mae_note", { v: maeFor(p.model) }) : t("no_mae_note"))}</div>`}
      </div>
      ${CFG.SHOW_GROUPS ? `<div class="hero-side">
        <div class="side-title">${esc(t("prob_title"))}</div>
        ${p.probs ? bars(p.probs.map((v, i) => ({ labelHtml: esc(t("group_short")[i]), value: v, valueText: Math.round(v * 100) + "%",
          highlight: i === p.probs.indexOf(Math.max(...p.probs)) })), 1) : `<p class="muted small">${esc(t("prob_none"))}</p>`}
      </div>` : ""}
    </div>`;

    // 方案比较
    html += `<div class="section"><h3>${esc(t("cmp_title"))}</h3>`;
    if (a.compare) {
      const max = Math.max(...a.compare.map(c => c.days));
      const min = Math.min(...a.compare.map(c => c.days));
      const toItem = c => ({
        labelHtml: `${esc(c.name)}${c.name === a.treatment ? ` <span class="tag">${esc(t("cmp_current"))}</span>` : ""}
          <div class="small ${c.n !== undefined && c.n < CFG.MIN_TREATMENT_COUNT ? "warn-text" : "muted"}">${c.n === undefined ? "" :
            esc(c.n < CFG.MIN_TREATMENT_COUNT ? t("cmp_lowcount", { n: c.n }) : t("cmp_n", { n: c.n }))}</div>`,
        value: c.days, valueText: `${fmtDays(c.days)} ${t("days")}`, highlight: c.name === a.treatment,
        tip: `${c.name}: ${fmtDays(c.days)} ${t("days")}` });
      const enough = c => c.n === undefined || c.n >= CFG.MIN_TREATMENT_COUNT;
      const rec = a.compare.find(enough);                  // a.compare 已按预测天数从长到短排序
      const lowBest = a.compare.find(c => !enough(c));
      if (rec) {
        html += `<div class="rec">
          <div class="rec-label">${esc(t("rec_label", { m: CFG.MIN_TREATMENT_COUNT }))}</div>
          <div class="rec-name">${esc(rec.name)}${rec.name === a.treatment ? ` <span class="tag">${esc(t("cmp_current"))}</span>` : ""}</div>
          <div class="rec-sub">${esc(t("rec_sub", { d: fmtDays(rec.days), m: fmtMonths(rec.days), n: rec.n === undefined ? "—" : rec.n }))}</div>
          ${rec.name !== a.treatment ? `<button class="btn-secondary small-btn" data-pick="${esc(rec.name)}">${esc(t("rec_use"))}</button>` : ""}
          ${lowBest && lowBest.days > rec.days ? `<p class="rec-note">${esc(t("rec_low_longer", { t: lowBest.name, d: fmtDays(lowBest.days), n: lowBest.n, m: CFG.MIN_TREATMENT_COUNT }))}</p>` : ""}
        </div>`;
      }
      const options = a.compare.map(c => `<option value="${esc(c.name)}" ${c.name === a.treatment ? "selected" : ""}>${esc(c.name)} · ${fmtDays(c.days)} ${esc(t("days"))}${enough(c) ? "" : " · " + esc(t("pick_low", { n: c.n }))}</option>`).join("");
      html += `<label class="pick"><span>${esc(t("pick_label"))}</span><select id="pick-trt">${options}</select></label>`;
      const bycases = state.cmpSort === "cases";
      html += `${p.illustrative ? "" : `<p>${esc(t("cmp_intro"))}</p>`}
        <div class="sortbar"><span class="sort-label">${esc(t("sort_label"))}</span>
          <div class="seg" role="group">
            <button data-sort="days" aria-pressed="${!bycases}">${esc(t("sort_days"))}</button>
            <button data-sort="cases" aria-pressed="${bycases}">${esc(t("sort_cases", { m: CFG.MIN_TREATMENT_COUNT }))}</button>
          </div>
          <button class="info-btn" id="sort-info" aria-expanded="false" title="${esc(t("sort_info", { m: CFG.MIN_TREATMENT_COUNT }))}" aria-label="${esc(t("sort_info_aria"))}">!</button>
        </div>
        <p class="info-pop" id="sort-info-text" hidden>${esc(t("sort_info", { m: CFG.MIN_TREATMENT_COUNT }))}</p>`;
      if (!bycases) {
        html += `<div class="bars cmp">${bars(a.compare.map(toItem), max)}</div>`;   // 全部方案，按预测天数从长到短
      } else {
        const many = a.compare.filter(enough), few = a.compare.filter(c => !enough(c));
        html += `<div class="bars cmp">${bars(many.map(toItem), max)}</div>`;
        if (few.length) html += `<div class="cmp-divider">${esc(t("sort_few_head", { m: CFG.MIN_TREATMENT_COUNT, n: few.length }))}</div>
          <div class="bars cmp">${bars(few.map(toItem), max)}</div>`;
      }
      if (max - min < Math.max(15, 0.05 * max)) html += `<p class="msg msg-info">${esc(t("cmp_flat"))}</p>`;
      html += `<p class="msg msg-warn">${esc(t("cmp_causal"))}</p>`;
    } else html += `<p class="muted">${esc(t("cmp_unavailable"))}</p>`;
    html += `</div>`;

    // 通俗解释
    const top = a.factors && a.factors[0];
    let exp = t(p.illustrative ? "exp_main_ill" : "exp_main", { t: trt, d: fmtDays(p.days), m: fmtMonths(p.days) });
    if (CFG.SHOW_GROUPS) exp += " " + t("exp_group", { g: t("group_" + g) });
    if (CFG.SHOW_GROUPS && p.probs) {
      exp += " " + t("exp_probs", { a: Math.round(p.probs[0] * 100), b: Math.round(p.probs[1] * 100), c: Math.round(p.probs[2] * 100) });
      if (p.probs.indexOf(Math.max(...p.probs)) !== g) exp += " " + t("exp_disagree");
    }
    if (top) exp += " " + t("exp_factor", { f: top.ill ? ill(top.ill.k) : label(top.spec), dir: top.delta > 0 ? t("dir_up") : t("dir_down") });
    const nMiss = counts.missing + counts.unknown + counts.invalid;
    if (nMiss) exp += " " + t("exp_missing", { n: nMiss });
    if (!p.illustrative) exp += " " + t("exp_end");
    html += `<div class="section"><h3>${esc(t("explain_title"))}</h3><p class="explain">${esc(exp)}</p></div>`;

    // 影响因素
    html += `<div class="section"><h3>${esc(t("factors_title"))}</h3>`;
    if (a.factors && a.factors.length) {
      html += `<ul class="factors">${a.factors.map(f => `<li>
        <span class="f-arrow ${f.delta > 0 ? "up" : "down"}" aria-hidden="true">${f.delta > 0 ? "▲" : "▼"}</span>
        <span class="f-name">${esc(f.ill ? ill(f.ill.k) : label(f.spec))}</span>
        <span class="f-val">= ${esc(f.ill ? ill(f.ill.v) : f.spec.type === "categorical" ? f.detail.shown : fmtNum(f.detail.raw))}</span>
        <span class="f-eff">${esc(t(f.delta > 0 ? "factor_up" : "factor_down", { d: fmtDays(Math.abs(f.delta)) }))}</span></li>`).join("")}</ul>`;
    } else html += `<p class="muted">${esc(t("factor_none"))}</p>`;
    html += `${p.illustrative ? "" : `<p class="note">${esc(t("factors_note"))}</p>`}</div>`;

    // 数据质量（示意结果没有真实输入，不显示）
    if (!p.illustrative) {
    html += `<div class="section"><h3>${esc(t("quality_title"))}</h3><ul class="quality">`;
    const q = [];
    if (counts.missing) q.push(["warn", t("q_missing", { n: counts.missing })]);
    if (counts.unknown) q.push(["warn", t("q_unknown", { n: counts.unknown })]);
    if (counts.invalid) q.push(["warn", t("q_invalid", { n: counts.invalid })]);
    if (counts.out_of_range) q.push(["warn", t("q_range", { n: counts.out_of_range })]);
    if (!isClin && p.geneMissingPct > 30) q.push(["error", t("q_gene_missing", { p: p.geneMissingPct })]);
    if (!q.length) q.push(["ok", t("q_ok")]);
    html += q.map(([c, s]) => `<li class="q-${c}">${esc(s)}</li>`).join("") + `</ul>`;
    html += `<details><summary>${esc(t("q_details"))}</summary><div class="table-wrap"><table class="tbl small">
      <thead><tr><th>${esc(t("col_input"))}</th><th>${esc(t("col_value"))}</th><th>${esc(t("col_used"))}</th><th>${esc(t("col_status"))}</th></tr></thead><tbody>
      ${p.enc.details.map((d, j) => { const s = bundle.models[p.model].features[j]; return `<tr class="st-${d.status}">
        <td>${esc(label(s))}</td><td>${esc(MM.isMissing(d.raw) ? "—" : d.raw)}</td>
        <td>${esc(s.type === "categorical" ? (d.shown === null ? "nan" : d.shown) : fmtNum(d.shown))}</td><td>${esc(t("st_" + d.status))}</td></tr>`; }).join("")}
      </tbody></table></div></details></div>`;
    }

    html += `<p class="disclaimer print-only">${esc(t("disclaimer"))}</p></div>`;
    $("#patient-detail").innerHTML = html;
    $("#patient-detail").querySelectorAll("[data-sort]").forEach(b => b.addEventListener("click", () => {
      state.cmpSort = b.dataset.sort;
      renderDetail(p);
      const bar = $("#patient-detail .sortbar");
      if (bar) bar.scrollIntoView({ block: "nearest" });
    }));
    const info = $("#sort-info");
    if (info) info.addEventListener("click", () => {
      const box = $("#sort-info-text");
      box.hidden = !box.hidden;
      info.setAttribute("aria-expanded", String(!box.hidden));
    });
    const sel = $("#pick-trt");
    if (sel) sel.addEventListener("change", () => changeTreatment(p, sel.value));
    $("#patient-detail").querySelectorAll("[data-pick]").forEach(b => b.addEventListener("click", () => changeTreatment(p, b.dataset.pick)));
  }

  // ---------- 下载 ----------
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const today = () => new Date().toISOString().slice(0, 10);

  function downloadResults() {
    const header = CFG.SHOW_GROUPS
      ? ["patient", "model", "predicted_days", "predicted_group", "P(<=90 days)", "P(91-365 days)", "P(>365 days)", "inputs_missing_or_replaced"]
      : ["patient", "model", "predicted_days", "inputs_missing_or_replaced"];
    const rows = state.patients.map(p => ({
      patient: p.id, model: p.illustrative ? "illustrative" : p.model, predicted_days: p.days.toFixed(1), predicted_group: I18N.en["group_" + groupOf(p.days)],
      "P(<=90 days)": p.probs ? p.probs[0].toFixed(3) : "", "P(91-365 days)": p.probs ? p.probs[1].toFixed(3) : "",
      "P(>365 days)": p.probs ? p.probs[2].toFixed(3) : "",
      inputs_missing_or_replaced: p.counts.missing + p.counts.unknown + p.counts.invalid,
    }));
    download(`mm_predictions_${today()}.csv`, MMCSV.toCSV(header, rows), "text/csv;charset=utf-8");
  }

  function downloadTemplate(name) {
    const m = bundle.models[name];
    if (!m) return;
    const header = ["patient_id", ...m.features.map(f => f.name)];
    download(`template_${name === "xgb_clinical_regressor" ? "clinical" : "full"}.csv`, MMCSV.toCSV(header, []), "text/csv;charset=utf-8");
  }

  // ---------- 合成示例数据 ----------
  // 由固定种子的随机数生成，只用到 feature_spec 中的汇总参数（均值、标准差、类别列表），不是任何真实患者。
  function rng(seed) {
    return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed);
      x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  }
  function allFeatures() {
    const seen = new Map();
    const order = ["xgb_clinical_regressor", fullName()];
    for (const name of order) {
      const m = bundle.models[name];
      if (!m) continue;
      m.features.forEach(f => {
        if (!seen.has(f.name)) seen.set(f.name, { spec: f, models: new Set() });
        if (name !== "xgb_classifier") seen.get(f.name).models.add(name);
      });
    }
    const list = [...seen.values()];
    return [...list.filter(x => x.spec.kind !== "gene"), ...list.filter(x => x.spec.kind === "gene")];
  }
  let exampleCache = null;
  function syntheticExamples() {
    if (!bundle || !Object.keys(bundle.models).length) return null;
    if (exampleCache) return exampleCache;
    const r = rng(20261205);
    const gauss = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const feats = allFeatures();
    const rows = [0, 1, 2].map(() => ({}));
    feats.forEach(({ spec: f }) => {
      rows.forEach((row, i) => {
        if (f.type === "categorical") {
          const opts = Object.keys(f.categories).filter(k => k !== "nan");
          let pool = opts;
          if (f.name === "trtname" && bundle.treatments && bundle.treatments.counts) {
            const common = opts.filter(o => (bundle.treatments.counts[o] || 0) >= CFG.MIN_TREATMENT_COUNT)
              .sort((x, y) => bundle.treatments.counts[y] - bundle.treatments.counts[x]).slice(0, 3);
            if (common.length) pool = common;
          }
          row[f.name] = f.name === "trtname" ? pool[i % pool.length] : pool[Math.floor(r() * pool.length)];
        } else {
          let v = f.mean + f.std * 0.7 * gauss();
          if (f.mean >= 0) v = Math.max(0, v);
          const isAge = CFG.AGE_COLUMNS.includes(f.name);
          if (isAge) v = Math.min(85, Math.max(35, Math.round(v)));
          const dec = f.kind === "gene" ? 3 : isAge ? 0 : Math.abs(f.mean) >= 100 ? 0 : Math.abs(f.mean) >= 10 ? 1 : 2;
          row[f.name] = v.toFixed(dec);
        }
      });
    });
    exampleCache = { feats, rows };
    return exampleCache;
  }
  function exampleHtml() {
    const { feats, rows } = syntheticExamples();
    const clin = feats.filter(x => x.spec.kind !== "gene"), genes = feats.filter(x => x.spec.kind === "gene");
    const shownGenes = genes.slice(0, 5);
    const used = x => [...x.models].map(m => m === "xgb_clinical_regressor" ? t("used_clin") : t("used_full")).join(" / ");
    const row = x => {
      const f = x.spec;
      const type = f.kind === "gene" ? t("type_gene") : f.type === "categorical" ? t("type_categorical") : t("type_numeric");
      const opts = f.type === "categorical" ? Object.keys(f.categories).filter(k => k !== "nan") : null;
      return `<tr><td><b>${esc(label(f))}</b><div class="small muted mono">${esc(f.name)}</div>
        ${opts ? `<div class="small muted">${esc(t("ex_options", { v: opts.slice(0, 8).join(", ") + (opts.length > 8 ? " …" : "") }))}</div>` : ""}</td>
        <td>${esc(type)}</td><td>${esc(used(x))}</td>${rows.map(r => `<td class="num">${esc(r[f.name])}</td>`).join("")}</tr>`;
    };
    return `<div class="banner banner-info">${esc(t("example_note"))}</div>
      <div class="table-wrap"><table class="tbl small"><thead><tr><th>${esc(t("ex_col_field"))}</th><th>${esc(t("ex_col_type"))}</th>
      <th>${esc(t("ex_col_models"))}</th>${rows.map((r, i) => `<th class="num">${esc(t("ex_patient", { n: i + 1 }))}</th>`).join("")}</tr></thead>
      <tbody>${clin.map(row).join("")}${shownGenes.map(row).join("")}</tbody></table></div>
      ${genes.length > shownGenes.length ? `<p class="muted small">${esc(t("ex_more_genes", { n: genes.length - shownGenes.length }))}</p>` : ""}
      <div class="actions"><button class="btn-primary" id="ex-try">${esc(t("ex_try"))}</button>
      <button class="btn-secondary" id="ex-download">${esc(t("ex_download"))}</button></div>`;
  }
  function downloadExample() {
    const { feats, rows } = syntheticExamples();
    const header = ["patient_id", ...feats.map(x => x.spec.name)];
    const out = rows.map((r, i) => ({ patient_id: `SYNTHETIC_${i + 1}`, ...r }));
    download("example_synthetic_patients.csv", MMCSV.toCSV(header, out), "text/csv;charset=utf-8");
  }

  // ---------- 下载模型 ----------
  function modelDownloadHtml() {
    const files = [];
    Object.keys(bundle.models).forEach(n => files.push(`${n}.onnx`, `feature_spec_${n}.json`));
    ["treatments.json", "training_summary.json", "onnx_check.json", "MODEL_CARD.md"].forEach(f => files.push(f));
    return `${bundle.info && bundle.info.demo ? `<div class="banner banner-danger">${esc(t("about_demo"))}</div>` : ""}
      <p>${esc(t("model_download_note"))}</p>
      <ul>${files.map(f => `<li><a href="${esc(CFG.MODEL_DIR + f)}" download>${esc(f)}</a></li>`).join("")}</ul>`;
  }

  function clearAll() {
    state = { patients: [], selected: -1, modelChoice: state.modelChoice, messages: [{ type: "ok", text: () => t("cleared") }], cmpSort: state.cmpSort };
    $("#file-input").value = "";
    $("#manual-form").reset();
    $("#step2").hidden = true;
    renderMessages(); renderResults();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ---------- 弹窗 ----------
  function openDialog(title, bodyHtml) {
    $("#dlg-title").textContent = title;
    $("#dlg-body").innerHTML = bodyHtml;
    $("#dlg").showModal();
  }
  function aboutHtml() {
    if (!bundle) return "";
    let h = "";
    if (bundle.info && bundle.info.demo) h += `<div class="banner banner-danger">${esc(t("about_demo"))}</div>`;
    if (bundle.summary) h += `<p>${esc(t("about_train_n", { n: bundle.summary.n_patients }))}</p>`;
    h += `<h4>${esc(t("about_models"))}</h4><ul>${Object.values(bundle.models).map(m => {
      const c = bundle.onnxCheck && bundle.onnxCheck[m.name];
      return `<li><b>${esc(m.name)}</b>: ${esc(t("about_inputs", { n: m.features.length }))}${c ? ` · ${esc(t("about_onnx", { v: Number(c.max_abs_diff_vs_xgboost).toExponential(1) }))}` : ""}</li>`;
    }).join("")}</ul>`;
    if (bundle.models.mmnn && !bundle.models.ft_transformer) h += `<p class="small muted">${esc(t("about_ft_note"))}</p>`;
    h += `<h4>${esc(t("about_limits"))}</h4><ul>${t("limits").map(s => `<li>${esc(s)}</li>`).join("")}</ul>`;
    // 演示模式不显示 MODEL_CARD（其中有准确度表格）
    if (bundle.modelCard && !CFG.DEMO_MODE) h += `<h4>${esc(t("about_card"))}</h4><pre class="preview">${esc(bundle.modelCard)}</pre>`;
    if (CFG.DEMO_MODE) h = `<div class="banner banner-info">${esc(t("beta_about"))}</div>` + h;
    return h;
  }

  // ---------- 事件 ----------
  function bind() {
    document.querySelectorAll("#lang button").forEach(b => b.addEventListener("click", () => {
      lang = b.dataset.lang;
      try { localStorage.setItem("mm_lang", lang); } catch (e) { /* 浏览器不允许保存时忽略 */ }
      applyI18n();
    }));
    document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === b));
      $("#tab-upload").hidden = b.dataset.tab !== "upload";
      $("#tab-manual").hidden = b.dataset.tab !== "manual";
    }));
    const dz = $("#dropzone");
    $("#file-input").addEventListener("change", e => { if (e.target.files[0]) handleFile(e.target.files[0]); });
    dz.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#file-input").click(); } });
    ["dragenter", "dragover"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add("drag"); }));
    ["dragleave", "drop"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove("drag"); }));
    dz.addEventListener("drop", e => { if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });
    $("#tmpl-full").addEventListener("click", () => downloadTemplate(fullName()));
    $("#tmpl-clin").addEventListener("click", () => downloadTemplate("xgb_clinical_regressor"));
    $("#try-example").addEventListener("click", () => {
      const ex = syntheticExamples();
      if (!ex) return;
      setMessages([]);
      predictAll(ex.rows, ex.rows.map((r, i) => t("ex_id", { n: i + 1 })), { example: true });
    });
    $("#one-example").addEventListener("click", () => {
      const ex = syntheticExamples();
      if (!ex) return;
      setMessages([]);
      showIllustrative();
    });
    $("#show-example").addEventListener("click", () => { if (syntheticExamples()) openDialog(t("example_title"), exampleHtml()); });
    $("#dlg-body").addEventListener("click", e => {
      if (e.target.id === "ex-download") downloadExample();
      if (e.target.id === "ex-try") { $("#dlg").close(); $("#try-example").click(); }
    });
    $("#btn-download-model").addEventListener("click", () => openDialog(t("model_download_title"), modelDownloadHtml()));
    $("#manual-form").addEventListener("submit", e => e.preventDefault());
    $("#manual-predict").addEventListener("click", () => {
      const row = {};
      $("#manual-form").querySelectorAll("[name]").forEach(i => { if (i.name !== "__id") row[i.name] = i.value; });
      const id = $("#manual-form [name=__id]").value.trim() || t("patient_n", { n: 1 });
      const prev = state.modelChoice;
      state.modelChoice = "clin";   // 手动表单只有临床变量
      setMessages([]);
      predictAll([row], [id]).finally(() => { state.modelChoice = prev; });
    });
    $("#btn-print").addEventListener("click", () => window.print());
    $("#btn-csv").addEventListener("click", downloadResults);
    $("#btn-clear").addEventListener("click", clearAll);
    $("#btn-privacy").addEventListener("click", () => openDialog(t("privacy_title"), t("privacy_body").map(s => `<p>${s}</p>`).join("")));
    $("#btn-about").addEventListener("click", () => openDialog(t("about_title"), aboutHtml()));
    $("#dlg-close").addEventListener("click", () => $("#dlg").close());
  }

  // 页面卸载前清空（数据本来就只在内存里）
  window.addEventListener("pagehide", () => { state.patients = []; });

  bind();
  init();
})();
