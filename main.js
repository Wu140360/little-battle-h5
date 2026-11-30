/**
 * 小小战役 HTML5 —— 启动入口
 *
 * 原版是 cocos2d-x 2.2.3（C++ 原生 + Marmalade 打包）。
 * 这里用同一引擎家族的 HTML5 运行时 cocos2d-html5 3.12 承载，
 * 资源与关卡数据全部沿用 APK 内的原始文件，只把 C++ 逻辑改写为 JS。
 */
(function () {

    /* 主循环看门狗：
       浏览器把标签页放到后台时 requestAnimationFrame 会被暂停，
       引擎的 rAF 循环就永远不推进。这里检测到 1.2 秒内没有新帧，
       就改用定时器驱动 director.mainLoop，保证后台/嵌入场景也能跑。 */
    function watchMainLoop() {
        var base = cc.director.getTotalFrames();
        setTimeout(function () {
            if (cc.director.getTotalFrames() > base) return;
            if (LB._timerLoop) return;
            LB._timerLoop = setInterval(function () {
                try { cc.director.mainLoop(); } catch (e) { }
            }, 1000 / 40);
            cc.log('[loop] rAF 未推进，已切换定时器驱动');
            document.addEventListener('visibilitychange', function () {
                if (!document.hidden && LB._timerLoop) {
                    clearInterval(LB._timerLoop);
                    LB._timerLoop = null;
                }
            });
        }, 1200);
    }

    cc.game.onStart = function () {
        cc.view.adjustViewPort(true);
        // 原始 UI 设计分辨率 960x640（取自 CocoStudio 工程 main_ui.json）
        cc.view.setDesignResolutionSize(960, 640, cc.ResolutionPolicy.SHOW_ALL);
        cc.view.resizeWithBrowserSize(true);
        cc.view.enableRetina(false);

        LB.Data.init();
        cc.director.runScene(new LB.LoadingScene());
        watchMainLoop();

        if (/debug=1/.test(location.search)) {
            setInterval(function () {
                try {
                    cc.log('frames=' + cc.director.getTotalFrames()
                        + ' scene=' + (cc.director.getRunningScene() ? cc.director.getRunningScene()._className || '?' : 'null')
                        + ' timer=' + (LB._timerLoop ? 'y' : 'n'));
                } catch (e) { }
            }, 4000);
        }
    };
    cc.game.run();
})();
