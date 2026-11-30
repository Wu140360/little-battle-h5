/**
 * 精灵图集与动画工具
 *
 * APK 里的动画是以目录名分组的序列帧，例如
 *   warrior/0/move/000000.png ... warrior/0/move/000007.png
 * 这里在运行时按前缀聚合，生成 cc.Animation，行为与原版 CCAnimate 一致。
 *
 * 注意：不同图集里的帧名可能同名（比如 action/ 开头的帧在多张图集里都有），
 * 所以每张图集载入时都记录自己的帧名清单，取帧只在本图集范围内找，
 * 避免建筑拿到别张图集的帧。
 */
var LB = LB || {};

LB.Atlas = {
    _anims: {},
    _loaded: {},
    _frames: {},      // atlasKey -> [frameName]

    groupKey: function (atlas, prefix) { return atlas + '#' + prefix; },

    /** 统一成 'scene_entry/xxx' 或 'level/xxx' 形式的相对路径（不含扩展名） */
    pathOf: function (name) {
        return name.indexOf('/') >= 0 ? name : ('scene_entry/' + name);
    },

    load: function (names, progress, done) {
        var loaded = 0, self = this;
        var todo = [];
        names.forEach(function (n) {
            var key = self.pathOf(n);
            if (self._loaded[key]) return;
            todo.push(key);
        });
        var total = todo.length;
        if (!total) { done && done(); return; }

        var tick = function (key, err) {
            loaded++;
            progress && progress(loaded, total, key, err);
            if (loaded >= total) { done && done(); }
        };

        todo.forEach(function (key) {
            var plist = LB.res(key + '.plist');
            var png = LB.res(key + '.png');
            cc.loader.load([plist, png], function (err) {
                if (!err) {
                    var dict = cc.loader.getRes(plist);
                    var tex = cc.textureCache.getTextureForKey(png);
                    cc.spriteFrameCache.addSpriteFrames(plist, tex);
                    var list = [];
                    if (dict && dict.frames) {
                        for (var k in dict.frames) list.push(k);
                    }
                    list.sort();
                    self._frames[key] = list;
                    self._loaded[key] = true;
                } else {
                    cc.log('[atlas] load fail ' + key);
                }
                tick(key, err);
            });
        });
    },

    /** 某图集下以 prefix 开头的帧（按名字排序） */
    frames: function (atlas, prefix) {
        var key = this.pathOf(atlas);
        var list = this._frames[key];
        if (!list) return [];
        if (!prefix) return list.slice();
        var start = prefix + '/';
        return list.filter(function (n) { return n.indexOf(start) === 0 && n.length > start.length; });
    },

    /** 生成（并缓存）动画 */
    anim: function (atlas, prefix, delay, loops) {
        var key = this.groupKey(this.pathOf(atlas), prefix) + '#' + delay + '#' + (loops === 0 ? 0 : 1);
        if (this._anims[key]) return this._anims[key];
        var names = this.frames(atlas, prefix);
        if (!names.length) return null;
        var frames = names.map(function (n) { return cc.spriteFrameCache.getSpriteFrame(n); });
        var a = new cc.Animation(frames, delay === undefined ? 0.08 : delay);
        if (loops !== 0) a.setLoops(cc.REPEAT_FOREVER);
        this._anims[key] = a;
        return a;
    },

    frame: function (name) { return cc.spriteFrameCache.getSpriteFrame(name); },

    has: function (name) { return !!cc.spriteFrameCache.getSpriteFrame(name); }
};
