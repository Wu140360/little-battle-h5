/**
 * 战斗场景
 *
 * 地图、地表、装饰物、建筑位置全部来自 APK 的 mapXXXXX.xml；
 * 相机可拖拽/缩放；建筑与单位由 Battlefield 管理。
 */
var LB = LB || {};

LB.BattleScene = cc.Scene.extend({
    mapKey: '00101',
    mode: 'normal',
    world: null,
    bf: null,
    uiRoot: null,
    uiMap: null,
    camScale: 1,

    ctor: function (mapKey, mode) {
        this._super();
        this.mapKey = mapKey || '00101';
        this.mode = mode || 'normal';

        var size = cc.winSize;
        this.map = LB.Data.map(this.mapKey);
        if (!this.map) {
            cc.log('map missing', this.mapKey);
            var err = new cc.LabelTTF('缺少地图数据 ' + this.mapKey, LB.FONT, 24);
            err.setPosition(size.width / 2, size.height / 2);
            this.addChild(err);
            return;
        }

        var bg = this.map.bg || [0, 0, 0];
        var bgc = new cc.LayerColor(cc.color(bg[0], bg[1], bg[2]), size.width, size.height);
        bgc.setPosition(0, 0);
        this.addChild(bgc, -30);

        this.world = new cc.Node();
        this.world.setPosition(size.width / 2, size.height / 2);
        this.addChild(this.world, 0);

        this.buildMap();

        this.bf = new LB.Battlefield(this);
        this.bf.load(this.map);

        this.setupCamera(size);
        if (!/[?&]noui=1/.test(location.search)) this.setupHUD();
    },

    buildMap: function () {
        var m = this.map;
        var ground = new cc.Sprite(m.ground);
        ground.setAnchorPoint(0, 0);
        ground.setPosition(0, 0);
        this.world.addChild(ground, -100);

        this._terrainLayer = new cc.Node();
        this.world.addChild(this._terrainLayer, 0);

        for (var i = 0; i < m.terrain.length; i++) {
            var t = m.terrain[i];
            var fr = cc.spriteFrameCache.getSpriteFrame(t.n);
            if (!fr) continue;
            var sp = new cc.Sprite(fr);
            sp.setAnchorPoint(0.5, 0);
            sp.setPosition(t.x, m.h - t.y);
            if (t.s !== 1) sp.setScale(t.s);
            if (t.r) sp.setRotation(-t.r);
            this._terrainLayer.addChild(sp);
        }
    },

    setupCamera: function (size) {
        var m = this.map;
        var sc = Math.min(Math.max(size.width / m.w, size.height / m.h), 1.0);
        this.camScale = sc;
        this.world.setScale(sc);
        this.world.setPosition(size.width / 2 - m.w * sc / 2, size.height / 2 - m.h * sc / 2);
        this.clampCamera();
        if (/[?&]debug=1/.test(location.search)) {
            var g = this.world.getChildren()[0];
            cc.log('[cam] win=' + size.width + 'x' + size.height + ' map=' + m.w + 'x' + m.h
                + ' sc=' + this.camScale.toFixed(3) + ' world=' + Math.round(this.world.x) + ',' + Math.round(this.world.y)
                + ' ground=' + (g ? g.getContentSize().width + 'x' + g.getContentSize().height : 'none')
                + ' children=' + this.world.getChildren().length);
        }

        var self = this;
        var dragStart = null, moved = false;

        var camLayer = new cc.Node();
        camLayer.setContentSize(size);
        camLayer.setAnchorPoint(0, 0);
        camLayer.setPosition(0, 0);
        this.addChild(camLayer, 50);
        cc.eventManager.addListener(cc.EventListener.create({
            event: cc.EventListener.TOUCH_ONE_BY_ONE,
            swallowTouches: false,
            onTouchBegan: function (t) {
                dragStart = { x: t.getLocation().x, y: t.getLocation().y, wx: self.world.x, wy: self.world.y };
                moved = false;
                return false;
            },
            onTouchMoved: function (t) {
                if (!dragStart) return;
                var p = t.getLocation();
                var dx = p.x - dragStart.x, dy = p.y - dragStart.y;
                if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
                if (moved) {
                    self.world.x = dragStart.wx + dx;
                    self.world.y = dragStart.wy + dy;
                    self.clampCamera();
                }
            },
            onTouchEnded: function (t) {
                var wasMoved = moved;
                dragStart = null;
                if (!wasMoved) self.onTap(t.getLocation());
            }
        }), camLayer);
        this._camLayer = camLayer;

        if (!cc.sys.isMobile && window.addEventListener) {
            window.addEventListener('wheel', function (e) {
                if (!self.world || !self.world.parent) return;
                e.preventDefault();
                self.zoomBy(e.deltaY > 0 ? 0.92 : 1.08);
            }, { passive: false });
        }
    },

    zoomBy: function (k) {
        var size = cc.winSize;
        var old = this.camScale;
        var ns = LB.clamp(old * k, 0.3, 2.0);
        if (ns === old) return;
        var cx = (size.width / 2 - this.world.x) / old;
        var cy = (size.height / 2 - this.world.y) / old;
        this.camScale = ns;
        this.world.setScale(ns);
        this.world.x = size.width / 2 - cx * ns;
        this.world.y = size.height / 2 - cy * ns;
        this.clampCamera();
    },

    clampCamera: function () {
        var size = cc.winSize, m = this.map, s = this.camScale;
        var w = m.w * s, h = m.h * s;
        if (w <= size.width) this.world.x = (size.width - w) / 2;
        else this.world.x = LB.clamp(this.world.x, size.width - w, 0);
        if (h <= size.height) this.world.y = (size.height - h) / 2;
        else this.world.y = LB.clamp(this.world.y, size.height - h, 0);
    },

    setupHUD: function () {
        var self = this;
        LB.getJSON(LB.res('gui/uiwork/main_ui.json'), function (err, json) {
            if (err || !json) { cc.log('hud json fail', err); return; }
            LB.UI.load(json, function (root, map) {
                // 顶部资源条的图标比条本身高，整体下移一点避免被裁掉
                root.setPosition(0, -12);
                root.setAnchorPoint(0, 0);
                self.addChild(root, 100);
                self.uiRoot = root;
                self.uiMap = map;
                if (self.bf) {
                    self.bf.bindHUD(map);
                    LB.HUD.init(self.bf, map);
                }
            });
        });
    },

    /* ---------------- 交互 ---------------- */

    /** 屏幕坐标 -> 世界坐标 */
    toWorld: function (sp) {
        return this.world.convertToNodeSpace(sp);
    },

    /** 按点击半径挑据点 */
    pickBuilding: function (sp) {
        var wp = this.toWorld(sp);
        var best = null, bd = 1e9;
        for (var i = 0; i < this.bf.buildings.length; i++) {
            var b = this.bf.buildings[i];
            var cfg = LB.Data.cfg.build[b.type] || {};
            var r = (cfg.click || 80) * (this.camScale > 0.8 ? 1 : 1.3);
            var d = LB.dist(wp.x, wp.y, b.wx, b.wy + 24);
            if (d < r && d < bd) { bd = d; best = b; }
        }
        return best;
    },

    onTap: function (sp) {
        if (this.bf.over) return;
        var b = this.pickBuilding(sp);
        if (!b) { LB.HUD.select(null); return; }
        cc.audioEngine.playEffect(LB.res('sound/click_5.ogg'), false);
        LB.HUD.select(b);
    },

    showPause: function () {
        var self = this;
        if (this._pause) return;
        var size = cc.winSize;
        var layer = new cc.Node();
        this.addChild(layer, 800);
        this._pause = layer;
        cc.director.pause();

        var mask = new cc.LayerColor(cc.color(0, 0, 0, 160), size.width, size.height);
        mask.setPosition(0, 0);
        layer.addChild(mask, 0);

        var w = 320, h = 260;
        var board = LB.W.board(w, h);
        board.setPosition(size.width / 2 - w / 2, size.height / 2 - h / 2);
        layer.addChild(board, 1);

        var t = new cc.LabelTTF('暂停', LB.FONT, 30);
        t.setPosition(size.width / 2, size.height / 2 + 72);
        t.setColor(cc.color(80, 52, 22));
        layer.addChild(t, 2);

        var resume = LB.W.textButton('继续', 190, 44, function () {
            layer.removeFromParent();
            self._pause = null;
            cc.director.resume();
        }, 20);
        resume.setPosition(size.width / 2, size.height / 2 + 14);
        layer.addChild(resume, 2);

        var restart = LB.W.textButton('重新开始', 190, 44, function () {
            cc.director.resume();
            cc.director.runScene(new LB.BattleScene(self.mapKey, self.mode));
        }, 20);
        restart.setPosition(size.width / 2, size.height / 2 - 44);
        layer.addChild(restart, 2);

        var quit = LB.W.textButton('退出战役', 190, 44, function () {
            cc.director.resume();
            cc.director.runScene(new LB.LevelSelectScene());
        }, 20);
        quit.setPosition(size.width / 2, size.height / 2 - 102);
        layer.addChild(quit, 2);
    }
});
