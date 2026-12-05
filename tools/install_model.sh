#!/bin/bash
# 把模型管线第 4 步的输出装进网站。
# 用法：bash tools/install_model.sh  /path/to/mm_model_pipeline/output/4_website_bundle
# 注意：不会复制 input_template_*.csv —— 这两个文件里有训练数据中 3 位真实患者的数据，不能放到网站上。
set -e
SRC="$1"
DST="$(cd "$(dirname "$0")/.." && pwd)/model"
if [ -z "$SRC" ] || [ ! -f "$SRC/feature_spec_xgb_regressor.json" -a ! -f "$SRC/feature_spec_xgb_clinical_regressor.json" ]; then
  echo "用法: bash tools/install_model.sh <4_website_bundle 文件夹>"; exit 1
fi
mkdir -p "$DST"
rm -f "$DST"/*.onnx "$DST"/feature_spec_*.json "$DST"/bundle_info.json   # 删除旧模型和“测试模型”标记
for f in "$SRC"/*.onnx "$SRC"/feature_spec_*.json "$SRC"/treatments.json "$SRC"/training_summary.json "$SRC"/onnx_check.json "$SRC"/MODEL_CARD.md; do
  [ -f "$f" ] && cp "$f" "$DST/" && echo "copied $(basename "$f")"
done
echo '{"demo": false}' > "$DST/bundle_info.json"
echo "完成。刷新网页即可使用新模型。"
echo "请同时更新 js/config.js 里的 MODEL_TEST_MAE_DAYS（见 model/MODEL_CARD.md 的测试集 MAE）。"
