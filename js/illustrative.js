/* 一键示例用的"示意结果"：数字是人工设定的，只用来演示界面长什么样，不是模型算出来的。
   变量取自论文（ASH 2025 摘要）点名的临床变量和基因。医生上传自己的数据时，网站仍用真实模型计算。 */
window.MM_ILLUS = (function () {
  const L = (zh, en, es) => ({ zh, en, es });
  const inputs = [
    { k: L("骨髓浆细胞比例", "Bone marrow plasma cells", "Células plasmáticas en médula ósea"), v: "45 %" },
    { k: L("血清 Ig λ 轻链", "Serum Ig λ light chain", "Cadena ligera λ sérica"), v: "260 mg/L" },
    { k: L("血糖", "Glucose", "Glucosa"), v: "105 mg/dL" },
    { k: L("R-ISS 分期", "R-ISS stage", "Estadio R-ISS"), v: "II" },
    { k: L("性别", "Sex", "Sexo"), v: L("女", "Female", "Mujer") },
  ];
  const hi = L("高", "High", "Alta"), mid = L("中等", "Average", "Media"), lo = L("低", "Low", "Baja");
  const genes = [
    { k: L("SLAMF1", "SLAMF1", "SLAMF1"), v: hi },
    { k: L("CDK4", "CDK4", "CDK4"), v: hi },
    { k: L("MYB", "MYB", "MYB"), v: mid },
    { k: L("NUAK1 (ARK5)", "NUAK1 (ARK5)", "NUAK1 (ARK5)"), v: hi },
    { k: L("FOXP3", "FOXP3", "FOXP3"), v: lo },
  ];
  const factors = [
    { k: inputs[0].k, v: "45 %", delta: -64 },
    { k: inputs[3].k, v: "II", delta: -41 },
    { k: genes[0].k, v: hi, delta: -33 },
    { k: genes[1].k, v: hi, delta: -27 },
    { k: genes[4].k, v: lo, delta: 19 },
  ];
  const regimen = "Bortezomib/Lenalidomide/Dexamethasone";
  const DRUG = { Bortezomib: 60, Lenalidomide: 110, Carfilzomib: 90, Daratumumab: 170, Thalidomide: 35,
    Dexamethasone: 20, Cyclophosphamide: 15, Melphalan: 10, Prednisone: 5, Methylprednisolone: 5,
    Bendamustine: 10, Doxorubicin: 10, "Liposomal doxorubicin": 10 };
  const days = tr => 160 + String(tr).split("/").reduce((s, d) => s + (DRUG[d.trim()] || 0), 0);
  return { inputs, genes, factors, regimen, days };
})();
