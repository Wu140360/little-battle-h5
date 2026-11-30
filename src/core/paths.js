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
