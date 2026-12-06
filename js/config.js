/*
 * 网站设置 / Site settings
 * 修改这里即可，不需要改其他代码。
 */
window.MM_CONFIG = {
  // 模型文件所在文件夹（相对于 index.html）
  MODEL_DIR: "model/",

  // 测试版 / 演示模式：页面顶部显示“测试版本”，不显示任何准确度数字，并突出“邀请贡献数据”。
  // 正式版上线时改为 false。
  DEMO_MODE: true,

  // “完整模型”（基因 + 临床）用哪一个：
  //   "mmnn"          = MMNN 神经网络（需要 model/mmnn.onnx，用 tools/export_mmnn_onnx.py 生成）
  //   "xgb_regressor" = XGBoost
  // 指定的模型文件不存在时自动用 XGBoost。只有 XGBoost 有“三组概率”，用 MMNN 时不显示概率。
  // “仅临床模型”目前只有 XGBoost 版本。
  //   "ft_transformer" = FT-Transformer（需要 model/ft_transformer.onnx，由管线第 6 步生成）
  //   可以写成列表，按顺序用第一个存在的模型
  FULL_MODEL: ["ft_transformer", "mmnn"],

  // 是否显示“三组结果”（≤90 / 91–365 / >365 天）的分组和分类概率。false = 只显示预测天数。
  SHOW_GROUPS: false,

  // 研究数据接收地址。留空 = 不会向任何服务器发送数据；
  // 医生选择“分享”时，只会在本机生成一个去标识化文件，由医生自己决定是否发送。
  // 如果以后建立了研究服务器，在这里填写 https 地址，并同时在 index.html 的
  // Content-Security-Policy 的 connect-src 里加入同一个地址，否则浏览器会拦截。
  SHARE_ENDPOINT: "",

  // 研究团队联系方式（医生撤回数据或提问用），例如 "mm-research@your-university.edu"。
  // 会显示在数据贡献同意书下方。留空则显示“尚未设置”。
  RESEARCH_CONTACT: "",

  // 页面底部“欢迎帮助我们改进”卡片里的联系邮箱
  CONTACT_EMAIL: "xinyi.yang0206@gmail.com",

  // 交叉验证（第 2 步，测试集）的平均绝对误差 MAE（天），每个模型一个数字。
  // 来自 model/MODEL_CARD.md 的表格：XGBoost_Top146 -> xgb_regressor，XGBoost_Clinical_Top20 -> xgb_clinical_regressor。
  // 结果页会显示“平均误差约 ±X 天”。换模型后请更新；不知道就写 null，网站不会显示误差。
  MODEL_TEST_MAE_DAYS: { xgb_regressor: 356, xgb_clinical_regressor: 344 },

  // 某个治疗方案在训练数据中的患者数少于这个数时，提示“样本少，结果不可靠”
  MIN_TREATMENT_COUNT: 30,

  // 标准化后的数值超过这个绝对值时，提示“超出训练数据常见范围”
  OUT_OF_RANGE_Z: 4,

  // 用于分享时的年龄处理：年龄 >= 这个值的一律写成这个值（HIPAA 去标识化规则：90 岁以上合并）
  AGE_CAP: 90,
  AGE_COLUMNS: ["D_PT_age", "DEMOG_PATIENTAGE"],
};
