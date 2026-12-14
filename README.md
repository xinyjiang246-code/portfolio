# eeeZora — 3D 桌面 / 一间会生长的房间

主站是一张可以走进去的 3D 桌面：电脑打开作品，软木板是经历，唱机是在听，风琴袋是影视笔记。
2025 版的 2.5D 房间没有删，归档在 `archive/`，同时作为作品里的一条「一间会生长的房间 · 2025 版」。

## 在线地址

- **3D 主站**：<https://xinyjiang246-code.github.io/portfolio/demo3d.html>
- **树与音乐**（仓库内托管）：<https://xinyjiang246-code.github.io/portfolio/works/tree-music/index.html>
- **对话间 Rooms**：需要本地服务，说明见 [`works/rooms.md`](works/rooms.md)

## 直接看

- 3D 主站：**双击 `demo3d.html`**，字体和图片都内嵌在这一个文件里，离线可用、可直接发布。
- 2025 版房间：**双击 `archive/index.html`**，左下角有归档标记和回主站的入口。
- 发布包：`deploy/`（`index.html` + `archive/` + `og-cover.jpg`），整个目录直接当静态站上传。
- 不要双击根目录的 `index.html`，那是 Vite 源码入口，需要开发服务器。

## 改 3D 主站

| 改什么 | 改哪里 |
| --- | --- |
| 页面结构、样式、内嵌图片 | `demo3d.html` |
| 场景、物件、点击、纸页、深链 | `src/demo3d.ts` |
| 板子六段 / 作品条目 / 文案 | `src/demo3d.ts` 里的 `hotspots`、`projects` |

改完重新打包，默认只更新主文件 `demo3d.html`：

```bash
python3 build-3d.py
# → demo3d.html

python3 build-3d.py --release
# 要发布时才加 --release，额外写 deploy/index.html
```

### 内容规则（这次改版定下来的）

- **板子六段**：每段只写 `决定 / 动作 / 结果` 三块，每块只留一个能被验证的细节。结果可以是一次失败，失败比成功可信。
- **作品四条**：固定五行 `是什么 / 我的角色 / 时间 / 我改动的判断 / 结果`。第四行是唯一能证明「在做判断而不是执行」的地方；写不出第四行就不放进去。
- **中英分工**：中文管语气，英文管信息。英文短句、动词开头，三秒内能看到 role 和 result，不做逐句翻译。
- **未来发展**：三个方向可以列，但只展开一个具体场景（谁、在什么时刻、不用再做什么）。

### 交互节奏

- 第一屏是一张盖在桌面上的纸：左边是名字，右边就是那张真的桌子（3D 场景在纸后面持续出帧）。点名字（或按 Enter），纸往左退开，镜头推进到桌面。要直达作品，用 `?open=projects`。
- 物件标签默认只亮「作品」「关于我」；鼠标移动或 2 秒后全部浮出；9 秒后整体淡到 40%。
- 板子右下角有一张 `HIRING` 便签：点开是招聘视角的四个方向（Build / Research / Content / Strategy）。
- 顶栏「作品」一直可见，给赶时间的人一条低门槛出口。
- 顶栏有一个实心的「联系」：打开桌面上那张立着的名片（邮箱、索取 PDF 简历、LinkedIn / GitHub / 小红书）；桌面上也有同一张卡，点它同样能打开。
- 首屏左下字标旁有一句定位（经济学 · 法律 · AI，跨着国界做东西），英文界面自动切成英文那行，手机端隐藏。

### URL 参数

| 参数 | 作用 |
| --- | --- |
| `?open=projects` | 直接进作品文件夹 |
| `?open=projects&item=0…4` | 直接翻到某一件作品（0 是脉脉用户研究，4 是 2025 版归档） |
| `?open=contact` | 直接打开名片 |
| `?open=board&tab=0…5` | 直接打开板子某一页 |
| `?open=hiring` | 直接打开招聘视角 |
| `?open=films` / `?open=experience` | 影视笔记 / 在听 |
| `?still` | 跳过开场，直接落定；截图和出 og 图用 |

## 发布

`deploy/` 已经是完整静态站，GitHub Pages、Vercel 都能直接放。还差两件：

1. 域名。买好之后把 `deploy/index.html` 里 `og:image` 的相对路径换成绝对地址（现在是 `./og-cover.jpg`）。
2. 首屏 2.9MB 是字体和图片全内嵌的代价；换域名后可以考虑把字体拆成单独文件走缓存，但单文件离线版要保留。

旅行照片固定 4 张（`travelShots`）。每多一张都会稀释「这张说明我是谁」，不要超过 4。

## 2025 版房间（归档）

源码仍是根目录的 Vite 项目（`src/App.tsx`、`src/content/objects.ts`），改完：

```bash
npm run build
python3 build-standalone.py        # → eeeZora-双击打开.html
python3 build-archive.py           # → archive/index.html + deploy/archive/index.html
```

`build-archive.py` 会给单文件加上 `ARCHIVE · 2025 版房间` 的角标和回主站的链接，两处归档一起更新。

## 目录速记

```
src/demo3d.ts            3D 主站的场景与内容（日常主要改这里）
demo3d.html              3D 主站的 HTML + CSS + 内嵌图，可离线打开
build-3d.py              3D 打包脚本
works/tree-music/        树与音乐（纯前端，可独立打开）
works/rooms.md           对话间 Rooms 的说明（需本地服务）
src/App.tsx ...          2025 版 2.5D 房间源码（归档）
archive/                 归档页面（本地双击用）
deploy/                  可直接发布的静态站
素材/                    合成图等中间素材
参考/                    改版前的截图，出对比图用
```
