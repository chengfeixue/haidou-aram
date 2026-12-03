# 海斗图谱

海克斯大乱斗个人 H5。提供国服英雄和海克斯排行、单英雄海克斯统计、装备联动及强化机制搭配。

## 本地运行

项目使用静态 HTML、CSS 和 JavaScript。目录内附 26.23 的已验证数据样本。通过 HTTP 打开网页。

```sh
python3 -m http.server 8767 --bind 127.0.0.1 --directory dist
```

浏览器访问 `http://127.0.0.1:8767/`。刷新数据需要 Python 3.9+ 和 `curl`。

```sh
python3 sync.py
```

## 跟版更新

- 腾讯国服资源用来检测游戏版本。CommunityDragon 同版本的构建编号用来检测版本内更新。
- 强化池按 `KIWI` 和 `KIWI_JADE` 读取。解析时对照同版本简体中文客户端文案和技能配置。动态数值显示「见客户端」。当简体说明暂缺时，可在 `patch-notes.json` 补充带出处的公告摘要。
- 校验完整性后原子替换网页数据。下载失败时保留上一次成功快照。客户端资料和对局统计各自显示版本和时间。新版本的统计未就绪时，榜单会显示等待状态。
- 国服统计来自 [AramHex 数据集](https://github.com/czgreat/aramhex-data)，按发布序号和 SHA-256 校验，使用 CC BY-NC 4.0。统计样本为 26.23 国服常规场次，初始快照截至北京时间 2026-11-26 09:00。装备联合样本的覆盖范围取决于数据来源。
- 英雄的胜率和登场率升降对比前一期常规样本，单位为百分点。等级按全榜胜率名次划分。S 为前 10%，A 至前 30%，B 至前 65%，其余为 C。
- 英雄职业来自腾讯国服英雄资料。图鉴中海克斯的胜率和登场率按全体英雄汇总。登场率以有效对局中全部英雄出场人次为分母，以结束时持有该海克斯的人次为分子。联动根据同版本强化效果整理。
- 英雄×海克斯的数据源标注样本不足时，胜率与胜差暂不展示。登场率小于 0.01% 时保留「＜0.01%」提示。
- 六格推荐以英雄的实战核心三件或海克斯联动装备为基础，用当期装备持有数据推荐鞋子与补位。展示的实战胜率对应已统计的核心三件或联动首件。

部署到自己的 Linux 服务器时，可将项目放在 `/var/www/haidou`，让 Nginx 读取 `/var/www/haidou/dist`。`sync.py` 需要对 `dist/data` 和项目根目录下的锁文件有写权限。网页每分钟检查一次本地数据状态，服务器的同步周期可用 cron 配置。这里以每 30 分钟检查一次为例。

```sh
./deploy/deploy.sh                                                # 本地推代码（目标在 deploy/deploy.env）
ssh -i ~/.ssh/your_key.pem root@<服务器IP> 'bash /var/www/haidou/deploy/setup-server.sh'
```

`deploy/` 里有一键同步脚本、nginx 配置和完整说明，见 [deploy/README.md](deploy/README.md)。

```cron
*/30 * * * * haidou /usr/bin/python3.11 /var/www/haidou/sync.py >> /var/log/haidou/sync.log 2>&1
```

Riot 的开发者政策列出强化符文胜率为不获批准的展示用途。个人版数据保留在本地，公开上线前需确认产品注册及适用政策。参见 [Riot 开发者政策](https://developer.riotgames.com/docs/lol)。
