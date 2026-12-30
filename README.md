<div align="center">

# PageCraft Editor

**像编辑文档一样编辑本地 HTML，也能整理并导出 ChatGPT 对话。**

原页直编 · 拖动整块 · 网格建表 · 互动卡片导出

[![Release](https://img.shields.io/github/v/release/rizetngan/pagecraft-editor?label=release)](https://github.com/rizetngan/pagecraft-editor/releases/latest)
![Browser](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3-3b73d9)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

简体中文 · [English](README.en.md)

[功能](#功能) · [方案对比](#为什么用-pagecraft) · [下载安装](#下载安装) · [使用方法](#使用方法) · [兼容性](#兼容性)

[繁體中文](docs/readme/README.zh-TW.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md) · [Deutsch](docs/readme/README.de.md) · [Español](docs/readme/README.es.md) · [Français](docs/readme/README.fr.md) · [Português](docs/readme/README.pt-BR.md) · [Русский](docs/readme/README.ru.md)

</div>

![在原 HTML 页面里的插入位置打开建表网格](docs/media/local-table-grid.png)

*实际编辑界面。插入菜单跟着当前区块走，示例取自仓库中的公开文件。*

PageCraft 由 [rizetngan](https://github.com/rizetngan) 维护，基于 [letheli710 的 Chat & Intelligent UI Exporter](https://github.com/letheli710/chat-intelligent-ui-exporter)。原项目的对话导出与卡片保留能力继续维护；PageCraft 增加了两种工作方式：**像文档一样修改现有 HTML**，以及**在对话导出前先做一遍编辑和校对**。

## 功能

| 场景 | 能做什么 |
| --- | --- |
| **当前 HTML 原页编辑** | 点击正文编辑，划词后调整字号、颜色、粗斜体、高亮和链接；原有布局、可兼容的导航与折叠继续工作。 |
| **区块与表格** | 左侧「＋」插行、表格或图片。用手柄拖动整块；网格拖选建表尺寸。普通表格可增删行列、切换表头、粘贴 Excel 数据。 |
| **图片和校对** | 插图、换图、拖拽缩放或输入精确宽度、加图注；查找替换、撤销重做、另存副本。 |
| **ChatGPT 对话目录** | 点击右侧「对话目录」打开独立浮窗，搜索本对话或筛选提问与回复。点击一条目录，待原消息定位稳定后呈现并高亮，无需打开编辑器。 |
| **ChatGPT 编辑与直出** | 可选择消息后直接导出，或在预览中编辑正文、图片、DIL 卡片与支持的 AppBlock，再导出。消息定位、深浅预览和草稿恢复保留。 |
| **ChatGPT 导出格式** | HTML、HTML（黑白可切换）、Markdown、Markdown 资源 ZIP、PDF（通过打印对话框）、可编辑 Word（DOCX）、RTF、Obsidian。DOCX 和 RTF 优先保留可编辑的文字、标题、表格和链接；浏览器交互只保留静态内容或已有预览。部分原生演示会按设置保留截图或链接，并非所有卡片都可离线复现。 |

## 为什么用 PageCraft

| 工作方式 | 优点 | 什么时候选 PageCraft |
| --- | --- | --- |
| 文本编辑器改 HTML | 对源码和脚本控制最完整 | 想直接对着成品改字、调图、排表，而不想逐个找标签 |
| 把网页复制进在线文档 | 团队协作和评论方便 | 想继续交付原来的 HTML，尽量保留它的布局与可兼容交互 |
| ChatGPT 自带分享链接 | 快速分享现有对话 | 想删减和校对内容，再带走独立文件或写入自己的 Obsidian 库 |

## 下载安装

**推荐：直接拖入 ZIP（不用手动解压）**

1. 打开 [Releases](https://github.com/rizetngan/pagecraft-editor/releases/latest)，下载 Assets 下的 **pagecraft-editor-版本号.zip**。不要下载 GitHub 自动生成的 `Source code (zip)`。
2. 在桌面 Chrome 打开 `chrome://extensions`，开启「开发者模式」。
3. 从文件管理器把整个 ZIP 拖到扩展管理页的空白处。浏览器会自动解压并加载，安装完成后列表里会出现 PageCraft Editor。

**备用：解压后加载。** 如果浏览器不接受拖入 ZIP，先解压，再在扩展页选择「加载已解压的扩展程序」，选直接含有 `manifest.json` 的文件夹。Edge 的扩展页是 `edge://extensions`；从源码安装则选仓库里的 `extension` 文件夹。

**免费更新（1.14.20 起）**：点击插件右上角的双箭头检查并下载新版。下载完成后，可用「找到压缩包」打开下载位置，以及用「找到原插件文件夹」跳到详情页，点击「来源」中的路径。将 ZIP 解压后的文件覆盖到该目录，再回插件点击「重新加载」。1.14.21 起，下载完成后点「安装方式」展开。建议覆盖更新以继续使用原来的设置和草稿；如果选择「移除后重装」，请先备份本地设置和草稿。

要编辑本地 HTML，在扩展详情中开启「允许访问文件网址」。如果旧版已保存草稿或设置，先不要卸载：拖装可能会新增一个实例，从原安装目录替换并重新加载可延续原来的扩展实例。

## 使用方法

**编辑现有 HTML**：用浏览器直接打开本地 `.html` → 点扩展图标 →「编辑当前 HTML」。左侧菜单插入内容，输入或选中文本后就地编辑。点「另存 HTML」或按 Ctrl/Cmd+S 下载副本，原文件不覆盖。可先用[公开示例](examples/market-notes.html)和[表格粘贴样例](examples/table-paste.tsv)练习。

**整理 ChatGPT 对话**：在对话页进入选择模式，勾选要保留的消息。点「编辑」打开预览工作台，或点「导出」直接选择格式。各格式的限制见[导出说明](docs/export-formats.md)。

### 对话目录使用与注意事项（1.14.27 起）

1. 在 ChatGPT 对话右侧打开「对话目录」（支持普通对话及项目内对话）。
2. 目录索引独立显示，无需等整段历史正文加载。点击已加载的消息直接定位；如果目标还未加载，则按 ChatGPT 原生机制逐批加载，直到找到该消息为止。同一页面已加载的历史无需再次准备。较早、尚未加载的消息仍可能需要几十秒至数分钟。
3. 点击提问或回复时，已在阅读区域的精确消息直接高亮；其他消息在原文位置、原生几何和布局变化经核对后呈现。符合快速验证条件的消息可在约 2 秒定位；超长回复、动态内容、需要纠偏或刚加载的历史仍采用更稳妥的核验。实际耗时取决于网页渲染和网络，不保证任意未加载消息立即可达。
4. 如需打断，可点目录中的「停止」、关闭目录或选择其他消息。首次准备前请先保存正在编辑的内容、结束生成操作；插件不会主动覆盖输入草稿。
5. 若 ChatGPT 更新页面结构、网络加载失败或目标无法可靠定位，插件会停止而非无限滚动。可在安全情况下重新打开目录或点击刷新目录重试；共享链接等非标准对话页的定位可能受限。

**升级后的已打开标签页（1.14.26 起）**：扩展会补齐原页面中缺失的定位模块；无需为每次跳转刷新网页。如果浏览器未完成扩展初始化，请先保存未提交的内容，再刷新当前网页一次。

本功能不替换 GPT 原页面、不创建镜像页面，也不新增权限；按需加载和定位仍依赖 ChatGPT 原有的虚拟列表与加载机制。

## 兼容性

- 适用于支持 Manifest V3 的桌面 Chrome／Edge；从 GitHub 安装，不需要付费或额外账号。使用 ChatGPT 导出仍需要有权访问该对话。
- 普通静态 HTML 和已适配的部分内嵌数据页面可写回。交互按钮、无法映射到源码的动态内容、复杂表格结构不会被强行改写。
- 本地 HTML 不会上传给开发者。源网页自身的联网行为，以及可选的 ChatGPT 分享链接，见[隐私说明](PRIVACY.md)。

## 开发与致谢

```bash
npm ci
npm run build:local-live
npm test
```

[变更记录](CHANGELOG.md) · [开发说明](docs/DEVELOPMENT.md) · [MIT 许可证](LICENSE) · [第三方许可](extension/THIRD_PARTY_NOTICES.md)

原项目及版权归 [letheli710](https://github.com/letheli710/chat-intelligent-ui-exporter)，PageCraft 的后续改动由 Rizet Ngan 维护。本项目与 OpenAI 无隶属关系。
