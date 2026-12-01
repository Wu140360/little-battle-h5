/**
 * 载入场景
 * 进入游戏前一次性载入 30 个精灵图集，之后进战斗不再有加载停顿，
 * 体验接近原版 Marmalade 直接读本地 assets。
 */
var LB = LB || {};

LB.LoadingScene = cc.Scene.extend({
    _barFill: null,
    _barW: 460,
    _pct: 0,

    ctor: function () {
        this._super();
        var hintEl = document.getElementById('bootHint');
        if (hintEl) hintEl.className = 'hide';
        var size = cc.winSize;
        var self = this;

        var bg = new cc.LayerColor(cc.color(20, 16, 12), size.width, size.height);
        bg.setAnchorPoint(0, 0);
        bg.setPosition(0, 0);
        this.addChild(bg, -20);

        // 用第一关的手绘地表当作背景，压暗后做底
        cc.loader.load('data/ground/00101.png', function (err) {
            var tex = cc.textureCache.getTextureForKey('data/ground/00101.png');
            if (err || !tex) return;
            var ground = new cc.Sprite(tex);
            var gs = Math.max(size.width / tex.getContentSize().width,
                size.height / tex.getContentSize().height) * 1.15;
            ground.setScale(gs);
            ground.setPosition(size.width / 2, size.height / 2);
            ground.setColor(cc.color(120, 112, 100));
            ground.setOpacity(220);
            self.addChild(ground, -15);
        });
        var shade = new cc.LayerColor(cc.color(8, 6, 4, 190), size.width, size.height);
        shade.setAnchorPoint(0, 0);
        shade.setPosition(0, 0);
        this.addChild(shade, -10);

        // 标题
        var t1 = new cc.LabelTTF('小小战役', LB.FONT, 54);
        t1.setPosition(size.width / 2, size.height * 0.60);
        t1.setColor(cc.color(244, 226, 176));
        t1.enableShadow(cc.color(0, 0, 0), cc.size(2, -3), 2);
        this.addChild(t1, 2);

        var t2 = new cc.LabelTTF('LITTLE BATTLE  ·  HTML5', LB.FONT, 16);
        t2.setPosition(size.width / 2, size.height * 0.60 - 46);
        t2.setColor(cc.color(186, 158, 110));
        this.addChild(t2, 2);

        // 进度条：木框 + 琥珀色填充
        var bw = this._barW, bh = 18;
        var bx = size.width / 2 - bw / 2, by = size.height * 0.28;
        var frame = new cc.DrawNode();
        frame.drawRect(cc.p(bx - 3, by - 3), cc.p(bx + bw + 3, by + bh + 3),
            cc.color(60, 44, 28, 255), 2, cc.color(150, 118, 70, 255));
        this.addChild(frame, 2);

        this._barFill = new cc.DrawNode();
        this._barFill.setPosition(bx, by);
        this.addChild(this._barFill, 3);
        this._barRect = { w: bw, h: bh };

        this._label = new cc.LabelTTF('0%', LB.FONT, 16);
        this._label.setPosition(size.width / 2, by - 24);
        this._label.setColor(cc.color(214, 190, 140));
        this.addChild(this._label, 2);

        this._tip = new cc.LabelTTF('正在读取战场数据…', LB.FONT, 15);
        this._tip.setPosition(size.width / 2, by + bh + 26);
        this._tip.setColor(cc.color(160, 140, 105));
        this.addChild(this._tip, 2);

        this.setProgress(0);
        this.loadAll();
    },

    setProgress: function (p) {
        p = LB.clamp(p, 0, 1);
        this._pct = p;
        var r = this._barRect;
        this._barFill.clear();
        if (p > 0.012) {
            this._barFill.drawRect(cc.p(0, 0), cc.p(Math.max(2, r.w * p), r.h),
                cc.color(206, 152, 56, 255), 0, cc.color(206, 152, 56, 255));
            this._barFill.drawRect(cc.p(0, r.h * 0.55), cc.p(Math.max(2, r.w * p), r.h),
                cc.color(238, 190, 96, 90), 0, cc.color(238, 190, 96, 90));
        }
        this._label.setString(Math.round(p * 100) + '%');
    },

    loadAll: function () {
        var self = this;
        var atlasNames = [
            'warrior', 'archer', 'duzi', 'skull', 'paladin', 'deathhunter',
            'titan', 'tvastar', 'dragon', 'wizard', 'nepenthes',
            'arrowtower', 'mortar1', 'mortar2', 'barrack', 'mine', 'castle1',
            'space', 'gateway', 'block1', 'block2', 'master1', 'master2', 'traffic',
            'level/001', 'level/002',
            'effect/box', 'effect/bullet', 'effect/strengthen', 'effect/rebuilding',
            'effect/speedup', 'effect/summon1', 'effect/uphero', 'effect/light'
        ];

        var finish = function () {
            self.setProgress(1);
            self._tip.setString('准备就绪');
            // ?dev=battle:00101 可以直接进战场，方便无人值守截图回归
            var dev = /[?&]dev=([^&]+)/.exec(location.search);
            var target = null;
            if (dev) {
                var v = decodeURIComponent(dev[1]);
                if (v.indexOf('battle') === 0) {
                    var parts = v.split(':');
                    target = new LB.BattleScene(parts[1] || '00101', parts[2] || 'normal');
                } else if (v === 'levels') {
                    target = new LB.LevelSelectScene();
                } else if (v === 'result') {
                    target = new LB.ResultScene(true, '00101', 'normal', 95);
                } else if (v === 'lose') {
                    target = new LB.ResultScene(false, '00101', 'normal', 120);
                }
            }
            self.runAction(cc.sequence(
                cc.delayTime(0.2),
                cc.callFunc(function () {
                    cc.director.runScene(target || new LB.StageScene());
                })
            ));
        };

        var loadJson = function (url, key, cb) {
            LB.getJSON(url, function (err, res) {
                if (!err && res) LB.Data[key] = res;
                else cc.log('json miss ' + url + ' ' + err);
                cb();
            });
        };

        var fontReady = function (cb) {
            if (document.fonts && document.fonts.load) {
                document.fonts.load('20px MVBOLI').then(function () { cb(); }, function () { cb(); });
            } else cb();
        };

        fontReady(function () {
            self.setProgress(0.04);
            loadJson('data/levels.json', 'levels', function () {
                self.setProgress(0.08);
                loadJson('data/i18n.json', 'textAll', function () {
                    LB.Data.text = (LB.Data.textAll && LB.Data.textAll.cn) || {};
                    self.setProgress(0.12);
                    loadJson('data/leveldesc.json', 'leveldesc', function () {
                        self.setProgress(0.16);
                        loadJson('data/maps.json', 'maps', function () {
                            self.setProgress(0.22);
                            LB.Atlas.load(atlasNames, function (l, t, name, err) {
                                self.setProgress(0.22 + 0.72 * (l / t));
                                self._tip.setString('载入图集 ' + l + '/' + t + '  ' + (name || '') + (err ? '  [失败]' : ''));
                            }, function () {
                                // 关卡选择用的缩略图与地图
                                var ui = [
                                    'gui/uiwork/title_0.png', 'gui/uiwork/bigmap01.png',
                                    'gui/uiwork/micromap/micromap00101.png',
                                    'gui/uiwork/top_bar.png',
                                    'gui/uiwork/victoryUI/victory_1.png',
                                    'gui/uiwork/victoryUI/victory_3.png',
                                    'gui/uiwork/victoryUI/victory_4.png',
                                    'gui/attack_here.png', 'gui/guard_here.png'
                                ].map(LB.res);
                                cc.loader.load(ui, function () { finish(); });
                            });
                        });
                    });
                });
            });
        });
    }
});
