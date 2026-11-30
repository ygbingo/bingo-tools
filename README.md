# Bingo 工具箱

在浏览器里手写签名、调整图片大小或生成 TOTP 验证码。

## 构建和预览

使用 Node.js 24 运行下列命令。构建无第三方依赖。

```sh
npm run check
npm run build
python3 -m http.server 8080 --directory dist
```

用浏览器打开 `http://localhost:8080/`。原有简体中文页面地址保持兼容，其他语言从对应的语言路径访问。

## 新增语言

1. 在 `locales/languages.json` 登记语言代码、原语名称和 URL 路径。需要从右向左排版时加入 `"dir": "rtl"`。
2. 复制 `locales/zh-CN.json`，按新语言代码命名并翻译内容，例如 `locales/ja.json`。翻译时保留 `{width}` 等占位符。
3. 运行 `npm run build`。构建检查缺失文案、占位符和站内链接，生成各语言页面、语言切换链接、搜索标记及 `sitemap.xml`。

工具逻辑共用 `tools/` 下现有的脚本，页面结构维护在 `templates/`。

## GitHub Pages

在仓库的 Pages 设置中选择 **GitHub Actions** 作为发布来源。合并到 `main` 后，工作流构建并发布 `dist/`。预览分支和 PR 提供可下载的构建产物。
