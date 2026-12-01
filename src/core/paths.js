/**
 * 资源路径与常用工具
 * 所有原始资源都放在 assets/ 下，路径与 APK 内完全一致，
 * 这样 XML/JSON 里出现的 "scene_entry/warrior.plist"、"sound/xxx" 可以直接使用。
 */
var LB = LB || {};

LB.res = function (p) { return 'assets/' + p; };

/** 关卡地表图 / 解析后的地图数据 */
LB.mapGround = function (key) { return 'data/ground/' + key + '.png'; };

LB.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
LB.lerp = function (a, b, t) { return a + (b - a) * t; };
LB.dist = function (ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); };
LB.rand = function (a, b) { return a + Math.random() * (b - a); };
LB.randInt = function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); };
LB.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };

/** 毫秒级时间戳（游戏内计时用，暂停时不受影响） */
LB.now = function () { return Date.now(); };

/** 深拷贝（纯数据） */
LB.clone = function (o) { return JSON.parse(JSON.stringify(o)); };

LB.FONT = 'MVBOLI';
/* MVBOLI 的 1 和 7 几乎同形，纯数字读数改用系统字体保证可读 */
LB.FONT_NUM = '"Microsoft YaHei", "PingFang SC", sans-serif';
LB.DESIGN_W = 960;
LB.DESIGN_H = 640;

/**
 * 直接走 XHR 取 JSON
 * cc.loader 在 3.12 里对 json 的处理会缓存空对象，这里不依赖它，
 * 数据文件（maps/levels/i18n/关卡描述/UI 布局）统一用这个函数。
 */
LB.getJSON = function (url, cb) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.onreadystatechange = function () {
        if (/[?&]debug=1/.test(location.search) && xhr.readyState === 4)
            cc.log('[xhr] ' + url + ' -> ' + xhr.status + ' len=' + xhr.responseText.length);
        if (xhr.readyState !== 4) return;
        if (xhr.status >= 200 && xhr.status < 300) {
            try { cb(null, JSON.parse(xhr.responseText)); }
            catch (e) { cb(e, null); }
        } else {
            cb(new Error('HTTP ' + xhr.status + ' ' + url), null);
        }
    };
    if (/[?&]debug=1/.test(location.search)) cc.log('[xhr] send ' + url);
    xhr.send(null);
};

/* ---- 音效：原版文件名不完全按兵种命名（warrior -> war_*），这里集中映射 ---- */
LB.SND_ATTACK = {
    warrior: ['war_attack_1', 'war_attack_2', 'war_attack_3'],
    archer: ['archer_attack_1', 'archer_attack_2'],
    duzi: ['duzi_attack_1', 'duzi_attack_2', 'duzi_attack_3'],
    skull: ['skull_attack_1', 'skull_attack_2']
};
LB.SND_DIE = {
    warrior: ['war_die_1', 'war_die_2', 'war_die_3'],
    archer: ['archer_die_1', 'archer_die_2', 'archer_die_3'],
    duzi: ['duzi_die_1', 'duzi_die_2', 'duzi_die_3'],
    skull: ['skull_die_1', 'skull_die_2']
};
LB._missingSfx = {};

/** 统一播放入口：缺失的音效只报一次，不刷屏 */
LB.playSfx = function (name) {
    if (!name || LB._missingSfx[name]) return;
    try {
        cc.audioEngine.playEffect(LB.res('sound/' + name + '.ogg'), false);
    } catch (e) {
        LB._missingSfx[name] = true;
    }
};
