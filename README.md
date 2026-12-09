<div align="center">

<img src="haidou/dist/assets/hextech/brand-crest.png" width="52" height="52" alt="海斗图谱图标">

# 海斗图谱 · Haidou

面向《英雄联盟》海克斯大乱斗（ARAM Mayhem / KIWI）的国服数据图鉴和桌面伴侣。

[官网](http://47.101.35.248/) · [Windows 下载](http://47.101.35.248/#download) · [GitHub Releases](https://github.com/chengfeixue/haidou-aram/releases)

[![版本 v2.3.2](https://img.shields.io/badge/Release-v2.3.2-C8AA6E.svg)](https://github.com/chengfeixue/haidou-aram/releases/tag/v2.3.2)
[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

## v2.3.2 更新

- 网页和桌面端统一为「海克斯战术战情室」界面，并启用新的黄铜六边形晶核图标。
- 网页英雄榜集成版本风向带和核心出装，黑科技以三张原画焦点卡突出高胜差组合。图鉴点击列表条目即可在右侧查看完整效果、推荐度和最佳契合英雄 Top 4。
- 桌面端重排实时选人、动态六格出装、Top 8 推荐海克斯与 5v5 战绩表。鼠标移到战绩强化图标上立即显示中文名与稀有度，键盘 Tab 也可查看。
- 透明浮窗统一三选一、四选一推荐卡和底部出装条的样式，保留重随提醒、强联动和已购／下一件状态。

## 网页端

| 页面 | 用途 |
| --- | --- |
| [英雄榜](http://47.101.35.248/#heroes) | 查看国服梯队、胜率、登场率和核心出装。支持拼音、首字母与外号搜索，点击 VS 加入选人对比。 |
| [黑科技](http://47.101.35.248/#combos) | 按胜差或组合胜率查找英雄与海克斯组合，也可切换版本红黑榜和七大联动流派。 |
| [海克斯图鉴](http://47.101.35.248/#augments) | 按稀有度和关键词筛选，在同页速览说明和契合英雄，或打开完整详情。推荐星级按同稀有度全榜胜率分档。 |
| [Windows 客户端](http://47.101.35.248/#download) | 下载 x64 安装版或绿色免安装版。站点优先读取部署镜像的下载清单，并支持 GitHub Releases。 |

![国服英雄强度榜](docs/images/h5-heroes.png)

<details>
<summary>黑科技与海克斯图鉴截图</summary>

![黑科技与版本红黑榜](docs/images/h5-combos.png)

![海克斯图鉴和详情速览](docs/images/h5-augments.png)

</details>

## 桌面客户端

- **实时选人**：通过本地只读 LCU 获取当前英雄和备选池。当前英雄置顶，其余按 S → C 梯队排列，并随英雄切换更新出装和推荐海克斯。
- **局内推荐**：用系统原生 OCR 识别三卡或四卡，展示组合胜率、相对胜差、强联动与重随提示。自动追踪要求在目标卡位连续悬停至少 0.32 秒，选完可快速纠偏。
- **战绩复盘**：查看近期胜率、KDA、本命英雄、海克斯和搭子红黑榜。展开对局可查看双方十人的强化、装备、伤害和开黑车队。
- **浮窗与更新**：通过「设置校准」调整浮窗纵向位置。Windows 透明浮窗使用原生鼠标穿透，客户端可从镜像或 GitHub Releases 检查更新。

![实时选人与动态出装](docs/images/desktop-champ-select.png)

![战绩复盘与海克斯悬浮提示](docs/images/desktop-history.png)

<details>
<summary>局内联动和设置截图</summary>

![局内海克斯推荐与联动](docs/images/desktop-live.png)

![悬浮窗校准与在线更新](docs/images/desktop-settings.png)

</details>

桌面截图使用客户端演练或示例战绩。

### 安装与快捷键

在 [下载页](http://47.101.35.248/#download) 选择 Windows 安装版或绿色免安装版，在《英雄联盟》的视频设置中启用「无边框」，然后启动海斗图谱。

| 快捷键 | 操作 |
| --- | --- |
| `F8` | 重新识别屏幕上的海克斯 |
| `Alt+X` | 显示或隐藏浮窗，平时可呼出动态出装条 |
| `Alt+H` | 显示或隐藏主窗口 |
| `Alt+1`～`Alt+4` | 锁定对应卡位的海克斯 |

## 开发、打包与部署

### 本地运行

网页由原生 HTML、CSS 和 JavaScript 构成。桌面客户端使用 Electron，开发需要 Node.js 22。

```sh
python3 -m http.server 8767 --bind 127.0.0.1 --directory haidou/dist
```

打开 [本地网页](http://127.0.0.1:8767/)。

```sh
cd haidou-desktop
npm ci
npm run sync-web
npm test
npm start
```

### 发布 Windows 客户端

[GitHub Actions](.github/workflows/build-desktop.yml) 在推送 `v*` 标签后同步网页资源、运行测试、构建并发布两个 x64 文件。发布时使标签版本与 [package.json](haidou-desktop/package.json) 一致。

- `Haidou-<版本>-x64-Setup.exe` 安装版
- `Haidou-<版本>-x64-Portable.exe` 绿色免安装版

Windows 环境可用 `npm run build:win` 本地构建。macOS 开发构建使用 `npm run build:mac`。

### 网页部署

生产站点由 Nginx 提供 `haidou/dist` 静态文件，`haidou/sync.py` 更新数据快照。常规网页发布保留线上 `dist/data/` 和 `dist/downloads/`。镜像更新时先上传安装包，再更新 `downloads/latest.json`。详见 [部署说明](haidou/deploy/README.md)。

## 数据与开源协议

- 客户端资料及图标来自 [CommunityDragon](https://communitydragon.org/)、[Riot Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) 与腾讯国服英雄资料。
- 国服统计来自 [AramHex 数据集](https://github.com/czgreat/aramhex-data)，遵循 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)。样本范围与时间以网页显示为准。
- 海斗图谱是独立项目，与 Riot Games 或腾讯游戏无官方关联。项目源代码采用 [MIT License](LICENSE)。
