# 把网站发布到 GitHub Pages（医生打开网址就能用，不用下载任何东西）

发布后，医生只要在浏览器打开一个网址，例如 `https://你的用户名.github.io/mm-predict/`，不需要安装或下载。

**患者数据仍然不会上传**：GitHub 只负责把网页文件和模型文件发给医生的浏览器；之后上传文件、预测、方案比较都在医生自己的浏览器里完成。GitHub 收不到任何患者数据。医生可以自己验证：页面打开后断网，预测照样能用。

---

## 发布前你需要先决定的事（重要）

1. **模型文件会公开。** GitHub Pages 上的文件任何人都能下载，包括 `model/` 里的 `.onnx` 模型和 `feature_spec_*.json`（每个变量的均值、标准差、类别列表、训练患者数）。
   - XGBoost 模型里保存的是“树”：分裂点是训练数据中出现过的数值，叶子的值是一小群训练患者结果的平均值。这不是原始数据，但理论上会泄露一点训练数据的信息（叶子里患者越少，泄露越多）。
   - **CoMMpass 数据的使用协议**：请确认协议是否允许公开发布用这些数据训练出来的模型。我不知道协议的具体条款，这一点需要你去查协议原文，或问 MMRF / 你的导师 / 伦理委员会。
2. **仓库需要是公开的。** 免费的 GitHub 账号只能用公开仓库开 Pages（私有仓库开 Pages 需要付费的 GitHub Pro）。而且即使仓库是私有的，发布出来的网站本身仍然是公开的，模型文件照样能被下载（只有企业版 GitHub Enterprise Cloud 才能让网站只给指定的人看）。所以“模型公开”这件事，用 GitHub Pages 是避免不了的。参考：[What is GitHub Pages?](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)、[私有发布的 Pages 网站（企业版）](https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/about-privately-published-github-pages-sites)
3. **测试模型。** 在真实模型准备好之前，可以先用模拟数据的测试模型发布，让别人试用界面。页面顶部会一直显示红色的“测试模型，结果没有医学意义”。
4. **用途声明。** 一个公开的、给医生看治疗预测的网站，在一些国家/地区可能被看作“临床决策支持软件”。正式推广前，建议问一下所在机构是否需要标注“仅供研究使用”或做其他审批。

---

## 第一次发布（大约 10 分钟，只做一次）

### 1. 注册 / 登录 GitHub
打开 https://github.com ，没有账号就注册一个。

### 2. 新建仓库
- 右上角 “+” → **New repository**
- Repository name：例如 `mm-predict`（这个名字会出现在网址里）
- 选 **Public**
- 不要勾选 “Add a README”
- 点 **Create repository**

### 3. 上传网站文件
**方法 A：网页上传（最简单，不用装软件）**
1. 在新仓库页面点 **uploading an existing file**
2. 把 `website` 文件夹**里面的所有内容**拖进去（是里面的文件，不是 website 这个文件夹本身；`index.html` 要在仓库最外层）
3. 注意：网页拖拽可能会漏掉以 `.` 开头的隐藏文件夹 `.github`。如果漏了，用下面第 4 步的“方法二”。
4. 点 **Commit changes**

**方法 B：命令行（会用 git 的话）**
```bash
cd website
git init
git add .
git commit -m "First version of the website"
git branch -M main
git remote add origin https://github.com/你的用户名/mm-predict.git
git push -u origin main
```

### 4. 打开 GitHub Pages
仓库页面 → **Settings** → 左边 **Pages** → **Build and deployment** → Source 选：
- **方法一（推荐）：GitHub Actions**。仓库里已经有 `.github/workflows/pages.yml`，每次更新时会**先检查仓库里没有 csv / xlsx 之类的数据文件**，没问题才发布；有的话就停止发布，并在 Actions 页面显示是哪些文件。
- **方法二：Deploy from a branch** → Branch 选 `main`，文件夹选 `/ (root)` → Save。这种方式没有自动检查，只靠 `.gitignore` 防止数据文件被提交。

### 5. 等 1–3 分钟，打开网址
`https://你的用户名.github.io/mm-predict/`
（Settings → Pages 页面上会显示这个网址。用 Actions 发布的话，也可以在 **Actions** 标签页看进度。）

第一次打开时浏览器要下载约 15 MB 的计算引擎文件（`vendor/ort/` 里的 wasm），之后浏览器会缓存，再打开就快了。

---

## 以后换成真实模型

1. 在集群上跑完模型管线第 1–4 步
2. 在你自己的电脑上，进入网站文件夹，运行：
   ```bash
   bash tools/install_model.sh  /path/to/mm_model_pipeline/output/4_website_bundle
   ```
   这一步会复制模型文件，删除“测试模型”标记，**不会**复制 `input_template_*.csv`（这两个文件里有 3 位真实训练患者的数据）。
3. 打开 `js/config.js`，把 `MODEL_TEST_MAE_DAYS` 改成第 2 步 `cv_summary.xlsx` 里 XGBoost 测试集的 MAE（天）
4. 在本机用 `bash start.sh` 打开看一遍，确认没有问题
5. 上传到 GitHub：
   - 网页方式：仓库 → 进入 `model` 文件夹 → **Add file → Upload files** → 拖入新的模型文件（同名文件会被替换）→ 再到仓库最外层删除 `model/bundle_info.json` → 上传修改后的 `js/config.js`
   - 命令行方式：`git add . && git commit -m "Real model" && git push`
6. 等 1–3 分钟，刷新网址。页面顶部的红色提示消失，说明加载的是真实模型。

---

## 防止患者数据被公开的保护措施

| 措施 | 作用 |
|---|---|
| `.gitignore` | 用 git 命令行时，`*.csv`、`*.xlsx`、`*.txt`、`*.pkl`、`input_template*` 等文件不会被加入仓库 |
| `.github/workflows/pages.yml` 里的检查 | 用 GitHub Actions 发布时，如果仓库里出现上面这些类型的文件，发布会失败，网站不会更新 |
| `tools/install_model.sh` | 只复制网站需要的模型文件，不复制 `input_template_*.csv` |

**注意**：用网页拖拽上传时 `.gitignore` 不起作用，什么文件都会被传上去。所以网页上传前请确认拖进去的只有网站文件；推荐用 Actions 方式发布，它的检查对网页上传也有效。

如果不小心把含患者数据的文件传上去了：只删除文件是不够的，它还留在 git 历史里。请立刻把仓库改成 Private（Settings → General → Danger Zone → Change visibility），然后按 GitHub 的说明彻底删除：https://docs.github.com/zh/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository

---

## 常见问题

- **网址打开是 404**：等几分钟；确认 `index.html` 在仓库最外层，不在 `website/` 子文件夹里。
- **页面显示“尚未安装模型”**：确认 `model/` 文件夹里有 `.onnx` 和 `feature_spec_*.json`。
- **想用自己的域名**：Settings → Pages → Custom domain。
- **以后有了研究数据服务器**：在 `js/config.js` 填写 `SHARE_ENDPOINT`，并在 `index.html` 第 8 行的 `connect-src` 后面加上同一个地址。
