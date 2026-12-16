# eeeZora · 个人网站

## 我要看网站，点哪个？

**双击根目录的 `demo3d.html`** —— 就这一个文件，用 Chrome / Edge / Safari 都能直接打开，离线也能看（样式、图片、字体、脚本全部内嵌在这一个文件里，约 7.7 MB）。

- 线上地址：<https://xinyjiang246-code.github.io/portfolio/demo3d.html>
- 手机或别人的电脑：直接发线上链接，或者把这一个 `demo3d.html` 发过去也行。
- 树与音乐（另一个作品页）：<https://xinyjiang246-code.github.io/portfolio/works/tree-music/index.html>
- 2025 版旧房间：双击 `archive/index.html`（已归档）。

## 目录里都是什么

| 位置 | 是什么 | 能不能删 |
| --- | --- | --- |
| `demo3d.html` | **网站成品**（本地打开 + 线上发布用的是同一个文件） | 不能删 |
| `简历二维码/` | 简历上用的二维码，两张都扫到网站首页（从封面进入，HR 自己逛经历和作品），PNG 和 SVG 各一份 | 不要删 |
| `源码/` | 改网站用的工程：`src/demo3d.ts` 是场景 / 内容 / 交互源码，`build-3d.py` 是打包脚本，`node_modules` 是打包依赖 | 改站时别删 |
| `works/`、`archive/` | 线上仓库同时托管的作品页（树与音乐）、2025 版旧房间，网址路径依赖这两个文件夹 | 线上在用，别删 |
| `404.html`、`.nojekyll` | GitHub Pages 用的 404 页和配置 | 别删 |
| `归档/` | 早期原型 HTML、旧版设计文档、旧 Vite 源码、原始素材和照片。**平时完全用不到**，想腾空间可以整个删掉 | 可以整个删 |

## 以后怎么改

1. 改**样式 / 页面结构 / 内嵌图片**：直接改 `demo3d.html` 里的 CSS 或 HTML 外壳。
2. 改**文字内容 / 板子页面 / 3D 场景 / 交互**：改 `源码/src/demo3d.ts`。
3. 在项目根目录执行打包（只重写 `demo3d.html`，不动别的文件）：

```bash
python3 源码/build-3d.py
```

> 打包用的是 `源码/node_modules` 里的 esbuild；如果以后删了 `node_modules`，先在 `源码/` 里跑 `npm i`。

## 常用深链参数

| 参数 | 作用 |
| --- | --- |
| `?still` | 跳过封面直接落到桌面 |
| `?open=projects` | 直接打开作品页 |
| `?open=contact` | 直接打开名片页（邮箱、索取简历、社媒） |
| `?open=board&tab=0…6` | 直接打开软木板第 N 个主题页（01 本科 … 07 校园） |
| `?theme=night` | 夜间模式 |

封面有一个「直接看内容 / VIEW CONTENT」入口，点它直达「Choices」索引页（7 个主题 + 社媒 + 相册，一页一页点着看），手机扫码进来不想在 3D 里拖拽时用这个最省事。二维码仍指向首页封面，看到这个入口即可。

旅行相册现在有两个入口：① 桌面软木板右下角钉着一张旅行照片（原来 HIRING 便签的位置），点一下直接进相册；②「Choices」索引页底部的「旅行相册」按钮。相册里一页一张照片，没有旁边的文字页，左右方向键 / 拖动 / 底部箭头翻页，Esc 回桌面。

## 线上发布

仓库 `xinyjiang246-code/portfolio`（分支 `main`）直接作为 GitHub Pages 发布，本地 `demo3d.html` 与仓库里的保持同步即可。
