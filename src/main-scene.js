/**
 * 结算界面（胜利 / 失败）
 * 用原版 victoryUI 的素材，战功星按剩余时间评价。
 */
var LB = LB || {};

LB.ResultScene = cc.Scene.extend({
    ctor: function (win, mapKey, mode, time) {
        this._super();
        var size = cc.winSize;

        var bg = new cc.LayerColor(win ? cc.color(24, 30, 18) : cc.color(26, 14, 12), size.width, size.height);
        bg.setPosition(0, 0);
        this.addChild(bg, -20);

        var self = this;

        // 原版胜利界面底板
        var panel = new cc.Sprite(LB.res('gui/uiwork/' + (win ? 'victory' : 'lost') + '.png'));
        if (panel.getTexture()) {
            var ts = panel.getContentSize();
            var s = Math.min(1, (size.width * 0.8) / ts.width);
            panel.setScale(s);
            panel.setPosition(size.width / 2, size.height / 2 + 20);
            this.addChild(panel, 0);
        }

        var title = new cc.LabelTTF(win ? '战斗胜利' : '战斗失败', LB.FONT, 46);
        title.setPosition(size.width / 2, size.height * 0.72);
        title.setColor(win ? cc.color(255, 232, 150) : cc.color(230, 120, 110));
        title.enableShadow(cc.color(0, 0, 0), cc.size(2, -2), 2);
        this.addChild(title, 2);

        var mapName = '战役 ' + (parseInt(mapKey, 10) - 10000);
        var sub = new cc.LabelTTF(mapName + '  ·  ' + (mode === 'hard' ? '困难' : '普通'), LB.FONT, 18);
        sub.setPosition(size.width / 2, size.height * 0.72 - 44);
        sub.setColor(cc.color(198, 178, 140));
        this.addChild(sub, 2);

        var tm = new cc.LabelTTF('用时 ' + LB.W.timeStr(time), LB.FONT, 22);
        tm.setPosition(size.width / 2, size.height * 0.42);
        tm.setColor(cc.color(240, 220, 180));
        this.addChild(tm, 2);

        // 战功星
        var map = LB.Data.map(mapKey) || {};
        var best = map.best || 180;
        var stars = win ? (time <= best ? 3 : (time <= best * 1.6 ? 2 : 1)) : 0;
        for (var i = 0; i < 3; i++) {
            var st = new cc.Sprite(LB.res('gui/uiwork/victoryUI/victory_' + (i < stars ? 3 : 4) + '.png'));
            if (!st.getTexture()) continue;
            st.setScale(0.8);
            st.setPosition(size.width / 2 - 70 + i * 70, size.height * 0.55);
            this.addChild(st, 2);
            if (i < stars) {
                st.setScale(0.1);
                st.runAction(cc.sequence(cc.delayTime(0.25 + i * 0.18), cc.scaleTo(0.22, 0.9), cc.scaleTo(0.1, 0.8)));
            }
        }

        var again = LB.W.textButton('再打一次', 160, 46, function () {
            cc.director.runScene(new LB.BattleScene(mapKey, mode));
        }, 20);
        again.setPosition(size.width / 2 - 100, size.height * 0.2);
        this.addChild(again, 3);

        var back = LB.W.textButton('返回战役列表', 190, 46, function () {
            cc.director.runScene(new LB.LevelSelectScene());
        }, 20);
        back.setPosition(size.width / 2 + 100, size.height * 0.2);
        this.addChild(back, 3);
    }
});
