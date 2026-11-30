# 小小战役 · HTML5

把 Android 版《小小战役》(Cocos2d-x 2.2.3 + Marmalade 打包的原生 C++ 游戏)
移植成可以在浏览器里直接玩的 H5 版本。

**不是重做**：地图、美术、动画、音效、UI 布局、关卡数据全部沿用 APK 里的原始文件，
只把 C++ 逻辑用 JS 重新实现，跑在同一引擎家族的 HTML5 运行时上。

## 运行

```bash
python tools/serve.py 8124      # 或任意静态服务器
# 打开 http://127.0.0.1:8124/index.html
```

需要能访问 `assets/` 与 `data/` 的本地 HTTP 服务（`file://` 下 XHR 会被浏览器拦）。

## 目录

```
index.html            入口
main.js               启动 / 主循环看门狗
project.json          cocos2d-html5 工程配置
engine/               cocos2d-html5 v3.12（同一引擎家族的 H5 运行时）
assets/               APK 原始资源（png/plist/ogg/json），路径与 APK 内一致
data/                 构建期产物：合成地表、解析后的地图与文案 JSON
src/
  core/               资源路径、数据表、图集与动画
  ui/                 CocoStudio JSON 加载器、通用控件、战斗 HUD
  game/               士兵、建筑、战场逻辑（寻路 / 战斗 / 占领 / 胜负）
  scenes/             载入、开始界面、关卡选择、战斗、结算
tools/
  prep_assets.py      APK 资源 -> data/ 预处理
  serve.py            开发用静态服务（no-store）
```

## 数据来源（都是原版文件）

| 内容 | 来源 |
| --- | --- |
| 地形地表 | `assets/level/road#####-*.png` 5×5 切片合成 |
| 地形装饰 / 阻挡格 / 据点 | `assets/level/map#####.xml` |
| 兵种与建筑参数 | `assets/level/config.xml` |
| 单位动画 | `assets/scene_entry/*.plist` |
| 战斗 HUD / 开始界面 | `assets/gui/uiwork/*.json`（CocoStudio 布局） |
| 文案 | `assets/i18n/*.xml`、`leveldescription_*.xml` |
| 音效与 BGM | `assets/sound/*.ogg` |

## 已实现

- 开始界面、30 关战役选择（普通 / 困难两套地图）、通关存档（localStorage）
- 地图：地表合成、装饰物按 y 排序还原遮挡、相机拖拽与缩放
- 战斗：兵营产兵、农场产金、箭塔自动攻击、兵种克制（步兵 > 武士 > 弓手 > 步兵）
- 操作：选中据点弹出原版环形按钮（建造 / 训练 / 升级 / 出售 / 派兵）
- 指挥官技能：圣光治疗、征兵（召唤骷髅）、全军加速
- 胜负判定与结算界面、暂停菜单

## 说明

原版的 C++ 逻辑没有符号表，部分平衡系数（士兵基础血量/攻击、产兵间隔等）
是按数据文件反推的经验值，集中写在 `src/core/data.js` 的 `RULES` 里，便于调整。
