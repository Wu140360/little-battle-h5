/**
 * 战场逻辑
 *
 * 负责：建筑实例化、可行走网格（从地表图推出来）、单位生成、
 * 塔的攻击、占领判定、胜负、HUD 数据绑定。
 */
var LB = LB || {};

LB.Battlefield = function (scene) {
    this.scene = scene;
    this.world = scene.world;
    this.map = null;
    this.buildings = [];
    this.units = [];
    this.effects = [];
    this.gold = 0;
    this.maxSoldiers = 0;
    this.playerTeam = 0;
    this.over = false;
    this.elapsed = 0;
    this.timeLimit = 0;
    this.teamThemes = {};
    this.grid = null;
    this._fields = {};
    this._spawnAcc = {};
    this._pathCalls = 0;
};

LB.Battlefield.prototype = {
    load: function (map) {
        var self = this;
        this.map = map;
        this.timeLimit = map.time || 600;

        this.unitLayer = new cc.Node();
        this.effectLayer = new cc.Node();
        this.scene.world.addChild(this.unitLayer, 5000);
        this.scene.world.addChild(this.effectLayer, 9000);

        // 阵营配色
        var palette = [cc.color(96, 156, 240), cc.color(226, 84, 68), cc.color(120, 200, 96), cc.color(236, 196, 72)];
        var groups = {};
        (map.masters || []).forEach(function (m) {
            self.teamThemes[m.id] = { color: palette[m.color % 4], group: m.group, variant: m.color };
            groups[m.id] = m.group;
        });
        this.playerTeam = 0;
        this.playerGroup = this.teamThemes[0] ? this.teamThemes[0].group : 0;

        // 建筑
        (map.entries || []).forEach(function (e) {
            var b = new LB.Building(self, e);
            self.buildings.push(b);
        });

        // 玩家主堡（用于开局镜头与新兵默认目标）
        this.playerCastle = this.buildings.filter(function (b) {
            return b.type === 'castle' && b.own === self.playerTeam;
        })[0] || this.buildings.filter(function (b) { return b.own === self.playerTeam; })[0];

        // 初始驻军：map XML 里每个据点都带 soldier_num_1..3（步兵/弓手/武士）
        var order = LB.Data.SOLDIER_ORDER;
        var budget = 150;
        this.buildings.forEach(function (b) {
            if (b.own < 0) return;
            for (var i = 0; i < 3; i++) {
                var n = Math.min(b.soldiers[i] || 0, 15);
                for (var k = 0; k < n && budget > 0; k++, budget--) {
                    var ang = Math.random() * Math.PI * 2;
                    var p = self.findFreeSpot(b.wx + Math.cos(ang) * 46, b.wy + Math.sin(ang) * 28 - 18);
                    var u = self.spawnUnit(order[i], b.own, p.x, p.y);
                    if (u) u.owner = b;
                }
            }
        });

        this.gold = LB.Data.RULES.startGold;
        this.focusOn(this.playerCastle);
        this.buildWalkGrid();
        this.recountSoldiers();
        this.bindSounds();
        this.startUpdate();

        // ?sim=N：载入后立刻推进 N 个逻辑步（每步 1/30 秒），用于回归验证战斗进程
        var m2 = /[?&]sim=(\d+)/.exec(location.search);
        var runSim = function () {
            var steps = Math.min(parseInt(m2[1], 10), 3000);
            for (var i = 0; i < steps && !self.over; i++) {
                self.tick(1 / 30);
                if (i % 200 === 0) {
                    var uu = self.units[0];
                    cc.log('[sim step ' + i + '] u0=' + (uu ? Math.round(uu.wx) + ',' + Math.round(uu.wy) : '-')
                        + ' walkCalls=' + (self._walkCalls || 0)
                        + ' upd=' + (self._updCalls || 0) + ' st=' + (uu ? uu._animState : '-')
                        + ' tgt=' + (uu && uu.target ? uu.target.id : '-'));
                }
            }
            var castles = self.buildings.filter(function (b) { return b.type === 'castle'; })
                .map(function (b) { return b.own + ':' + Math.round(b.hp) + '/' + Math.round(b.maxHp); });
            var sample = self.units.slice(0, 4).map(function (u) {
                return u.kind + '@' + Math.round(u.wx) + ',' + Math.round(u.wy)
                    + (u.target ? '>b' + u.target.id : '>-') + (u.dead ? 'D' : '');
            });
            cc.log('[sim] steps=' + steps + ' units=' + self.units.length
                + ' gold=' + Math.round(self.gold) + ' el=' + self.elapsed.toFixed(1)
                + ' castles=' + castles.join(' ')
                + ' grid=' + (self._gridReady ? 1 : 0)
                + ' sample=' + sample.join(' | '));
            var dmg = self.buildings.filter(function (b) { return b.hp < b.maxHp - 1; })
                .map(function (b) { return b.id + ':' + b.type + '/' + b.own + '/' + Math.round(b.hp); });
            cc.log('[sim] damaged=' + (dmg.join(' ') || 'none') + ' over=' + self.over);
            var u0 = self.units[0];
            if (u0) {
                var foe = self.nearestEnemyUnit(u0);
                cc.log('[sim] u0 kind=' + u0.kind + ' hp=' + Math.round(u0.hp) + '/' + u0.maxHp
                    + ' atk=' + u0.atk + ' spd=' + u0.speed + ' st=' + u0._animState
                    + ' cd=' + Math.round(u0.cooldown) + ' cooldown/' + u0.interval
                    + ' foe=' + (foe ? Math.round(LB.dist(u0.wx, u0.wy, foe.wx, foe.wy)) : 'none')
                    + ' walk=' + self.canWalkAt(u0.wx, u0.wy) + ',' + self.canWalkAt(u0.wx, u0.wy + 20));
            }
        };
        if (m2) {
            var tries = 0;
            var wait = function () {
                if (self._gridReady || ++tries > 60) { runSim(); return; }
                setTimeout(wait, 100);
            };
            wait();
        }
    },

    /* ---------------- 阵营 ---------------- */

    teamColor: function (team) {
        if (team === -1) return cc.color(170, 170, 170);
        var t = this.teamThemes[team];
        return t ? t.color : cc.color(200, 200, 200);
    },

    /** 城堡配色变体：0 是阴影，1..3 是三种阵营色 */
    teamVariant: function (team) {
        var t = this.teamThemes[team];
        if (!t) return 1;
        return (t.variant % 3) + 1;
    },

    isEnemy: function (a, b) {
        if (a === -1 || b === -1) return a !== b;
        var ga = this.teamThemes[a] ? this.teamThemes[a].group : a;
        var gb = this.teamThemes[b] ? this.teamThemes[b].group : b;
        return ga !== gb;
    },

    /* ---------------- 地形 / 寻路 ---------------- */

    buildWalkGrid: function () {
        var self = this;
        var cell = this.cellSize = 20;
        var map = this.map;
        var cols = Math.ceil(map.w / cell), rows = Math.ceil(map.h / cell);
        this.cols = cols; this.rows = rows;
        var grid = new Uint8Array(cols * rows);
        grid.fill(1);           // 先假设可走
        this.grid = grid;

        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () {
            try {
                var cv = document.createElement('canvas');
                cv.width = cols; cv.height = rows;
                var ctx = cv.getContext('2d');
                ctx.drawImage(img, 0, 0, cols, rows);
                var data = ctx.getImageData(0, 0, cols, rows).data;
                // 图片是从上往下扫的，而世界坐标 y 向上，写入时要把行翻转
                for (var row = 0; row < rows; row++) {
                    var dstRow = rows - 1 - row;
                    for (var col = 0; col < cols; col++) {
                        var i = (row * cols + col) * 4;
                        var r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
                        var walk = 1;
                        if (a < 40) walk = 0;                                   // 岛外
                        else if (b > r + 18 && b > g + 6) walk = 0;             // 水面
                        else if (r > 190 && r - g > 95 && g < 130) walk = 0;     // 岩浆
                        grid[dstRow * cols + col] = walk;
                    }
                }
                // BlockEditor 阻挡格
                var bs = map.bw || 32;
                var noBlocks = /[?&]noblocks=1/.test(location.search);
                (noBlocks ? [] : (map.blocks || [])).forEach(function (p) {
                    var x0 = Math.floor(p[0] * bs / cell), y0 = Math.floor((map.h - (p[1] + 1) * bs) / cell);
                    var x1 = Math.floor((p[0] + 1) * bs / cell), y1 = Math.floor((map.h - p[1] * bs) / cell);
                    for (var yy = Math.max(0, y0); yy < Math.min(rows, y1); yy++)
                        for (var xx = Math.max(0, x0); xx < Math.min(cols, x1); xx++)
                            grid[yy * cols + xx] = 0;
                });
                var walkCount = 0;
                for (var wi = 0; wi < grid.length; wi++) walkCount += grid[wi];
                if (/[?&]debug=1/.test(location.search)) {
                    cc.log('[grid] ' + cols + 'x' + rows + ' walkable='
                        + (walkCount / grid.length * 100).toFixed(1) + '% blocks=' + (map.blocks ? map.blocks.length : 0));
                }
                self._gridReady = true;
            } catch (e) {
                cc.log('walk grid fail', e);
                self._gridReady = true;
            }
        };
        img.onerror = function () { self._gridReady = true; };
        img.src = map.ground;
    },

    cellAt: function (wx, wy) {
        var cx = Math.floor(wx / this.cellSize), cy = Math.floor(wy / this.cellSize);
        if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return 0;
        return this.grid[cy * this.cols + cx] ? 1 : 0;
    },

    canWalkAt: function (wx, wy) {
        if (!this._gridReady) return true;
        if (wx < 0 || wy < 0 || wx >= this.map.w || wy >= this.map.h) return false;
        return this.cellAt(wx, wy) === 1;
    },

    /** 为某个据点计算一张 BFS 距离场（一次性，后续 O(1) 查表） */
    fieldFor: function (b) {
        if (!this._gridReady || !this.grid) return null;
        var key = b.id;
        if (this._fields[key]) return this._fields[key];

        var c = this.cellSize, cols = this.cols, rows = this.rows;
        var sx = LB.clamp(Math.floor(b.wx / c), 0, cols - 1);
        var sy = LB.clamp(Math.floor(b.wy / c), 0, rows - 1);
        if (!this.grid[sy * cols + sx]) {
            var found = null;
            for (var r = 1; r <= 8 && !found; r++) {
                for (var ax = -r; ax <= r && !found; ax++) {
                    for (var ay = -r; ay <= r && !found; ay++) {
                        var qx = sx + ax, qy = sy + ay;
                        if (qx >= 0 && qy >= 0 && qx < cols && qy < rows && this.grid[qy * cols + qx]) found = [qx, qy];
                    }
                }
            }
            if (!found) return null;
            sx = found[0]; sy = found[1];
        }

        var field = new Int16Array(cols * rows);
        field.fill(-1);
        var queue = new Int32Array(cols * rows);
        var qh = 0, qt = 0;
        field[sy * cols + sx] = 0;
        queue[qt++] = sy * cols + sx;
        while (qh < qt) {
            var cur = queue[qh++];
            var cxx = cur % cols, cyy = (cur - cxx) / cols;
            var d = field[cur] + 1;
            for (var k = 0; k < 4; k++) {
                var nx = cxx + (k === 0 ? 1 : (k === 1 ? -1 : 0));
                var ny = cyy + (k === 2 ? 1 : (k === 3 ? -1 : 0));
                if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
                var idx = ny * cols + nx;
                if (!this.grid[idx] || field[idx] >= 0) continue;
                field[idx] = d;
                queue[qt++] = idx;
            }
        }
        this._fields[key] = field;
        return field;
    },

    /** 距离场下坡的下一格中心（作为航点） */
    nextWaypoint: function (unit, target) {
        var field = this.fieldFor(target);
        if (!field) return null;
        var c = this.cellSize, cols = this.cols, rows = this.rows;
        var cx = LB.clamp(Math.floor(unit.wx / c), 0, cols - 1);
        var cy = LB.clamp(Math.floor(unit.wy / c), 0, rows - 1);
        var best = null, bd = 1e9;
        var R = (field[cy * cols + cx] < 0) ? 4 : 1;   // 站在不可达区域就找更远的可达格
        for (var ax = -R; ax <= R; ax++) {
            for (var ay = -R; ay <= R; ay++) {
                if (!ax && !ay) continue;
                var nx = cx + ax, ny = cy + ay;
                if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
                var v = field[ny * cols + nx];
                if (v < 0) continue;
                var tx = nx * c + c / 2, ty = ny * c + c / 2;
                var score = v * 6 + LB.dist(unit.wx, unit.wy, tx, ty) * 0.1;
                if (score < bd) { bd = score; best = { x: tx, y: ty }; }
            }
        }
        return best;
    },

    /** 从距离场里挑一个下坡方向 */
    dirFromField: function (unit, field) {
        var c = this.cellSize, cols = this.cols, rows = this.rows;
        var cx = LB.clamp(Math.floor(unit.wx / c), 0, cols - 1);
        var cy = LB.clamp(Math.floor(unit.wy / c), 0, rows - 1);
        var best = null, bd = 1e9;
        for (var ax = -1; ax <= 1; ax++) {
            for (var ay = -1; ay <= 1; ay++) {
                if (!ax && !ay) continue;
                var nx = cx + ax, ny = cy + ay;
                if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
                var v = field[ny * cols + nx];
                if (v < 0) continue;
                var tx = nx * c + c / 2, ty = ny * c + c / 2;
                var dist = LB.dist(unit.wx, unit.wy, tx, ty);
                var score = v * 100 + dist;
                if (score < bd) { bd = score; best = { x: tx, y: ty }; }
            }
        }
        if (!best) return null;
        var dx = best.x - unit.wx, dy = best.y - unit.wy;
        var d2 = Math.sqrt(dx * dx + dy * dy) || 1;
        return { x: dx / d2, y: dy / d2 };
    },

    /** 目标方向：能直走就直走，被挡就沿距离场绕 */
    pathDir: function (unit, tx, ty, target) {
        var dx = tx - unit.wx, dy = ty - unit.wy;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = dx / d, ny = dy / d;

        if (!this._gridReady) return { x: nx, y: ny };
        if (this.canWalkAt(unit.wx + nx * 30, unit.wy + ny * 30)) return { x: nx, y: ny };

        if (target) {
            var field = this.fieldFor(target);
            if (field) {
                var dir = this.dirFromField(unit, field);
                if (dir) return dir;
            }
        }
        return { x: nx, y: ny };
    },

    /* ---------------- 单位 ---------------- */

    spawnUnit: function (kind, team, x, y) {
        if (this.units.length > 260) return null;
        var u = new LB.Unit(this, kind, team, x, y);
        u.owner = null;
        this.units.push(u);
        this.recountSoldiers();
        return u;
    },

    onUnitRemoved: function (u) {
        var i = this.units.indexOf(u);
        if (i >= 0) this.units.splice(i, 1);
        this.recountSoldiers();
    },

    recountSoldiers: function () {
        var n = 0, cap = 0;
        for (var i = 0; i < this.buildings.length; i++) {
            var b = this.buildings[i];
            if (b.own === this.playerTeam && b.type !== 'space') cap = Math.max(cap, b.cap || 0);
        }
        for (var j = 0; j < this.units.length; j++) if (this.units[j].team === this.playerTeam) n++;
        this.soldierCount = n;
        this.maxSoldiers = cap || 200;
    },

    nearestEnemyUnit: function (u) {
        var best = null, bd = u.view;
        for (var i = 0; i < this.units.length; i++) {
            var o = this.units[i];
            if (o === u || o.dead) continue;
            if (!this.isEnemy(o.team, u.team)) continue;
            var d = LB.dist(u.wx, u.wy, o.wx, o.wy);
            if (d < bd) { bd = d; best = o; }
        }
        return best;
    },

    nearestEnemyBuilding: function (u) {
        var best = null, bd = 1e9;
        for (var i = 0; i < this.buildings.length; i++) {
            var b = this.buildings[i];
            if (b.dead || b.type === 'space' || b.type === 'block') continue;
            if (!this.isEnemy(b.own, u.team)) continue;
            var d = LB.dist(u.wx, u.wy, b.wx, b.wy);
            if (d < bd) { bd = d; best = b; }
        }
        return best;
    },

    /* ---------------- 主循环 ---------------- */

    startUpdate: function () {
        var bf = this;
        this._last = Date.now();
        this._tickCount = 0;
        this.scene.update = function (dt) { bf.tick(dt); };
        this.scene.scheduleUpdate();
        if (/[?&]debug=1/.test(location.search)) cc.log('[bf] scheduleUpdate, running=' + this.scene._running);    },

    tick: function (dt) {
        if (this.over) return;
        this._tickCount++;
        if (this._tickCount % 120 === 1 && /[?&]debug=1/.test(location.search)) {
            cc.log('[bf] tick#' + this._tickCount + ' units=' + this.units.length + ' dt=' + dt.toFixed(3));
        }
        dt = Math.min(dt, 0.05);
        this.elapsed += dt;
        this._pathCalls = 0;

        // 单位
        for (var i = 0; i < this.units.length; i++) {
            var u = this.units[i];
            if (!u.dead) u.update(dt);
        }

        // 建筑：产出 / 塔攻击 / 占领
        this._spawnAcc.t = (this._spawnAcc.t || 0) + dt * 1000;
        for (var j = 0; j < this.buildings.length; j++) {
            var b = this.buildings[j];
            if (b.dead) continue;
            this.updateBuilding(b, dt);
        }

        // 胜负
        this.checkEnd();

        // HUD
        this.updateHUD();
    },

    updateBuilding: function (b, dt) {
        // 农场产金
        if (b.type === 'mine' && b.own >= 0) {
            b._goldAcc = (b._goldAcc || 0) + dt * 1000;
            if (b._goldAcc >= LB.Data.RULES.mineInterval) {
                b._goldAcc -= LB.Data.RULES.mineInterval;
                if (b.own === this.playerTeam) this.addGold(LB.Data.RULES.mineGold * b.level);
                this.spawnFloatingText(b.wx, b.wy + 60, '+' + (LB.Data.RULES.mineGold * b.level), cc.color(240, 210, 90));
            }
        }

        // 兵营产兵
        if (b.type === 'barrack' && b.own >= 0) {
            var capNow = this.countTeamUnits(b.own) + b.pending();
            if (capNow < b.cap) {
                b._spawnAcc = (b._spawnAcc || 0) + dt * 1000;
                var interval = LB.Data.RULES.barrackInterval;
                if (b._spawnAcc >= interval) {
                    b._spawnAcc -= interval;
                    var kind = b.trainKind || 'warrior';
                    var ang = Math.random() * Math.PI * 2;
                    var p = this.findFreeSpot(b.wx + Math.cos(ang) * 52, b.wy + Math.sin(ang) * 30 - 20);
                    var u = this.spawnUnit(kind, b.own, p.x, p.y);
                    if (u) {
                        u.owner = b;
                        LB.playSfx('barrack_create_' + LB.randInt(0, 3));
                    }
                }
            }
        }
        // 箭塔
        if (b.type === 'arrowtower' && b.own >= 0) {
            var cfg = LB.Data.cfg.build.arrowtower;
            b._fireAcc = (b._fireAcc || 0) + dt * 1000;
            if (b._fireAcc >= cfg.interval) {
                var target = this.nearestEnemyUnitInRange(b.wx, b.wy, cfg.range + b.level * 12, b.own);
                if (target) {
                    b._fireAcc = 0;
                    var dmg = (14 + b.level * 6) * LB.rand(0.9, 1.1);
                    target.hurt(dmg, b.own);
                    this.playEffect('bullet', 'Lightning', b.wx, b.wy + 46, 0.8, target);
                    LB.playSfx('town_attack_' + LB.randInt(0, 3));
                }
            }
        }

        // 占领：周围有足够己方士兵且非己方
        if (b.need > 0 && b.own !== this.playerTeam) {
            var cnt = this.countUnitsNear(b.wx, b.wy, 110, this.playerTeam);
            var enemyCnt = this.countUnitsNear(b.wx, b.wy, 110, -2, b.own);
            if (cnt >= b.need && enemyCnt === 0) {
                b.captureProgress += dt;
                if (b.captureProgress >= LB.Data.RULES.occupyTick / 1000) {
                    b.captureProgress = 0;
                    if (b.own === -1) b.capturedBy(this.playerTeam);
                    else {
                        b.own = this.playerTeam;
                        b.refresh();
                        this.spawnFloatingText(b.wx, b.wy + 70, '占领', this.teamColor(this.playerTeam));
                    }
                }
            } else {
                b.captureProgress = Math.max(0, b.captureProgress - dt * 0.5);
            }
        }
    },

    pending: function () { return 0; },

    countTeamUnits: function (team) {
        var n = 0;
        for (var i = 0; i < this.units.length; i++) if (!this.units[i].dead && this.units[i].team === team) n++;
        return n;
    },

    countUnitsNear: function (x, y, r, team, notTeam) {
        var n = 0;
        for (var i = 0; i < this.units.length; i++) {
            var u = this.units[i];
            if (u.dead) continue;
            if (team !== -2 && u.team !== team) continue;
            if (notTeam !== undefined && u.team === notTeam) continue;
            if (LB.dist(x, y, u.wx, u.wy) <= r) n++;
        }
        return n;
    },

    nearestEnemyUnitInRange: function (x, y, r, team) {
        var best = null, bd = r;
        for (var i = 0; i < this.units.length; i++) {
            var u = this.units[i];
            if (u.dead) continue;
            if (!this.isEnemy(u.team, team)) continue;
            var d = LB.dist(x, y, u.wx, u.wy);
            if (d < bd) { bd = d; best = u; }
        }
        return best;
    },

    findFreeSpot: function (x, y) {
        if (this.canWalkAt(x, y)) return { x: x, y: y };
        for (var r = 10; r <= 80; r += 10) {
            for (var a = 0; a < 8; a++) {
                var ang = a * Math.PI / 4;
                var nx = x + Math.cos(ang) * r, ny = y + Math.sin(ang) * r;
                if (this.canWalkAt(nx, ny)) return { x: nx, y: ny };
            }
        }
        return { x: x, y: y };
    },

    /* ---------------- 特效 / 文字 ---------------- */

    /** 播放一次性特效：特效力集在载入场景时已全部预载 */
    playEffect: function (atlasPath, group, x, y, scale) {
        var key = 'effect/' + atlasPath;
        var frames = LB.Atlas.frames(key, group);
        if (!frames.length) frames = LB.Atlas.frames(key);
        if (!frames.length) return null;

        var sp = new cc.Sprite(frames[0]);
        sp.setPosition(x, y);
        if (scale) sp.setScale(scale);
        this.effectLayer.addChild(sp);

        var arr = [];
        for (var i = 0; i < frames.length; i++) {
            var f = cc.spriteFrameCache.getSpriteFrame(frames[i]);
            if (f) arr.push(f);
        }
        if (!arr.length) { sp.removeFromParent(); return null; }
        var anim = new cc.Animation(arr, 0.045);
        sp.runAction(cc.sequence(cc.animate(anim), cc.callFunc(function () { sp.removeFromParent(); })));
        return sp;
    },

    spawnFloatingText: function (x, y, text, color) {
        var lb = new cc.LabelTTF(text, LB.FONT, 18);
        lb.setPosition(x, y);
        lb.setColor(color || cc.color(255, 240, 200));
        this.effectLayer.addChild(lb);
        lb.runAction(cc.sequence(
            cc.spawn(cc.moveBy(0.8, 0, 34), cc.fadeOut(0.8)),
            cc.callFunc(function () { lb.removeFromParent(); })
        ));
    },

    /* ---------------- 胜负 ---------------- */

    onCastleDown: function (team) {
        if (this.isEnemy(team, this.playerTeam)) {
            this.spawnFloatingText(this.map.w / 2, this.map.h / 2, '敌军主堡已被摧毁', cc.color(255, 240, 180));
        }
    },

    onBuildingDestroyed: function (b) {
        delete this._fields[b.id];
        // 变成"空地"，双方都可以重建（原版：重建即占领）
        b.dead = false;
        b.type = 'space';
        b.maxHp = 800;
        b.hp = 800;
        b.level = 1;
        b.need = 10;
        if (b.sprite) b.sprite.removeFromParent();
        b._buildSprite();
        b.refresh();
    },

    checkEnd: function () {
        if (this.over) return;
        var enemyCastleAlive = false, playerCastleAlive = false;
        for (var i = 0; i < this.buildings.length; i++) {
            var b = this.buildings[i];
            if (b.dead) continue;
            if (b.type !== 'castle') continue;
            if (b.own === this.playerTeam) playerCastleAlive = true;
            else if (this.isEnemy(b.own, this.playerTeam)) enemyCastleAlive = true;
        }
        if (!playerCastleAlive) return this.finish(false);
        if (!enemyCastleAlive && this.playerCastle) return this.finish(true);
        if (this.elapsed > this.timeLimit) this.finish(false);
    },

    finish: function (win) {
        if (this.over) return;
        this.over = true;
        var self = this;
        LB.playSfx(win ? 'shengli' : 'shibai');
        if (win) LB.Save.win(this.scene.mapKey, this.scene.mode, this.elapsed);
        this.scene.runAction(cc.sequence(cc.delayTime(1.1), cc.callFunc(function () {
            cc.director.runScene(new LB.ResultScene(win, self.scene.mapKey, self.scene.mode, self.elapsed));
        })));
    },

    /* ---------------- 玩家操作 ---------------- */

    addGold: function (n) {
        this.gold = Math.max(0, this.gold + n);
    },

    build: function (b, type) {
        var cost = (LB.Data.COST[type] || [0])[0];
        if (this.gold < cost) { LB.W.toast(this.scene, '金币不足'); return false; }
        this.addGold(-cost);
        b.type = type;
        b.level = 1;
        b.maxHp = type === 'arrowtower' ? 1400 : (type === 'barrack' ? 1600 : 1200);
        b.hp = b.maxHp;
        b.own = this.playerTeam;
        b.need = (LB.Data.cfg.build[type] || {}).need || 10;
        if (b.sprite) b.sprite.removeFromParent();
        b._buildSprite();
        b.refresh();
        var snd = type === 'mine' ? 'famer_build_1' : (type === 'barrack' ? 'barrack_build_1' : 'town_build_1');
        LB.playSfx(snd);
        return true;
    },

    upgradeBuilding: function (b) {
        var costLv = (LB.Data.COST[b.type] || [0])[Math.min(b.level, 3)];
        if (this.gold < costLv) { LB.W.toast(this.scene, '金币不足'); return false; }
        this.addGold(-costLv);
        b.upgrade();
        LB.playSfx('levelup_success');
        return true;
    },

    focusOn: function (b) {
        if (!b) return;
        var sc = this.scene;
        var size = cc.winSize;
        sc.world.x = size.width / 2 - b.wx * sc.camScale;
        sc.world.y = size.height / 2 - b.wy * sc.camScale;
        sc.clampCamera();
    },

    /** HUD 绑定 */
    bindHUD: function (map) {
        this.hud = map;
        // 原版这些面板平时是隐藏的，靠代码在点击时弹出
        ['img_info', 'img_options', 'img_confirm', 'label_time_warn'].forEach(function (n) {
            if (map[n]) map[n].setVisible(false);
        });
        this.updateHUD(true);
        var self = this;
        if (map['btn_pause']) {
            var pause = map['btn_pause'];
            cc.eventManager.addListener(cc.EventListener.create({
                event: cc.EventListener.TOUCH_ONE_BY_ONE, swallowTouches: true,
                onTouchBegan: function (t) { return LB.UI.hitTest(pause, t); },
                onTouchEnded: function () { self.scene.showPause(); }
            }), pause);
        }
    },

    updateHUD: function (force) {
        var m = this.hud;
        if (!m) return;
        if (LB.HUD && LB.HUD.labSoldier) {
            LB.HUD.labSoldier.setString(this.soldierCount + ' / ' + this.maxSoldiers);
            LB.HUD.labGold.setString(String(Math.floor(this.gold)));
            var left0 = Math.max(0, this.timeLimit - this.elapsed);
            LB.HUD.labTime.setString(LB.W.timeStr(left0));
            LB.HUD.labGem.setString('--');
        }
        var now = Date.now();
        if (!force && now - (this._hudAt || 0) < 200) return;
        this._hudAt = now;

        var setLab = function (name, text) {
            var n = m[name];
            if (n && n.setString) n.setString(text);
        };
        setLab('lab_soldier', this.soldierCount + '/' + this.maxSoldiers);
        setLab('lab_food', String(Math.floor(this.gold)));
        var left = Math.max(0, this.timeLimit - this.elapsed);
        setLab('lab_clock', LB.W.timeStr(left));
        setLab('lab_gem', '—');
    },

    bindSounds: function () {
        var bgm = (this.map.bgm || 'sound/back_grassland') + '.ogg';
        cc.audioEngine.setMusicVolume(0.35);
        cc.audioEngine.playMusic(LB.res(bgm), true);
    }
};
