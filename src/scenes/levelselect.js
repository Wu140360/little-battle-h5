/**
 * 关卡选择
 * 30 个战役，每个关卡一张原版 micromap 缩略图；普通/困难两套地图数据
 * （001xx 普通 / 002xx 困难，与 APK 内两套 map XML 对应）。
 */
var LB = LB || {};

LB.LevelSelectScene = cc.Scene.extend({
    _cards: [],
    _sel: null,

    ctor: function () {
        this._super();
        var size = cc.winSize;
        var self = this;

        var bgc = new cc.LayerColor(cc.color(12, 10, 8), size.width, size.height);
        bgc.setPosition(0, 0);
        this.addChild(bgc, -20);

        var bg = new cc.Sprite(LB.res('gui/uiwork/bigmap01.png'));
        if (bg.getTexture()) {
            var ts = bg.getContentSize();
            var sc = Math.max(size.width / ts.width, size.height / ts.height) * 1.02;
            bg.setScale(sc);
            bg.setPosition(size.width / 2, size.height / 2);
            bg.setColor(cc.color(150, 132, 104));
            this.addChild(bg, -15);
        }
        var shade = new cc.LayerColor(cc.color(10, 8, 6, 150), size.width, size.height);
        shade.setPosition(0, 0);
        this.addChild(shade, -10);

        var bar = new cc.Sprite(LB.res('gui/uiwork/top_bar.png'));
        if (bar.getTexture()) {
            bar.setScaleX(size.width / bar.getContentSize().width);
            bar.setScaleY(1.7);
            bar.setPosition(size.width / 2, size.height - 24);
            bar.setColor(cc.color(110, 88, 54));
            this.addChild(bar, 20);
        }
        var title = new cc.LabelTTF('选择战役', LB.FONT, 26);
        title.setPosition(size.width / 2, size.height - 24);
        title.setColor(cc.color(250, 232, 190));
        this.addChild(title, 21);

        var back = LB.W.textButton('返回', 92, 34, function () {
            cc.director.runScene(new LB.StageScene());
        }, 18);
        back.setPosition(size.width - 62, size.height - 24);
        this.addChild(back, 22);

        var keys = (LB.Data.levels && LB.Data.levels.normal) || [];
        var cols = 6, cw = 138, chh = 96, gapX = 8, gapY = 10;
        var gridW = cols * cw + (cols - 1) * gapX;
        var x0 = (size.width - gridW) / 2 + cw / 2;
        var y0 = size.height - 86;

        keys.forEach(function (key, i) {
            var col = i % cols, row = Math.floor(i / cols);
            var card = self.makeCard(key, i + 1, cw, chh);
            card.setPosition(x0 + col * (cw + gapX), y0 - row * (chh + gapY) - chh / 2);
            self.addChild(card, 5);
            self._cards.push(card);
        });
    },

    makeCard: function (key, num, w, h) {
        var self = this;
        var node = new cc.Node();
        node.setContentSize(cc.size(w, h));
        node._key = key;

        var unlocked = LB.Save.unlocked(key);

        var frame = new cc.LayerColor(cc.color(38, 28, 16, 235), w, h);
        frame.setAnchorPoint(0, 0);
        node.addChild(frame, 0);

        var thumb = new cc.Sprite(LB.res('gui/uiwork/micromap/micromap' + key + '.png'));
        if (thumb.getTexture()) {
            var ts = thumb.getContentSize();
            var s = Math.min((w - 8) / ts.width, (h - 28) / ts.height);
            thumb.setScale(s);
            thumb.setPosition(w / 2, h - 8 - (ts.height * s) / 2);
            if (!unlocked) thumb.setColor(cc.color(60, 60, 60));
            node.addChild(thumb, 1);
        }

        var lab = new cc.LabelTTF('关卡 ' + num, LB.FONT_NUM, 15);
        lab.setPosition(w / 2, 12);
        lab.setColor(unlocked ? cc.color(240, 220, 175) : cc.color(120, 110, 96));
        node.addChild(lab, 2);

        if (LB.Save.cleared(key, 'normal') || LB.Save.cleared(key, 'hard')) {
            var star = new cc.Sprite(LB.res('gui/uiwork/victoryUI/victory_3.png'));
            if (star.getTexture()) {
                star.setScale(0.5);
                star.setPosition(w - 14, h - 14);
                node.addChild(star, 3);
            }
        }

        if (!unlocked) {
            var lock = new cc.LabelTTF('×', LB.FONT, 30);
            lock.setPosition(w / 2, h / 2);
            lock.setColor(cc.color(150, 150, 150, 210));
            node.addChild(lock, 4);
        }

        cc.eventManager.addListener(cc.EventListener.create({
            event: cc.EventListener.TOUCH_ONE_BY_ONE,
            swallowTouches: true,
            onTouchBegan: function (t) {
                var p = node.convertToNodeSpace(t.getLocation());
                return p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
            },
            onTouchEnded: function () {
                if (!unlocked) { LB.W.toast(self, '先通关前面的战役'); return; }
                cc.audioEngine.playEffect(LB.res('sound/stageui_click_2.ogg'), false);
                self.showDetail(key);
            }
        }), node);

        return node;
    },

    showDetail: function (key) {
        var self = this;
        var size = cc.winSize;
        if (this._detail) { this._detail.removeFromParent(); this._detail = null; }

        var w = 600, h = 320;
        var layer = new cc.Node();
        layer.setContentSize(cc.size(w, h));
        layer.setPosition(size.width / 2, size.height / 2);

        var mask = new cc.LayerColor(cc.color(0, 0, 0, 170), size.width, size.height);
        mask.setPosition(-size.width / 2, -size.height / 2);
        layer.addChild(mask, -1);
        // 遮罩只吞事件，不关闭面板：只能通过"关闭"按钮退出，避免误触
        cc.eventManager.addListener(cc.EventListener.create({
            event: cc.EventListener.TOUCH_ONE_BY_ONE, swallowTouches: true,
            onTouchBegan: function () { return true; }
        }), mask);

        var board = LB.W.board(w, h);
        board.setPosition(-w / 2, -h / 2);
        layer.addChild(board, 0);

        var num = parseInt(key.substr(3), 10) || 1;
        if (/[?&]debug=1/.test(location.search)) cc.log('[card] key=' + key + ' num=' + num);
        var descKey = String(num + 100);
        var d = (LB.Data.leveldesc || {})[descKey];
        var cn = (d && d.cn) || {};
        var name = cn.name || ('战役 ' + num);
        if (/[?&]debug=1/.test(location.search)) cc.log('[card] descKey=' + descKey + ' name=' + name + ' len=' + (cn.content || '').length);

        var title = new cc.LabelTTF(name, LB.FONT, 30);
        title.setString(name);
        title.setPosition(0, h / 2 - 46);
        title.setColor(cc.color(248, 228, 180));
        layer.addChild(title, 2);

        var line = new cc.LayerColor(cc.color(120, 96, 60, 140), w - 80, 2);
        line.setPosition(-w / 2 + 40, h / 2 - 68);
        layer.addChild(line, 2);

        var thumb = new cc.Sprite(LB.res('gui/uiwork/micromap/micromap001' + key.substr(3) + '.png'));
        if (thumb.getTexture()) {
            var ts = thumb.getContentSize();
            var s2 = Math.min(210 / ts.width, 140 / ts.height);
            thumb.setScale(s2);
            thumb.setPosition(-w / 2 + 130, 8);
            layer.addChild(thumb, 2);
            var frame = new cc.DrawNode();
            frame.drawRect(cc.p(-w / 2 + 130 - ts.width * s2 / 2 - 3, 8 - ts.height * s2 / 2 - 3),
                cc.p(-w / 2 + 130 + ts.width * s2 / 2 + 3, 8 + ts.height * s2 / 2 + 3),
                cc.color(0, 0, 0, 60), 2, cc.color(150, 120, 74, 200));
            layer.addChild(frame, 1);
        }

        var content = new cc.LabelTTF(cn.content || '准备战斗。', LB.FONT, 17);
        content.setHorizontalAlignment(cc.TEXT_ALIGNMENT_LEFT);
        content.setDimensions(cc.size(280, 100));
        content.setPosition(w / 2 - 160, 34);
        content.setColor(cc.color(236, 214, 172));
        layer.addChild(content, 2);

        var recN = LB.Save.record(key);
        var recStr = '普通  ' + (recN.normal ? LB.W.timeStr(recN.normal.time) : '未挑战')
            + '\n困难  ' + (recN.hard ? LB.W.timeStr(recN.hard.time) : '未挑战');
        var rec = new cc.LabelTTF(recStr, LB.FONT, 15);
        rec.setHorizontalAlignment(cc.TEXT_ALIGNMENT_LEFT);
        rec.setDimensions(cc.size(180, 50));
        rec.setPosition(-w / 2 + 122, -86);
        rec.setColor(cc.color(210, 186, 142));
        layer.addChild(rec, 2);

        var mode = 'normal';
        var modeLbl = new cc.LabelTTF('普通模式', LB.FONT, 17);
        modeLbl.setColor(cc.color(240, 218, 176));
        modeLbl.setPosition(w / 2 - 130, -84);
        layer.addChild(modeLbl, 2);
        var mBtn = LB.W.textButton('切换难度', 112, 28, function () {
            mode = mode === 'normal' ? 'hard' : 'normal';
            modeLbl.setString(mode === 'normal' ? '普通模式' : '困难模式');
            modeLbl.setColor(mode === 'normal' ? cc.color(240, 218, 176) : cc.color(240, 140, 110));
        }, 15);
        mBtn.setPosition(w / 2 - 130, -108);
        layer.addChild(mBtn, 2);

        var start = LB.W.textButton('开始战斗', 190, 46, function () {
            var realKey = mode === 'normal' ? key : ('002' + key.substr(3));
            if (!LB.Data.maps[realKey]) { LB.W.toast(self, '该难度暂无地图数据'); return; }
            cc.director.runScene(new LB.BattleScene(realKey, mode));
        }, 22);
        start.setPosition(-w / 2 + 132, -120);
        layer.addChild(start, 3);

        var close = LB.W.textButton('关闭', 84, 32, function () {
            layer.removeFromParent(); self._detail = null;
        }, 16);
        close.setPosition(w / 2 - 58, -120);
        layer.addChild(close, 3);

        this.addChild(layer, 500);
        this._detail = layer;
    }
});
