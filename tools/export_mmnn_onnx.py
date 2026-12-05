"""
把 MMNN 神经网络（mm_model_pipeline 第 3 步保存的 mmnn.keras 或 mmnn.h5）转换成网站用的 ONNX。

不需要 TensorFlow：直接从模型文件里读出权重（只要有 numpy、h5py、onnx），
按 common.build_multimodal_nn 的结构重建：
    基因 -> Dense(128, relu) ┐
                              ├ Concat -> Dense(64, relu) -> Dense(1) -> × 365 = 天数
    临床 -> Dense(32, relu)  ┘
网站的输入是一个向量，顺序 = feature_spec_mmnn.json 的 features（先基因、后临床），ONNX 内部再拆成两部分。

用法：
  python export_mmnn_onnx.py  mmnn.keras  feature_spec_mmnn.json  输出文件夹  [--scale 365]
输出：xgb 以外新增两个文件：mmnn.onnx、feature_spec_mmnn.json（task=regression_days）
"""
import argparse
import io
import json
import os
import zipfile

import h5py
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper


def read_weights(path):
    """返回模型文件里所有 2 维（kernel）和 1 维（bias）数组，按文件中的顺序。"""
    if zipfile.is_zipfile(path):                       # .keras（Keras 3 / TF ≥ 2.13 的格式）
        z = zipfile.ZipFile(path)
        name = [n for n in z.namelist() if n.endswith(".h5")][0]
        f = h5py.File(io.BytesIO(z.read(name)), "r")
    else:                                              # 旧的 .h5
        f = h5py.File(path, "r")
    arrays = []
    f.visititems(lambda n, o: arrays.append((n, np.array(o))) if isinstance(o, h5py.Dataset) else None)
    return arrays


def find_dense(arrays, n_in, n_out):
    """按形状找到一层 Dense 的 kernel 和 bias（kernel 形状 (n_in, n_out)，bias 形状 (n_out,)，在同一层组里）。"""
    for name, a in arrays:
        if a.ndim == 2 and a.shape == (n_in, n_out) and "optimizer" not in name:
            group = name.rsplit("/", 1)[0]
            for name2, b in arrays:
                if name2.rsplit("/", 1)[0] == group and b.ndim == 1 and b.shape == (n_out,):
                    return a.astype(np.float32), b.astype(np.float32)
    raise ValueError(f"找不到形状为 ({n_in}, {n_out}) 的 Dense 层")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("model")
    ap.add_argument("spec")
    ap.add_argument("out_dir")
    ap.add_argument("--scale", type=float, default=365.0)
    a = ap.parse_args()

    spec = json.load(open(a.spec))
    feats = spec["features"]
    n_gene = sum(f["kind"] == "gene" for f in feats)
    n_clin = len(feats) - n_gene
    assert all(f["kind"] == "gene" for f in feats[:n_gene]), "features 必须先基因、后临床"
    arrays = read_weights(a.model)

    W1g, b1g = find_dense(arrays, n_gene, 128) if n_gene else (None, None)
    W1c, b1c = find_dense(arrays, n_clin, 32)
    W2, b2 = find_dense(arrays, (128 if n_gene else 0) + 32, 64)
    W3, b3 = find_dense(arrays, 64, 1)

    init, nodes = [], []
    def const(name, arr):
        init.append(numpy_helper.from_array(np.asarray(arr), name))
        return name
    def dense(x, W, b, name, relu):
        nodes.append(helper.make_node("MatMul", [x, const(name + "_W", W)], [name + "_mm"]))
        nodes.append(helper.make_node("Add", [name + "_mm", const(name + "_b", b)], [name + ("_pre" if relu else "")]))
        if relu:
            nodes.append(helper.make_node("Relu", [name + "_pre"], [name]))
        return name

    if n_gene:
        nodes.append(helper.make_node("Split", ["input", const("split_sizes", np.array([n_gene, n_clin], np.int64))],
                                      ["x_gene", "x_clin"], axis=1))
        hg = dense("x_gene", W1g, b1g, "h_gene", True)
        hc = dense("x_clin", W1c, b1c, "h_clin", True)
        nodes.append(helper.make_node("Concat", [hg, hc], ["h_cat"], axis=1))
        h = "h_cat"
    else:
        h = dense("input", W1c, b1c, "h_clin", True)
    h2 = dense(h, W2, b2, "h2", True)
    y = dense(h2, W3, b3, "y_scaled", False)
    nodes.append(helper.make_node("Mul", [y, const("scale", np.array([a.scale], np.float32))], ["variable"]))

    graph = helper.make_graph(nodes, "mmnn",
                              [helper.make_tensor_value_info("input", TensorProto.FLOAT, [None, len(feats)])],
                              [helper.make_tensor_value_info("variable", TensorProto.FLOAT, [None, 1])], init)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)], producer_name="export_mmnn_onnx")
    model.ir_version = 8               # 兼容 onnxruntime / onnxruntime-web
    onnx.checker.check_model(model)
    os.makedirs(a.out_dir, exist_ok=True)
    onnx.save(model, os.path.join(a.out_dir, "mmnn.onnx"))
    spec = dict(spec, model="mmnn", task="regression_days",
                note=f"MMNN neural network; ONNX output already multiplied by {a.scale} = days")
    json.dump(spec, open(os.path.join(a.out_dir, "feature_spec_mmnn.json"), "w"), indent=2, ensure_ascii=False)
    print(f"saved mmnn.onnx ({n_gene} gene + {n_clin} clinical inputs)")


if __name__ == "__main__":
    main()
