/**
 * 游戏数据层
 *
 * 全部数值都来自 APK 原始数据（assets/level/config.xml、aitable.xml、
 * data/maps.json、assets/i18n/*.xml），只有少数原版放在 C++ 里、
 * 无法从数据文件读出的战斗系数集中写在 RULES 里，方便调平衡。
 */
var LB = LB || {};

LB.Data = {
    /** 静态配置，启动时注入 */
    cfg: null,
    maps: null,
    levels: null,
    text: {},
    ready: false,

    init: function () {
        this.cfg = {
            /* ---- 建筑：直接来自 config.xml ---- */
            build: {
                space: { inner: [30, 30], outer: [45, 45], radius: 30, click: 80, alert: 125, sc: 100 },
                mine: { inner: [40, 40], outer: [55, 55], radius: 30, click: 80, alert: 125, need: 10, sc: 100, sale: 30, drop: [80, 1, 3] },
                arrowtower: { inner: [45, 45], outer: [60, 60], radius: 30, click: 80, alert: 125, interval: 500, range: 164, need: 10, sc: 100, sale: 30, drop: [85, 5, 10] },
                barrack: { inner: [40, 40], outer: [55, 55], radius: 30, click: 80, alert: 125, speed: 25, need: 10, sc: 100, sale: 30, drop: [75, 2, 4] },
                castle: { inner: [60, 60], outer: [60, 60], radius: 50, click: 80, alert: 125, need: 0, sc: 100, drop: [100, 5, 10] },
                block: { inner: [50, 50], outer: [50, 50], radius: 30, click: 80, alert: 125, sc: 100 },
                square: { inner: [50, 50], outer: [50, 50], radius: 30, click: 80, alert: 125, sc: 100 },
                gateway: { inner: [50, 50], outer: [50, 50], radius: 30, click: 80, alert: 125, sc: 100 },
                spring: { inner: [50, 50], outer: [50, 50], radius: 30, click: 80, alert: 125, sc: 100 }
            },
            /* ---- 士兵：直接来自 config.xml ---- */
            soldier: {
                warrior: { view: 70, range: 30, interrupt: 1000, cost: 6, vs: { archer: 0.80, duzi: 1.25 } },
                archer: { view: 70, range: 55, interrupt: 1500, cost: 9, vs: { warrior: 1.00, duzi: 0.60 } },
                duzi: { view: 70, range: 40, interrupt: 1000, cost: 12, vs: { warrior: 1.00, archer: 1.35 } },
                skull: { view: 70, range: 30, interrupt: 1000, cost: 0, vs: { archer: 0.80, duzi: 1.25 } }
            },
            hero: {
                paladin: { view: 150, range: 40, interrupt: 800, skill: 60 },
                deathhunter: { view: 150, range: 75, interrupt: 1000, skill: 90 },
                titan: { view: 150, range: 40, interrupt: 1000, skill: 60 },
                tvastar: { view: 150, range: 40, interrupt: 800, skill: 40 },
                dragon: { view: 150, range: 100, interrupt: 1000, skill: 50 },
                wizard: { view: 150, range: 90, interrupt: 1000, skill: 40 }
            }
        };

        /* ---- 战斗系数（原版在 C++ 中，此处按数据反推的经验值） ---- */
        this.RULES = {
            /* 士兵基础数值：hp / 攻击 / 移动速度(px/s) */
            unit: {
                warrior: { hp: 130, atk: 15, speed: 78, name: '步兵' },
                archer: { hp: 85, atk: 13, speed: 82, name: '弓手' },
                duzi: { hp: 300, atk: 30, speed: 64, name: '武士' },
                skull: { hp: 70, atk: 12, speed: 88, name: '骷髅兵' }
            },
            /* 英雄：每个英雄 4 级成长 */
            heroBase: {
                paladin: { hp: 900, atk: 42, speed: 96, name: '圣骑士', skill: 'heal' },
                deathhunter: { hp: 780, atk: 55, speed: 104, name: '死亡猎手', skill: 'arrow_rain' },
                titan: { hp: 1400, atk: 48, speed: 76, name: '泰坦', skill: 'shield' },
                tvastar: { hp: 820, atk: 46, speed: 100, name: '双星', skill: 'blink' },
                dragon: { hp: 1100, atk: 60, speed: 92, name: '巨龙', skill: 'breath' },
                wizard: { hp: 700, atk: 58, speed: 90, name: '巫师', skill: 'fireball' }
            },
            heroLevelMul: [1, 1.35, 1.75, 2.25],
            /* 建筑血量：以 map 内 maxhp 为准，等级放大 */
            buildingHpMul: 1.0,
            /* 兵营每 N 毫秒产出一名士兵（config: barrack soldier_speed=25） */
            barrackInterval: 2500,
            /* 农场（金矿）产出 */
            mineGold: 18,
            mineInterval: 5000,
            /* 初始资源 */
            startGold: 300,
            startFood: 300,
            /* 攻占据点所需士兵数由 config.need 决定 */
            occupyTick: 800,
            /* 主堡被摧毁即失败 */
            towerSplash: 0
        };

        /* 建筑类型表：map XML 中的 type 字段 -> 内部标识 */
        this.TYPE = {
            1: 'mine',
            2: 'barrack',
            3: 'arrowtower',
            4: 'space',
            5: 'castle',
            6: 'block',
            7: 'spring',
            8: 'square'
        };
        this.TYPE_ID = { mine: 1, barrack: 2, arrowtower: 3, space: 4, castle: 5, block: 6, spring: 7, square: 8 };

        /* 建造/升级价格（金） */
        this.COST = {
            mine: [120, 200, 320, 480],
            barrack: [150, 240, 380, 560],
            arrowtower: [180, 280, 420, 620]
        };
        /* 建筑等级上限 */
        this.MAX_LEVEL = 4;

        /* 建筑中文名 */
        this.BUILD_NAME = {
            space: '空地', mine: '农场', barrack: '兵营', arrowtower: '箭塔',
            castle: '主堡', block: '雕像', spring: '跳板', square: '广场'
        };
        this.SOLDIER_ORDER = ['warrior', 'archer', 'duzi'];

        this.ready = true;
    },

    /** 载入 i18n 文本（构建期已把 XML 转成 JSON） */
    loadText: function (lang, cb) {
        var self = this;
        LB.getJSON('data/i18n.json', function (err, res) {
            if (!err && res) {
                var all = res;
                self.text = (all[lang] || all.cn || {});
                self.textAll = all;
            }
            cb && cb();
        });
    },

    t: function (id, def) { return this.text[id] || def || id; },

    map: function (key) { return this.maps ? this.maps[key] : null; },

    /** 关卡显示序号 */
    levelIndex: function (key) { return parseInt(key.substr(2), 10); },

    buildingName: function (t) { return this.BUILD_NAME[t] || t; }
};
