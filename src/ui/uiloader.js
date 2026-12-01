/**
 * CocoStudio 1.2 UI 加载器
 *
 * APK 里所有界面（assets/gui/uiwork/*.json）都是 CocoStudio 导出的控件树。
 * 这里把它还原成 cocos2d-html5 的节点树，做到"界面沿用原版、像素不变"，
 * 而不是重新画一套 UI。
 *
 * 坐标约定：CocoStudio 用左下角为原点、锚点生效，cocos2d 同样如此，
 * 所以 x/y 可以直接用；positionType=1 时才按父容器百分比换算。
 */
var LB = LB || {};

LB.UI = {
    ROOT: 'gui/uiwork/',

    /** 把 json 载入成节点树，回调 (root, map) */
    load: function (json, onDone) {
        var self = this;
        if (!json || !json.widgetTree) {
            cc.log('[ui] bad json: ' + (typeof json) + ' keys=' + (json && typeof json === 'object' ? Object.keys(json).join(',') : String(json).slice(0, 80)));
            onDone && onDone(new cc.Node(), {});
            return;
        }
        var textures = [];
        var collect = function (n) {
            var o = n.options || {};
            ['fileNameData', 'normalData', 'pressedData', 'disabledData', 'textureData', 'backGroundImageData'].forEach(function (k) {
                var d = o[k];
                if (d && d.path && d.resourceType === 0) textures.push(d.path);
            });
            (n.children || []).forEach(collect);
        };
        collect(json.widgetTree);
        textures = textures.filter(function (v, i, a) { return a.indexOf(v) === i; });

        var urls = textures.map(function (p) { return LB.res(self.ROOT + p); });
        cc.loader.load(urls, function () {
            var map = {};
            var root = self.buildNode(json.widgetTree, map);
            root.setContentSize(cc.size(json.designWidth, json.designHeight));
            onDone && onDone(root, map);
        });
    },

    _tex: function (d) {
        if (!d || !d.path) return null;
        return cc.textureCache.getTextureForKey(LB.res(this.ROOT + d.path));
    },

    _applyCommon: function (node, o) {
        node.setAnchorPoint(o.anchorPointX === undefined ? 0.5 : o.anchorPointX,
            o.anchorPointY === undefined ? 0.5 : o.anchorPointY);
        // 贴图按控件尺寸做过缩放（_fit），控件自身的 scale 要叠加上去
        var fx = node._fit ? node._fit[0] : 1;
        var fy = node._fit ? node._fit[1] : 1;
        node.setScaleX((o.scaleX === undefined ? 1 : o.scaleX) * fx);
        node.setScaleY((o.scaleY === undefined ? 1 : o.scaleY) * fy);
        if (o.rotation) node.setRotation(o.rotation);
        if (o.opacity !== undefined && o.opacity < 255) node.setOpacity(o.opacity);
        if (o.visible === false) node.setVisible(false);
        if (o.colorR !== undefined && (o.colorR !== 255 || o.colorG !== 255 || o.colorB !== 255)) {
            node.setColor(cc.color(o.colorR, o.colorG, o.colorB));
        }
        return node;
    },

    _place: function (node, o, parentSize) {
        var px = o.x || 0, py = o.y || 0;
        if (o.positionType === 1 && parentSize && parentSize.width) {
            px = parentSize.width * (o.positionPercentX || 0);
            py = parentSize.height * (o.positionPercentY || 0);
        }
        node.setPosition(px, py);
    },

    _fitSprite: function (tex, w, h) {
        var s = new cc.Sprite();
        s.setTexture(tex);
        s.setAnchorPoint(0, 0);
        var ts = tex.getContentSize();
        if (w && h) {
            s.setScaleX(w / ts.width);
            s.setScaleY(h / ts.height);
        }
        return s;
    },

    buildNode: function (n, map) {
        var o = n.options || {};
        var cls = o.classname || n.classname || 'Node';
        var w = o.width === undefined ? 0 : o.width;
        var h = o.height === undefined ? 0 : o.height;
        var node;

        switch (cls) {
            case 'Panel':
            case 'ScrollView':
            case 'ListView':
            case 'PageView': {
                node = new cc.Node();
                node.setContentSize(cc.size(w, h));
                var bgTex = this._tex(o.backGroundImageData);
                if (bgTex) {
                    node.addChild(this._fitSprite(bgTex, w, h), -1);
                } else if (o.bgColorOpacity) {
                    var col = new cc.LayerColor(
                        cc.color(o.bgColorR || 0, o.bgColorG || 0, o.bgColorB || 0, o.bgColorOpacity), w, h);
                    col.setAnchorPoint(0, 0);
                    node.addChild(col, -1);
                }
                break;
            }
            case 'ImageView': {
                var tex = this._tex(o.fileNameData);
                node = new cc.Sprite();
                if (tex) {
                    node.setTexture(tex);
                    var ts = tex.getContentSize();
                    node.setTextureRect(cc.rect(0, 0, ts.width, ts.height));
                    if (w && h && ts.width > 0 && ts.height > 0) node._fit = [w / ts.width, h / ts.height];
                }
                node.setContentSize(cc.size(w, h));
                break;
            }
            case 'Button': {
                node = new cc.Node();
                node.setContentSize(cc.size(w, h));
                var self = this;
                var mk = function (d) {
                    var t = self._tex(d);
                    if (!t) return null;
                    var s = new cc.Sprite();
                    s.setTexture(t);
                    s.setAnchorPoint(0, 0);
                    var ts = t.getContentSize();
                    if (w && h) s.setScaleX(w / ts.width), s.setScaleY(h / ts.height);
                    s.setPosition(0, 0);
                    return s;
                };
                node._normal = mk(o.normalData || o.fileNameData);
                node._pressed = mk(o.pressedData);
                if (node._normal) node.addChild(node._normal, 0);
                if (node._pressed) { node._pressed.setVisible(false); node.addChild(node._pressed, 1); }
                if (o.text) {
                    var lb = new cc.LabelTTF(o.text, LB.FONT, o.fontSize || 20);
                    lb.setPosition(w / 2, h / 2);
                    lb.setColor(cc.color(o.textColorR === undefined ? 255 : o.textColorR,
                        o.textColorG === undefined ? 255 : o.textColorG,
                        o.textColorB === undefined ? 255 : o.textColorB));
                    node.addChild(lb, 2);
                    node._label = lb;
                }
                node._isButton = true;
                break;
            }
            case 'Label': {
                node = new cc.LabelTTF(o.text || '', LB.FONT, o.fontSize || 20);
                node.setHorizontalAlignment(o.hAlignment === 1 ? cc.TEXT_ALIGNMENT_LEFT
                    : (o.hAlignment === 2 ? cc.TEXT_ALIGNMENT_RIGHT : cc.TEXT_ALIGNMENT_CENTER));
                node.setVerticalAlignment(cc.VERTICAL_TEXT_ALIGNMENT_CENTER);
                node.setColor(cc.color(o.colorR === undefined ? 255 : o.colorR,
                    o.colorG === undefined ? 255 : o.colorG,
                    o.colorB === undefined ? 255 : o.colorB));
                node._uiText = true;
                break;
            }
            case 'LoadingBar': {
                node = new cc.Node();
                node.setContentSize(cc.size(w, h));
                var bt = this._tex(o.textureData);
                if (bt) {
                    var fill = this._fitSprite(bt, w, h);
                    node.addChild(fill, 0);
                    node._fill = fill;
                    node._full = { w: w, h: h };
                }
                node._pct = o.percent || 0;
                node.setPercent = function (p) {
                    this._pct = p;
                    if (this._fill) {
                        var ratio = LB.clamp(p / 100, 0, 1);
                        var ts = this._fill.getTexture().getContentSize();
                        this._fill.setTextureRect(cc.rect(0, 0, ts.width * ratio, ts.height));
                    }
                };
                break;
            }
            default: {
                node = new cc.Node();
                node.setContentSize(cc.size(w, h));
            }
        }

        if (w && h) node.setContentSize(cc.size(w, h));
        this._applyCommon(node, o);

        if (o.ZOrder) node.setLocalZOrder(o.ZOrder);
        if (o.tag) node.setTag(o.tag);
        if (o.name) {
            node._uiName = o.name;
            if (map && !map[o.name]) map[o.name] = node;
        }

        var self2 = this;
        var childSize = node.getContentSize();
        (n.children || []).forEach(function (c) {
            var child = self2.buildNode(c, map);
            self2._place(child, c.options || {}, childSize);
            node.addChild(child);
        });

        this._place(node, o, null);

        if (node._isButton) {
            var press = function () {
                if (node._pressed) { node._pressed.setVisible(true); if (node._normal) node._normal.setVisible(false); }
                node.setScale(0.97);
            };
            var release = function () {
                if (node._pressed) { node._pressed.setVisible(false); if (node._normal) node._normal.setVisible(true); }
                node.setScale(1);
            };
            node.onPress = press;
            node.onRelease = release;
            var listener = cc.EventListener.create({
                event: cc.EventListener.TOUCH_ONE_BY_ONE,
                swallowTouches: true,
                onTouchBegan: function (t, e) {
                    if (!node.isVisible()) return false;
                    var p = node.convertToNodeSpace(t.getLocation());
                    var s = node.getContentSize();
                    var a = node.getAnchorPoint();
                    var x0 = -a.x * s.width, y0 = -a.y * s.height;
                    if (p.x >= x0 && p.x <= x0 + s.width && p.y >= y0 && p.y <= y0 + s.height) {
                        press();
                        node._down = true;
                        return true;
                    }
                    return false;
                },
                onTouchEnded: function () {
                    release();
                    if (node._down) {
                        node._down = false;
                        cc.eventManager.dispatchCustomEvent('LB_BUTTON', node);
                    }
                },
                onTouchCancelled: function () { release(); node._down = false; }
            });
            cc.eventManager.addListener(listener, node);
            node._listener = listener;
        }

        return node;
    },

    /** 锚点感知的命中测试 */
    hitTest: function (node, touch) {
        var p = node.convertToNodeSpace(touch.getLocation());
        var s = node.getContentSize();
        var a = node.getAnchorPoint();
        var x0 = -a.x * s.width, y0 = -a.y * s.height;
        return p.x >= x0 && p.x <= x0 + s.width && p.y >= y0 && p.y <= y0 + s.height;
    },

    /** 递归按名字找节点 */
    find: function (root, name) {
        if (root._uiName === name) return root;
        var ch = root.getChildren();
        for (var i = 0; i < ch.length; i++) {
            var r = this.find(ch[i], name);
            if (r) return r;
        }
        return null;
    }
};
