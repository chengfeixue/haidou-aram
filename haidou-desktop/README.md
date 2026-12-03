# 海斗图谱 Desktop（Windows / macOS PC 客户端）

基于 Electron 构建的海克斯大乱斗 PC 伴侣与游戏内实时海克斯推荐客户端（零内存读取、零 DLL 注入，纯外置只读接口 + 系统原生本地 OCR）。

## 核心功能

- **首次选人 2~3 张英雄卡牌 + 备选池自动识别（LCU API）**：进入大乱斗选人界面自动读取首次候选英雄卡牌（`subset-champion-list` / `pickable-champion-ids`）与公共替补席（`benchChampions`），屏幕顶部自动弹出透明胜率对比浮条。
- **对局自动锁英雄（Live Client Data `127.0.0.1:2999`）**：进游戏自动锁定当前英雄，兼容 `riotIdGameName + riotIdTagLine` 精准匹配；离开对局或开新局自动清空上一局残留状态。
- **海克斯实时识别（本地原生 OCR + 282 项模糊纠错）**：
  - Windows 10/11：常驻 WinRT OCR（`Windows.Media.Ocr` 简体中文引擎），纯本地离线，单次识别约 40–90ms。
  - macOS：原生 Apple Vision Framework（`bin/mac-ocr`）。
- **Windows 原生深色外观与双窗口形态**：
  - **独立伴侣主窗口**：融合深色 Windows 标题栏、SVG 图标体系、实时助手、英雄强度分栏速查、海克斯流派图鉴与可视化 OCR 校准器。
  - **游戏内透明置顶悬浮窗**：Windows 下使用纯 `WS_EX_TRANSPARENT` 鼠标穿透，零卡顿不挡操作（需将游戏画面设为**无边框模式**）。
- **在线数据同步 + 客户端内置更新**：
  - 默认通过开源镜像（或自定义 H5 服务地址）自动同步最新国服胜率快照，断网回退至内置快照；
  - 内置 GitHub Releases 版本检测、带进度条的一键下载与安装升级。

## 本地运行与测试

```sh
cd haidou-desktop
npm install
npm run sync-web
npm test
npm start
```

## 默认全局快捷键

- `F8`：立即识别当前屏幕海克斯（刷出新卡或重随后立刻刷新）
- `Alt+X`：显示 / 隐藏游戏内透明悬浮浮层
- `Alt+H`：显示 / 隐藏独立伴侣主窗口
- `Alt+1 / 2 / 3`：快速锁定悬浮窗对应卡位为本局已选海克斯

## 打包发布

- **Windows 安装包 + 免安装绿色 `.exe`**（或通过 `.github/workflows/build-desktop.yml` 自动构建并发布 Release）：
  ```sh
  npm run build:win
  ```
- **macOS `.dmg`**：
  ```sh
  npm run build:mac
  ```
