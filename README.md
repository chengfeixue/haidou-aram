<div align="center">

# 海斗图谱 · Haidou（海克斯大乱斗 H5 & Windows 实时助手）

专为《英雄联盟》**海克斯大乱斗（ARAM Mayhem / KIWI）**打造的开源国服胜率图鉴与 Windows 桌面实时伴侣

**100% 零内存注入 · 选人即看出装 · 战绩与 10 人开黑识别 · 海克斯自动追踪动态出装 · 极简悬浮窗 · H5 + PC 双端一体**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20%7C%20H5%20Web-0ac8b9.svg)](#快速开始)
[![Electron](https://img.shields.io/badge/Electron-35-47848F.svg)](haidou-desktop/package.json)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933.svg)](https://nodejs.org/)
[![Data](https://img.shields.io/badge/国服样本-3585%20万场-c8aa6e.svg)](#数据来源与合规说明)

</div>

---

## 项目简介

**海斗图谱**由两部分组成，共用同一套国服海克斯大乱斗大数据（173 位英雄、282 项海克斯强化、千万级有效对局样本）：

| 模块 | 目录 | 定位与核心能力 |
| :--- | :--- | :--- |
| **H5 网页端** | [`haidou/`](haidou/) | 纯静态零后端 Web 应用（桌面 + 移动端自适应），提供英雄胜率梯队榜、局内海克斯对比、7 大强联动流派图鉴、以及 **Windows 客户端一键下载页（`#download`）**。 |
| **Windows 客户端** | [`haidou-desktop/`](haidou-desktop/) | 基于 Electron 的深石板灰桌面伴侣，支持 **选人置顶与实时出装**、**战绩查询与 10 人开黑车队识别**、**3/4 卡本地离线 OCR 与自动追踪已选海克斯动态出装**、**极简 1~2 行悬浮窗** 以及 **内置 GitHub Releases 一键下载更新**。 |

---

## 界面预览

### 1. 局内海克斯三选一识别、强联动推荐与六格出装
进游戏后自动识别当前英雄，刷出海克斯三选一时自动（或按 `F8`）通过本地 WinRT OCR ~46ms 识别，按当前英雄专属组合胜率、相对均值胜差与已选海克斯强联动高亮首选，并联动展示六格参考出装：

![局内海克斯三选一与强联动推荐](docs/images/desktop-live.png)

### 2. 首次选人 2~3 张英雄卡牌胜率对比（含顶部透明浮条）
进入大乱斗选人界面后，自动通过本地只读 LCU 接口捕获首次发到的 **2~3 张候选英雄卡牌** 与 **公共备选池**，按国服胜率与 `S/A/B/C` 梯队实时排序，并在屏幕顶部弹出鼠标穿透的透明胜率浮条，无需切屏即可选出最高胜率英雄：

![首次选人英雄卡牌与备选池胜率排行](docs/images/desktop-champ-select.png)

### 3. 设置、可视化校准与客户端在线更新
内置 16:9 / 2K / 4K / 带鱼屏识别框拖拽校准器、国服数据自动同步，以及 **客户端版本检测与一键下载安装更新**：

![设置与客户端在线检测更新](docs/images/desktop-settings.png)

### 4. H5 网页端与 Windows 客户端下载页
H5 网页端内置「Windows 客户端」专属下载页（`#download`），自动对接 GitHub Releases 最新发行版（也支持自建服务器 `/downloads/` 直链托管），访客可直接从网页一键下载安装：

![H5 网页端 Windows 客户端下载页](docs/images/h5-download.png)

---

## 核心特性

- **100% 零注入安全只读架构**
  - 不修改任何游戏文件、不读取游戏内存、不模拟鼠标或键盘操作；
  - 仅通过客户端本地只读接口（LCU API、`127.0.0.1:2999` Live Client Data）与系统原生本地 OCR（Windows `Windows.Media.Ocr`）完成识别；
  - 游戏内悬浮窗在 Windows 上采用原生 `WS_EX_TRANSPARENT` 鼠标穿透，绝不拦截或卡顿游戏内鼠标操作。
- **开局到结算全自动闭环（v2.3.0 升级）**
  - **选人阶段**：自动捕获首次 2~3 张候选英雄卡牌 + 公共备选池，**当前选中英雄固定置顶排第 1 位**，其余按 `S → A → B → C` 等级与胜率排序；下方直接一体式同步展开当前英雄的 6 格推荐出装顺序与 Top 8 强势海克斯，换英雄即刻刷新。
  - **战绩查询与开黑识别**：新增独立「战绩查询」页，免 API Key 通过只读 LCU 拉取自己或任意召唤师近 20 场战绩与每局海克斯选取；内置「海斗复盘看板」（本命英雄、本命海克斯、搭子红黑榜），展开单场详情自动并发分析红蓝双方 10 人开黑车队（2排～5排彩色徽章）。
  - **对局与海克斯自动追踪**：自动锁定当前英雄与装备栏；支持 **3 卡与 4 卡传送门**本地离线 OCR 识别，并自动给出「建议重随」提醒；选卡关闭后通过零钩子原生光标坐标自动更新已选海克斯（支持点击芯片一键纠偏），**综合全部已选海克斯实时重算第 1→6 件最优出装顺序**并高亮「已购 / 下一件」。
  - **极简游戏内悬浮窗**：三选一/四选一时仅在卡顶浮出 1~2 行紧凑胜率与联动条，不遮挡游戏原画面；平时不常驻，按 `Alt + X` 随时底部呼出动态出装条。
- **双端数据同步、在线更新与动效精修**
  - 国服版本与统计数据（`stats.json` / `catalog.json`）启动自动热同步，无需重装客户端；
  - 客户端内置 **GitHub Releases 版本检测 + 进度条下载 + 自动拉起安装包升级**；
  - 桌面端与 H5 官网同步升级为通透的**深石板灰主题**、棱彩/黄金/白银海克斯品质着色与统一阻尼过渡动效。

---

## 快速开始

### 普通玩家：直接下载使用

1. 打开本项目 [GitHub Releases](https://github.com/chengfeixue/haidou-aram/releases)（或通过已部署的 H5 网站顶部 **「Windows 客户端」** 页面）下载最新的 `Haidou-*-x64-Setup.exe` 安装版或 `Portable.exe` 绿色便携版。
2. 在《英雄联盟》视频设置中将画面模式设为 **「无边框」**。
3. 启动 **海斗图谱** 客户端即可在后台自动联动；常用全局快捷键：
   - `F8`：立即识别当前屏幕海克斯（重随后按一下立刻刷新）
   - `Alt + X`：显示 / 隐藏游戏内透明悬浮窗
   - `Alt + H`：显示 / 隐藏桌面主窗口
   - `Alt + 1 / 2 / 3 / 4`：快速锁定对应卡位为本局已选海克斯（支持 3 卡与 4 卡传送门）

### 开发者：本地运行与构建

#### 1. 本地运行 H5 网页端

```sh
cd haidou
python3 -m http.server 8767 --bind 127.0.0.1 --directory dist
# 浏览器访问 http://127.0.0.1:8767/
```

更新最新国服数据快照（需要 Python 3.9+ 和 `curl`）：

```sh
cd haidou
python3 sync.py
```

#### 2. 本地运行与测试 Windows 客户端

```sh
cd haidou-desktop
npm install
npm run sync-web   # 将 haidou/dist 同步到客户端 web/
npm test           # 运行全部单元测试（OCR 匹配、LCU/Live 解析、推荐引擎、更新模块）
npm start          # 启动 Electron 客户端
```

#### 3. 打包 Windows 安装包 & 自动发布 GitHub Release

本地打包（Windows 环境）：

```sh
cd haidou-desktop
npm run build:win
# 产物输出至 haidou-desktop/release/
```

使用 GitHub Actions 自动编译并发布 Release（触发后 H5 下载页与客户端在线更新将自动识别新版本）：

```sh
git tag v2.1.0
git push origin v2.1.0
```

---

## 目录结构

```text
haidou-aram/

├── .github/workflows/
│   └── build-desktop.yml       # Windows 自动打包与 GitHub Release 发布工作流
├── docs/images/                # README 界面预览截图
├── haidou/                     # H5 网页端（纯静态）+ 数据同步脚本 + Nginx 部署模板
│   ├── dist/                   # 静态站点源码（含 #download Windows 客户端下载页）
│   ├── deploy/                 # 自建服务器部署脚本与 Nginx 配置模板
│   └── sync.py                 # 国服版本与海克斯统计数据增量同步脚本
└── haidou-desktop/             # Electron PC 桌面客户端
    ├── src/main/               # 主进程、LCU/Live 监听、WinRT OCR、数据同步与在线更新
    ├── src/preload/            # ContextBridge 安全预加载桥
    ├── src/renderer/           # 深色主界面、鼠标穿透悬浮窗、识别区域校准器
    ├── src/shared/             # 282 项海克斯模糊匹配与胜率/联动推荐引擎
    └── tests/                  # Node.js 原生单元测试套件
```

---

## 数据来源与合规说明

- **客户端资料与图标**：[CommunityDragon](https://communitydragon.org/)、腾讯国服英雄资料接口。
- **国服对局统计数据**：[czgreat/aramhex-data](https://github.com/czgreat/aramhex-data)（遵循 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 许可协议，请在使用与二次分发时保留数据署名与非商业用途声明）。
- **免责声明**：本项目为个人开源学习与工具项目，与 Riot Games 及腾讯游戏无任何官方关联。Riot Games does not endorse or sponsor this project. League of Legends and Riot Games are trademarks or registered trademarks of Riot Games, Inc.

## 开源协议

本项目源代码基于 [MIT License](LICENSE) 开源；其中统计数据集遵循上游 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 协议。
