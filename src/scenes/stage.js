/**
 * 主界面（开始界面）
 *
 * 直接加载原版 CocoStudio 布局 gui/uiwork/login_2.json：
 * 4x4 的 400x230 拼块背景 + 标题 + 开始按钮 + 底部滚动字幕，
 * 与 APK 里看到的是同一套图。
 */
var LB = LB || {};

LB.StageScene = cc.Scene.extend({
    _root: null,
    _map: null,

    ctor: function () {
        this._super();
        var self = this;

        var bg = new cc.LayerColor(cc.color(0, 0, 0), cc.winSize.width, cc.winSize.height);
        bg.setAnchorPoint(0, 0); bg.setPosition(0, 0);
        this.addChild(bg, -50);

        LB.getJSON(LB.res('gui/uiwork/login_2.json'), function (err, json) {
            if (err || !json) {
                cc.log('login_2.json load fail', err);
                return self.fallback();
            }
            try {
                LB.UI.load(json, function (root, map) {
                    self._root = root;
                    self._map = map;
                    self.addChild(root, 0);
                    self.hook();
                });
            } catch (e) {
                window.__lbErr('UI load error: ' + e.message + '\n' + (e.stack || ''));
            }
        });
    },

    /** 兜底：万一布局图缺失，至少还能玩 */
    fallback: function () {
        var lab = new cc.LabelTTF('小小战役', LB.FONT, 48);
        lab.setPosition(cc.winSize.width / 2, cc.winSize.height / 2 + 40);
        this.addChild(lab);
        var btn = new cc.LabelTTF('开始战斗', LB.FONT, 26);
        btn.setPosition(cc.winSize.width / 2, cc.winSize.height / 2 - 40);
        this.addChild(btn);
        btn.runAction(cc.repeatForever(cc.sequence(cc.fadeTo(0.6, 140), cc.fadeTo(0.6, 255))));
        this.startGame = function () { cc.director.runScene(new LB.LevelSelectScene()); };
        var self = this;
        cc.eventManager.addListener(cc.EventListener.create({
            event: cc.EventListener.TOUCH_ONE_BY_ONE,
            onTouchBegan: function () { self.startGame(); return false; }
        }), this);
    },

    hook: function () {
        var self = this;
        var map = this._map;

        // 整屏可点：手机上手感更稳，也避免只点到按钮空白矩形的问题
        var go = function () {
            if (self._going) return;
            self._going = true;
            cc.audioEngine.playEffect(LB.res('sound/stageui_click_2.ogg'), false);
            cc.director.runScene(new LB.LevelSelectScene());
        };
        var full = new cc.Node();
        full.setContentSize(cc.winSize);
        full.setAnchorPoint(0, 0);
        cc.eventManager.addListener(cc.EventListener.create({
            event: cc.EventListener.TOUCH_ONE_BY_ONE,
            swallowTouches: true,
            onTouchBegan: function () { return true; },
            onTouchEnded: function () { go(); }
        }), full);
        this.addChild(full, 50);

        // 开始按钮：原版布局里叫 btnStart
        var btnStart = map['btnStart'];
        if (btnStart && /[?&]debug=1/.test(location.search)) {
            var wp = btnStart.convertToWorldSpace(cc.p(0, 0));
            var sz = btnStart.getContentSize();
            cc.log('[btn] pos=' + Math.round(wp.x) + ',' + Math.round(wp.y) + ' size=' + sz.width + 'x' + sz.height);
        }
        if (btnStart) {
            cc.eventManager.addListener(cc.EventListener.create({
                event: cc.EventListener.TOUCH_ONE_BY_ONE,
                swallowTouches: true,
                onTouchBegan: function (t) {
                    var p = btnStart.convertToNodeSpace(t.getLocation());
                    var s = btnStart.getContentSize();
                    return p.x >= 0 && p.x <= s.width && p.y >= 0 && p.y <= s.height;
                },
                onTouchEnded: function () {
                    cc.audioEngine.playEffect(LB.res('sound/click.ogg'), false);
                    cc.director.runScene(new LB.LevelSelectScene());
                }
            }), btnStart);
        }

        // 开始按钮的呼吸感
        var imgStart = map['img_start'] || btnStart;
        if (imgStart) {
            imgStart.runAction(cc.repeatForever(cc.sequence(
                cc.scaleTo(0.75, 1.05), cc.scaleTo(0.75, 1.0)
            )));
        }

        // 底部字幕（原版是滚动广播）
        var lab = map['labUID'];
        if (lab && lab.setString) {
            var text = LB.Data.t('stage_ui_labHit123', '指挥官：') + '街坊邻居';
            lab.setString(text);
        }

        // 标定用：在设计分辨率四角画标记，用来核对设计坐标到屏幕像素的映射
        if (/[?&]probe=1/.test(location.search)) {
            var dn = new cc.DrawNode();
            dn.drawRect(cc.p(0, 0), cc.p(40, 40), cc.color(255, 0, 0, 255), 0, cc.color(255, 0, 0, 255));
            dn.drawRect(cc.p(920, 600), cc.p(960, 640), cc.color(0, 255, 0, 255), 0, cc.color(0, 255, 0, 255));
            dn.drawRect(cc.p(460, 300), cc.p(500, 340), cc.color(0, 0, 255, 255), 0, cc.color(0, 0, 255, 255));
            this.addChild(dn, 9999);
            cc.log('[probe] winSize=' + cc.winSize.width + 'x' + cc.winSize.height
                + ' frame=' + cc.view.getFrameSize().width + 'x' + cc.view.getFrameSize().height
                + ' dpr=' + (window.devicePixelRatio || 1));
        }

        // 调试：把点击坐标打到日志里
        if (/[?&]debug=1/.test(location.search)) {
            cc.eventManager.addListener(cc.EventListener.create({
                event: cc.EventListener.TOUCH_ONE_BY_ONE,
                onTouchBegan: function (t) { return false; },
                onTouchEnded: function (t) {
                    var p = t.getLocation();
                    cc.log('[tap] ' + Math.round(p.x) + ',' + Math.round(p.y));
                }
            }), this);
        }

        // 背景轻微呼吸，模拟原版的镜头推移
        if (this._root) {
            var base = map['basepanel'];
            if (base) {
                base.setScale(1.04);
                base.setPosition(-340, -155);
            }
        }
    }
});
