/**
 * 战斗 HUD 控制器
 *
 * 直接复用原版 main_ui.json 里的控件：
 * 顶部资源条、信息面板 img_info、环形操作按钮（建造/生产/升级/出售/派兵）、
 * 指挥官技能（圣光/征兵/加速）、暂停。
 * 这些按钮在原版里是选中据点后弹出的，这里保持同样的交互。
 */
var LB = LB || {};

LB.HUD = {
    GROUPS: ['info', 'product_warrior', 'product_archer', 'product_giant', 'product_pause',
        'build_tower', 'build_barrack', 'build_farm', 'rebuid', 'sell', 'moveTo',
        'btnLight', 'btnResurge', 'btnSpeedup'],

    init: function (bf, map) {
        this.bf = bf;
        this.map = map;
        this.selected = null;
        this.sel = null;

        var self = this;
        this.prune();
        this.hideAll();

        // 顶部资源条用原版图标重排，保证在任意屏幕比例下都完整可见
        this.buildBar();

        // 信息面板里的建筑图标 + 名字（原版位置）
        this.infoPanel = map['img_info'];
        if (this.infoPanel) this.infoPanel.setVisible(false);

        this.bind('build_farm', function () { self.doBuild('mine'); });
        this.bind('build_barrack', function () { self.doBuild('barrack'); });
        this.bind('build_tower', function () { self.doBuild('arrowtower'); });
        this.bind('product_warrior', function () { self.doTrain('warrior'); });
        this.bind('product_archer', function () { self.doArcher(); });
        this.bind('product_giant', function () { self.doGiant(); });
        this.bind('product_pause', function () { bf.scene.showPause(); });
        this.bind('rebuid', function () { self.doUpgrade(); });
        this.bind('sell', function () { self.doSell(); });
        this.bind('moveTo', function () { self.doMoveTo(); });
        this.bind('btnLight', function () { self.doHeal(); });
        this.bind('btnResurge', function () { self.doSummon(); });
        this.bind('btnSpeedup', function () { self.doSpeed(); });

        if (/[?&]debug=1/.test(location.search)) {
            var self2 = this;
            setTimeout(function () {
                var out = [];
                for (var k in map) {
                    var n = map[k];
                    if (!n || !n.isVisible || !n.isVisible()) continue;
                    var sz = n.getContentSize ? n.getContentSize() : { width: 0, height: 0 };
                    if (sz.width > 250 || sz.height > 250) {
                        var wp = n.convertToWorldSpace(cc.p(0, 0));
                        out.push(k + ' ' + Math.round(sz.width) + 'x' + Math.round(sz.height)
                            + ' @' + Math.round(wp.x) + ',' + Math.round(wp.y));
                    }
                }
                cc.log('[hud] big visible: ' + out.join(' | '));
            }, 1200);
        }

        // 选择指示环
        this.ring = new cc.DrawNode();
        bf.world.addChild(this.ring, 30000);
    },

    /** 顶部资源条：原版 icon 贴图 + 自绘底板 */
    buildBar: function () {
        var map = this.map;
        ['ImageView_18761', 'ImageView_18764', 'ImageView_18768', 'ImageView_18771', 'ImageView_18774']
            .forEach(function (n) { if (map[n]) map[n].setVisible(false); });

        var size = cc.winSize;
        var h = 34, y = size.height - h;
        var bar = new cc.Node();
        bar.setPosition(0, y);
        this.bf.scene.addChild(bar, 120);

        var bg = new cc.DrawNode();
        bg.drawRect(cc.p(0, 0), cc.p(size.width, h), cc.color(24, 18, 12, 215), 0, cc.color(24, 18, 12, 215));
        bg.drawRect(cc.p(0, 0), cc.p(size.width, 2), cc.color(150, 118, 70, 120), 0, cc.color(150, 118, 70, 120));
        bar.addChild(bg, 0);

        var self = this;
        var mk = function (icon, x, labelW) {
            var sp = new cc.Sprite(LB.res('gui/uiwork/' + icon));
            if (sp.getTexture()) {
                var ts = sp.getContentSize();
                var sc = 26 / Math.max(ts.width, ts.height);
                sp.setScale(sc);
                sp.setPosition(x, h / 2);
                bar.addChild(sp, 2);
            }
            var lb = new cc.LabelTTF('', LB.FONT_NUM, 17);
            lb.setAnchorPoint(0, 0.5);
            lb.setPosition(x + 17, h / 2 + 1);
            lb.setColor(cc.color(246, 228, 186));
            bar.addChild(lb, 2);
            return lb;
        };

        this.labSoldier = mk('soldier.png', 26, 90);
        this.labGold = mk('food.png', 210, 90);
        this.labTime = mk('clock.png', 400, 90);
        this.labGem = mk('stone.png', 560, 60);

        var stars = new cc.Sprite(LB.res('gui/uiwork/stars_achieve.png'));
        if (stars.getTexture()) {
            var st = stars.getContentSize();
            stars.setScale(26 / st.height);
            stars.setPosition(size.width - 250, h / 2);
            bar.addChild(stars, 2);
        }

        var pause = LB.W.textButton('II', 42, 26, function () { self.bf.scene.showPause(); }, 16);
        pause.setPosition(size.width - 52, 4);
        bar.addChild(pause, 3);
    },

    bind: function (name, cb) {
        var n = this.map[name];
        if (!n) return;
        n._clickCb = cb;
        cc.eventManager.addListener(cc.EventListener.create({
            event: cc.EventListener.TOUCH_ONE_BY_ONE,
            swallowTouches: true,
            onTouchBegan: function (t) {
                if (!n.isVisible()) return false;
                if (!LB.UI.hitTest(n, t)) return false;
                n.setScale(n.getScale() * 0.94);
                return true;
            },
            onTouchEnded: function () {
                n.setScale(n.getScale() / 0.94);
                LB.playSfx('click_1');
                cb && cb();
            },
            onTouchCancelled: function () { n.setScale(n.getScale() / 0.94); }
        }), n);
    },

    /** 白名单：只保留顶部资源条、暂停、信息面板和环形操作按钮，其余一律隐藏 */
    WHITELIST: ['ImageView_18761', 'ImageView_18764', 'ImageView_18768', 'ImageView_18771',
        'ImageView_18774', 'btn_pause', 'img_info', 'img_options', 'img_confirm'],

    prune: function () {
        var self = this;
        var root = this.map['mypanel'];
        if (!root) return;
        var keep = {};
        this.WHITELIST.concat(this.GROUPS).forEach(function (n) { keep[n] = 1; });
        root.getChildren().forEach(function (c) {
            var n = c._uiName;
            if (n && keep[n]) return;
            c.setVisible(false);      // 没在名单里的一律隐藏（包括没有名字的）
        });
        // 顶部条里的星星单独处理
        var stars = this.map['ImageView_18775'];
        if (stars) stars.setVisible(true);
    },

    hideAll: function () {
        var map = this.map;
        this.GROUPS.forEach(function (g) { if (map[g]) map[g].setVisible(false); });
        if (this.infoPanel) this.infoPanel.setVisible(false);
    },

    /** 选中某个据点，弹出对应的操作按钮 */
    select: function (b) {
        var self = this;
        var bf = this.bf;
        this.selected = b;
        this.hideAll();

        if (!b) { this.ring.clear(); return; }

        // 指示环
        this.ring.clear();
        var col = b.teamColor();
        this.ring.drawCircle(cc.p(b.wx, b.wy + 8), b.radius + 14,
            cc.color(col.r, col.g, col.b, 40), 2, cc.color(col.r, col.g, col.b, 220));

        var map = this.map;
        var mine = (b.own === bf.playerTeam);
        var show = function (n) { if (map[n]) map[n].setVisible(true); };

        if (b.type === 'space' && mine) {
            show('build_farm'); show('build_barrack'); show('build_tower');
            show('rebuid');
            if (b.maxHp && b.hp < b.maxHp) show('rebuid');
        } else if (b.type === 'barrack' && mine) {
            show('product_warrior'); show('product_archer'); show('product_giant');
            show('product_pause'); show('rebuid'); show('sell'); show('moveTo');
            // 技能：需要周围有己方士兵
            if (bf.countUnitsNear(b.wx, b.wy, 160, b.own) > 0) {
                show('btnLight'); show('btnResurge'); show('btnSpeedup');
            }
        } else if (mine) {
            show('rebuid'); show('sell'); show('moveTo');
            if (b.type === 'castle' || b.type === 'arrowtower' || b.type === 'mine') show('info');
            if (bf.countUnitsNear(b.wx, b.wy, 160, b.own) > 0) {
                show('btnLight'); show('btnResurge'); show('btnSpeedup');
            }
        } else {
            // 敌方/中立：派兵前往
            show('moveTo');
        }

        if (mine || b.own === -1) show('info');
        this.updateInfo(b);
    },

    updateInfo: function (b) {
        var map = this.map;
        var panel = map['img_info'];
        if (!panel) return;
        panel.setVisible(true);

        var setLab = function (n, txt) {
            var o = map[n];
            if (o && o.setString) o.setString(txt);
        };
        setLab('lab_info', LB.Data.buildingName(b.type) + ' Lv.' + b.level);
        setLab('label_info', 'HP ' + Math.round(b.hp) + ' / ' + Math.round(b.maxHp)
            + '\n' + (b.own === -1 ? '中立' : (b.own === this.bf.playerTeam ? '我方' : '敌方')));
        setLab('lab_enengy', '能量');
        setLab('lab_strength', '力量');
        setLab('lab_speed', '速度');

        var pct = function (n, v) {
            var o = map[n];
            if (o && o.setPercent) o.setPercent(LB.clamp(v, 0, 100));
        };
        pct('progressbar_energy', b.def.energy || b.def.energy === 0 ? b.def.energy : 80);
        pct('progressbar_strength', b.def.strength || 80);
        pct('progressbar_speed', b.def.vigour || 80);

        var img = map['img_building'];
        if (img && img.setTexture) {
            var tex = cc.textureCache.getTextureForKey(LB.res('gui/uiwork/' + (b.type === 'mine' ? 'farm' : (b.type === 'barrack' ? 'barrack' : (b.type === 'arrowtower' ? 'tower' : 'castle'))) + '.png'));
            if (tex) {
                img.setTexture(tex);
                img.setTextureRect(cc.rect(0, 0, tex.getContentSize().width, tex.getContentSize().height));
            }
        }
    },

    /* ---------------- 具体动作 ---------------- */

    doBuild: function (type) {
        var b = this.selected;
        if (!b) return;
        if (this.bf.build(b, type)) this.select(b);
    },

    doTrain: function (kind) {
        var b = this.selected;
        if (!b) return;
        b.trainKind = kind;
        LB.W.toast(this.bf.scene, '开始训练：' + LB.Data.RULES.unit[kind].name);
    },

    doArcher: function () {
        var b = this.selected;
        if (!b) return;
        if (b.type === 'barrack') return this.doTrain('archer');
        LB.W.toast(this.bf.scene, '这里不能训练弓手');
    },

    doGiant: function () {
        var b = this.selected;
        if (!b) return;
        if (b.type === 'barrack') return this.doTrain('duzi');
        LB.W.toast(this.bf.scene, '这里不能训练武士');
    },

    doUpgrade: function () {
        var b = this.selected;
        if (!b) return;
        if (b.type === 'space') {
            LB.W.toast(this.bf.scene, '先选择要建造的建筑');
            return;
        }
        if (this.bf.upgradeBuilding(b)) this.select(b);
    },

    doSell: function () {
        var b = this.selected;
        if (!b) return;
        var refund = Math.floor((LB.Data.COST[b.type] || [60])[0] * 0.5);
        this.bf.addGold(refund);
        b.type = 'space';
        b.level = 1;
        b.maxHp = 800; b.hp = 800;
        b.own = this.bf.playerTeam;
        if (b.sprite) b.sprite.removeFromParent();
        b._buildSprite();
        b.refresh();
        LB.W.toast(this.bf.scene, '已拆除，返还 ' + refund + ' 金');
        this.select(b);
    },

    /** 派兵：让己方所有士兵去打这个据点 */
    doMoveTo: function () {
        var b = this.selected;
        if (!b) return;
        var n = 0;
        this.bf.units.forEach(function (u) {
            if (u.team === this.bf.playerTeam && !u.dead) {
                u.setTarget(b);
                n++;
            }
        }, this);
        var mark = new cc.Sprite(LB.res('gui/attack_here.png'));
        if (mark.getTexture()) {
            mark.setPosition(b.wx, b.wy + 10);
            this.bf.effectLayer.addChild(mark);
            mark.runAction(cc.sequence(cc.delayTime(0.9), cc.fadeOut(0.4),
                cc.callFunc(function () { mark.removeFromParent(); })));
        }
        LB.W.toast(this.bf.scene, n ? ('全军进攻：' + LB.Data.buildingName(b.type)) : '没有可派遣的士兵');
    },

    doHeal: function () {
        var b = this.selected, bf = this.bf;
        if (!b) return;
        b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.35);
        b.refresh();
        bf.units.forEach(function (u) {
            if (u.team === bf.playerTeam && !u.dead && LB.dist(u.wx, u.wy, b.wx, b.wy) < 200) {
                u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.5);
            }
        });
        bf.playEffect('strengthen', 'success', b.wx, b.wy + 30, 1);
        LB.playSfx('skill_heal');
    },

    doSummon: function () {
        var b = this.selected, bf = this.bf;
        if (!b) return;
        for (var i = 0; i < 10; i++) {
            var ang = Math.PI * 2 * i / 10;
            var p = bf.findFreeSpot(b.wx + Math.cos(ang) * 60, b.wy + Math.sin(ang) * 36);
            bf.spawnUnit('skull', bf.playerTeam, p.x, p.y);
        }
        bf.playEffect('summon1', 'summon', b.wx, b.wy + 20, 1);
        LB.playSfx('call_skull_1');
    },

    doSpeed: function () {
        var b = this.selected, bf = this.bf;
        if (!b) return;
        bf.units.forEach(function (u) {
            if (u.team === bf.playerTeam && !u.dead) u.speed = u.speed * 1.6 / (u._sped ? 1.6 : 1), u._sped = true;
        });
        bf.playEffect('speedup', 'speedup_halo', b.wx, b.wy + 20, 1);
        LB.playSfx('skill_speed');
        LB.W.toast(bf.scene, '全军加速');
    }
};
