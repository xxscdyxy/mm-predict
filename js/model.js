/*
 * 模型加载、预处理、推理。全部在浏览器里运行，不向任何服务器发送患者数据。
 * 预处理与 mm_model_pipeline/src/common.py 的 apply_feature_spec() 完全对应：
 *   数值：缺失/无法解析 -> fill_value；  类别：文本 -> categories 编码（缺失 -> "nan"，没见过 -> unknown_category_maps_to）
 *   然后 (值 - mean) / std，按 features 顺序组成 float32 向量。
 */
(function () {
  "use strict";

  // 与 pandas.read_csv 默认识别为缺失值的文本一致
  const NA_STRINGS = new Set(["", "#N/A", "#N/A N/A", "#NA", "-1.#IND", "-1.#QNAN", "-NaN", "-nan",
    "1.#IND", "1.#QNAN", "<NA>", "N/A", "NA", "NULL", "NaN", "None", "n/a", "nan", "null"]);

  function isMissing(v) {
    if (v === undefined || v === null) return true;
    if (typeof v === "number") return !Number.isFinite(v);
    return NA_STRINGS.has(String(v).trim());
  }

  function parseNumber(v) {
    if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
    const s = String(v).trim().replace(/,/g, "");
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return NaN;
    return Number(s);
  }

  // 类别匹配：先精确匹配，再忽略大小写/空格，再按数值相等（"1" 与 "1.0"）
  function matchCategory(cats, raw) {
    const s = String(raw).trim();
    if (Object.prototype.hasOwnProperty.call(cats, s)) return s;
    const lower = s.toLowerCase();
    for (const k of Object.keys(cats)) if (k.trim().toLowerCase() === lower) return k;
    const n = parseNumber(s);
    if (!Number.isNaN(n)) for (const k of Object.keys(cats)) if (parseNumber(k) === n) return k;
    return null;
  }

  /**
   * 把一个特征的原始值转换成模型输入。
   * 返回 { z, status, shown }：status = ok | missing | unknown | invalid | out_of_range
   */
  function encodeFeature(spec, raw, zLimit) {
    let code, status = "ok", shown = raw;
    if (spec.type === "categorical") {
      const cats = spec.categories;
      if (isMissing(raw)) {
        status = "missing";
        const key = Object.prototype.hasOwnProperty.call(cats, "nan") ? "nan" : spec.unknown_category_maps_to;
        code = cats[key];
        shown = key === "nan" ? null : key;
      } else {
        const key = matchCategory(cats, raw);
        if (key === null) {
          status = "unknown";
          code = cats[spec.unknown_category_maps_to];
          shown = spec.unknown_category_maps_to;
        } else {
          code = cats[key];
          shown = key;
        }
      }
    } else {
      if (isMissing(raw)) {
        status = "missing"; code = spec.fill_value; shown = spec.fill_value;
      } else {
        const n = parseNumber(raw);
        if (Number.isNaN(n)) { status = "invalid"; code = spec.fill_value; shown = spec.fill_value; }
        else code = n;
      }
    }
    const z = (code - spec.mean) / spec.std;
    if (status === "ok" && spec.type !== "categorical" && Math.abs(z) > zLimit) status = "out_of_range";
    return { z, status, shown };
  }

  // “平均患者”的值：数值用 fill_value，类别用最常见类别
  function baselineZ(spec) {
    const code = spec.type === "categorical" ? spec.categories[spec.unknown_category_maps_to] : spec.fill_value;
    return (code - spec.mean) / spec.std;
  }

  function encodeRow(features, row, zLimit) {
    const x = new Float32Array(features.length);
    const details = features.map((s, j) => {
      const e = encodeFeature(s, row[s.name], zLimit);
      x[j] = e.z;
      return { name: s.name, kind: s.kind, type: s.type, gene_symbol: s.gene_symbol,
               raw: row[s.name], ...e };
    });
    return { x, details };
  }

  async function fetchJSON(url) {
    try {
      const r = await fetch(url, { cache: "no-cache" });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }
  async function fetchText(url) {
    try {
      const r = await fetch(url, { cache: "no-cache" });
      return r.ok ? await r.text() : null;
    } catch (e) { return null; }
  }

  const MODEL_NAMES = ["ft_transformer", "mmnn", "xgb_regressor", "xgb_classifier", "xgb_clinical_regressor"];

  async function loadBundle(dir) {
    ort.env.wasm.wasmPaths = new URL("vendor/ort/", location.href).href;
    ort.env.wasm.numThreads = 1;      // 不依赖跨源隔离，兼容性最好；模型很小，单线程已足够快
    ort.env.wasm.proxy = false;
    const bundle = { models: {}, errors: [] };
    for (const name of MODEL_NAMES) {
      const spec = await fetchJSON(`${dir}feature_spec_${name}.json`);
      if (!spec) continue;
      try {
        const session = await ort.InferenceSession.create(`${dir}${name}.onnx`,
          { executionProviders: ["wasm"] });
        bundle.models[name] = { name, spec, features: spec.features, session };
      } catch (e) {
        bundle.errors.push(`${name}: ${e.message || e}`);
      }
    }
    bundle.treatments = await fetchJSON(`${dir}treatments.json`);
    bundle.summary = await fetchJSON(`${dir}training_summary.json`);
    bundle.info = await fetchJSON(`${dir}bundle_info.json`);
    bundle.onnxCheck = await fetchJSON(`${dir}onnx_check.json`);
    bundle.modelCard = await fetchText(`${dir}MODEL_CARD.md`);
    return bundle;
  }

  async function runModel(model, xs) {
    const n = xs.length, p = model.features.length;
    const data = new Float32Array(n * p);
    xs.forEach((x, i) => data.set(x, i * p));
    const input = new ort.Tensor("float32", data, [n, p]);
    const out = await model.session.run({ [model.session.inputNames[0]]: input });
    if (model.spec.task && model.spec.task.startsWith("classification")) {
      const name = model.session.outputNames.find(o => /prob/i.test(o)) || model.session.outputNames[1];
      const t = out[name];
      const k = t.dims[1];
      const probs = [];
      for (let i = 0; i < n; i++) probs.push(Array.from(t.data.slice(i * k, (i + 1) * k)));
      return probs;
    }
    const t = out[model.session.outputNames[0]];
    return Array.from(t.data).map(Number);
  }

  window.MM = { isMissing, parseNumber, encodeFeature, encodeRow, baselineZ, loadBundle, runModel };
})();
