/**
 * 士兵 / 英雄
 *
 * 数值来自 config.xml（攻击间隔、视野、攻击距离、克制表），
 * 动画来自 scene_entry 下同名的图集，帧序列与原版完全一致。
 */
var LB = LB || {};

LB.Unit = function (bf, kind, team, x, y) {
    this.bf = bf;
    this.kind = kind;
    this.team = team;
    this.wx = x;
    this.wy = y;

    var rules = LB.Data.RULES.unit[kind];
    var hero = LB.Data.RULES.heroBase[kind];
    var isHero = !!hero;
    this.isHero = isHero;
    var base = hero || rules;

    var lvMul = isHero ? LB.Data.RULES.heroLevelMul[0] : 1;
    this.maxHp = Math.round(base.hp * lvMul);
    this.hp = this.maxHp;
    this.atk = base.atk;
    this.speed = base.speed;

    var cfgS = LB.Data.cfg.soldier[kind];
    var cfgH = LB.Data.cfg.hero[kind];
    this.interval = (cfgS ? cfgS.interrupt : cfgH.interrupt) || 1000;
    this.range = (cfgS ? cfgS.range : cfgH.range) || 30;
    this.view = (cfgS ? cfgS.view : cfgH.view) || 70;
    this.vs = (cfgS && cfgS.vs) || {};

    this.state = 'idle';
    this.target = null;      // 目标建筑
    this.targetUnit = null;
    this.path = null;
    this.pathIdx = 0;
    this.cooldown = 0;
    this.dead = false;
    this.removed = false;
    this.attackAnimUntil = 0;

    this.node = new cc.Node();
    this.sprite = new cc.Sprite();
    this.sprite.setAnchorPoint(0.5, 0);
    this.node.addChild(this.sprite, 2);
    this.node.setPosition(x, y);
    bf.unitLayer.addChild(this.node);
    this.node.setLocalZOrder(Math.round(y / 6));

    this.level = 0;
    this.playAnim('move', true);
    this.node.setLocalZOrder(100000 + Math.round(y));
};

LB.Unit.prototype = {
    /** 图集分组：<kind>/<level>/<state> */
    animKey: function (state) {
        var lv = Math.min(this.level || 0, 3);
        return this.kind + '/' + lv + '/' + state;
    },

    playAnim: function (state, keepFrame) {
        if (this._animState === state) return;
        var a = LB.Atlas.anim(this.kind, this.animKey(state), state === 'attack' ? 0.06 : 0.1);
        if (!a) {
            // 没有对应分组时退回其它可用分组
            var alt = state === 'idle' ? 'move' : 'idle';
            a = LB.Atlas.anim(this.kind, this.animKey(alt), 0.1);
            if (!a) return;
        }
        this._animState = state;
        this.sprite.stopAllActions();
        this.sprite.runAction(cc.repeatForever(cc.animate(a)));
    },

    faceTo: function (x) {
        var d = x - this.wx;
        if (Math.abs(d) > 2) this.sprite.setFlippedX(d < 0);
    },

    setTarget: function (building) {
        if (this.target === building) return;
        this.target = building;
        this._navTarget = building;
        this.path = null;
        this.pathIdx = 0;
    },

    update: function (dt) {
        if (this.dead) return;
        this.cooldown -= dt * 1000;

        // 1. 优先攻击视野内的敌兵
        var foe = this.bf.nearestEnemyUnit(this);
        if (foe) {
            var d = LB.dist(this.wx, this.wy, foe.wx, foe.wy);
            if (d <= this.range + 12) {
                this.faceTo(foe.wx);
                this.tryAttackUnit(foe);
                return;
            }
            if (d <= this.view) {
                this.moveToward(foe.wx, foe.wy, dt);
                return;
            }
        }

        // 2. 攻打目标建筑
        if (this.target && (this.target.dead || this.target.type === 'space'
            || !this.bf.isEnemy(this.target.own, this.team))) {
            this.target = null;
            this._wp = null;
            this.path = null;
        }
        if (this.target) {
            var t = this.target;
            var dd = LB.dist(this.wx, this.wy, t.wx, t.wy);
            // 攻击判定要比"停下"的距离更宽松，否则会卡在两者之间的死区里不动
            var reach = this.range + t.radius * 0.8;
            if (dd <= reach + 8) {
                this.faceTo(t.wx);
                this.tryAttackBuilding(t);
                return;
            }
            this.walkTo(t.wx, t.wy, dt, reach - 4);
            return;
        }

        // 3. 没有目标：去最近的敌方据点
        var nb = this.bf.nearestEnemyBuilding(this);
        if (nb) {
            this.target = nb;
            this._navTarget = nb;
            this.path = null;
        } else {
            this.playAnim('idle');
        }
    },

    /**
     * 朝目标走。
     * 能直走就直走；被地形挡住就沿距离场的下坡方向逐格前进。
     * 航点（_wp）会一直保留到走近为止，避免每帧重算导致原地抖动。
     */
    walkTo: function (tx, ty, dt, stopAt) {
        this.playAnim('move');
        var d = LB.dist(this.wx, this.wy, tx, ty);
        if (d <= (stopAt || 0) + 4) { this._wp = null; return; }

        var speed = this.speed * (this._sped ? 1.35 : 1);
        var step = Math.min(speed * dt, d);
        var vx, vy;

        var straight = this.bf.canWalkAt(this.wx + (tx - this.wx) / d * 26, this.wy + (ty - this.wy) / d * 26);
        if (straight || !this._navTarget) {
            vx = (tx - this.wx) / d; vy = (ty - this.wy) / d;
            this._wp = null;
        } else {
            // 需要绕行：沿距离场走
            if (!this._wp || LB.dist(this.wx, this.wy, this._wp.x, this._wp.y) < 8) {
                this._wp = this.bf.nextWaypoint(this, this._navTarget);
            }
            var gx = this._wp ? this._wp.x : tx;
            var gy = this._wp ? this._wp.y : ty;
            var gd = LB.dist(this.wx, this.wy, gx, gy) || 1;
            vx = (gx - this.wx) / gd;
            vy = (gy - this.wy) / gd;
        }

        this.wx += vx * step;
        this.wy += vy * step;
        // 不让单位跑出地图
        this.wx = LB.clamp(this.wx, 8, this.bf.map.w - 8);
        this.wy = LB.clamp(this.wy, 8, this.bf.map.h - 8);

        this.faceTo(tx);
        this.applyPos();
    },

    moveToward: function (tx, ty, dt) {
        this.walkTo(tx, ty, dt, 8);
    },

    applyPos: function () {
        this.node.setPosition(this.wx, this.wy);
        this.node.setLocalZOrder(100000 + Math.round(this.wy));
    },

    tryAttackUnit: function (foe) {
        if (this.cooldown > 0) return;
        this.cooldown = this.interval;
        this.playAnim('attack');
        var mul = this.vs[foe.kind] || 1;
        var dmg = this.atk * mul * LB.rand(0.9, 1.1);
        foe.hurt(dmg, this.team);
        this.bf.playEffect('effect/bullet.plist', (this.wx + foe.wx) / 2, (this.wy + foe.wy) / 2 + 20, 0.5);
        LB.playSfx(this.attackSound());
        var self = this;
        this.node.runAction(cc.sequence(cc.delayTime(0.18), cc.callFunc(function () {
            if (!self.dead && !self.bf.nearestEnemyUnit(self)) self.playAnim('move');
        })));
    },

    attackSound: function () {
        if (this.isHero) return this.kind + '_attack';
        var n = LB.SND_ATTACK[this.kind];
        return n ? LB.pick(n) : 'war_attack_1';
    },

    dieSound: function () {
        if (this.isHero) return this.kind + '_death';
        var n = LB.SND_DIE[this.kind];
        return n ? LB.pick(n) : 'war_die_1';
    },

    tryAttackBuilding: function (b) {
        if (this.cooldown > 0) return;
        this.cooldown = this.interval;
        this.playAnim('attack');
        var dmg = this.atk * LB.rand(0.9, 1.1);
        b.takeDamage(dmg, this.team);
        this.bf.playEffect('effect/bullet.plist', (this.wx + b.wx) / 2, (this.wy + b.wy) / 2 + 20, 0.5);
    },

    hurt: function (dmg, fromTeam) {
        if (this.dead) return;
        this.hp -= dmg;
        if (this.hp <= 0) this.die();
        else if (this._animState !== 'attack') this.playAnim('move');
    },

    die: function () {
        this.dead = true;
        this.bf.playEffect('effect/smoke.plist', this.wx, this.wy + 16, 0.8);
        var a = LB.Atlas.anim(this.kind, this.animKey('death'), 0.07, 0);
        if (a) {
            this.sprite.stopAllActions();
            this.sprite.runAction(cc.sequence(cc.animate(a), cc.callFunc(this.remove, this)));
        } else {
            this.sprite.runAction(cc.sequence(cc.fadeOut(0.3), cc.callFunc(this.remove, this)));
        }
        LB.playSfx(this.dieSound());
    },

    remove: function () {
        if (this.removed) return;
        this.removed = true;
        this.node.removeFromParent();
        this.bf.onUnitRemoved(this);
    }
};
