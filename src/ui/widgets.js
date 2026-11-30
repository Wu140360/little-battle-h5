/**
 * 通用 UI 小部件 —— 全部基于原版素材
 */
var LB = LB || {};

/** 存档（localStorage） */
LB.Save = {
    KEY: 'lb_html5_save_v1',
    _data: null,

    load: function () {
        if (this._data) return this._data;
        var raw = null;
        try { raw = localStorage.getItem(this.KEY); } catch (e) { }
        this._data = raw ? JSON.parse(raw) : { levels: {}, hero: null, name: '指挥官' };
        return this._data;
    },

    flush: function () {
        try { localStorage.setItem(this.KEY, JSON.stringify(this._data)); } catch (e) { }
    },

    record: function (key) {
        var d = this.load();
        if (!d.levels[key]) d.levels[key] = { normal: null, hard: null };
        return d.levels[key];
    },

    cleared: function (key, mode) {
        var r = this.record(key);
        return !!(r[mode] && r[mode].clear);
    },

    /** 第一关永远开放，其余需前一关通关 */
    unlocked: function (key, levels) {
        var list = levels || (LB.Data.levels && LB.Data.levels.normal) || [];
        var i = list.indexOf(key);
        if (i <= 0) return true;
        var prev = list[i - 1];
        return this.cleared(prev, 'normal') || this.cleared(prev, 'hard');
    },

    win: function (key, mode, time) {
        var r = this.record(key);
        var old = r[mode];
        if (!old || !old.clear || time < old.time) r[mode] = { clear: true, time: time };
        this.flush();
    }
};

LB.W = {
    /** 用图片做一个可点按钮 */
    button: function (img, w, h, cb) {
        var n = new cc.Node();
        n.setContentSize(cc.size(w, h));
        var s = new cc.Sprite(img);
        if (s.getTexture()) {
            var ts = s.getContentSize();
            s.setAnchorPoint(0, 0);
            s.setScaleX(w / ts.width);
            s.setScaleY(h / ts.height);
            n.addChild(s, 0);
            n._img = s;
        }
        cc.eventManager.addListener(cc.EventListener.create({
            event: cc.EventListener.TOUCH_ONE_BY_ONE,
            swallowTouches: true,
            onTouchBegan: function (t) {
                var p = n.convertToNodeSpace(t.getLocation());
                var pad = 8;
                if (p.x >= -pad && p.x <= w + pad && p.y >= -pad && p.y <= h + pad && n.isVisible()) { n.setScale(0.96); return true; }
                return false;
            },
            onTouchEnded: function () {
                n.setScale(1);
                if (cb) { cc.audioEngine.playEffect(LB.res('sound/click_1.ogg'), false); cb(); }
            },
            onTouchCancelled: function () { n.setScale(1); }
        }), n);
        return n;
    },

    /** 文字按钮（原版 top_bar.png 做底） */
    textButton: function (text, w, h, cb, size) {
        var n = new cc.Node();
        n.setContentSize(cc.size(w, h));
        var bg = new cc.Sprite(LB.res('gui/uiwork/top_bar.png'));
        if (bg.getTexture()) {
            var ts = bg.getContentSize();
            bg.setAnchorPoint(0, 0);
            bg.setScaleX(w / ts.width);
            bg.setScaleY(h / ts.height);
            bg.setColor(cc.color(214, 184, 124));
            n.addChild(bg, 0);
        } else {
            var lc = new cc.LayerColor(cc.color(90, 66, 36), w, h);
            lc.setAnchorPoint(0, 0);
            n.addChild(lc, 0);
        }
        var lb = new cc.LabelTTF(text, LB.FONT, size || 20);
        lb.setPosition(w / 2, h / 2 + 1);
        lb.setColor(cc.color(58, 38, 18));
        n.addChild(lb, 1);
        n._label = lb;
        cc.eventManager.addListener(cc.EventListener.create({
            event: cc.EventListener.TOUCH_ONE_BY_ONE,
            swallowTouches: true,
            onTouchBegan: function (t) {
                var p = n.convertToNodeSpace(t.getLocation());
                var pad = 8;
                if (p.x >= -pad && p.x <= w + pad && p.y >= -pad && p.y <= h + pad) { n.setScale(0.96); return true; }
                return false;
            },
            onTouchEnded: function () {
                n.setScale(1);
                if (cb) { cc.audioEngine.playEffect(LB.res('sound/click_1.ogg'), false); cb(); }
            },
            onTouchCancelled: function () { n.setScale(1); }
        }), n);
        return n;
    },

    /** 原版木牌 title_0.png */
    board: function (w, h) {
        var n = new cc.Node();
        n.setContentSize(cc.size(w, h));
        var s = new cc.Sprite(LB.res('gui/uiwork/title_0.png'));
        if (s.getTexture()) {
            var ts = s.getContentSize();
            s.setAnchorPoint(0, 0);
            s.setScaleX(w / ts.width);
            s.setScaleY(h / ts.height);
            n.addChild(s, 0);
        } else {
            var lc = new cc.LayerColor(cc.color(60, 44, 26), w, h);
            lc.setAnchorPoint(0, 0);
            n.addChild(lc, 0);
        }
        return n;
    },

    label: function (text, size, color) {
        var l = new cc.LabelTTF(text, LB.FONT, size || 18);
        l.setColor(color || cc.color(70, 50, 26));
        return l;
    },

    /** 屏幕中央飘一行提示 */
    toast: function (scene, text) {
        var size = cc.winSize;
        var bg = new cc.LayerColor(cc.color(0, 0, 0, 170), 420, 54);
        bg.setPosition(size.width / 2, size.height * 0.62);
        var lb = new cc.LabelTTF(text, LB.FONT, 20);
        lb.setPosition(size.width / 2, size.height * 0.62);
        lb.setColor(cc.color(255, 236, 190));
        scene.addChild(bg, 900);
        scene.addChild(lb, 901);
        var act = cc.sequence(
            cc.delayTime(1.2),
            cc.fadeOut(0.35),
            cc.callFunc(function () { bg.removeFromParent(); lb.removeFromParent(); })
        );
        bg.runAction(act.clone());
        lb.runAction(act);
    },

    timeStr: function (sec) {
        sec = Math.max(0, Math.floor(sec));
        var m = Math.floor(sec / 60), s = sec % 60;
        return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    }
};
