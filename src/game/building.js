/**
 * 建筑（据点）
 *
 * 单位数据（等级、血量、初始驻军、连接道路）全部来自 map XML 的 entry，
 * 建筑类型映射见 LB.Data.TYPE；战斗参数来自 config.xml（LB.Data.cfg.build）。
 */
var LB = LB || {};

LB.Building = function (bf, def) {
    this.bf = bf;
    this.id = def.id;
    this.x = def.x;
    this.y = def.y;                 // 编辑器坐标（左上原点）
    this.wx = def.x;                // 世界坐标（左下原点）
    this.wy = bf.map.h - def.y;
    this.type = LB.Data.TYPE[def.type] || 'space';
    this.typeId = def.type;
    this.team = def.master;
    this.own = def.master === 999 ? -1 : def.master;
    this.level = Math.max(1, Math.min(def.level || 1, LB.Data.MAX_LEVEL));
    this.maxHp = def.hp;
    this.hp = def.hp0 > 0 ? Math.min(def.hp0, def.hp) : def.hp;
    this.need = (LB.Data.cfg.build[this.type] && LB.Data.cfg.build[this.type].need) || 0;
    this.cap = def.smax || 200;
    this.soldiers = (def.sn || [0, 0, 0]).slice();
    this.army = def.army;
    this.heroes = def.heroes || [];
    this.def = def;
    this.radius = (LB.Data.cfg.build[this.type] || {}).radius || 30;
    this.captureProgress = 0;
    this.dead = false;

    this.node = new cc.Node();
    this.node.setPosition(this.wx, this.wy);

    this.sprite = null;
    this._buildSprite();
    this._buildBars();
    bf.world.addChild(this.node);
    this.node.setLocalZOrder(Math.round(this.wy / 6));
};

LB.Building.prototype = {
    /** 根据类型/等级挑一套原版动画帧（只在对应图集里找，避免串帧） */
    _buildSprite: function () {
        var lv = Math.min(this.level - 1, 3);
        var atlas = 'castle1', prefix = null, frameName = null;
        var lvTag = null;

        switch (this.type) {
            case 'mine':
                atlas = 'mine'; prefix = 'action/mine'; lvTag = 'action/mine_' + lv + '_';
                break;
            case 'barrack':
                atlas = 'barrack'; prefix = 'action/barrack'; lvTag = 'action/barrack_' + lv + '_';
                break;
            case 'arrowtower':
                atlas = this.level >= 3 ? 'mortar2' : (this.level >= 2 ? 'mortar1' : 'arrowtower');
                prefix = 'action/arrowtower';
                lvTag = 'action/arrowtower_' + lv + '_';
                break;
            case 'castle':
                atlas = 'castle1'; prefix = 'castle';
                // castle_0..3 是四种阵营配色，0 是阴影，按阵营取
                lvTag = 'castle_' + (this.bf.teamVariant ? this.bf.teamVariant(this.own) : 1);
                break;
            case 'block':
                atlas = 'block2'; prefix = null;
                break;
            case 'gateway':
                atlas = 'gateway'; prefix = null;
                break;
            default:
                atlas = 'space'; prefix = null;
        }

        var list = LB.Atlas.frames(atlas);
        if (lvTag) {
            var cand = list.filter(function (f) { return f.indexOf(lvTag) === 0; });
            if (cand.length) frameName = cand[0];
        }
        if (!frameName && prefix) {
            var cand2 = list.filter(function (f) { return f.indexOf(prefix) === 0; });
            if (cand2.length) frameName = cand2[0];
        }
        if (!frameName && list.length) frameName = list[0];

        if (frameName) {
            this.sprite = new cc.Sprite(frameName);
        } else {
            // 兜底：画个方块，至少能看出位置
            var dn = new cc.DrawNode();
            dn.drawRect(cc.p(-28, 0), cc.p(28, 56), cc.color(120, 100, 70, 220), 1, cc.color(60, 40, 20, 255));
            this.sprite = dn;
        }
        this.sprite.setAnchorPoint(0.5, 0);
        this.node.addChild(this.sprite, 1);
        this.spriteName = frameName;
    },

    _buildBars: function () {
        var self = this;
        var barW = this.type === 'castle' ? 84 : 62;

        this.hpBg = new cc.DrawNode();
        this.hpFill = new cc.DrawNode();
        this.hpBar = new cc.Node();
        this.hpBar.setPosition(0, this._spriteHeight() + 6);
        this.hpBar.addChild(this.hpBg, 0);
        this.hpBar.addChild(this.hpFill, 1);

        this.hpBg.drawRect(cc.p(-barW / 2 - 1, -1), cc.p(barW / 2 + 1, 6), cc.color(0, 0, 0, 170), 0, cc.color(0, 0, 0, 170));
        this.node.addChild(this.hpBar, 20);
        this._barW = barW;

        // 阵营色旗标
        this.flag = new cc.DrawNode();
        this.node.addChild(this.flag, 19);
        this.refresh();
    },

    _spriteHeight: function () {
        if (this.sprite && this.sprite.getContentSize) {
            var h = this.sprite.getContentSize().height;
            if (h > 4) return h;
        }
        return this.type === 'castle' ? 120 : 70;
    },

    teamColor: function () {
        return this.bf.teamColor(this.own);
    },

    refresh: function () {
        var ratio = LB.clamp(this.hp / this.maxHp, 0, 1);
        var w = this._barW;
        this.hpFill.clear();
        if (ratio > 0) {
            var col = ratio > 0.5 ? cc.color(96, 200, 70, 235)
                : (ratio > 0.25 ? cc.color(226, 180, 54, 235) : cc.color(210, 70, 54, 235));
            this.hpFill.drawRect(cc.p(-w / 2, 0.5), cc.p(-w / 2 + w * ratio, 4.5), col, 0, col);
        }
        // 阵营色：底部圆环
        this.flag.clear();
        var c = this.teamColor();
        if (c && this.type !== 'space') {
            this.flag.drawCircle(cc.p(0, 4), this.radius * 0.8, cc.color(c.r, c.g, c.b, 70), 0, cc.color(c.r, c.g, c.b, 120));
        }
        if (this.hpBar) this.hpBar.setPosition(0, this._spriteHeight() + 6);
    },

    isEnemyOf: function (team) {
        return this.bf.isEnemy(this.own, team);
    },

    canGarrison: function () {
        return this.type === 'barrack' || this.type === 'castle' || this.type === 'arrowtower' || this.type === 'space';
    },

    takeDamage: function (dmg, fromTeam) {
        if (this.dead) return;
        this.hp -= dmg;
        if (this.hp <= 0) {
            this.hp = 0;
            this.onDestroyed(fromTeam);
        }
        this.refresh();
    },

    onDestroyed: function (fromTeam) {
        this.dead = true;
        var bf = this.bf;
        bf.playEffect('effect/explosion.plist', this.wx, this.wy + 20, 0.9);
        cc.audioEngine.playEffect(LB.res('sound/pop_destroy.ogg'), false);

        if (this.type === 'castle') {
            bf.onCastleDown(this.own);
        }
        if (this.type === 'space') {
            this.dead = false;
            this.hp = this.maxHp;
            this.refresh();
            return;
        }
        // 变成废墟空地：可被重新占领/建造（原版 "重建即占领"）
        bf.onBuildingDestroyed(this);
    },

    /** 被某阵营占领 */
    capturedBy: function (team) {
        this.own = team;
        this.team = team;
        this.hp = this.maxHp * 0.4;
        this.soldiers = [0, 0, 0];
        this.refresh();
        this.bf.playEffect('effect/rebuilding.plist', this.wx, this.wy + 20, 1);
        this.bf.spawnFloatingText(this.wx, this.wy + 70, '占领', this.teamColor());
    },

    upgrade: function () {
        if (this.level >= LB.Data.MAX_LEVEL) return false;
        this.level++;
        this.maxHp = Math.round(this.maxHp * 1.35);
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.35);
        if (this.sprite) this.sprite.removeFromParent();
        this._buildSprite();
        this.refresh();
        this.bf.playEffect('effect/strengthen.plist', this.wx, this.wy + 30, 1);
        return true;
    }
};
