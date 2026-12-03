# 海斗图谱 Desktop（PC 客户端）

基于 Electron 构建的海克斯大乱斗 PC 伴侣与游戏内实时海克斯推荐客户端（零内存读取、零 DLL 注入，纯外置只读接口 + 系统原生本地 OCR）。

## 核心功能
- **选人自动识别（LCU API）**：进入大乱斗选人界面自动读取当前英雄与备选池（Bench），一键自动填充「选人对比」。
- **对局自动锁英雄（Live Client Data `127.0.0.1:2999`）**：进游戏自动锁定当前英雄，新开一局自动重置已选海克斯。
- **海克斯实时识别（本地原生 OCR + 282 项模糊纠错）**：
  - Windows 10/11：常驻 WinRT OCR（`Windows.Media.Ocr` 简体中文引擎），纯本地离线，单次识别约 40–90ms。
  - macOS：原生 Apple Vision Framework（`bin/mac-ocr`），方便 Mac 开发机真机实测。
- **双窗口形态**：
  - **独立伴侣主窗口**：完整复用 `haidou/dist` 2.0 界面 + 顶部联机状态条、校准器与内置对局模拟器。
  - **游戏内透明置顶悬浮窗**：鼠标穿透、不抢游戏焦点，悬停按钮可一键「锁定为已选」「重扫」「收起」（需将游戏画面设为**无边框模式**）。
- **在线优先 + 本地兜底**：自动从阿里云服务拉取最新国服数据，断网时回退至内置快照。

## 本地运行与验收（macOS / Windows）

```sh
cd haidou-desktop
npm install
npm test      # 运行全部单元测试与 macOS 原生 Vision OCR 端到端实测
npm run dev   # 启动桌面客户端（含主窗口、透明悬浮窗、校准器与仿真画面）
```

## 默认全局快捷键
- `F8`：立即识别当前屏幕海克斯（刷出新卡或点重随按键后立刻刷新）
- `Alt+X`：显示 / 隐藏游戏内透明悬浮浮层
- `Alt+H`：显示 / 隐藏独立伴侣主窗口

## 打包发布

- **Windows 安装包 + 免安装绿色 `.exe`**（在 Windows 机器执行，或使用 `.github/workflows/build-desktop.yml` 自动构建）：
  ```sh
  npm run build:win
  ```
- **macOS `.dmg`**：
  ```sh
  npm run build:mac
  ```
