document.addEventListener('DOMContentLoaded', function () {
    // 全局常量与轻量定时器状态（须在 initStarryBackground 调用前初始化，避免 TDZ）
    const DEFAULT_STAR_COUNT = 22;
    const DANGER_ZONE_RATIO = 0.35; // 方程底部进入容器底部 35% 时立即开始变红渐变
    let collisionLoopTimer = null;
    let starResizeTimer = null;
    let cannonActiveTimer = null;

    // 初始化星空背景
    initStarryBackground();

    // 碰撞检测调试开关 - 设置为true可以显示碰撞区域
    window.DEBUG_COLLISION = false;

    // 按操作系统判断是否为移动/平板系统（Android / iOS / iPadOS 13+ / 鸿蒙等）
    // 桌面系统（Windows / 真 macOS / Linux）即使拉窄窗口或带触屏也不弹出软键盘
    let virtualKeyboardInitialized = false;
    function isMobileOrTabletOS() {
        const ua = navigator.userAgent || '';
        const uadPlatform = (navigator.userAgentData && navigator.userAgentData.platform) || '';
        const legacyPlatform = navigator.platform || '';
        const maxTouchPoints = navigator.maxTouchPoints || 0;

        // iPadOS 13+ 默认将 UA 伪装为 Mac，需结合 maxTouchPoints > 1 区分真 Mac
        const isIPadOS = (/Macintosh/i.test(ua) || legacyPlatform === 'MacIntel') && maxTouchPoints > 1;
        const isMobileUA = /Android|webOS|iPhone|iPad|iPod|HarmonyOS|OpenHarmony|BlackBerry|IEMobile|Opera Mini/i.test(ua);
        const isMobileUAData = /Android|iOS|HarmonyOS/i.test(uadPlatform);

        return isIPadOS || isMobileUA || isMobileUAData;
    }

    function shouldShowVirtualKeyboard() {
        return isMobileOrTabletOS();
    }

    // DOM元素
    const startScreen = document.getElementById('start-screen');
    const settingsBackdrop = document.getElementById('settings-backdrop');
    const settingsPanel = document.getElementById('settings-panel');
    const gameContainer = document.getElementById('game-container');
    const scoreElement = document.getElementById('score');
    const timeElement = document.getElementById('time');
    const levelElement = document.getElementById('level');
    const levelProgressElement = document.getElementById('level-progress');
    const historyList = document.getElementById('history-list');
    const gameAreaElement = document.querySelector('.game-area');
    const equationsContainer = document.getElementById('equations-container');
    const equationsCanvas = document.getElementById('equations-canvas');
    const equationsCtx = (equationsCanvas && typeof equationsCanvas.getContext === 'function')
        ? equationsCanvas.getContext('2d')
        : null;
    const effectsContainer = document.getElementById('effects-container');
    const shooter = document.getElementById('shooter');
    const answerInput = document.getElementById('answer-input');
    const answerDisplay = document.getElementById('answer-display');
    const levelTransition = document.getElementById('level-transition');
    const levelNumber = document.getElementById('level-number');
    const levelCompleteTagline = document.getElementById('level-complete-tagline');
    const levelRewardElement = document.getElementById('level-reward');
    const levelScore = document.getElementById('level-score');
    const gameOverPanel = document.getElementById('game-over-panel');
    const finalScore = document.getElementById('final-score');
    const finalLevel = document.getElementById('final-level');
    const pauseOverlay = document.getElementById('pause-overlay');
    const resumeBtn = document.getElementById('resume-btn');
    const specialAttackCountElement = document.getElementById('special-attack-count');
    const shockwaveAttackCountElement = document.getElementById('shockwave-attack-count'); // 新增冲击波计数元素
    const virtualKeyboard = document.getElementById('virtual-keyboard'); // 虚拟键盘元素
    const settingsProgressText = document.getElementById('settings-progress-text');
    const resetProgressBtn = document.getElementById('reset-progress-btn');

    // 设置选项
    const startStageSelect = document.getElementById('start-stage');
    const fallingSpeedSelect = document.getElementById('falling-speed');
    const soundEnabledCheckbox = document.getElementById('sound-enabled');
    const bgmusicEnabledCheckbox = document.getElementById('bgmusic-enabled');

    // 按钮
    const startBtn = document.getElementById('start-btn');
    const settingsBtn = document.getElementById('settings-btn');
    const startGameBtn = document.getElementById('start-game-btn');
    const cancelSettingsBtn = document.getElementById('cancel-settings-btn');
    const inGameSettingsBtn = document.getElementById('in-game-settings-btn');
    const nextLevelBtn = document.getElementById('next-level-btn');
    const playAgainBtn = document.getElementById('play-again-btn');
    const backToMenuBtn = document.getElementById('back-to-menu-btn');
    let settingsOpenedInGame = false;
    let settingsOpenedStageValue = '1';

    // 游戏变量
    let score = 0;
    let timer;
    let timeLeft = 60;
    let totalAttempts = 0;
    let correctAttempts = 0;
    let level = 1;
    let levelProgress = 0;
    let levelRequirement = 10; // 每关需要正确回答的题目数量
    let levelMultiplier = 1.0;
    let fallingEquations = [];
    let destroyedEquations = [];
    let equationGenerationTimer;
    let gameActive = false;
    let isPaused = false;
    let pendingResumeStartGen = false;
    let musicWasPlayingBeforePause = false;
    let currentlyFocusedEquationId = null;
    let equationsCanvasWidth = 0;
    let equationsCanvasHeight = 0;
    let equationsCanvasDpr = 1;
    let equationsRenderRafId = null;
    let equationsLastFrameTime = 0;
    let cachedCannonLocal = null;
    let lastCannonRectTime = 0;
    let lastAimCannonCenter = null;
    let shooterPosition = { x: 0, y: 0 };
    let audioInitialized = false;
    let currentCannonAngle = 0; // 跟踪当前炮塔角度
    let hintDisplayed = false; // 跟踪提示是否已经显示过（全局会话标志）
    let totalGenerated = 0; // 跟踪当前关卡已生成的方程总数

    // 新增：用于跟踪单关统计数据的变量
    let scoreThisLevel = 0;
    let attemptsThisLevel = 0;
    let correctAttemptsThisLevel = 0;

    // 新增：必杀技相关变量与上限
    const MAX_SPECIAL_ATTACK_COUNT = 3; // 星空扫射持有上限
    let specialAttackCount = 1; // 初始扫射技能数量
    let isSpecialAttackActive = false; // 是否正在使用必杀技
    let specialAttackCooldown = false; // 必杀技是否在冷却中

    // 新增：冲击波必杀技相关变量与上限
    const MAX_SHOCKWAVE_ATTACK_COUNT = 3; // 雷霆冲击持有上限
    let shockwaveAttackCount = 1; // 初始冲击波技能数量
    let isShockwaveAttackActive = false; // 是否正在使用冲击波
    let shockwaveAttackCooldown = false; // 冲击波是否在冷却中
    let shockwaveAttackRadius = 300; // 冲击波影响半径

    // 会话与状态守卫：防止重复绑定监听器及跨局/跨关定时器污染
    let keyboardControlInitialized = false;
    let gameRoundId = 0;
    let answerFadeTimer = null;

    // 炮台按键视觉反馈（可重置定时器，避免连续按键提前移除）
    function pulseCannonActive() {
        if (!shooter) return;
        shooter.classList.add('active');
        if (cannonActiveTimer) {
            clearTimeout(cannonActiveTimer);
        }
        cannonActiveTimer = setTimeout(() => {
            shooter.classList.remove('active');
            cannonActiveTimer = null;
        }, 150);
    }

    // 取消正在进行的答案淡出动画，避免干扰新输入
    function cancelAnswerFade() {
        if (answerFadeTimer) {
            clearTimeout(answerFadeTimer);
            answerFadeTimer = null;
        }
        const answerDisplayContainer = document.querySelector('.answer-display');
        if (answerDisplayContainer) {
            answerDisplayContainer.classList.remove('fadeOut');
        }
    }

    function setAnswerDisplayText(text) {
        cancelAnswerFade();
        answerDisplay.textContent = text;
    }

    function clearAnswerInputAndDisplay() {
        cancelAnswerFade();
        answerInput.value = '';
        answerDisplay.textContent = '';
    }

    // 重置技能运行时状态与输入淡出状态
    function resetCombatStates() {
        cancelAnswerFade();
        isSpecialAttackActive = false;
        specialAttackCooldown = false;
        isShockwaveAttackActive = false;
        shockwaveAttackCooldown = false;
        updateSpecialAttackDisplay();
        updateShockwaveAttackDisplay();
    }

    // ===== 失焦暂停 / 恢复控制 =====
    function canPauseGame() {
        return gameActive &&
            !isPaused &&
            (!settingsPanel || !settingsPanel.classList.contains('active')) &&
            (!levelTransition || !levelTransition.classList.contains('active')) &&
            (!gameOverPanel || !gameOverPanel.classList.contains('active'));
    }

    function hidePauseOverlay() {
        isPaused = false;
        pendingResumeStartGen = false;
        musicWasPlayingBeforePause = false;
        if (pauseOverlay) {
            pauseOverlay.classList.remove('active');
        }
    }

    function pauseGame() {
        if (!canPauseGame()) return;
        isPaused = true;
        stopEquationsRenderLoop();
        stopEquationGeneration();

        const music = document.getElementById('background-music');
        if (music && !music.paused) {
            musicWasPlayingBeforePause = true;
            try {
                music.pause();
            } catch (e) {
                console.log('暂停背景音乐失败:', e);
            }
        } else {
            musicWasPlayingBeforePause = false;
        }

        if (pauseOverlay) {
            pauseOverlay.classList.add('active');
        }
    }

    function resumeGame() {
        if (!isPaused) return;
        isPaused = false;
        if (pauseOverlay) {
            pauseOverlay.classList.remove('active');
        }
        if (!gameActive) {
            pendingResumeStartGen = false;
            musicWasPlayingBeforePause = false;
            return;
        }

        if (musicWasPlayingBeforePause && bgmusicEnabledCheckbox && bgmusicEnabledCheckbox.checked) {
            const music = document.getElementById('background-music');
            if (music) {
                try {
                    const p = music.play();
                    if (p && typeof p.catch === 'function') {
                        p.catch(() => {});
                    }
                } catch (e) {
                    console.log('恢复背景音乐失败:', e);
                }
            }
        }
        musicWasPlayingBeforePause = false;

        // 恢复出题（避免重复多刷一道题）
        if (pendingResumeStartGen) {
            pendingResumeStartGen = false;
            startEquationGeneration(true);
            if (!hintDisplayed) {
                createSpecialAttackHint();
            }
        } else if (totalGenerated < levelRequirement && !document.querySelector('.level-title')) {
            startEquationGeneration(false);
        }

        // 无缝恢复画布渲染循环（重置首帧时间戳，零跳格）
        equationsLastFrameTime = 0;
        if (fallingEquations.length > 0 || destroyedEquations.length > 0) {
            startEquationsRenderLoop();
        }

        if (!shouldShowVirtualKeyboard() && answerInput) {
            answerInput.focus();
        }
    }

    // 停止并清理统一的碰撞检测循环
    function stopCollisionLoop() {
        if (collisionLoopTimer) {
            clearInterval(collisionLoopTimer);
            collisionLoopTimer = null;
        }
    }

    // ===== 高清单层 Canvas 口算题渲染层（DPR 封顶 2，无题自动休眠） =====
    const EQUATION_FONT_FAMILY = "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif";
    const FILL_BLANK_PLACEHOLDER = '(   )';

    function getEquationFontSize(displayText) {
        const vw = window.innerWidth || equationsCanvasWidth || 1280;
        // 忽略填括号内多余空格，避免短题因留白字符变多而被误缩小字号
        const len = displayText.replace(/\(\s+\)/g, '( )').length;
        if (vw <= 480) {
            if (len >= 16) return 13;
            if (len >= 13) return 14;
            return 16;
        }
        if (vw <= 768) {
            if (len >= 16) return 13.1;
            if (len >= 13) return 15.2;
            return 17.6;
        }
        if (vw <= 1024) {
            if (len >= 16) return 16;
            if (len >= 13) return 18;
            return 20.8;
        }
        if (len >= 16) return 19.2;
        if (len >= 13) return 23;
        return 28;
    }

    function measureEquationBox(eq) {
        const fontSize = getEquationFontSize(eq.displayText);
        eq.fontSize = fontSize;
        eq.height = fontSize * 1.25;
        if (equationsCtx && typeof equationsCtx.measureText === 'function') {
            equationsCtx.font = `700 ${fontSize}px ${EQUATION_FONT_FAMILY}`;
            const metrics = equationsCtx.measureText(eq.displayText);
            eq.width = (metrics && metrics.width) ? metrics.width : eq.displayText.length * fontSize * 0.6;
        } else {
            eq.width = eq.displayText.length * fontSize * 0.6;
        }
    }

    // 创建离屏文字精灵（单次 fillText 光栅化，每帧改用 drawImage 走浮点双线性插值，彻底消除横向 X 轴像素吸附抖动）
    const EQUATION_SPRITE_PAD = 4;

    function createTextSprite(text, fontSize, fillStyle, dpr) {
        const sprite = document.createElement('canvas');
        if (!sprite || typeof sprite.getContext !== 'function') return null;
        const sCtx = sprite.getContext('2d');
        if (!sCtx) return null;

        const font = `700 ${fontSize}px ${EQUATION_FONT_FAMILY}`;
        sCtx.font = font;
        const metrics = typeof sCtx.measureText === 'function' ? sCtx.measureText(text) : null;
        const logicalW = (metrics && metrics.width) ? metrics.width : text.length * fontSize * 0.6;
        const logicalH = fontSize * 1.25;
        const pad = EQUATION_SPRITE_PAD;
        const totalW = Math.ceil(logicalW + pad * 2);
        const totalH = Math.ceil(logicalH + pad * 2);

        sprite.width = Math.max(1, Math.round(totalW * dpr));
        sprite.height = Math.max(1, Math.round(totalH * dpr));
        if (typeof sCtx.setTransform === 'function') {
            sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        sCtx.font = font;
        sCtx.textAlign = 'center';
        sCtx.textBaseline = 'middle';
        sCtx.fillStyle = fillStyle;
        sCtx.fillText(text, totalW / 2, totalH / 2);

        return {
            canvas: sprite,
            logicalW: totalW,
            logicalH: totalH,
            textW: logicalW,
            textH: logicalH
        };
    }

    function buildEquationSprites(eq) {
        const dpr = equationsCanvasDpr || Math.min(window.devicePixelRatio || 1, 2);
        const fontSize = getEquationFontSize(eq.displayText);
        eq.fontSize = fontSize;
        if (eq.destroyed) {
            eq.greenSprite = createTextSprite(eq.displayText, fontSize, '#5ec4ff', dpr);
            eq.whiteSprite = null;
            eq.redSprite = null;
            if (eq.greenSprite) {
                eq.width = eq.greenSprite.textW;
                eq.height = eq.greenSprite.textH;
                return;
            }
        } else {
            eq.whiteSprite = createTextSprite(eq.displayText, fontSize, 'rgba(255, 255, 255, 0.94)', dpr);
            eq.redSprite = createTextSprite(eq.displayText, fontSize, 'rgba(255, 190, 107, 0.98)', dpr);
            if (eq.whiteSprite) {
                eq.width = eq.whiteSprite.textW;
                eq.height = eq.whiteSprite.textH;
                return;
            }
        }
        measureEquationBox(eq);
    }

    function clearEquationsCanvas() {
        if (!equationsCtx) return;
        equationsCtx.clearRect(0, 0, equationsCanvasWidth, equationsCanvasHeight);
    }

    function resizeEquationsCanvas() {
        if (!equationsCanvas || !equationsCtx) return;
        const areaEl = gameAreaElement || equationsContainer || document.querySelector('.game-area');
        if (!areaEl) return;
        const rect = areaEl.getBoundingClientRect();
        const nextW = Math.max(0, Math.round(rect.width || window.innerWidth || 0));
        const nextH = Math.max(0, Math.round(rect.height || window.innerHeight || 0));
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (nextW <= 0 || nextH <= 0) return;

        cachedCannonLocal = null;
        const prevW = equationsCanvasWidth;
        const prevH = equationsCanvasHeight;
        if (nextW === prevW && nextH === prevH && nextDpr === equationsCanvasDpr) return;

        equationsCanvasWidth = nextW;
        equationsCanvasHeight = nextH;
        equationsCanvasDpr = nextDpr;
        equationsCanvas.width = Math.round(nextW * nextDpr);
        equationsCanvas.height = Math.round(nextH * nextDpr);
        if (typeof equationsCtx.setTransform === 'function') {
            equationsCtx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);
        }

        if (prevW > 0 && prevH > 0) {
            const scaleX = nextW / prevW;
            const scaleY = nextH / prevH;
            const latestCannon = refreshCannonLocalRect(performance.now ? performance.now() : 0);
            const latestCenter = latestCannon
                ? { x: latestCannon.left + latestCannon.width / 2, y: latestCannon.top + latestCannon.height / 2 }
                : null;
            const rescale = eq => {
                eq.x *= scaleX;
                eq.y *= scaleY;
                eq.startX *= scaleX;
                eq.startY *= scaleY;
                eq.endX *= scaleX;
                eq.endY *= scaleY;
                buildEquationSprites(eq);
                if (!eq.destroyed && latestCenter) {
                    aimEquationAtCannon(eq, latestCenter);
                }
            };
            fallingEquations.forEach(rescale);
            destroyedEquations.forEach(rescale);
            if (latestCenter) {
                lastAimCannonCenter = latestCenter;
            }
        }
    }

    // 令口算题轨迹从当前位置严格指向最新战机正中心，保持匀速且不影响淡入进度
    function aimEquationAtCannon(eq, cannonCenter) {
        if (!eq || !cannonCenter) return;
        const dx = cannonCenter.x - eq.x;
        const dy = cannonCenter.y - eq.y;
        const distToCannon = Math.sqrt(dx * dx + dy * dy);
        if (distToCannon < 1 || eq.y >= cannonCenter.y - 2) return;

        let speed = eq.speedPxPerMs;
        if (!speed || !Number.isFinite(speed) || speed <= 0) {
            const oldDist = Math.sqrt(
                Math.pow((eq.endX || 0) - (eq.startX || 0), 2) +
                Math.pow((eq.endY || 0) - (eq.startY || 0), 2)
            );
            speed = (oldDist > 0 && eq.durationMs > 0) ? (oldDist / eq.durationMs) : 0.04;
            eq.speedPxPerMs = speed;
        }

        const totalDist = distToCannon * 2;
        const ux = dx / distToCannon;
        const uy = dy / distToCannon;
        eq.startX = eq.x;
        eq.startY = eq.y;
        eq.endX = eq.x + ux * totalDist;
        eq.endY = eq.y + uy * totalDist;
        eq.elapsedMs = 0;
        eq.durationMs = Math.max(200, totalDist / speed);
    }

    function getEquationRect(eq) {
        const w = eq.width || 80;
        const h = eq.height || 35;
        return {
            left: eq.x - w / 2,
            top: eq.y - h / 2,
            right: eq.x + w / 2,
            bottom: eq.y + h / 2,
            width: w,
            height: h
        };
    }

    const BULLET_HIT_PADDING = 6; // 对齐 8×10px 子弹视觉半宽/半高（略留余量防止擦边漏判）

    // 线段 (x1,y1)->(x2,y2) 与外扩矩形的首次交点检测（Liang-Barsky，返回 { x, y, t } 或 null）
    function segmentIntersectsRect(x1, y1, x2, y2, rect, pad = BULLET_HIT_PADDING) {
        const minX = rect.left - pad;
        const maxX = rect.right + pad;
        const minY = rect.top - pad;
        const maxY = rect.bottom + pad;

        const dx = x2 - x1;
        const dy = y2 - y1;
        let t0 = 0;
        let t1 = 1;

        const checks = [
            [-dx, x1 - minX],
            [dx, maxX - x1],
            [-dy, y1 - minY],
            [dy, maxY - y1]
        ];

        for (let i = 0; i < checks.length; i++) {
            const p = checks[i][0];
            const q = checks[i][1];
            if (p === 0) {
                if (q < 0) return null;
            } else {
                const r = q / p;
                if (p < 0) {
                    if (r > t1) return null;
                    if (r > t0) t0 = r;
                } else {
                    if (r < t0) return null;
                    if (r < t1) t1 = r;
                }
            }
        }

        if (t0 > t1) return null;
        return {
            x: x1 + dx * t0,
            y: y1 + dy * t0,
            t: t0
        };
    }

    function stopEquationsRenderLoop() {
        if (equationsRenderRafId !== null) {
            if (typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(equationsRenderRafId);
            }
            equationsRenderRafId = null;
        }
        equationsLastFrameTime = 0;
        lastCannonRectTime = 0;
    }

    function startEquationsRenderLoop() {
        if (!equationsCtx || equationsRenderRafId !== null) return;
        // 不使用 performance.now() 预置，首帧直接对齐 rAF 的 VSync 时间戳
        equationsLastFrameTime = 0;
        equationsRenderRafId = requestAnimationFrame(renderEquationsFrame);
    }

    function markEquationDestroyed(eq) {
        if (!eq || eq.destroyed) return;
        eq.destroyed = true;
        eq.isBeingProcessed = true;
        if (eq.displayText.includes(FILL_BLANK_PLACEHOLDER)) {
            eq.displayText = eq.displayText.replace(FILL_BLANK_PLACEHOLDER, `(${eq.answer})`);
        } else {
            eq.displayText = eq.displayText.replace('?', eq.answer);
        }
        eq.destroyedElapsedMs = 0;
        buildEquationSprites(eq);
        fallingEquations = fallingEquations.filter(item => item.id !== eq.id);
        destroyedEquations.push(eq);
        if (currentlyFocusedEquationId === eq.id) {
            currentlyFocusedEquationId = null;
        }
        startEquationsRenderLoop();
    }

    function lerpNumber(a, b, t) {
        return a + (b - a) * t;
    }

    function refreshCannonLocalRect(now) {
        if (cachedCannonLocal && (now - lastCannonRectTime) < 100) {
            return cachedCannonLocal;
        }
        const areaEl = gameAreaElement || document.querySelector('.game-area');
        if (!areaEl || !shooter) return cachedCannonLocal;
        const gameAreaRect = areaEl.getBoundingClientRect();
        const cannonRect = shooter.getBoundingClientRect();
        cachedCannonLocal = {
            left: cannonRect.left - gameAreaRect.left,
            top: cannonRect.top - gameAreaRect.top,
            right: cannonRect.right - gameAreaRect.left,
            bottom: cannonRect.bottom - gameAreaRect.top,
            width: cannonRect.width,
            height: cannonRect.height
        };
        lastCannonRectTime = now;
        return cachedCannonLocal;
    }

    function renderEquationsFrame(now) {
        equationsRenderRafId = null;
        if (!equationsCtx || isPaused) return;

        if (equationsCanvasWidth <= 0 || equationsCanvasHeight <= 0) {
            resizeEquationsCanvas();
        }

        // 统一使用 rAF VSync 时间戳进行限幅 dt 匀速积分（杜绝与 performance.now() 的时钟偏差）
        const dt = equationsLastFrameTime ? Math.max(0, Math.min(now - equationsLastFrameTime, 50)) : 0;
        equationsLastFrameTime = now;

        clearEquationsCanvas();

        if (fallingEquations.length === 0 && destroyedEquations.length === 0) {
            equationsLastFrameTime = 0;
            return;
        }

        if (typeof equationsCtx.imageSmoothingEnabled === 'boolean') {
            equationsCtx.imageSmoothingEnabled = true;
            equationsCtx.imageSmoothingQuality = 'high';
        }

        const dangerLineY = equationsCanvasHeight * (1 - DANGER_ZONE_RATIO);
        const cannonLocal = gameActive ? refreshCannonLocalRect(now) : null;
        const cannonCenter = cannonLocal
            ? { x: cannonLocal.left + cannonLocal.width / 2, y: cannonLocal.top + cannonLocal.height / 2 }
            : null;
        // 若战机因键盘显隐、地址栏伸缩或窗口调整移动超过 2px，立即重瞄所有在场题目
        if (cannonCenter) {
            if (!lastAimCannonCenter ||
                Math.hypot(cannonCenter.x - lastAimCannonCenter.x, cannonCenter.y - lastAimCannonCenter.y) > 2) {
                for (let j = 0; j < fallingEquations.length; j++) {
                    const feq = fallingEquations[j];
                    if (feq && !feq.destroyed) {
                        aimEquationAtCannon(feq, cannonCenter);
                    }
                }
                lastAimCannonCenter = cannonCenter;
            }
        }
        const hitboxMargin = 6;
        const cannonHitbox = cannonLocal
            ? {
                left: cannonLocal.left + hitboxMargin,
                top: cannonLocal.top + hitboxMargin,
                right: cannonLocal.right - hitboxMargin,
                bottom: cannonLocal.bottom - hitboxMargin
            }
            : null;
        let collidedEq = null;
        const expired = [];

        for (let i = 0; i < fallingEquations.length; i++) {
            const eq = fallingEquations[i];
            if (!eq || eq.destroyed) continue;

            const prevX = eq.x;
            const prevY = eq.y;
            eq.ageMs = (eq.ageMs !== undefined ? eq.ageMs : (eq.elapsedMs || 0)) + dt;
            eq.elapsedMs = (eq.elapsedMs || 0) + dt;
            const progress = Math.min(1, eq.elapsedMs / eq.durationMs);
            eq.x = eq.startX + (eq.endX - eq.startX) * progress;
            eq.y = eq.startY + (eq.endY - eq.startY) * progress;

            // 同帧纯数学判断危险区与炮塔碰撞（矩形重叠 + 线段扫掠防擦肩穿模）
            const eqRect = getEquationRect(eq);
            eq.isDanger = eqRect.bottom > dangerLineY;

            if (gameActive && cannonHitbox && !collidedEq) {
                const rectOverlap = !(
                    eqRect.right < cannonHitbox.left ||
                    eqRect.left > cannonHitbox.right ||
                    eqRect.bottom < cannonHitbox.top ||
                    eqRect.top > cannonHitbox.bottom
                );
                const sweptHit = !rectOverlap && Boolean(
                    segmentIntersectsRect(prevX, prevY, eq.x, eq.y, cannonHitbox, 0)
                );
                if (rectOverlap || sweptHit) {
                    collidedEq = eq;
                }
            }

            if (progress >= 1 && !collidedEq) {
                expired.push(eq);
                continue;
            }

            // 0.8s ease-out 淡入（使用独立 ageMs，重瞄时不重复淡入闪烁）
            const fadeT = Math.min(1, eq.ageMs / 800);
            const fadeAlpha = 1 - Math.pow(1 - fadeT, 3);

            // 1.2s ease-in-out 平滑变红
            if (eq.isDanger) {
                eq.dangerMix = Math.min(1, (eq.dangerMix || 0) + dt / 1200);
            } else {
                eq.dangerMix = Math.max(0, (eq.dangerMix || 0) - dt / 1200);
            }
            const easedDanger = eq.dangerMix * eq.dangerMix * (3 - 2 * eq.dangerMix);

            // 优先使用离屏精灵 drawImage 亚像素双线性插值（彻底避开 fillText 横向像素吸附）
            if (eq.whiteSprite && typeof equationsCtx.drawImage === 'function') {
                const drawW = eq.whiteSprite.logicalW;
                const drawH = eq.whiteSprite.logicalH;
                const drawX = eq.x - drawW / 2;
                const drawY = eq.y - drawH / 2;

                if (easedDanger < 0.999) {
                    equationsCtx.globalAlpha = fadeAlpha * (1 - easedDanger * 0.85);
                    equationsCtx.drawImage(eq.whiteSprite.canvas, drawX, drawY, drawW, drawH);
                }
                if (easedDanger > 0.001 && eq.redSprite) {
                    equationsCtx.globalAlpha = fadeAlpha * easedDanger;
                    equationsCtx.drawImage(eq.redSprite.canvas, drawX, drawY, drawW, drawH);
                }
                equationsCtx.globalAlpha = 1;
            } else {
                const r = Math.round(lerpNumber(255, 255, easedDanger));
                const g = Math.round(lerpNumber(255, 190, easedDanger));
                const b = Math.round(lerpNumber(255, 107, easedDanger));
                const baseA = lerpNumber(0.94, 0.98, easedDanger);
                equationsCtx.textAlign = 'center';
                equationsCtx.textBaseline = 'middle';
                equationsCtx.font = `700 ${eq.fontSize}px ${EQUATION_FONT_FAMILY}`;
                equationsCtx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(baseA * fadeAlpha).toFixed(3)})`;
                equationsCtx.fillText(eq.displayText, eq.x, eq.y);
            }
        }

        if (collidedEq) {
            playSound('explosion', { volume: 0.6 });
            createExplosion(
                cannonLocal.left + cannonLocal.width / 2,
                cannonLocal.top + cannonLocal.height / 2
            );
            markEquationDestroyed(collidedEq);
            endGame();
            return;
        }

        if (expired.length > 0) {
            for (let i = 0; i < expired.length; i++) {
                const eq = expired[i];
                fallingEquations = fallingEquations.filter(item => item.id !== eq.id);
                if (currentlyFocusedEquationId === eq.id) {
                    currentlyFocusedEquationId = null;
                }
                if (gameActive) {
                    handleMissedEquation(eq.expression);
                }
            }
        }

        // 绘制击中后的放大淡出特效（0.45s，轻度放大至 1.25x）
        const EQUATION_DESTROY_DURATION_MS = 450;
        const EQUATION_DESTROY_SCALE_DELTA = 0.25;
        const remainingDestroyed = [];
        for (let i = 0; i < destroyedEquations.length; i++) {
            const eq = destroyedEquations[i];
            eq.destroyedElapsedMs = (eq.destroyedElapsedMs || 0) + dt;
            if (eq.destroyedElapsedMs >= EQUATION_DESTROY_DURATION_MS) continue;

            const p = eq.destroyedElapsedMs / EQUATION_DESTROY_DURATION_MS;
            const scale = 1 + EQUATION_DESTROY_SCALE_DELTA * p;
            const alpha = Math.max(0, 1 - p);

            if (eq.greenSprite && typeof equationsCtx.drawImage === 'function') {
                const drawW = eq.greenSprite.logicalW * scale;
                const drawH = eq.greenSprite.logicalH * scale;
                equationsCtx.globalAlpha = alpha;
                equationsCtx.drawImage(eq.greenSprite.canvas, eq.x - drawW / 2, eq.y - drawH / 2, drawW, drawH);
                equationsCtx.globalAlpha = 1;
            } else {
                const hitColorT = Math.min(1, p / 0.3);
                const r = Math.round(lerpNumber(255, 94, hitColorT));
                const g = Math.round(lerpNumber(255, 196, hitColorT));
                const b = Math.round(lerpNumber(255, 255, hitColorT));
                equationsCtx.save();
                equationsCtx.translate(eq.x, eq.y);
                equationsCtx.scale(scale, scale);
                equationsCtx.textAlign = 'center';
                equationsCtx.textBaseline = 'middle';
                equationsCtx.font = `700 ${eq.fontSize}px ${EQUATION_FONT_FAMILY}`;
                equationsCtx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
                equationsCtx.fillText(eq.displayText, 0, 0);
                equationsCtx.restore();
            }

            remainingDestroyed.push(eq);
        }
        destroyedEquations = remainingDestroyed;

        if (fallingEquations.length > 0 || destroyedEquations.length > 0) {
            equationsRenderRafId = requestAnimationFrame(renderEquationsFrame);
        } else {
            equationsLastFrameTime = 0;
        }
    }

    // 碰撞检测已并入主 rAF 渲染循环，保留接口兼容外部调用
    function startCollisionLoop() {
        stopCollisionLoop();
        if (fallingEquations.length > 0 || destroyedEquations.length > 0) {
            startEquationsRenderLoop();
        }
    }

    // 清理所有掉落方程的碰撞检测定时器
    function clearEquationCollisionIntervals() {
        stopCollisionLoop();
    }

    // 清除所有掉落方程并重置引用（同时清空画布并休眠 rAF）
    function clearAllEquations() {
        clearEquationCollisionIntervals();
        stopEquationsRenderLoop();
        fallingEquations = [];
        destroyedEquations = [];
        currentlyFocusedEquationId = null;
        clearEquationsCanvas();
    }

    // 判断候选答案是否与现有答案互为前缀冲突（如 1 与 12）
    function hasPrefixConflict(candidate, existingAnswers) {
        return existingAnswers.some(existing =>
            candidate.startsWith(existing) || existing.startsWith(candidate)
        );
    }

    // 检查倒计时统计栏是否可见（隐藏时不触发超时结束）
    function isTimerStatVisible() {
        const timerStat = timeElement ? timeElement.closest('.stat') : null;
        return Boolean(timerStat && !timerStat.classList.contains('hidden-stat'));
    }

    // 音频初始化
    function initAudio() {
        if (audioInitialized) return;

        try {
            // 获取所有音频元素
            const audioElements = document.querySelectorAll('audio');

            // 预加载所有音频
            audioElements.forEach(audio => {
                try {
                    // 尝试快速播放并立即暂停，这样可以解锁浏览器的音频上下文
                    audio.volume = 0;
                    const playPromise = audio.play();
                    if (playPromise !== undefined) {
                        playPromise.then(() => {
                            audio.pause();
                            audio.currentTime = 0;
                        }).catch(e => {
                            console.log(`预加载音频失败: ${audio.id}`, e);
                        });
                    }
                } catch (e) {
                    console.log(`处理音频元素错误: ${audio.id}`, e);
                }
            });

            // 无论如何都标记为已初始化，避免重复尝试
            console.log("音频系统已初始化");
            audioInitialized = true;
        } catch (e) {
            console.log("音频初始化出错:", e);
            audioInitialized = true;
        }
    }

    // 事件监听器
    startBtn.addEventListener('click', function () {
        initAudio();
        startScreen.classList.add('hidden');
        // 直接开始游戏，跳过设置面板
        startGame();
    });

    function setSettingsPanelMode(inGame) {
        if (cancelSettingsBtn) {
            cancelSettingsBtn.textContent = inGame ? '返回主菜单' : '返回';
        }
        if (startGameBtn) {
            startGameBtn.textContent = inGame ? '继续游戏' : '开始游戏';
        }
    }

    function openInGameSettings() {
        if (!gameActive || isPaused ||
            (settingsPanel && settingsPanel.classList.contains('active')) ||
            (levelTransition && levelTransition.classList.contains('active')) ||
            (gameOverPanel && gameOverPanel.classList.contains('active'))) {
            return;
        }
        initAudio();
        if (inGameSettingsBtn && document.activeElement === inGameSettingsBtn) {
            inGameSettingsBtn.blur();
        }

        // 冻结当前局（但不弹出“游戏已暂停”遮罩，避免双层弹窗）
        isPaused = true;
        stopEquationsRenderLoop();
        stopEquationGeneration();
        const music = document.getElementById('background-music');
        if (music && !music.paused) {
            musicWasPlayingBeforePause = true;
            try {
                music.pause();
            } catch (e) {
                console.log('暂停背景音乐失败:', e);
            }
        } else {
            musicWasPlayingBeforePause = false;
        }

        // 将起始阶段下拉框同步为当前所在阶段，便于判断是否切换了阶段
        const stageStart = String(Math.floor((Math.max(1, level) - 1) / 10) * 10 + 1);
        if (startStageSelect) {
            startStageSelect.value = stageStart;
            syncCustomSelects();
        }
        settingsOpenedStageValue = stageStart;
        settingsOpenedInGame = true;
        setSettingsPanelMode(true);
        // 保留 .with-keyboard 与软键盘原位不动，仅用全屏半透明遮罩覆盖并禁用底层键盘点击
        if (gameContainer) {
            gameContainer.classList.add('is-settings-open');
        }
        if (settingsBackdrop) {
            settingsBackdrop.classList.add('active');
        }
        if (settingsPanel) {
            settingsPanel.classList.add('active');
        }
    }

    function applyInGameSettingsAndResume() {
        closeAllCustomSelects();
        if (settingsPanel) {
            settingsPanel.classList.remove('active');
        }
        if (settingsBackdrop) {
            settingsBackdrop.classList.remove('active');
        }
        if (gameContainer) {
            gameContainer.classList.remove('is-settings-open');
        }
        const stageChanged = startStageSelect && startStageSelect.value !== settingsOpenedStageValue;
        settingsOpenedInGame = false;
        setSettingsPanelMode(false);

        if (stageChanged) {
            hidePauseOverlay();
            const existingLevelTitles = document.querySelectorAll('.level-title');
            existingLevelTitles.forEach(element => element.remove());
            resetCombatStates();
            startGame();
            return;
        }

        // 按最新背景音乐开关同步恢复或保持静音
        const bgMusicOn = Boolean(bgmusicEnabledCheckbox && bgmusicEnabledCheckbox.checked);
        musicWasPlayingBeforePause = bgMusicOn;
        if (!bgMusicOn) {
            stopBackgroundMusic();
        }
        resumeGame();
    }

    function returnToMenu() {
        closeAllCustomSelects();
        settingsOpenedInGame = false;
        setSettingsPanelMode(false);
        if (settingsPanel) {
            settingsPanel.classList.remove('active');
        }
        if (settingsBackdrop) {
            settingsBackdrop.classList.remove('active');
        }
        if (gameContainer) {
            gameContainer.classList.remove('is-settings-open');
        }
        gameRoundId++;
        gameActive = false;
        hidePauseOverlay();
        stopEquationGeneration();
        clearInterval(timer);

        // 隐藏游戏结束面板，显示开始屏幕
        gameOverPanel.classList.remove('active');
        startScreen.classList.remove('hidden');

        // 隐藏游戏容器，确保游戏内容不在后台显示
        gameContainer.classList.remove('active');
        gameContainer.classList.remove('level-complete');
        hideVirtualKeyboard();

        // 移除可能存在的关卡标题元素
        const existingLevelTitles = document.querySelectorAll('.level-title');
        existingLevelTitles.forEach(element => element.remove());

        // 恢复正常的星星状态
        clearNumberStars();

        // 恢复初始星星数量与正常夜空氛围
        const starryBackground = document.getElementById('starry-background');
        if (starryBackground) {
            starryBackground.classList.remove('is-game-over');
            createStars(starryBackground, DEFAULT_STAR_COUNT); // 恢复为默认数量
        }

        // 重置炮塔状态
        resetCannon();

        // 停止背景音乐
        stopBackgroundMusic();

        // 重置游戏分数和统计数据，确保下次开始游戏时一切重新开始
        score = 0;
        scoreThisLevel = 0;
        levelProgress = 0;
        totalGenerated = 0;
        totalAttempts = 0;
        correctAttempts = 0;
        attemptsThisLevel = 0;
        correctAttemptsThisLevel = 0;
        level = 1; // 重置关卡到默认值

        // 重置必杀技数量与战斗状态
        specialAttackCount = 1; // 星空扫射初始值为1
        shockwaveAttackCount = 1; // 雷霆冲击初始值为1
        resetCombatStates();

        // 重置UI显示与输入内容
        scoreElement.textContent = '0';
        const firstConfig = getLevelConfig(1);
        levelElement.textContent = firstConfig.code;
        updateProgressDisplay();
        answerInput.value = '';
        answerDisplay.textContent = '';

        // 清空任何剩余的方程和效果
        clearAllEquations();
        effectsContainer.innerHTML = '';

        // 刷新菜单存档提示
        refreshProgressUI();
    }

    settingsBtn.addEventListener('click', function () {
        initAudio();
        settingsOpenedInGame = false;
        setSettingsPanelMode(false);
        startScreen.classList.add('hidden');

        // 确保游戏容器被隐藏，防止游戏内容在设置面板后显示
        gameContainer.classList.remove('active');

        // 显示设置面板
        settingsPanel.classList.add('active');
    });

    if (inGameSettingsBtn) {
        inGameSettingsBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            this.blur();
            openInGameSettings();
        });
    }

    startGameBtn.addEventListener('click', function () {
        if (settingsOpenedInGame) {
            applyInGameSettingsAndResume();
            return;
        }
        startGame();
    });

    cancelSettingsBtn.addEventListener('click', function () {
        if (settingsOpenedInGame) {
            returnToMenu();
            return;
        }
        closeAllCustomSelects();
        // 隐藏设置面板
        settingsPanel.classList.remove('active');

        // 确保游戏容器被隐藏
        gameContainer.classList.remove('active');

        // 显示开始屏幕
        startScreen.classList.remove('hidden');
    });

    nextLevelBtn.addEventListener('click', startNextLevel);

    playAgainBtn.addEventListener('click', function () {
        gameOverPanel.classList.remove('active');
        // 直接重新开始游戏而不是打开设置面板
        // 保持当前关卡设置并重玩当前关卡
        restartCurrentLevel();
    });

    backToMenuBtn.addEventListener('click', returnToMenu);

    // 添加游戏结束画面的回车键事件监听
    document.addEventListener('keydown', function (event) {
        // 如果游戏结束面板活跃且按下回车键
        if (gameOverPanel.classList.contains('active') && event.key === 'Enter') {
            restartCurrentLevel();
        }

        // 如果在初始界面按下回车键，开始游戏
        if (!gameActive && startScreen.classList.contains('hidden') === false && event.key === 'Enter') {
            initAudio();
            startScreen.classList.add('hidden');
            startGame();
        }
    });

    // ========================================
    // 关卡体系：6 个阶段 × 10 关 = 60 关主线 + 无尽递进挑战
    // 统一使用阿拉伯数字编号（1, 2, ..., 60, 61, ...）
    // ========================================
    const MAIN_LEVEL_COUNT = 60;
    const PROGRESS_STORAGE_KEY = 'starmath_progress_v1';

    const LEVEL_DEFINITIONS = [
        // 阶段一：10以内启蒙（第 1～10 关，零水关、无凑十加法、融入填括号与递进小考）
        { level: 1, stage: 1, code: '1', title: '5以内加法', rule: 'add_5', requirement: 10, speedMultiplier: 0.92, isBoss: false },
        { level: 2, stage: 1, code: '2', title: '5以内减法', rule: 'sub_5', requirement: 10, speedMultiplier: 0.94, isBoss: false },
        { level: 3, stage: 1, code: '3', title: '5以内加减混合', rule: 'mix_5', requirement: 10, speedMultiplier: 0.96, isBoss: false },
        { level: 4, stage: 1, code: '4', title: '10以内加法', rule: 'add_10', requirement: 10, speedMultiplier: 0.96, isBoss: false },
        { level: 5, stage: 1, code: '5', title: '10以内减法', rule: 'sub_10', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 6, stage: 1, code: '6', title: '10以内加减混合', rule: 'mix_10', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 7, stage: 1, code: '7', title: '10以内加法填括号', rule: 'fill_add_10', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 8, stage: 1, code: '8', title: '10以内减法填括号', rule: 'fill_sub_10', requirement: 10, speedMultiplier: 1.04, isBoss: false },
        { level: 9, stage: 1, code: '9', title: '10以内综合小考1', rule: 'mix_10', requirement: 12, speedMultiplier: 1.06, isBoss: false },
        { level: 10, stage: 1, code: '10', title: '10以内综合小考2', rule: 'chain_10', requirement: 14, speedMultiplier: 1.10, isBoss: true },

        // 阶段二：20以内进退位（第 11～20 关）
        { level: 11, stage: 2, code: '11', title: '20以内不进位加', rule: 'add_20_simple', requirement: 10, speedMultiplier: 0.95, isBoss: false },
        { level: 12, stage: 2, code: '12', title: '20以内不退位减', rule: 'sub_20_simple', requirement: 10, speedMultiplier: 0.95, isBoss: false },
        { level: 13, stage: 2, code: '13', title: '20以内不进退位混合', rule: 'addsub_20_simple', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 14, stage: 2, code: '14', title: '20以内进位加法', rule: 'carry_add_20', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 15, stage: 2, code: '15', title: '20以内退位减法', rule: 'borrow_sub_20', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 16, stage: 2, code: '16', title: '20以内进退位综合', rule: 'addsub_20_mixed', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 17, stage: 2, code: '17', title: '20以内进退位填括号', rule: 'fill_addsub_20', requirement: 10, speedMultiplier: 1.04, isBoss: false },
        { level: 18, stage: 2, code: '18', title: '20以内综合小考1', rule: 'addsub_20_mixed', requirement: 12, speedMultiplier: 1.06, isBoss: false },
        { level: 19, stage: 2, code: '19', title: '20以内两步加减', rule: 'chain_20', requirement: 10, speedMultiplier: 1.05, isBoss: false },
        { level: 20, stage: 2, code: '20', title: '20以内综合小考2', rule: 'chain_20', requirement: 14, speedMultiplier: 1.12, isBoss: true },

        // 阶段三：100以内加减（第 21～30 关）
        { level: 21, stage: 3, code: '21', title: '整十数加减', rule: 'tens_only_100', requirement: 10, speedMultiplier: 0.95, isBoss: false },
        { level: 22, stage: 3, code: '22', title: '两位数加减整十数', rule: 'addsub_100_tens_mixed', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 23, stage: 3, code: '23', title: '两位数加减一位数不进退位', rule: 'addsub_100_1d_simple', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 24, stage: 3, code: '24', title: '两位数加减一位数进退位', rule: 'addsub_100_1d_carry', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 25, stage: 3, code: '25', title: '两位数加减两位数不进退位', rule: 'addsub_100_2d_simple', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 26, stage: 3, code: '26', title: '两位数进位加法', rule: 'add_100_2d_carry', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 27, stage: 3, code: '27', title: '两位数退位减法', rule: 'sub_100_2d_carry', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 28, stage: 3, code: '28', title: '100以内加减填括号', rule: 'fill_addsub_100', requirement: 10, speedMultiplier: 1.04, isBoss: false },
        { level: 29, stage: 3, code: '29', title: '100以内两步加减', rule: 'chain_100', requirement: 10, speedMultiplier: 1.05, isBoss: false },
        { level: 30, stage: 3, code: '30', title: '100以内综合小考', rule: 'exam_100_final', requirement: 14, speedMultiplier: 1.12, isBoss: true },

        // 阶段四：表内乘除（第 31～40 关）
        { level: 31, stage: 4, code: '31', title: '2~3乘法口诀', rule: 'mul_table_2_3', requirement: 10, speedMultiplier: 0.95, isBoss: false },
        { level: 32, stage: 4, code: '32', title: '4~5乘法口诀', rule: 'mul_table_4_5', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 33, stage: 4, code: '33', title: '2~5乘法口诀综合', rule: 'mul_table_2_5', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 34, stage: 4, code: '34', title: '6~7乘法口诀', rule: 'mul_table_6_7', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 35, stage: 4, code: '35', title: '8~9乘法口诀', rule: 'mul_table_8_9', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 36, stage: 4, code: '36', title: '6~9乘法口诀综合', rule: 'mul_table_6_9', requirement: 10, speedMultiplier: 1.04, isBoss: false },
        { level: 37, stage: 4, code: '37', title: '2~5表内除法', rule: 'div_table_2_5', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 38, stage: 4, code: '38', title: '6~9表内除法', rule: 'div_table_6_9', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 39, stage: 4, code: '39', title: '表内乘除填括号', rule: 'fill_muldiv_table', requirement: 10, speedMultiplier: 1.05, isBoss: false },
        { level: 40, stage: 4, code: '40', title: '表内乘除综合小考', rule: 'muldiv_table_mix_hard', requirement: 14, speedMultiplier: 1.12, isBoss: true },

        // 阶段五：四则混合（第 41～50 关）
        { level: 41, stage: 5, code: '41', title: '乘加运算', rule: 'mul_add', requirement: 10, speedMultiplier: 0.95, isBoss: false },
        { level: 42, stage: 5, code: '42', title: '乘减运算', rule: 'mul_sub', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 43, stage: 5, code: '43', title: '乘加与乘减综合', rule: 'mul_addsub', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 44, stage: 5, code: '44', title: '除加运算', rule: 'div_add', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 45, stage: 5, code: '45', title: '除减运算', rule: 'div_sub', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 46, stage: 5, code: '46', title: '除加与除减综合', rule: 'div_addsub', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 47, stage: 5, code: '47', title: '连乘与乘除混合', rule: 'muldiv_chain', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 48, stage: 5, code: '48', title: '含括号加减乘', rule: 'paren_mul', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 49, stage: 5, code: '49', title: '含括号加减除', rule: 'paren_div', requirement: 10, speedMultiplier: 1.04, isBoss: false },
        { level: 50, stage: 5, code: '50', title: '四则混合综合小考', rule: 'four_ops_mix', requirement: 14, speedMultiplier: 1.12, isBoss: true },

        // 阶段六：进阶心算（第 51～60 关）
        { level: 51, stage: 6, code: '51', title: '两位数乘一位数基础', rule: 'mul_2d_1d_easy', requirement: 10, speedMultiplier: 0.95, isBoss: false },
        { level: 52, stage: 6, code: '52', title: '两位数乘一位数综合', rule: 'mul_2d_1d', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 53, stage: 6, code: '53', title: '表外大数除法基础', rule: 'div_beyond_easy', requirement: 10, speedMultiplier: 0.98, isBoss: false },
        { level: 54, stage: 6, code: '54', title: '表外大数除法综合', rule: 'div_beyond_table', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 55, stage: 6, code: '55', title: '整十整百加减巧算', rule: 'round_addsub', requirement: 10, speedMultiplier: 1.00, isBoss: false },
        { level: 56, stage: 6, code: '56', title: '整十整百乘除巧算', rule: 'round_muldiv', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 57, stage: 6, code: '57', title: '整十整百综合', rule: 'round_hundreds', requirement: 10, speedMultiplier: 1.04, isBoss: false },
        { level: 58, stage: 6, code: '58', title: '凑整巧算', rule: 'smart_make_round', requirement: 10, speedMultiplier: 1.02, isBoss: false },
        { level: 59, stage: 6, code: '59', title: '三步加减与凑整', rule: 'smart_three_step', requirement: 10, speedMultiplier: 1.06, isBoss: false },
        { level: 60, stage: 6, code: '60', title: '银河大师综合关', rule: 'master_mix', requirement: 15, speedMultiplier: 1.18, isBoss: true }
    ];

    const ENDLESS_POOL = [
        { title: '乘加乘减挑战', rule: 'mul_addsub' },
        { title: '除加除减挑战', rule: 'div_addsub' },
        { title: '连乘与乘除挑战', rule: 'muldiv_chain' },
        { title: '括号混合挑战', rule: 'paren_two_step' },
        { title: '两位数乘一位数', rule: 'mul_2d_1d' },
        { title: '表外大数除法', rule: 'div_beyond_table' },
        { title: '整十整百速算', rule: 'round_hundreds' },
        { title: '凑整与三步运算', rule: 'smart_three_step' },
        { title: '全题型大师混战', rule: 'master_mix' }
    ];

    // 根据关卡号获取唯一权威关卡配置（61 关起继续按阿拉伯数字无尽递进）
    function getLevelConfig(levelNumber) {
        const safeLevel = Math.max(1, parseInt(levelNumber, 10) || 1);
        const found = LEVEL_DEFINITIONS.find(def => def.level === safeLevel);
        if (found) {
            return { ...found };
        }

        const endlessIndex = safeLevel - MAIN_LEVEL_COUNT;
        const wave = Math.floor((endlessIndex - 1) / 5);
        const posInWave = (endlessIndex - 1) % 5;
        const isBoss = posInWave === 4;
        const poolItem = isBoss
            ? { title: '综合大师挑战', rule: 'master_mix' }
            : ENDLESS_POOL[(endlessIndex - 1) % ENDLESS_POOL.length];
        const baseSpeed = 1.12 + wave * 0.06 + (isBoss ? 0.08 : posInWave === 0 ? -0.04 : posInWave * 0.02);

        return {
            level: safeLevel,
            stage: 7,
            code: String(safeLevel),
            title: poolItem.title,
            rule: poolItem.rule,
            requirement: isBoss ? 15 : 12,
            speedMultiplier: Math.min(1.45, Math.max(1.05, Number(baseSpeed.toFixed(2)))),
            isBoss
        };
    }

    // 读写本地进度存档
    function loadProgress() {
        try {
            const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
            if (!raw) return { highestLevel: 1, bestScore: 0 };
            const parsed = JSON.parse(raw);
            return {
                highestLevel: Math.max(1, parseInt(parsed.highestLevel, 10) || 1),
                bestScore: Math.max(0, parseInt(parsed.bestScore, 10) || 0)
            };
        } catch (e) {
            return { highestLevel: 1, bestScore: 0 };
        }
    }

    function saveProgress(data) {
        try {
            localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(data));
        } catch (e) {
            console.log('保存进度失败:', e);
        }
    }

    function refreshProgressUI() {
        const progressData = loadProgress();
        const hasProgress = progressData.highestLevel > 1 || progressData.bestScore > 0;
        const unlockedConfig = getLevelConfig(progressData.highestLevel);

        if (settingsProgressText) {
            settingsProgressText.textContent = hasProgress
                ? `第${unlockedConfig.level}关，最高分：${progressData.bestScore}分`
                : '尚未通关';
        }

        if (resetProgressBtn) {
            resetProgressBtn.disabled = !hasProgress;
        }
    }

    const BULLET_ICON_SVG = '<svg viewBox="0 0 14 24" aria-hidden="true"><path d="M7 1.5C4.2 5.2 3 9 3 13.5v4h8v-4C11 9 9.8 5.2 7 1.5Z" fill="currentColor"></path><rect x="3" y="19" width="8" height="3.2" rx="1" fill="currentColor" opacity="0.85"></rect></svg>';
    const WAVE_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="currentColor" opacity="1"></circle><circle cx="12" cy="12" r="6.2" fill="none" stroke="currentColor" stroke-width="2.6" opacity="0.6"></circle><circle cx="12" cy="12" r="10.2" fill="none" stroke="currentColor" stroke-width="2.3" opacity="0.3"></circle></svg>';

    function updateProgressDisplay() {
        if (!levelProgressElement) return;
        const total = Math.max(1, levelRequirement);
        const done = Math.min(Math.max(0, levelProgress), total);
        levelProgressElement.setAttribute('aria-label', `进度 ${done}/${total}`);
        let html = '';
        for (let i = 0; i < total; i++) {
            html += `<i class="progress-dot${i < done ? ' is-done' : ''}"></i>`;
        }
        levelProgressElement.innerHTML = html;
    }

    function renderSkillIcons(container, count, maxCount, iconClass, svgMarkup, label) {
        if (!container) return;
        const activeCount = Math.min(Math.max(0, count), maxCount);
        container.setAttribute('aria-label', `${label} ${activeCount}/${maxCount}`);
        let html = '';
        for (let i = 0; i < maxCount; i++) {
            html += `<i class="skill-icon-slot ${iconClass}${i < activeCount ? ' is-active' : ' is-empty'}">${svgMarkup}</i>`;
        }
        container.innerHTML = html;
    }

    const confirmOverlay = document.getElementById('confirm-overlay');
    const confirmOkBtn = document.getElementById('confirm-ok-btn');
    const confirmCancelBtn = document.getElementById('confirm-cancel-btn');
    let confirmCallback = null;

    function openConfirmModal(onConfirm) {
        if (!confirmOverlay) {
            onConfirm();
            return;
        }
        closeAllCustomSelects();
        confirmCallback = onConfirm;
        confirmOverlay.classList.add('active');
    }

    function closeConfirmModal() {
        confirmCallback = null;
        if (confirmOverlay) {
            confirmOverlay.classList.remove('active');
        }
    }

    if (confirmOkBtn) {
        confirmOkBtn.addEventListener('click', function () {
            const cb = confirmCallback;
            closeConfirmModal();
            if (typeof cb === 'function') cb();
        });
    }

    if (confirmCancelBtn) {
        confirmCancelBtn.addEventListener('click', closeConfirmModal);
    }

    if (confirmOverlay) {
        confirmOverlay.addEventListener('click', function (e) {
            if (e.target === confirmOverlay) {
                closeConfirmModal();
            }
        });
    }

    document.addEventListener('keydown', function (e) {
        if (!confirmOverlay || !confirmOverlay.classList.contains('active')) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            closeConfirmModal();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const cb = confirmCallback;
            closeConfirmModal();
            if (typeof cb === 'function') cb();
        }
    });

    if (resetProgressBtn) {
        resetProgressBtn.addEventListener('click', function () {
            openConfirmModal(function () {
                saveProgress({ highestLevel: 1, bestScore: 0 });
                if (startStageSelect) {
                    startStageSelect.value = '1';
                    syncCustomSelects();
                }
                refreshProgressUI();
            });
        });
    }

    // 自定义绿色下拉菜单（替代系统原生蓝色高亮）
    const customSelectInstances = [];

    function closeAllCustomSelects(exceptInstance = null) {
        customSelectInstances.forEach(instance => {
            if (instance !== exceptInstance) {
                instance.close(false);
            }
        });
    }

    function syncCustomSelects() {
        customSelectInstances.forEach(instance => instance.sync());
    }

    function initCustomSelects() {
        if (!settingsPanel) return;
        const selects = settingsPanel.querySelectorAll('select');
        if (!selects || selects.length === 0) return;

        selects.forEach(selectEl => {
            if (selectEl.dataset.customized === 'true' || !selectEl.parentNode) return;
            const optionEls = Array.from(selectEl.options || []);
            if (optionEls.length === 0) return;

            selectEl.dataset.customized = 'true';
            selectEl.classList.add('native-select-hidden');
            selectEl.setAttribute('tabindex', '-1');
            selectEl.setAttribute('aria-hidden', 'true');

            const wrapper = document.createElement('div');
            wrapper.className = 'custom-select';

            const trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.className = 'custom-select-trigger';
            trigger.setAttribute('aria-haspopup', 'listbox');
            trigger.setAttribute('aria-expanded', 'false');

            const list = document.createElement('ul');
            list.className = 'custom-select-options';
            list.setAttribute('role', 'listbox');

            let activeIndex = Math.max(0, selectEl.selectedIndex);
            const itemEls = optionEls.map((opt, idx) => {
                const li = document.createElement('li');
                li.className = 'custom-select-option';
                li.textContent = opt.textContent;
                li.dataset.value = opt.value;
                li.setAttribute('role', 'option');
                li.addEventListener('mouseenter', () => {
                    setActive(idx);
                });
                li.addEventListener('click', (e) => {
                    e.stopPropagation();
                    selectByIndex(idx);
                    instance.close(true);
                });
                list.appendChild(li);
                return li;
            });

            function setActive(index) {
                activeIndex = Math.max(0, Math.min(itemEls.length - 1, index));
                itemEls.forEach((li, i) => {
                    li.classList.toggle('is-active', i === activeIndex);
                });
            }

            function sync() {
                const idx = Math.max(0, optionEls.findIndex(opt => opt.value === selectEl.value));
                trigger.textContent = optionEls[idx] ? optionEls[idx].textContent : '';
                itemEls.forEach((li, i) => {
                    const selected = i === idx;
                    li.classList.toggle('is-selected', selected);
                    li.setAttribute('aria-selected', selected ? 'true' : 'false');
                });
                setActive(idx);
            }

            function selectByIndex(index) {
                const targetOpt = optionEls[index];
                if (!targetOpt) return;
                if (selectEl.value !== targetOpt.value) {
                    selectEl.value = targetOpt.value;
                    selectEl.dispatchEvent(new Event('change', { bubbles: true }));
                }
                sync();
            }

            const instance = {
                wrapper,
                sync,
                open() {
                    closeAllCustomSelects(instance);
                    sync();
                    wrapper.classList.add('is-open');
                    trigger.setAttribute('aria-expanded', 'true');
                },
                close(returnFocus) {
                    if (!wrapper.classList.contains('is-open')) return;
                    wrapper.classList.remove('is-open');
                    trigger.setAttribute('aria-expanded', 'false');
                    if (returnFocus) {
                        trigger.focus();
                    }
                }
            };

            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                if (wrapper.classList.contains('is-open')) {
                    instance.close(false);
                } else {
                    instance.open();
                }
            });

            trigger.addEventListener('keydown', (e) => {
                const isOpen = wrapper.classList.contains('is-open');
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (!isOpen) instance.open();
                    else setActive(activeIndex + 1);
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (!isOpen) instance.open();
                    else setActive(activeIndex - 1);
                } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (!isOpen) {
                        instance.open();
                    } else {
                        selectByIndex(activeIndex);
                        instance.close(true);
                    }
                } else if (e.key === 'Escape' && isOpen) {
                    e.preventDefault();
                    instance.close(true);
                }
            });

            selectEl.addEventListener('change', sync);

            selectEl.parentNode.insertBefore(wrapper, selectEl.nextSibling);
            wrapper.appendChild(trigger);
            wrapper.appendChild(list);

            sync();
            customSelectInstances.push(instance);
        });

        document.addEventListener('click', (e) => {
            customSelectInstances.forEach(instance => {
                if (!instance.wrapper.contains(e.target)) {
                    instance.close(false);
                }
            });
        });
    }

    // 初始化自定义下拉菜单与存档进度
    initCustomSelects();
    refreshProgressUI();

    // 修改开始游戏函数
    function startGame() {
        // 先初始化音频系统
        initAudio();

        gameRoundId++;
        const currentRoundId = gameRoundId;
        stopEquationGeneration();
        clearInterval(timer);

        // 隐藏设置面板和开始屏幕并关闭展开的下拉框
        closeAllCustomSelects();
        settingsPanel.classList.remove('active');
        startScreen.classList.add('hidden');

        // 显示游戏容器并确保炮塔可见
        gameContainer.classList.remove('level-complete');
        gameContainer.classList.add('active');

        // 清理残留场景与输入
        clearAllEquations();
        effectsContainer.innerHTML = '';
        clearNumberStars();
        resetCannon();
        answerInput.value = '';
        answerDisplay.textContent = '';

        // 重置游戏状态
        score = 0;
        scoreThisLevel = 0;
        scoreElement.textContent = '0';
        levelProgress = 0;
        totalGenerated = 0;
        totalAttempts = 0;
        correctAttempts = 0;
        attemptsThisLevel = 0;
        correctAttemptsThisLevel = 0;

        // 重置提示标志，确保每次新游戏开始时都会显示一次提示
        hintDisplayed = false;

        // 从起始阶段选择器确定起点关卡
        const selectedStart = startStageSelect ? parseInt(startStageSelect.value, 10) : 1;
        level = (!isNaN(selectedStart) && selectedStart >= 1) ? selectedStart : 1;
        const levelConfig = getLevelConfig(level);
        levelRequirement = levelConfig.requirement;
        levelElement.textContent = levelConfig.code;
        updateProgressDisplay();

        // 重置必杀技数量与射击/技能冷却状态
        specialAttackCount = 1;
        shockwaveAttackCount = 1;
        resetCombatStates();

        // 标记游戏为活跃状态
        hidePauseOverlay();
        gameActive = true;

        // 设置键盘控制（幂等）
        setupKeyboardControl();

        // 先播放背景音乐，确保音频上下文已激活
        if (bgmusicEnabledCheckbox.checked) {
            playBackgroundMusic();

            // 如果第一次尝试失败，再次尝试播放
            setTimeout(() => {
                if (gameActive && currentRoundId === gameRoundId && bgmusicEnabledCheckbox.checked && document.getElementById('background-music').paused) {
                    playBackgroundMusic();
                }
            }, 1500);
        }

        // 开始关卡
        startLevel();

        // 开始计时器
        startTimer();

        // 仅在窄屏/移动设备上显示虚拟键盘，宽屏下确保隐藏
        if (shouldShowVirtualKeyboard()) {
            setTimeout(() => {
                if (gameActive && currentRoundId === gameRoundId && !levelTransition.classList.contains('active') && !gameOverPanel.classList.contains('active') && shouldShowVirtualKeyboard()) {
                    showVirtualKeyboard();
                }
            }, 500);
        } else {
            hideVirtualKeyboard();
        }
    }

    // 更新射击器位置
    function updateShooterPosition() {
        const rect = shooter.getBoundingClientRect();
        shooterPosition = {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2 // 使用炮塔中心点作为发射点
        };

        console.log("更新射击器位置:", shooterPosition);
    }

    // 计算当前 cannon.svg（viewBox 48×68，中心 y=34，炮尖圆心 y=4.2）的实际炮尖半径
    function getCannonTipRadius() {
        const cannonImg = shooter && typeof shooter.querySelector === 'function'
            ? shooter.querySelector('.cannon-img')
            : null;
        const imgHeight = (cannonImg && cannonImg.offsetHeight) || (shooter && shooter.offsetHeight) || 60;
        return imgHeight * (29.8 / 68);
    }

    // 开始关卡
    function startLevel() {
        const levelConfig = getLevelConfig(level);

        // 清空现有方程
        clearAllEquations();
        effectsContainer.innerHTML = '';

        // 重置单关统计数据
        scoreThisLevel = 0;
        attemptsThisLevel = 0;
        correctAttemptsThisLevel = 0;
        totalGenerated = 0; // 重置已生成方程计数

        // 重置炮塔角度，同时保持居中位置
        shooter.style.transform = 'translate(-50%, -50%) rotate(0deg)';
        currentCannonAngle = 0;

        // 使用关卡配置作为唯一数据源
        levelRequirement = levelConfig.requirement;
        levelElement.textContent = levelConfig.code;
        updateProgressDisplay();
        console.log(`开始关卡 ${levelConfig.code} (${levelConfig.title}) - 需要完成 ${levelRequirement} 道题目`);

        // 展示开场关卡号与知识点主题，待窗口完全消失后再出题和显示技能提示
        showLevelTitle(levelConfig, () => {
            if (isPaused) {
                pendingResumeStartGen = true;
                return;
            }
            startEquationGeneration(true);

            // 仅在游戏刚开始且未显示过时显示提示
            if (!hintDisplayed) {
                createSpecialAttackHint();
            }
        });
    }

    // 显示当前关卡号与主题（不显示第几章）
    function showLevelTitle(levelConfig, onComplete) {
        const existingLevelTitles = document.querySelectorAll('.level-title');
        existingLevelTitles.forEach(element => element.remove());

        const currentRoundId = gameRoundId;
        const levelTitleElement = document.createElement('div');
        levelTitleElement.className = 'level-title';

        levelTitleElement.innerHTML = `
            <span class="level-number">第 ${levelConfig.level} 关</span>
            <span class="level-type">${levelConfig.title}</span>
        `;

        const gameArea = document.querySelector('.game-area');
        gameArea.appendChild(levelTitleElement);

        setTimeout(() => {
            if (!gameActive || currentRoundId !== gameRoundId) {
                levelTitleElement.remove();
                return;
            }
            levelTitleElement.classList.add('active');
            playSound('type', { volume: 0.2 });

            setTimeout(() => {
                if (currentRoundId !== gameRoundId) {
                    levelTitleElement.remove();
                    return;
                }
                levelTitleElement.classList.add('fade-out');

                setTimeout(() => {
                    if (levelTitleElement.parentNode) {
                        levelTitleElement.remove();
                    }
                    if (typeof onComplete === 'function' && gameActive && currentRoundId === gameRoundId) {
                        onComplete();
                    }
                }, 280);
            }, 1800);
        }, 80);
    }

    // 开始生成掉落方程
    function startEquationGeneration(spawnImmediately = true) {
        // 如果已经达到了关卡所需的题目数，不启动生成
        if (levelProgress >= levelRequirement || totalGenerated >= levelRequirement) {
            console.log("已达到关卡所需题目数，不启动方程生成");
            return;
        }

        // 清除之前的计时器
        if (equationGenerationTimer) {
            clearInterval(equationGenerationTimer);
        }

        // 基础出题间隔 ÷ 关卡节奏系数（章首回落、章末微提速、无尽平滑加速）
        const levelConfig = getLevelConfig(level);
        const speed = fallingSpeedSelect.value;
        let baseInterval;

        switch (speed) {
            case 'slow':
                baseInterval = 3800;
                break;
            case 'fast':
                baseInterval = 1250;
                break;
            case 'normal':
            default:
                baseInterval = 2500;
                break;
        }

        const interval = Math.max(850, Math.round(baseInterval / levelConfig.speedMultiplier));

        // 恢复暂停时传 false，避免立即多刷出一道题
        if (spawnImmediately) {
            createFallingEquation();
        }

        // 设置定时器，定期生成新方程
        equationGenerationTimer = setInterval(createFallingEquation, interval);
    }

    // 停止生成掉落方程
    function stopEquationGeneration() {
        if (equationGenerationTimer) {
            clearInterval(equationGenerationTimer);
            equationGenerationTimer = null;
        }
    }

    // 创建一个掉落的方程
    function createFallingEquation() {
        if (!gameActive) return;

        // 如果已达到本关卡要生成的总题目数，停止生成
        if (totalGenerated >= levelRequirement) {
            console.log("已生成关卡所需的全部题目数量，停止生成");
            stopEquationGeneration();
            return;
        }

        // 如果已经达到了关卡所需的完成题目数，不再生成新方程
        if (levelProgress >= levelRequirement) {
            console.log("已达到关卡所需题目数，停止生成新方程");
            stopEquationGeneration();
            return;
        }

        // 检查当前屏幕上正在下落的方程数量与剩余需要生成的题目数量
        const remainingToGenerate = levelRequirement - totalGenerated;

        // 如果已经生成了所有需要的题目，则不再生成
        if (remainingToGenerate <= 0) {
            console.log("已生成关卡所需的全部题目数量，停止生成");
            stopEquationGeneration();
            return;
        }

        // 限制同屏题目数量，防止屏幕过于拥挤
        const maxEquationsOnScreen = 15;
        if (fallingEquations.length >= maxEquationsOnScreen) {
            return;
        }

        // 获取当前场上所有有效题目的答案（排除已销毁的题目）
        const existingAnswers = fallingEquations
            .filter(eq => eq && !eq.destroyed)
            .map(eq => eq.answer);

        // 方案一：优先生成既不重复、又不与现有答案互为前缀冲突的题目，保持“输入即发射”手感
        let problem = null;
        let fallbackUniqueProblem = null;
        const maxAttempts = 40;

        for (let attempts = 0; attempts < maxAttempts; attempts++) {
            const candidateProblem = generateMathProblem();
            const candidateAnswer = candidateProblem.answer.toString();

            if (existingAnswers.includes(candidateAnswer)) {
                continue;
            }

            if (!fallbackUniqueProblem) {
                fallbackUniqueProblem = candidateProblem;
            }

            if (!hasPrefixConflict(candidateAnswer, existingAnswers)) {
                problem = candidateProblem;
                break;
            }
        }

        if (!problem) {
            if (fallbackUniqueProblem) {
                problem = fallbackUniqueProblem;
                console.log("无法避免答案前缀冲突，退回使用不重复答案的题目");
            } else {
                problem = generateMathProblem();
                console.log("无法生成唯一答案的题目，接受重复");
            }
        }

        // 确保画布尺寸与游戏区域同步
        resizeEquationsCanvas();

        const displayText = problem.displayText || (problem.displayExpression + ' = ?');
        const eqId = 'eq_' + Date.now() + '_' + Math.floor(Math.random() * 1000);

        // 更新炮塔位置，确保我们有最新的位置信息
        updateShooterPosition();

        // 获取游戏区域尺寸
        const gameArea = gameAreaElement || document.querySelector('.game-area');
        const gameAreaRect = gameArea.getBoundingClientRect();
        const areaWidth = equationsCanvasWidth || gameAreaRect.width || window.innerWidth || 800;
        const areaHeight = equationsCanvasHeight || gameAreaRect.height || window.innerHeight || 600;

        // 构造纯数据方程对象并预先光栅化离屏文字精灵（白字 + 红字）
        const eqObj = {
            id: eqId,
            answer: problem.answer.toString(),
            expression: problem.expression,
            displayText: displayText,
            startX: 0,
            startY: 0,
            endX: 0,
            endY: 0,
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            fontSize: 28,
            ageMs: 0,
            elapsedMs: 0,
            durationMs: 31000,
            speedPxPerMs: 0,
            isDanger: false,
            dangerMix: 0,
            isBeingProcessed: false,
            destroyed: false,
            destroyedElapsedMs: 0,
            whiteSprite: null,
            redSprite: null,
            greenSprite: null
        };
        buildEquationSprites(eqObj);

        // 起点限制在安全边距内，防止长算式贴边被截断
        const sidePad = Math.min(areaWidth * 0.1, 16) + eqObj.width / 2;
        const rawStartX = (Math.random() * 0.8 + 0.1) * areaWidth;
        const startX = areaWidth > sidePad * 2
            ? Math.max(sidePad, Math.min(areaWidth - sidePad, rawStartX))
            : areaWidth / 2;
        const startY = -eqObj.height / 2;

        // 获取炮塔位置（相对于游戏区域）
        const cannonPos = {
            x: shooterPosition.x - gameAreaRect.left,
            y: shooterPosition.y - gameAreaRect.top
        };

        // 计算目标战机中心（无效时回退至底部正中），保持斜飞与正中下落等速
        const targetCannonX = cannonPos.x > 0 ? cannonPos.x : areaWidth / 2;
        const targetCannonY = cannonPos.y > 0 ? cannonPos.y : areaHeight * 0.85;
        const dirX = targetCannonX - startX;
        const dirY = targetCannonY - startY;

        // 根据用户选择的速度与当前关卡节奏系数设置基准垂直时长
        const levelConfig = getLevelConfig(level);
        const speed = fallingSpeedSelect.value;
        let baseDuration;

        switch (speed) {
            case 'slow':
                baseDuration = 44;
                break;
            case 'fast':
                baseDuration = 23;
                break;
            case 'normal':
            default:
                baseDuration = 31;
                break;
        }

        // 按斜线实际长度相对垂直落距等比调整时长，让两侧斜飞与正中下落保持等速
        const refDist = Math.max(1, Math.abs(dirY));
        const actualDist = Math.sqrt(dirX * dirX + dirY * dirY);
        const distanceScale = Math.min(1.6, actualDist / refDist);

        const baseLevelDuration = Math.max(12, baseDuration / levelConfig.speedMultiplier);
        const totalDist = actualDist * 2;
        const totalDurationMs = baseLevelDuration * distanceScale * 1000;
        eqObj.startX = startX;
        eqObj.startY = startY;
        eqObj.x = startX;
        eqObj.y = startY;
        eqObj.endX = startX + dirX * 2;
        eqObj.endY = startY + dirY * 2;
        eqObj.durationMs = totalDurationMs;
        eqObj.speedPxPerMs = totalDist / totalDurationMs;
        lastAimCannonCenter = { x: targetCannonX, y: targetCannonY };

        // 增加已生成方程计数
        totalGenerated++;
        console.log(`已生成第${totalGenerated}/${levelRequirement}道题目`);

        // 如果已生成足够数量的题目，停止生成
        if (totalGenerated >= levelRequirement) {
            console.log("已生成所有必要的题目，停止生成器");
            stopEquationGeneration();
        }

        // 跟踪掉落的方程
        fallingEquations.push(eqObj);

        // 启动高清 Canvas 渲染循环与统一碰撞检测循环
        startEquationsRenderLoop();
        startCollisionLoop();
    }

    // 处理未回答的方程
    function handleMissedEquation(expression) {
        totalAttempts++;
        attemptsThisLevel++; // 更新本关尝试次数

        // 播放错误音效
        playSound('wrong');

        // 如果已完成的题目数量小于需要的数量，并且已生成的方程数量已达到上限
        // 但仍有可能继续通关（比如有些方程掉落未回答），需要检查是否继续生成
        if (levelProgress < levelRequirement && totalGenerated >= levelRequirement) {
            // 计算剩余在场上的方程数量
            const remainingOnScreen = fallingEquations.length;

            // 如果剩余的方程数量加上已完成的方程数量小于需要的数量，说明无法完成本关
            if (remainingOnScreen + levelProgress < levelRequirement) {
                console.log("剩余方程不足以完成关卡，游戏结束");
                endGame();
            }
        }
    }

    // 随机工具函数
    function randInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function pickRandom(items) {
        return items[Math.floor(Math.random() * items.length)];
    }

    // 统一格式化表达式为展示文本（支持可选完整填括号 displayTextOverride）
    function formatProblem(expression, answer, displayTextOverride) {
        const displayExpression = expression
            .replace(/\+/g, '＋')
            .replace(/\-/g, '－')
            .replace(/\*/g, '×')
            .replace(/\//g, '÷');
        return {
            expression,
            displayExpression,
            displayText: displayTextOverride || null,
            answer
        };
    }

    // 预构建等概率合法算式对池，彻底消除边缘值过采样与凑 10 偏科
    function buildPairs(minA, maxA, bRangeFn) {
        const list = [];
        for (let a = minA; a <= maxA; a++) {
            const [minB, maxB] = bRangeFn(a);
            for (let b = minB; b <= maxB; b++) {
                list.push([a, b]);
            }
        }
        return list;
    }

    const ADD_5_PAIRS = buildPairs(1, 4, a => [1, 5 - a]);
    const SUB_5_PAIRS = buildPairs(2, 5, a => [1, a - 1]);
    const ADD_10_PAIRS = buildPairs(1, 9, a => [1, 10 - a]);
    const SUB_10_PAIRS = buildPairs(2, 10, a => [1, a - 1]);
    const ADD_20_SIMPLE_PAIRS = buildPairs(10, 18, a => [1, 19 - a]);
    const SUB_20_SIMPLE_PAIRS = buildPairs(11, 19, a => [1, a % 10]);
    const CARRY_ADD_20_PAIRS = buildPairs(2, 9, a => [11 - a, 9]);
    const BORROW_SUB_20_PAIRS = buildPairs(11, 18, a => [a - 9, 9]);

    // 允许乘数、除数或商为 1 的极低概率（0.5%）
    const TRIVIAL_MUL_DIV_PROBABILITY = 0.005;

    // 枚举并随机抽取满足 a >= 2, b >= 2, a * b <= maxNum 的非退化因数对
    function pickNonTrivialMulDivPair(maxNum) {
        if (maxNum < 4) return null;
        const pairs = [];
        const maxA = Math.floor(maxNum / 2);
        for (let a = 2; a <= maxA; a++) {
            const maxB = Math.floor(maxNum / a);
            for (let b = 2; b <= maxB; b++) {
                pairs.push([a, b]);
            }
        }
        return pairs.length > 0 ? pickRandom(pairs) : null;
    }

    // 按指定知识点规则生成高质量数学题
    function generateProblemByRule(rule) {
        const allowTrivial = Math.random() < TRIVIAL_MUL_DIV_PROBABILITY;

        switch (rule) {
            case 'add_5': {
                const [a, b] = pickRandom(ADD_5_PAIRS);
                return formatProblem(`${a} + ${b}`, a + b);
            }
            case 'sub_5': {
                const [a, b] = pickRandom(SUB_5_PAIRS);
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'mix_5':
                return generateProblemByRule(Math.random() < 0.5 ? 'add_5' : 'sub_5');
            case 'add_10': {
                const [a, b] = pickRandom(ADD_10_PAIRS);
                return formatProblem(`${a} + ${b}`, a + b);
            }
            case 'sub_10': {
                const [a, b] = pickRandom(SUB_10_PAIRS);
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'mix_10':
                return generateProblemByRule(Math.random() < 0.5 ? 'add_10' : 'sub_10');
            case 'fill_add_10': {
                const [a, b] = pickRandom(ADD_10_PAIRS);
                const sum = a + b;
                return Math.random() < 0.5
                    ? formatProblem(`${a} + () = ${sum}`, b, `${a} ＋ ${FILL_BLANK_PLACEHOLDER} = ${sum}`)
                    : formatProblem(`() + ${b} = ${sum}`, a, `${FILL_BLANK_PLACEHOLDER} ＋ ${b} = ${sum}`);
            }
            case 'fill_sub_10': {
                const [a, b] = pickRandom(SUB_10_PAIRS);
                const diff = a - b;
                return Math.random() < 0.5
                    ? formatProblem(`${a} - () = ${diff}`, b, `${a} － ${FILL_BLANK_PLACEHOLDER} = ${diff}`)
                    : formatProblem(`() - ${b} = ${diff}`, a, `${FILL_BLANK_PLACEHOLDER} － ${b} = ${diff}`);
            }
            case 'chain_10': {
                if (Math.random() < 0.35) {
                    return generateProblemByRule(Math.random() < 0.5 ? 'fill_add_10' : 'fill_sub_10');
                }
                for (let t = 0; t < 40; t++) {
                    const op1 = Math.random() < 0.5 ? '+' : '-';
                    const op2 = Math.random() < 0.5 ? '+' : '-';
                    const a = randInt(2, 9);
                    const b = op1 === '+' ? randInt(1, Math.max(1, 9 - a)) : randInt(1, a - 1);
                    const mid = op1 === '+' ? a + b : a - b;
                    if (mid < 2 || mid > 10) continue;
                    const c = op2 === '+' ? randInt(1, Math.max(1, 10 - mid)) : randInt(1, mid - 1);
                    const ans = op2 === '+' ? mid + c : mid - c;
                    if (ans >= 1 && ans <= 10 && (op1 !== '+' || a + b <= 10) && (op2 !== '+' || mid + c <= 10)) {
                        return formatProblem(`${a} ${op1} ${b} ${op2} ${c}`, ans);
                    }
                }
                return formatProblem('3 + 5 - 2', 6);
            }

            case 'add_20_simple': {
                const [a, b] = pickRandom(ADD_20_SIMPLE_PAIRS);
                return formatProblem(`${a} + ${b}`, a + b);
            }
            case 'sub_20_simple': {
                const [a, b] = pickRandom(SUB_20_SIMPLE_PAIRS);
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'addsub_20_simple':
                return generateProblemByRule(Math.random() < 0.5 ? 'add_20_simple' : 'sub_20_simple');
            case 'carry_add_20': {
                const [a, b] = pickRandom(CARRY_ADD_20_PAIRS);
                return formatProblem(`${a} + ${b}`, a + b);
            }
            case 'borrow_sub_20': {
                const [a, b] = pickRandom(BORROW_SUB_20_PAIRS);
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'fill_addsub_20': {
                if (Math.random() < 0.5) {
                    const [a, b] = pickRandom(CARRY_ADD_20_PAIRS);
                    const sum = a + b;
                    return Math.random() < 0.5
                        ? formatProblem(`${a} + () = ${sum}`, b, `${a} ＋ ${FILL_BLANK_PLACEHOLDER} = ${sum}`)
                        : formatProblem(`() + ${b} = ${sum}`, a, `${FILL_BLANK_PLACEHOLDER} ＋ ${b} = ${sum}`);
                }
                const [a, b] = pickRandom(BORROW_SUB_20_PAIRS);
                const diff = a - b;
                return Math.random() < 0.5
                    ? formatProblem(`${a} - () = ${diff}`, b, `${a} － ${FILL_BLANK_PLACEHOLDER} = ${diff}`)
                    : formatProblem(`() - ${b} = ${diff}`, a, `${FILL_BLANK_PLACEHOLDER} － ${b} = ${diff}`);
            }
            case 'fill_addsub_100': {
                for (let t = 0; t < 40; t++) {
                    if (Math.random() < 0.5) {
                        const a = randInt(12, 78);
                        const b = randInt(11, 99 - a);
                        if (a + b <= 99) {
                            const sum = a + b;
                            return Math.random() < 0.5
                                ? formatProblem(`${a} + () = ${sum}`, b, `${a} ＋ ${FILL_BLANK_PLACEHOLDER} = ${sum}`)
                                : formatProblem(`() + ${b} = ${sum}`, a, `${FILL_BLANK_PLACEHOLDER} ＋ ${b} = ${sum}`);
                        }
                    } else {
                        const a = randInt(32, 99);
                        const b = randInt(11, a - 12);
                        const diff = a - b;
                        if (diff >= 11) {
                            return Math.random() < 0.5
                                ? formatProblem(`${a} - () = ${diff}`, b, `${a} － ${FILL_BLANK_PLACEHOLDER} = ${diff}`)
                                : formatProblem(`() - ${b} = ${diff}`, a, `${FILL_BLANK_PLACEHOLDER} － ${b} = ${diff}`);
                        }
                    }
                }
                return formatProblem('28 + () = 63', 35, `28 ＋ ${FILL_BLANK_PLACEHOLDER} = 63`);
            }
            case 'exam_100_final': {
                const r = Math.random();
                if (r < 0.45) return generateProblemByRule('chain_100');
                if (r < 0.8) return generateProblemByRule('fill_addsub_100');
                return generateProblemByRule('addsub_100_2d_carry');
            }
            case 'addsub_20_mixed': {
                const r = Math.random();
                if (r < 0.45) return generateProblemByRule('carry_add_20');
                if (r < 0.9) return generateProblemByRule('borrow_sub_20');
                return generateProblemByRule('addsub_20_simple');
            }
            case 'chain_20': {
                for (let t = 0; t < 40; t++) {
                    const op1 = Math.random() < 0.5 ? '+' : '-';
                    const op2 = Math.random() < 0.5 ? '+' : '-';
                    const a = randInt(4, 18);
                    const b = op1 === '+' ? randInt(1, Math.max(1, 19 - a)) : randInt(1, a - 1);
                    const mid = op1 === '+' ? a + b : a - b;
                    if (mid <= 1 || mid >= 20) continue;
                    const c = op2 === '+' ? randInt(1, 20 - mid) : randInt(1, mid - 1);
                    const ans = op2 === '+' ? mid + c : mid - c;
                    if (ans >= 1 && ans <= 20) {
                        return formatProblem(`${a} ${op1} ${b} ${op2} ${c}`, ans);
                    }
                }
                return formatProblem('9 + 5 - 4', 10);
            }

            case 'tens_only_100': {
                if (Math.random() < 0.5) {
                    const a = randInt(1, 8) * 10;
                    const b = randInt(1, Math.floor((90 - a) / 10)) * 10;
                    return formatProblem(`${a} + ${b}`, a + b);
                }
                const a = randInt(2, 9) * 10;
                const b = randInt(1, a / 10 - 1) * 10;
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'addsub_100_tens_mixed': {
                if (Math.random() < 0.5) {
                    const a = randInt(11, 69);
                    const maxTen = Math.floor((99 - a) / 10);
                    const b = randInt(1, Math.max(1, maxTen)) * 10;
                    return formatProblem(`${a} + ${b}`, a + b);
                }
                const a = randInt(21, 99);
                const maxTen = Math.floor((a - 10) / 10);
                const b = randInt(1, Math.max(1, maxTen)) * 10;
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'addsub_100_1d_simple': {
                if (Math.random() < 0.5) {
                    const tens = randInt(1, 8);
                    const ones = randInt(0, 8);
                    const a = tens * 10 + ones;
                    const b = randInt(1, 9 - ones);
                    return formatProblem(`${a} + ${b}`, a + b);
                }
                const tens = randInt(1, 9);
                const ones = randInt(1, 9);
                const a = tens * 10 + ones;
                const b = randInt(1, ones);
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'addsub_100_tens_simple':
                return generateProblemByRule(pickRandom(['tens_only_100', 'addsub_100_tens_mixed', 'addsub_100_1d_simple']));
            case 'addsub_100_1d_carry': {
                if (Math.random() < 0.5) {
                    const tens = randInt(1, 8);
                    const ones = randInt(1, 9);
                    const a = tens * 10 + ones;
                    const b = randInt(10 - ones, 9);
                    return formatProblem(`${a} + ${b}`, a + b);
                }
                const tens = randInt(2, 9);
                const ones = randInt(0, 8);
                const a = tens * 10 + ones;
                const b = randInt(ones + 1, 9);
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'addsub_100_2d_simple': {
                if (Math.random() < 0.5) {
                    const t1 = randInt(1, 7);
                    const o1 = randInt(0, 8);
                    const t2 = randInt(1, 8 - t1);
                    const o2 = randInt(1, 9 - o1);
                    const a = t1 * 10 + o1;
                    const b = t2 * 10 + o2;
                    return formatProblem(`${a} + ${b}`, a + b);
                }
                const t1 = randInt(2, 9);
                const o1 = randInt(1, 9);
                const t2 = randInt(1, t1 - 1);
                const o2 = randInt(1, o1);
                const a = t1 * 10 + o1;
                const b = t2 * 10 + o2;
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'add_100_2d_carry': {
                const t1 = randInt(1, 7);
                const o1 = randInt(1, 9);
                const t2 = randInt(1, 8 - t1);
                const o2 = randInt(10 - o1, 9);
                const a = t1 * 10 + o1;
                const b = t2 * 10 + o2;
                return formatProblem(`${a} + ${b}`, a + b);
            }
            case 'sub_100_2d_carry': {
                const t1 = randInt(3, 9);
                const o1 = randInt(0, 8);
                const t2 = randInt(1, t1 - 2);
                const o2 = randInt(o1 + 1, 9);
                const a = t1 * 10 + o1;
                const b = t2 * 10 + o2;
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'addsub_100_2d_carry':
                return generateProblemByRule(Math.random() < 0.5 ? 'add_100_2d_carry' : 'sub_100_2d_carry');
            case 'chain_100': {
                for (let t = 0; t < 40; t++) {
                    const op1 = Math.random() < 0.5 ? '+' : '-';
                    const op2 = Math.random() < 0.5 ? '+' : '-';
                    const a = randInt(15, 85);
                    const b = op1 === '+' ? randInt(5, Math.min(50, 98 - a)) : randInt(5, Math.min(50, a - 2));
                    const mid = op1 === '+' ? a + b : a - b;
                    if (mid <= 5 || mid >= 99) continue;
                    const c = op2 === '+' ? randInt(5, Math.min(45, 100 - mid)) : randInt(5, Math.min(45, mid - 1));
                    const ans = op2 === '+' ? mid + c : mid - c;
                    if (ans >= 1 && ans <= 100) {
                        return formatProblem(`${a} ${op1} ${b} ${op2} ${c}`, ans);
                    }
                }
                return formatProblem('45 + 18 - 20', 43);
            }

            case 'mul_table_2_3': {
                if (allowTrivial) {
                    const n = randInt(2, 9);
                    return formatProblem(`${n} * 1`, n);
                }
                const a = randInt(2, 3);
                const b = randInt(2, 9);
                return Math.random() < 0.5 ? formatProblem(`${a} * ${b}`, a * b) : formatProblem(`${b} * ${a}`, a * b);
            }
            case 'mul_table_4_5': {
                if (allowTrivial) {
                    const n = randInt(4, 9);
                    return formatProblem(`${n} * 1`, n);
                }
                const a = randInt(4, 5);
                const b = randInt(2, 9);
                return Math.random() < 0.5 ? formatProblem(`${a} * ${b}`, a * b) : formatProblem(`${b} * ${a}`, a * b);
            }
            case 'mul_table_2_5': {
                if (allowTrivial) {
                    const n = randInt(2, 9);
                    return Math.random() < 0.5 ? formatProblem(`${n} * 1`, n) : formatProblem(`1 * ${n}`, n);
                }
                const a = randInt(2, 5);
                const b = randInt(2, 9);
                return Math.random() < 0.5 ? formatProblem(`${a} * ${b}`, a * b) : formatProblem(`${b} * ${a}`, a * b);
            }
            case 'mul_table_6_7': {
                if (allowTrivial) {
                    const n = randInt(6, 7);
                    return formatProblem(`${n} * 1`, n);
                }
                const a = randInt(6, 7);
                const b = randInt(2, 9);
                return Math.random() < 0.5 ? formatProblem(`${a} * ${b}`, a * b) : formatProblem(`${b} * ${a}`, a * b);
            }
            case 'mul_table_8_9': {
                if (allowTrivial) {
                    const n = randInt(8, 9);
                    return formatProblem(`${n} * 1`, n);
                }
                const a = randInt(8, 9);
                const b = randInt(2, 9);
                return Math.random() < 0.5 ? formatProblem(`${a} * ${b}`, a * b) : formatProblem(`${b} * ${a}`, a * b);
            }
            case 'mul_table_6_9': {
                if (allowTrivial) {
                    const n = randInt(6, 9);
                    return formatProblem(`${n} * 1`, n);
                }
                const a = randInt(6, 9);
                const b = randInt(2, 9);
                return Math.random() < 0.5 ? formatProblem(`${a} * ${b}`, a * b) : formatProblem(`${b} * ${a}`, a * b);
            }
            case 'div_table_2_5': {
                if (allowTrivial) {
                    const n = randInt(2, 9);
                    return Math.random() < 0.5 ? formatProblem(`${n} / 1`, n) : formatProblem(`${n} / ${n}`, 1);
                }
                const divisor = randInt(2, 5);
                const quotient = randInt(2, 9);
                return formatProblem(`${divisor * quotient} / ${divisor}`, quotient);
            }
            case 'div_table_6_9': {
                if (allowTrivial) {
                    const n = randInt(6, 9);
                    return formatProblem(`${n} / ${n}`, 1);
                }
                const divisor = randInt(6, 9);
                const quotient = randInt(2, 9);
                return formatProblem(`${divisor * quotient} / ${divisor}`, quotient);
            }
            case 'muldiv_table_mix':
                return generateProblemByRule(pickRandom(['mul_table_2_5', 'mul_table_6_9', 'div_table_2_5', 'div_table_6_9']));
            case 'fill_muldiv_table': {
                if (Math.random() < 0.5) {
                    const a = randInt(2, 9);
                    const b = randInt(2, 9);
                    const prod = a * b;
                    return Math.random() < 0.5
                        ? formatProblem(`${a} * () = ${prod}`, b, `${a} × ${FILL_BLANK_PLACEHOLDER} = ${prod}`)
                        : formatProblem(`() * ${b} = ${prod}`, a, `${FILL_BLANK_PLACEHOLDER} × ${b} = ${prod}`);
                }
                const divisor = randInt(2, 9);
                const quotient = randInt(2, 9);
                const dividend = divisor * quotient;
                return Math.random() < 0.5
                    ? formatProblem(`${dividend} / () = ${quotient}`, divisor, `${dividend} ÷ ${FILL_BLANK_PLACEHOLDER} = ${quotient}`)
                    : formatProblem(`() / ${divisor} = ${quotient}`, dividend, `${FILL_BLANK_PLACEHOLDER} ÷ ${divisor} = ${quotient}`);
            }
            case 'muldiv_table_mix_hard': {
                const r = Math.random();
                if (r < 0.4) return generateProblemByRule('fill_muldiv_table');
                if (r < 0.7) return generateProblemByRule('mul_table_6_9');
                return generateProblemByRule('div_table_6_9');
            }

            case 'mul_add': {
                const a = randInt(2, 9);
                const b = randInt(2, 9);
                const prod = a * b;
                const c = randInt(2, Math.max(2, 100 - prod));
                return Math.random() < 0.5
                    ? formatProblem(`${a} * ${b} + ${c}`, prod + c)
                    : formatProblem(`${c} + ${a} * ${b}`, c + prod);
            }
            case 'mul_sub': {
                const a = randInt(2, 9);
                const b = randInt(2, 9);
                const prod = a * b;
                if (prod <= 85 && Math.random() < 0.5) {
                    const d = randInt(prod + 2, 100);
                    return formatProblem(`${d} - ${a} * ${b}`, d - prod);
                }
                const c = randInt(2, Math.max(2, prod - 1));
                return formatProblem(`${a} * ${b} - ${c}`, prod - c);
            }
            case 'mul_addsub':
                return generateProblemByRule(Math.random() < 0.5 ? 'mul_add' : 'mul_sub');
            case 'div_add': {
                const divisor = randInt(2, 9);
                const quotient = randInt(2, 9);
                const dividend = divisor * quotient;
                const c = randInt(2, Math.min(60, 100 - quotient));
                return Math.random() < 0.5
                    ? formatProblem(`${dividend} / ${divisor} + ${c}`, quotient + c)
                    : formatProblem(`${c} + ${dividend} / ${divisor}`, c + quotient);
            }
            case 'div_sub': {
                const divisor = randInt(2, 9);
                const quotient = randInt(2, 9);
                const dividend = divisor * quotient;
                if (Math.random() < 0.5) {
                    const d = randInt(quotient + 2, Math.min(99, quotient + 60));
                    return formatProblem(`${d} - ${dividend} / ${divisor}`, d - quotient);
                }
                const c = randInt(1, quotient - 1);
                return formatProblem(`${dividend} / ${divisor} - ${c}`, quotient - c);
            }
            case 'div_addsub':
                return generateProblemByRule(Math.random() < 0.5 ? 'div_add' : 'div_sub');
            case 'muldiv_chain': {
                if (Math.random() < 0.4) {
                    const candidates = [];
                    for (let a = 2; a <= 9; a++) {
                        for (let b = 2; b <= 9; b++) {
                            if (a * b > 50) continue;
                            for (let c = 2; c <= Math.min(9, Math.floor(100 / (a * b))); c++) {
                                candidates.push([a, b, c]);
                            }
                        }
                    }
                    const [a, b, c] = pickRandom(candidates);
                    return formatProblem(`${a} * ${b} * ${c}`, a * b * c);
                }
                if (Math.random() < 0.5) {
                    const b = randInt(2, 9);
                    const q = randInt(2, 9);
                    const maxC = Math.floor(100 / q);
                    const c = randInt(2, Math.max(2, Math.min(9, maxC)));
                    return formatProblem(`${b * q} / ${b} * ${c}`, q * c);
                }
                for (let t = 0; t < 40; t++) {
                    const a = randInt(2, 9);
                    const b = randInt(2, 9);
                    const prod = a * b;
                    if (prod > 100) continue;
                    const divisors = [];
                    for (let d = 2; d < prod; d++) {
                        if (prod % d === 0 && prod / d >= 2 && d <= 12) {
                            divisors.push(d);
                        }
                    }
                    if (divisors.length > 0) {
                        const d = pickRandom(divisors);
                        return formatProblem(`${a} * ${b} / ${d}`, prod / d);
                    }
                }
                return formatProblem('6 * 4 / 3', 8);
            }
            case 'paren_mul': {
                for (let t = 0; t < 50; t++) {
                    if (Math.random() < 0.5) {
                        const c = randInt(2, 9);
                        const sum = randInt(4, Math.min(20, Math.floor(100 / c)));
                        const a = randInt(2, sum - 2);
                        const b = sum - a;
                        return Math.random() < 0.5
                            ? formatProblem(`(${a} + ${b}) * ${c}`, sum * c)
                            : formatProblem(`${c} * (${a} + ${b})`, sum * c);
                    }
                    const c = randInt(2, 9);
                    const diff = randInt(2, Math.min(15, Math.floor(100 / c)));
                    const b = randInt(2, 20);
                    const a = b + diff;
                    if (a <= 50) {
                        return Math.random() < 0.5
                            ? formatProblem(`(${a} - ${b}) * ${c}`, diff * c)
                            : formatProblem(`${c} * (${a} - ${b})`, diff * c);
                    }
                }
                return formatProblem('(6 + 4) * 3', 30);
            }
            case 'paren_div': {
                for (let t = 0; t < 50; t++) {
                    if (Math.random() < 0.5) {
                        const c = randInt(2, 9);
                        const q = randInt(2, 12);
                        const sum = c * q;
                        if (sum >= 6 && sum <= 100) {
                            const a = randInt(2, sum - 2);
                            const b = sum - a;
                            return formatProblem(`(${a} + ${b}) / ${c}`, q);
                        }
                    }
                    const c = randInt(2, 9);
                    const q = randInt(2, 12);
                    const diff = c * q;
                    const b = randInt(2, 100 - diff);
                    const a = b + diff;
                    if (a <= 100) {
                        return formatProblem(`(${a} - ${b}) / ${c}`, q);
                    }
                }
                return formatProblem('(12 + 8) / 4', 5);
            }
            case 'paren_two_step':
                return generateProblemByRule(Math.random() < 0.5 ? 'paren_mul' : 'paren_div');
            case 'four_ops_mix':
                return generateProblemByRule(pickRandom(['mul_addsub', 'div_addsub', 'muldiv_chain', 'paren_two_step']));

            case 'mul_2d_1d_easy': {
                if (allowTrivial) {
                    const a = randInt(11, 49);
                    return formatProblem(`${a} * 1`, a);
                }
                const pairs = [];
                for (let a = 11; a <= 33; a++) {
                    const maxB = Math.min(3, Math.floor(100 / a));
                    for (let b = 2; b <= maxB; b++) {
                        pairs.push([a, b]);
                    }
                }
                const [a, b] = pickRandom(pairs);
                return Math.random() < 0.5
                    ? formatProblem(`${a} * ${b}`, a * b)
                    : formatProblem(`${b} * ${a}`, a * b);
            }
            case 'mul_2d_1d': {
                if (allowTrivial) {
                    const a = randInt(11, 99);
                    return formatProblem(`${a} * 1`, a);
                }
                const pairs = [];
                for (let a = 11; a <= 49; a++) {
                    const maxB = Math.min(9, Math.floor(100 / a));
                    for (let b = 2; b <= maxB; b++) {
                        pairs.push([a, b]);
                    }
                }
                const [a, b] = pickRandom(pairs);
                return Math.random() < 0.5
                    ? formatProblem(`${a} * ${b}`, a * b)
                    : formatProblem(`${b} * ${a}`, a * b);
            }
            case 'div_beyond_easy': {
                if (allowTrivial) {
                    const a = randInt(12, 60);
                    return formatProblem(`${a} / ${a}`, 1);
                }
                const pairs = [];
                for (let b = 2; b <= 5; b++) {
                    for (let q = 10; q <= Math.floor(100 / b); q++) {
                        pairs.push([b * q, b, q]);
                    }
                }
                const [dividend, divisor, quotient] = pickRandom(pairs);
                return formatProblem(`${dividend} / ${divisor}`, quotient);
            }
            case 'div_beyond_table': {
                if (allowTrivial) {
                    const a = randInt(12, 99);
                    return formatProblem(`${a} / ${a}`, 1);
                }
                const pairs = [];
                for (let b = 2; b <= 49; b++) {
                    for (let q = 2; q <= Math.floor(100 / b); q++) {
                        if (q >= 10 || b >= 10) {
                            pairs.push([b * q, b, q]);
                        }
                    }
                }
                const [dividend, divisor, quotient] = pickRandom(pairs);
                return formatProblem(`${dividend} / ${divisor}`, quotient);
            }
            case 'round_addsub': {
                if (Math.random() < 0.5) {
                    const a = randInt(1, 6) * 100 + pickRandom([0, 0, 20, 50]);
                    const b = pickRandom([50, 80, 100, 120, 150, 200, 250, 300]);
                    return formatProblem(`${a} + ${b}`, a + b);
                }
                const b = pickRandom([40, 50, 70, 80, 100, 120, 150, 200]);
                const a = b + pickRandom([50, 60, 80, 100, 120, 150, 200, 300]);
                return formatProblem(`${a} - ${b}`, a - b);
            }
            case 'round_muldiv': {
                if (Math.random() < 0.5) {
                    const a = randInt(2, 9) * 10;
                    const b = randInt(2, 9);
                    return formatProblem(`${a} * ${b}`, a * b);
                }
                const b = randInt(2, 9);
                const q = randInt(2, 9) * 10;
                return formatProblem(`${b * q} / ${b}`, q);
            }
            case 'round_hundreds':
                return generateProblemByRule(Math.random() < 0.5 ? 'round_addsub' : 'round_muldiv');
            case 'smart_make_round': {
                if (Math.random() < 0.5) {
                    const targetSum = pickRandom([40, 50, 60, 80, 100]);
                    const a = randInt(11, targetSum - 11);
                    const c = targetSum - a;
                    const b = randInt(7, 45);
                    if (targetSum + b <= 150) {
                        return formatProblem(`${a} + ${b} + ${c}`, targetSum + b);
                    }
                }
                const totalSub = pickRandom([40, 50, 60, 70, 80]);
                const a = randInt(12, totalSub - 12);
                const b = totalSub - a;
                return formatProblem(`100 - ${a} - ${b}`, 100 - totalSub);
            }
            case 'smart_three_step': {
                const kind = randInt(1, 3);
                if (kind === 1) {
                    const targetSum = pickRandom([40, 50, 60, 80, 100]);
                    const a = randInt(11, targetSum - 11);
                    const c = targetSum - a;
                    const b = randInt(7, 45);
                    if (targetSum + b <= 150) {
                        return formatProblem(`${a} + ${b} + ${c}`, targetSum + b);
                    }
                }
                if (kind === 2) {
                    const totalSub = pickRandom([40, 50, 60, 70, 80]);
                    const a = randInt(12, totalSub - 12);
                    const b = totalSub - a;
                    return formatProblem(`100 - ${a} - ${b}`, 100 - totalSub);
                }
                for (let t = 0; t < 40; t++) {
                    const ops = [pickRandom(['+', '-']), pickRandom(['+', '-']), pickRandom(['+', '-'])];
                    let val = randInt(15, 70);
                    const nums = [val];
                    let ok = true;
                    for (const op of ops) {
                        const n = op === '+' ? randInt(5, Math.min(35, 100 - val)) : randInt(5, Math.min(35, val - 1));
                        if (n < 1) { ok = false; break; }
                        val = op === '+' ? val + n : val - n;
                        if (val < 1 || val > 100) { ok = false; break; }
                        nums.push(n);
                    }
                    if (ok) {
                        return formatProblem(`${nums[0]} ${ops[0]} ${nums[1]} ${ops[1]} ${nums[2]} ${ops[2]} ${nums[3]}`, val);
                    }
                }
                return formatProblem('25 + 37 + 15', 77);
            }
            case 'master_mix':
                return generateProblemByRule(pickRandom([
                    'mul_2d_1d', 'div_beyond_table', 'round_hundreds', 'smart_three_step', 'four_ops_mix', 'paren_two_step'
                ]));

            default: {
                const pair = pickNonTrivialMulDivPair(20) || [2, 3];
                return formatProblem(`${pair[0]} * ${pair[1]}`, pair[0] * pair[1]);
            }
        }
    }

    // 生成数学问题（统一按当前关卡配置规则驱动）
    function generateMathProblem() {
        const levelConfig = getLevelConfig(level);
        return generateProblemByRule(levelConfig.rule);
    }

    // 计算中间结果，用于确保减法操作后结果为正
    function calculateIntermediateResult(numbers, operators) {
        // 复制数组，避免修改原数组
        let nums = [...numbers];
        let ops = [...operators];

        // 第一步：先计算所有的乘法和除法
        for (let i = 0; i < ops.length; i++) {
            if (ops[i] === '*' || ops[i] === '/') {
                let result;
                if (ops[i] === '*') {
                    result = nums[i] * nums[i + 1];
                } else {
                    result = nums[i] / nums[i + 1];
                }
                // 用计算结果替换这两个数字
                nums.splice(i, 2, result);
                // 删除已处理的运算符
                ops.splice(i, 1);
                // 因为数组长度变了，所以索引也要减1
                i--;
            }
        }

        // 第二步：计算所有的加法和减法
        let result = nums[0];
        for (let i = 0; i < ops.length; i++) {
            if (ops[i] === '+') {
                result += nums[i + 1];
            } else if (ops[i] === '-') {
                result -= nums[i + 1];
            }
        }

        return result;
    }

    // 开始计时器
    function startTimer() {
        timeLeft = 60;
        timeElement.textContent = timeLeft;

        clearInterval(timer);
        timer = setInterval(function () {
            if (!gameActive) {
                clearInterval(timer);
                return;
            }
            if (isPaused) {
                return;
            }

            // 仅在倒计时 UI 可见时才执行倒计时结束逻辑，避免隐藏倒计时后台误结束游戏
            if (isTimerStatVisible()) {
                timeLeft--;
                timeElement.textContent = timeLeft;

                if (timeLeft <= 0) {
                    endGame();
                }
            }
        }, 1000);
    }

    // 检查方程位置并标记接近底部的方程（直接读取内存坐标）
    function checkEquationsPosition() {
        const areaEl = gameAreaElement || document.querySelector('.game-area');
        const containerHeight = equationsCanvasHeight || (areaEl ? areaEl.getBoundingClientRect().height : 0);
        if (!containerHeight) return;
        const dangerLineY = containerHeight * (1 - DANGER_ZONE_RATIO);

        fallingEquations.forEach(eqObj => {
            if (!eqObj || eqObj.destroyed) return;
            const rect = getEquationRect(eqObj);
            eqObj.isDanger = rect.bottom > dangerLineY;
        });
    }

    // 修改键盘控制函数（幂等，防止重复绑定监听器）
    function setupKeyboardControl() {
        if (keyboardControlInitialized) {
            if (gameActive) {
                answerInput.focus();
            }
            return;
        }
        keyboardControlInitialized = true;

        // 统一匹配当前输入并立即发射（支持连续并发射击）
        answerInput.addEventListener('input', function (e) {
            if (!gameActive || isPaused) return;

            // 过滤掉非数字字符
            const filteredValue = this.value.replace(/[^0-9]/g, '');

            // 如果存在非数字字符，则更新输入框的值
            if (filteredValue !== this.value) {
                this.value = filteredValue;
            }

            const answer = this.value.trim();

            // 将输入内容显示在答案显示区域（并取消上一个淡出动画）
            setAnswerDisplayText(answer);

            // 添加输入时炮台的视觉反馈
            pulseCannonActive();

            // 如果答案不为空，立即尝试匹配并发射（不因上一发子弹飞行中而丢弃）
            if (answer !== '') {
                tryMatchAndShoot(answer);
            }

            // 播放按键音效
            playSound('type', { volume: 0.3 });
        });

        // 保留回车键处理，让用户也可以通过回车键提交答案
        answerInput.addEventListener('keydown', function (e) {
            if (!gameActive) return;
            if (isPaused) {
                if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
                    e.preventDefault();
                    resumeGame();
                }
                return;
            }

            // 当用户按下回车键时
            if (e.key === 'Enter') {
                e.preventDefault();
                const answer = answerInput.value.trim();

                // 如果输入框为空，尝试触发冲击波必杀技
                if (answer === '') {
                    triggerShockwaveAttack();
                    pulseCannonActive();
                    return;
                }

                // 如果答案不为空，尝试匹配并发射
                if (!tryMatchAndShoot(answer)) {
                    handleWrongAnswer(answer);
                }
            }

            // 新增：当用户按下空格键时触发扫射必杀技
            if (e.key === ' ' || e.code === 'Space') {
                e.preventDefault(); // 防止空格键滚动页面

                // 尝试触发扫射必杀技
                triggerSpecialAttack();
                pulseCannonActive();
            }
        });

        // 判断当前是否适合将焦点归还给隐藏答案输入框（仅限桌面端游戏中且无遮挡弹窗）
        function canRefocusAnswerInput() {
            return gameActive &&
                !isPaused &&
                !shouldShowVirtualKeyboard() &&
                (!settingsPanel || !settingsPanel.classList.contains('active')) &&
                (!levelTransition || !levelTransition.classList.contains('active')) &&
                (!gameOverPanel || !gameOverPanel.classList.contains('active'));
        }

        // 点击暂停弹层“继续游戏”按钮恢复
        if (resumeBtn) {
            resumeBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                resumeGame();
            });
        }

        // 窗口失焦或切后台时自动暂停游戏（如 Shift+Win+S 截图框选）
        window.addEventListener('blur', pauseGame);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                pauseGame();
            }
        });

        // 全局按键兜底：游戏中设置面板支持 Esc 继续游戏；暂停态支持 Enter / Space 继续；非暂停失焦态首键即刻生效
        document.addEventListener('keydown', function (e) {
            if (settingsOpenedInGame && settingsPanel && settingsPanel.classList.contains('active')) {
                if (e.key === 'Escape' && (!confirmOverlay || !confirmOverlay.classList.contains('active'))) {
                    e.preventDefault();
                    applyInGameSettingsAndResume();
                }
                return;
            }
            if (isPaused && gameActive) {
                if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
                    e.preventDefault();
                    resumeGame();
                }
                return;
            }
            if (!canRefocusAnswerInput()) return;
            if (document.activeElement === answerInput) return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;

            if (/^[0-9]$/.test(e.key)) {
                e.preventDefault();
                answerInput.focus();
                if (answerInput.value.length < 4) {
                    answerInput.value += e.key;
                    const answer = answerInput.value.trim();
                    setAnswerDisplayText(answer);
                    pulseCannonActive();
                    playSound('type', { volume: 0.3 });
                    if (answer !== '') {
                        tryMatchAndShoot(answer);
                    }
                }
                return;
            }

            if (e.key === 'Backspace') {
                e.preventDefault();
                answerInput.focus();
                if (answerInput.value.length > 0) {
                    answerInput.value = answerInput.value.slice(0, -1);
                    setAnswerDisplayText(answerInput.value);
                    pulseCannonActive();
                    playSound('type', { volume: 0.3 });
                }
                return;
            }

            if (e.key === 'Enter') {
                e.preventDefault();
                answerInput.focus();
                const answer = answerInput.value.trim();
                if (answer === '') {
                    triggerShockwaveAttack();
                    pulseCannonActive();
                    return;
                }
                if (!tryMatchAndShoot(answer)) {
                    handleWrongAnswer(answer);
                }
                return;
            }

            if (e.key === ' ' || e.code === 'Space') {
                e.preventDefault();
                answerInput.focus();
                triggerSpecialAttack();
                pulseCannonActive();
            }
        });

        // 当游戏区域被点击时，聚焦输入框
        gameContainer.addEventListener('click', function () {
            if (gameActive && !isPaused) {
                answerInput.focus();
            }
        });

        // 确保开始游戏时输入框获得焦点
        answerInput.focus();
    }

    // 处理错误答案
    function handleWrongAnswer(answer) {
        // 播放错误音效
        playSound('wrong');

        totalAttempts++;
        attemptsThisLevel++; // 更新本关尝试次数

        // 添加抖动效果
        answerInput.classList.add('shake');
        setTimeout(() => {
            answerInput.classList.remove('shake');
        }, 500);

        // 清空输入框和显示
        clearAnswerInputAndDisplay();

        // 不重置炮塔角度，保持当前瞄准状态
    }

    // 统一匹配答案并触发射击（物理键盘与虚拟键盘共用）
    function tryMatchAndShoot(answer) {
        if (!gameActive || isPaused || !answer) return false;
        for (let i = 0; i < fallingEquations.length; i++) {
            const eq = fallingEquations[i];
            if (eq.answer === answer &&
                !eq.destroyed &&
                !eq.isBeingProcessed) {
                handleCorrectAnswer(eq, answer);
                return true;
            }
        }
        return false;
    }

    // 更新处理正确答案函数（立即清空真实输入，允许并发发射子弹）
    function handleCorrectAnswer(equationObj, userAnswer) {
        if (!gameActive) return;

        // 防止处理已经被处理过的方程
        if (!equationObj || equationObj.destroyed || equationObj.isBeingProcessed) {
            console.log("方程已被处理或不存在，忽略");
            return;
        }

        const currentRoundId = gameRoundId;

        // 标记此方程正在被处理，防止同一道题被重复射击
        equationObj.isBeingProcessed = true;

        // 立即清空真实输入框，避免后续连打拼接成错误数字（如 "55"）
        answerInput.value = '';

        // 独立展示本次命中答案的淡出动画（新输入到来时会立即取消该动画）
        cancelAnswerFade();
        answerDisplay.textContent = userAnswer;
        const answerDisplayContainer = document.querySelector('.answer-display');
        if (answerDisplayContainer) {
            void answerDisplayContainer.offsetWidth;
            answerDisplayContainer.classList.add('fadeOut');
        }

        // 并发发射子弹（得分、统计与过关进度统一在 handleHit 命中时更新）
        guaranteedShootBullet(equationObj, 10, false);

        answerFadeTimer = setTimeout(() => {
            answerFadeTimer = null;
            if (currentRoundId !== gameRoundId) return;
            if (answerInput.value === '') {
                answerDisplay.textContent = '';
            }
            if (answerDisplayContainer) {
                answerDisplayContainer.classList.remove('fadeOut');
            }
        }, 600);
    }

    // 保证命中的并发射击函数（每颗子弹独立追踪内存坐标，无 DOM 重排）
    function guaranteedShootBullet(equationObj, scoreValue, isLastEquation) {
        const currentRoundId = gameRoundId;

        // 更新射击器位置
        updateShooterPosition();

        // 使用 requestAnimationFrame 来确保获取的是最新的位置
        requestAnimationFrame(() => {
            if (!gameActive || currentRoundId !== gameRoundId) {
                if (equationObj) {
                    equationObj.isBeingProcessed = false;
                }
                return;
            }

            if (!equationObj || equationObj.destroyed) {
                console.log("目标已消失，不发射子弹");
                if (equationObj) {
                    equationObj.isBeingProcessed = false;
                }
                return;
            }

            const areaEl = gameAreaElement || document.querySelector('.game-area');
            const gameAreaRect = areaEl.getBoundingClientRect();
            const targetRect = getEquationRect(equationObj);

            // 计算炮塔和目标的中心点（相对于游戏区域）
            const cannonCenter = {
                x: shooterPosition.x - gameAreaRect.left,
                y: shooterPosition.y - gameAreaRect.top
            };

            const targetCenter = {
                x: targetRect.left + targetRect.width / 2,
                y: targetRect.top + targetRect.height / 2
            };

            // 计算炮塔到目标的角度
            const dx = targetCenter.x - cannonCenter.x;
            const dy = cannonCenter.y - targetCenter.y; // 反转y轴
            let angle = Math.atan2(dx, dy) * (180 / Math.PI);

            console.log(`炮塔旋转角度: ${angle}度, 炮塔位置: (${cannonCenter.x}, ${cannonCenter.y}), 目标位置: (${targetCenter.x}, ${targetCenter.y})`);

            // 保存当前角度到全局变量
            currentCannonAngle = angle;

            // 旋转炮塔指向目标，同时保持居中位置
            shooter.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;

            // 在炮塔旋转后再发射子弹（暂停态下顺延，并在发射瞬间刷新目标当前位置）
            function launchAfterAim() {
                if (!gameActive || currentRoundId !== gameRoundId || !equationObj || equationObj.destroyed) {
                    if (equationObj) {
                        equationObj.isBeingProcessed = false;
                    }
                    return;
                }
                if (isPaused) {
                    setTimeout(launchAfterAim, 50);
                    return;
                }

                // 发射瞬间重新读取炮塔和目标的最新内存坐标，避免飞向 300ms 前的旧位置
                updateShooterPosition();
                const latestAreaRect = areaEl.getBoundingClientRect();
                const latestTargetRect = getEquationRect(equationObj);
                const latestCannonCenter = {
                    x: shooterPosition.x - latestAreaRect.left,
                    y: shooterPosition.y - latestAreaRect.top
                };
                const latestTargetCenter = {
                    x: latestTargetRect.left + latestTargetRect.width / 2,
                    y: latestTargetRect.top + latestTargetRect.height / 2
                };
                const latestDx = latestTargetCenter.x - latestCannonCenter.x;
                const latestDy = latestCannonCenter.y - latestTargetCenter.y;
                const launchAngle = Math.atan2(latestDx, latestDy) * (180 / Math.PI);
                currentCannonAngle = launchAngle;
                shooter.style.transform = `translate(-50%, -50%) rotate(${launchAngle}deg)`;

                // 播放射击音效
                playSound('shoot', { volume: 0.3 });

                // 添加射击效果类 - 现在只会缩放图像而不影响旋转
                shooter.classList.add('shoot');
                setTimeout(() => {
                    shooter.classList.remove('shoot');
                }, 150);

                // 计算炮管前端的位置（按 cannon.svg 实际炮尖高度比例偏移）
                const barrelLength = getCannonTipRadius();
                const angleRad = launchAngle * (Math.PI / 180);

                const bulletStartPos = {
                    x: latestCannonCenter.x + Math.sin(angleRad) * barrelLength,
                    y: latestCannonCenter.y - Math.cos(angleRad) * barrelLength
                };

                console.log("子弹起始位置:", bulletStartPos);

                // 创建闪光效果
                createMuzzleFlash(bulletStartPos.x, bulletStartPos.y, launchAngle);

                // 创建子弹并设置其飞行轨迹
                createBullet(bulletStartPos, latestTargetCenter, launchAngle, scoreValue, isLastEquation, equationObj);
            }

            setTimeout(launchAfterAim, 300); // 给炮塔300ms的时间旋转
        });

        // 创建炮口闪光
        function createMuzzleFlash(x, y, angle) {
            const muzzleFlash = document.createElement('div');
            muzzleFlash.className = 'muzzle-flash';

            // 设置闪光位置
            muzzleFlash.style.left = `${x}px`;
            muzzleFlash.style.top = `${y}px`;
            muzzleFlash.style.transform = `rotate(${angle}deg)`;

            // 添加到游戏区域
            (gameAreaElement || document.querySelector('.game-area')).appendChild(muzzleFlash);

            // 闪光效果持续时间
            setTimeout(() => {
                if (muzzleFlash.parentNode) {
                    muzzleFlash.remove();
                }
            }, 100);
        }

        // 创建子弹
        function createBullet(startPos, endPos, angle, scoreValue, isLastEquation, targetEq) {
            const bullet = document.createElement('div');
            bullet.className = 'bullet';

            // 设置子弹初始位置和旋转角度（统一使用 translate3d GPU 位移）
            bullet.style.left = '0px';
            bullet.style.top = '0px';
            bullet.style.transform = `translate3d(${startPos.x}px, ${startPos.y}px, 0) rotate(${angle}deg)`;

            // 添加到游戏区域
            const areaEl = gameAreaElement || document.querySelector('.game-area');
            areaEl.appendChild(bullet);

            const gameAreaRect = areaEl.getBoundingClientRect();
            const targetRect = getEquationRect(targetEq);
            const targetPos = {
                x: targetRect.left + targetRect.width / 2,
                y: targetRect.top + targetRect.height / 2
            };

            // 先计算子弹到目标的距离
            const distanceToTarget = Math.sqrt(
                Math.pow(endPos.x - startPos.x, 2) +
                Math.pow(endPos.y - startPos.y, 2)
            );

            // 根据掉落速度确定子弹的飞行时间
            let animationSpeedFactor;
            const speed = fallingSpeedSelect.value;

            switch (speed) {
                case 'slow':
                    animationSpeedFactor = 1.0;
                    break;
                case 'fast':
                    animationSpeedFactor = 0.75;
                    break;
                case 'normal':
                default:
                    animationSpeedFactor = 0.85;
                    break;
            }

            // 基础飞行时间加上距离因素
            const baseDuration = 150; // 毫秒
            const distanceFactor = distanceToTarget / 300; // 标准化距离因子
            const animationDuration = Math.max(100, (baseDuration + (150 * distanceFactor)) * animationSpeedFactor);
            let elapsedTime = 0;
            let lastFrameTime = 0;
            let prevX = startPos.x;
            let prevY = startPos.y;

            // 标记是否已发生碰撞
            let collisionDetected = false;

            // 动画帧函数
            function animationFrame(currentTime) {
                // 如果跨局/游戏结束、子弹已被移除或已检测到碰撞，清理并停止
                if (!gameActive || currentRoundId !== gameRoundId || !bullet.parentNode || collisionDetected) {
                    if (bullet.parentNode && (!gameActive || currentRoundId !== gameRoundId)) {
                        bullet.remove();
                    }
                    return;
                }

                // 暂停期间冻结飞行进度，避免恢复后瞬移穿过或直接兜底爆炸
                if (isPaused) {
                    lastFrameTime = currentTime;
                    requestAnimationFrame(animationFrame);
                    return;
                }

                const dt = lastFrameTime ? Math.max(0, currentTime - lastFrameTime) : 0;
                lastFrameTime = currentTime;
                elapsedTime += dt;
                const progress = Math.min(elapsedTime / animationDuration, 1);

                // 计算当前帧的子弹位置
                const currentX = startPos.x + (endPos.x - startPos.x) * progress;
                const currentY = startPos.y + (endPos.y - startPos.y) * progress;

                // 使用 GPU 加速位移，避免每帧触发布局重排
                bullet.style.transform = `translate3d(${currentX}px, ${currentY}px, 0) rotate(${angle}deg)`;

                // 直接从内存获取目标完整矩形（取消原有 15% 高度缩减）
                const currentTargetRect = !targetEq.destroyed
                    ? getEquationRect(targetEq)
                    : {
                        left: targetPos.x - targetRect.width / 2,
                        top: targetPos.y - targetRect.height / 2,
                        right: targetPos.x + targetRect.width / 2,
                        bottom: targetPos.y + targetRect.height / 2,
                        width: targetRect.width,
                        height: targetRect.height
                    };

                // 线段扫掠 × 外扩矩形碰撞检测：消除高速穿题并定位首次碰触点
                const hit = segmentIntersectsRect(prevX, prevY, currentX, currentY, currentTargetRect, BULLET_HIT_PADDING);

                // 如果检测到碰撞
                if (hit) {
                    collisionDetected = true;

                    // 移除子弹
                    if (bullet.parentNode) {
                        bullet.remove();
                    }

                    // 计算目标中心位置（爆炸与命中处理均对齐口算题正中心）
                    const targetCenterX = currentTargetRect.left + currentTargetRect.width / 2;
                    const targetCenterY = currentTargetRect.top + currentTargetRect.height / 2;

                    // 在口算题正中心创建爆炸效果
                    createExplosion(targetCenterX, targetCenterY);

                    // 处理命中逻辑（得分动画将在handleHit内部显示）
                    handleHit(targetCenterX, targetCenterY, scoreValue, isLastEquation);

                    // 停止动画
                    return;
                }

                prevX = currentX;
                prevY = currentY;

                // 如果动画未完成且未碰撞，继续下一帧
                if (progress < 1) {
                    requestAnimationFrame(animationFrame);
                } else {
                    // 动画完成但未碰撞，这是"保证命中"模式下的兜底处理
                    if (bullet.parentNode) {
                        bullet.remove();

                        const targetCenterX = currentTargetRect.left + currentTargetRect.width / 2;
                        const targetCenterY = currentTargetRect.top + currentTargetRect.height / 2;

                        createExplosion(targetCenterX, targetCenterY);
                        handleHit(targetCenterX, targetCenterY, scoreValue, isLastEquation);
                    }
                }
            }

            // 开始动画
            requestAnimationFrame(animationFrame);
        }

        function handleHit(x, y, scoreValue, isLastEquation) {
            if (!gameActive || currentRoundId !== gameRoundId) {
                if (equationObj) {
                    equationObj.isBeingProcessed = false;
                }
                return;
            }

            // 检查目标方程是否有效
            if (!equationObj || equationObj.destroyed) {
                console.log("目标方程已被处理或不存在，忽略命中处理");
                return;
            }

            // 确保equationObj确实处于被处理状态
            if (!equationObj.isBeingProcessed) {
                console.log("方程对象未处于处理状态，忽略命中处理");
                return;
            }

            const areaEl = gameAreaElement || document.querySelector('.game-area');
            const gameAreaRect = areaEl.getBoundingClientRect();
            const targetRect = getEquationRect(equationObj);

            // 标记为已销毁并启动 Canvas 放大淡出特效（替换 ? 为答案）
            markEquationDestroyed(equationObj);

            // 播放正确音效
            playSound('correct', { volume: 0.6 });

            // 根据方程的垂直位置计算得分（越高得分越高）
            const targetY = targetRect.top + targetRect.height / 2;
            const gameAreaHeight = equationsCanvasHeight || gameAreaRect.height || 1;
            const relativePosition = targetY / gameAreaHeight;

            let calculatedScore;
            if (relativePosition < 0.3) {
                calculatedScore = Math.round(9 + (0.3 - relativePosition) / 0.3);
            } else if (relativePosition < 0.6) {
                calculatedScore = Math.round(5 + (0.6 - relativePosition) / 0.3 * 3);
            } else if (relativePosition < 0.85) {
                calculatedScore = Math.round(2 + (0.85 - relativePosition) / 0.25 * 2);
            } else {
                calculatedScore = 1;
            }

            // 显示实际得分
            showScoreAnimation(x, y, calculatedScore);

            // 命中后更新分数、统计与关卡进度
            score += calculatedScore;
            scoreThisLevel += calculatedScore;
            scoreElement.textContent = scoreThisLevel;
            totalAttempts++;
            correctAttempts++;
            attemptsThisLevel++;
            correctAttemptsThisLevel++;
            levelProgress++;
            updateProgressDisplay();

            const reachedRequirement = isLastEquation || levelProgress >= levelRequirement;
            if (reachedRequirement) {
                stopEquationGeneration();
            }

            console.log(`命中得分: ${calculatedScore}分 (目标位置: ${Math.round(targetY)}px, 相对位置: ${(relativePosition * 100).toFixed(1)}%, 进度: ${levelProgress}/${levelRequirement}, 总分: ${score}, 本关得分: ${scoreThisLevel})`);

            if (reachedRequirement) {
                // 使用 setTimeout 确保在得分动画和题目消失后显示过关画面
                setTimeout(() => {
                    if (!gameActive || currentRoundId !== gameRoundId) return;
                    console.log(`触发过关 - 关卡: ${level}, 进度: ${levelProgress}/${levelRequirement}, 得分: ${scoreThisLevel}`);
                    completeLevel();
                }, 500);
            }
        }
    }

    // 创建爆炸效果（1px 冰白游丝冲击环 + 轻量放射状冰白火花光针）
    function createExplosion(x, y, skipSound = false) {
        const areaEl = gameAreaElement || document.querySelector('.game-area');
        if (!areaEl) return;

        // 根据爆炸位置随机添加微小偏移，使爆炸效果更自然
        const centerX = x + (Math.random() - 0.5) * 6;
        const centerY = y + (Math.random() - 0.5) * 6;

        const explosion = document.createElement('div');
        explosion.className = 'explosion';
        explosion.style.left = `${centerX}px`;
        explosion.style.top = `${centerY}px`;
        explosion.style.transform = 'translate(-50%, -50%)';
        areaEl.appendChild(explosion);

        const sparks = [];
        const sparkCount = 9;
        for (let i = 0; i < sparkCount; i++) {
            const spark = document.createElement('div');
            spark.className = 'explosion-spark';
            const angle = (i * (360 / sparkCount) + (Math.random() - 0.5) * 18).toFixed(1) + 'deg';
            const dist = (26 + Math.random() * 22).toFixed(1) + 'px';
            const duration = (0.28 + Math.random() * 0.16).toFixed(2) + 's';
            spark.style.left = `${centerX}px`;
            spark.style.top = `${centerY}px`;
            spark.style.setProperty('--spark-angle', angle);
            spark.style.setProperty('--spark-dist', dist);
            spark.style.setProperty('--spark-duration', duration);
            areaEl.appendChild(spark);
            sparks.push(spark);
        }

        // 只有在不跳过音效时才播放爆炸音效
        if (!skipSound) {
            playSound('explosion', { volume: 0.4 });
        }

        setTimeout(() => {
            if (explosion.parentNode) {
                explosion.remove();
            }
            for (let i = 0; i < sparks.length; i++) {
                if (sparks[i].parentNode) {
                    sparks[i].remove();
                }
            }
        }, 480); // 爆炸环与火花动画全部结束后统一清理
    }

    // 显示分数动画
    function showScoreAnimation(x, y, scoreValue) {
        const scoreAnim = document.createElement('div');
        scoreAnim.className = 'score-animation';
        scoreAnim.textContent = '+' + scoreValue;
        scoreAnim.style.left = `${x}px`;
        scoreAnim.style.top = `${y}px`;

        // 添加到游戏区域
        document.querySelector('.game-area').appendChild(scoreAnim);

        // 添加微小延迟，让得分动画在爆炸效果后显示
        setTimeout(() => {
            // 添加淡入效果类
            scoreAnim.classList.add('active');
        }, 50); // 减少延迟时间

        // 分数显示后自动移除（显示时间减半）
        setTimeout(() => {
            if (scoreAnim.parentNode) {
                // 添加淡出效果
                scoreAnim.classList.add('fade-out');

                // 在淡出效果结束后移除元素
                setTimeout(() => {
                    if (scoreAnim.parentNode) {
                        scoreAnim.remove();
                    }
                }, 300);
            }
        }, 400); // 从800减半为400
    }

    // 添加到历史记录（修改为空函数，不再添加历史记录）
    function addToHistory(text, isCorrect) {
        // 函数保留但不执行任何操作，从而禁用历史记录功能
        return;
    }

    // 完成关卡
    function completeLevel() {
        if (!gameActive) return; // 防止重复调用
        gameActive = false;
        hidePauseOverlay();
        gameRoundId++;

        const levelConfig = getLevelConfig(level);
        const nextConfig = getLevelConfig(level + 1);

        // 添加关卡完成类，用于隐藏炮塔等元素
        gameContainer.classList.add('level-complete');

        // 关卡完成时隐藏虚拟键盘
        hideVirtualKeyboard();

        stopEquationGeneration();

        // 清除所有残留方程的碰撞检测定时器
        clearEquationCollisionIntervals();

        // 停止主计时器，防止在关卡过渡期间因倒计时结束而游戏结束
        clearInterval(timer);

        // 持久化进度与最高分
        const progressData = loadProgress();
        progressData.highestLevel = Math.max(progressData.highestLevel, level + 1);
        progressData.bestScore = Math.max(progressData.bestScore, score);
        saveProgress(progressData);
        refreshProgressUI();

        // 更新关卡过渡画面统计（仅保留灰色下一关提示）
        levelNumber.textContent = levelConfig.code;
        if (levelCompleteTagline) {
            levelCompleteTagline.textContent = `下一关：${nextConfig.title}`;
        }

        // 显示当前关卡得分
        levelScore.textContent = scoreThisLevel;

        // 显示全部得分
        const levelTotalScore = document.getElementById('level-total-score');
        if (levelTotalScore) {
            levelTotalScore.textContent = score;
        }

        // 奖励发放（方案 B）：收紧上限，杜绝随意囤大招
        const rewards = [];
        const maxPossibleScore = levelRequirement * 10;
        const scoreRatio = scoreThisLevel / Math.max(1, maxPossibleScore);
        const isPerfectHighScore = attemptsThisLevel === correctAttemptsThisLevel &&
            correctAttemptsThisLevel >= levelRequirement &&
            scoreRatio >= 0.95;

        if (level % 10 === 0) {
            // 每 10 关阶段小考固定奖励 1 次（10/30/50... 给星空扫射，20/40/60... 给雷霆冲击）
            const rewardShockwave = (level / 10) % 2 === 0;
            if (rewardShockwave && shockwaveAttackCount < MAX_SHOCKWAVE_ATTACK_COUNT) {
                shockwaveAttackCount = Math.min(MAX_SHOCKWAVE_ATTACK_COUNT, shockwaveAttackCount + 1);
                rewards.push('阶段通关奖励：雷霆冲击 +1');
            } else if (!rewardShockwave && specialAttackCount < MAX_SPECIAL_ATTACK_COUNT) {
                specialAttackCount = Math.min(MAX_SPECIAL_ATTACK_COUNT, specialAttackCount + 1);
                rewards.push('阶段通关奖励：星空扫射 +1');
            }
        } else if (isPerfectHighScore) {
            // 普通关仅在零失误、得分率 ≥ 95% 且有大招耗尽时补给 1 次
            if (specialAttackCount === 0) {
                specialAttackCount = 1;
                rewards.push('完美表现补给：星空扫射 +1');
            } else if (shockwaveAttackCount === 0) {
                shockwaveAttackCount = 1;
                rewards.push('完美表现补给：雷霆冲击 +1');
            }
        }

        if (levelRewardElement) {
            levelRewardElement.textContent = rewards.join('  ·  ');
        }

        // 显示关卡过渡画面
        levelTransition.classList.add('active');

        // 清除任何可能存在的自动跳转计时器
        if (window.levelTransitionTimer) {
            clearTimeout(window.levelTransitionTimer);
            window.levelTransitionTimer = null;
        }

        // 播放过关音效
        playSound('levelUp');
        stopBackgroundMusic();

        // 清理射击与技能状态（放在奖励更新后，确保图标状态与最新次数一致）
        resetCombatStates();
    }

    // 结束游戏
    function endGame() {
        if (!gameActive) return; // 防止多题同时碰撞重复触发
        gameActive = false;
        hidePauseOverlay();
        gameRoundId++;
        const endRoundId = gameRoundId;

        // 延迟隐藏虚拟键盘，等爆炸效果快要完成时再隐藏
        if (virtualKeyboard && virtualKeyboard.classList.contains('show')) {
            setTimeout(() => {
                if (endRoundId !== gameRoundId) return;
                hideVirtualKeyboard();
            }, 1500); // 爆炸效果2秒，在1.5秒时开始隐藏键盘
        }

        // 清空方程生成定时器
        stopEquationGeneration();

        // 停止游戏定时器
        clearInterval(timer);

        // 清除所有活动方程的碰撞检测定时器并移除元素
        clearAllEquations();

        // 重置射击与技能运行时状态
        resetCombatStates();

        // 停止背景音乐
        stopBackgroundMusic();

        // 添加炮塔被击中的效果
        cannonHitEffect();

        // 不再重新创建星星，直接使用现有星星
        // 直接执行星星变红效果
        transformStarsToRed();

        // 延迟显示游戏结束界面，让玩家有时间观察星星变红效果
        setTimeout(() => {
            if (endRoundId !== gameRoundId) return;
            // 更新游戏结束统计数据
            const endConfig = getLevelConfig(level);
            finalScore.textContent = scoreThisLevel;
            document.getElementById('final-total-score').textContent = score;
            finalLevel.textContent = endConfig.code;

            // 显示游戏结束面板并播放游戏结束音效
            gameOverPanel.classList.add('active');
            // 播放游戏结束音效
            playSound('gameOver');

        }, 3000); // 延迟3秒弹出结束面板，让全屏星星完整变红后短暂停留约0.3秒
    }

    // 炮塔被击中效果
    function cannonHitEffect() {
        if (!shooter) return;

        // 清空已输入的数字
        answerInput.value = '';
        answerDisplay.textContent = '';

        // 获取当前炮塔角度，并设置为CSS变量，以便在动画中保持当前旋转角度
        shooter.style.setProperty('--current-angle', `${currentCannonAngle}deg`);

        // 获取炮塔位置 - 使用input-area来确保位置正确（在键盘上方）
        const inputArea = document.querySelector('.input-area');
        const rect = inputArea ? inputArea.getBoundingClientRect() : shooter.getBoundingClientRect();
        const cannonCenter = {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2
        };

        // 创建炽白闪核与双层真实 1px 游丝冲击环（内环冰蓝、外环柔赤）
        const explosion = document.createElement('div');
        explosion.className = 'cannon-explosion';
        explosion.style.left = `${cannonCenter.x}px`;
        explosion.style.top = `${cannonCenter.y}px`;
        document.body.appendChild(explosion);

        const innerRing = document.createElement('div');
        innerRing.className = 'cannon-explosion-ring';
        innerRing.style.left = `${cannonCenter.x}px`;
        innerRing.style.top = `${cannonCenter.y}px`;
        document.body.appendChild(innerRing);

        const outerRing = document.createElement('div');
        outerRing.className = 'cannon-explosion-ring outer';
        outerRing.style.left = `${cannonCenter.x}px`;
        outerRing.style.top = `${cannonCenter.y}px`;
        document.body.appendChild(outerRing);

        const sparks = [];
        const sparkCount = 16;
        for (let i = 0; i < sparkCount; i++) {
            const spark = document.createElement('div');
            spark.className = 'cannon-explosion-spark';
            const angle = (i * (360 / sparkCount) + (Math.random() - 0.5) * 14).toFixed(1) + 'deg';
            const dist = (48 + Math.random() * 44).toFixed(1) + 'px';
            const duration = (0.38 + Math.random() * 0.25).toFixed(2) + 's';
            spark.style.left = `${cannonCenter.x}px`;
            spark.style.top = `${cannonCenter.y}px`;
            spark.style.setProperty('--spark-angle', angle);
            spark.style.setProperty('--spark-dist', dist);
            spark.style.setProperty('--spark-duration', duration);
            document.body.appendChild(spark);
            sparks.push(spark);
        }

        // 播放爆炸音效
        playSound('explosion', { volume: 0.8 });

        // 创建战机残片
        createCannonDebris(cannonCenter);

        // 保留当前朝向并触发瞬间爆裂消失，避免碎片飞溅时战机仍完整停在原地
        shooter.style.setProperty('--current-angle', `${currentCannonAngle}deg`);
        shooter.classList.add('hit');
        setTimeout(() => {
            if (shooter.classList.contains('hit')) {
                shooter.style.opacity = '0';
            }
        }, 140);

        // 动画结束后清理各层爆炸元素
        setTimeout(() => {
            if (explosion.parentNode) explosion.remove();
            for (let i = 0; i < sparks.length; i++) {
                if (sparks[i].parentNode) sparks[i].remove();
            }
        }, 700);
        setTimeout(() => {
            if (innerRing.parentNode) innerRing.remove();
            if (outerRing.parentNode) outerRing.remove();
        }, 1150);
    }

    // 创建战机残片（银灰装甲 + 暗钢青残片 + 淡冰蓝能量微粒）
    function createCannonDebris(center) {
        const debrisCount = 18;

        for (let i = 0; i < debrisCount; i++) {
            const debris = document.createElement('div');
            debris.className = 'cannon-debris';

            if (i % 3 === 0) {
                debris.classList.add('ice');
            } else if (i % 3 === 1) {
                debris.classList.add('dark');
            }

            // 使用fixed定位 + GPU translate3d 位移
            debris.style.position = 'fixed';
            debris.style.left = '0px';
            debris.style.top = '0px';
            debris.style.transform = `translate3d(${center.x}px, ${center.y}px, 0)`;

            // 随机角度和距离
            const angle = Math.random() * Math.PI * 2;
            const distance = 42 + Math.random() * 110;

            document.body.appendChild(debris);

            // 碎片飞出动画（缓出减速 + 轻微重力下坠）
            const startTime = performance.now();
            const duration = 700 + Math.random() * 750;
            const spinDeg = (Math.random() - 0.5) * 540;

            function animateDebris(currentTime) {
                const elapsed = currentTime - startTime;
                const progress = Math.min(1, elapsed / duration);
                const ease = 1 - Math.pow(1 - progress, 2.2);

                const x = center.x + Math.cos(angle) * distance * ease;
                const y = center.y + Math.sin(angle) * distance * ease + (progress * progress) * 48;

                // 仅更新 GPU 合成属性（transform 与 opacity）
                debris.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${spinDeg * progress}deg) scale(${1 - progress * 0.45})`;
                debris.style.opacity = 1 - progress;

                if (progress < 1 && debris.parentNode) {
                    requestAnimationFrame(animateDebris);
                } else if (debris.parentNode) {
                    debris.remove();
                }
            }

            requestAnimationFrame(animateDebris);
        }
    }

    // 游戏结束时切换氛围遮罩，使动态星星与背景图在同一层同步变红过渡
    function transformStarsToRed() {
        const starryBackground = document.getElementById('starry-background');
        if (!starryBackground) return;

        // 动态星星位于遮罩层（::after）之下，添加此类后将与底图一起按 1.4s ease 同步变红
        starryBackground.classList.add('is-game-over');
    }

    // 通用音效播放函数 - 重写以确保音效播放
    function playSound(soundName, options = {}) {
        if (!soundEnabledCheckbox.checked) return;

        // 音效名称到元素ID的映射
        const soundMap = {
            'shoot': 'shoot-sound',
            'explosion': 'explosion-sound',
            'correct': 'correct-sound',
            'wrong': 'wrong-sound',
            'gameOver': 'game-over-sound',
            'levelUp': 'level-up-sound',
            'type': 'type-sound'
        };

        // 获取正确的音效元素ID
        const soundId = soundMap[soundName] || `${soundName}-sound`;
        const soundElement = document.getElementById(soundId);

        if (!soundElement) {
            console.warn(`未找到音效元素: ${soundId}`);
            return;
        }

        const { volume = 1.0 } = options;

        try {
            // 方法1: 尝试直接播放元素
            soundElement.volume = volume;
            soundElement.currentTime = 0;

            const promise1 = soundElement.play();
            if (promise1 !== undefined) {
                promise1.catch(err => {
                    console.log(`直接播放音效失败，尝试替代方法: ${soundName}`, err);

                    // 方法2: 如果直接播放失败，创建新的Audio实例
                    try {
                        const audio = new Audio(soundElement.src);
                        audio.volume = volume;
                        const promise2 = audio.play();

                        if (promise2 !== undefined) {
                            promise2.catch(err2 => {
                                console.log(`替代方法也失败: ${soundName}`, err2);
                            });
                        }
                    } catch (e2) {
                        console.log(`音效播放的替代方法也失败: ${soundName}`, e2);
                    }
                });
            }
        } catch (e) {
            console.log(`播放音效出错: ${soundName}`, e);

            // 备用方法
            try {
                const audio = new Audio(soundElement.src);
                audio.volume = volume;
                audio.play().catch(e => console.log(`备用方法失败: ${soundName}`, e));
            } catch (e2) {
                console.log(`所有音效播放方法均失败: ${soundName}`, e2);
            }
        }
    }

    // 播放背景音乐
    function playBackgroundMusic() {
        if (!bgmusicEnabledCheckbox.checked) return;

        const music = document.getElementById('background-music');
        if (!music) return;

        try {
            // 先初始化音频
            initAudio();

            // 设置音量并确保从头开始播放
            music.volume = 0.3;
            music.currentTime = 0;

            // 使用多种方式确保播放成功
            const playPromise = music.play();

            if (playPromise !== undefined) {
                playPromise.catch(e => {
                    console.log('背景音乐播放失败:', e);

                    // 如果播放失败，使用备用方法
                    setTimeout(() => {
                        try {
                            music.volume = 0.3;
                            music.play().catch(err => {
                                console.log('背景音乐播放第二次尝试失败:', err);
                            });
                        } catch (e2) {
                            console.log('背景音乐播放备用方法失败:', e2);
                        }
                    }, 1000);
                });
            }
        } catch (e) {
            console.log('背景音乐播放出错:', e);
        }
    }

    // 停止背景音乐
    function stopBackgroundMusic() {
        const music = document.getElementById('background-music');
        if (!music) return;

        try {
            music.pause();
            music.currentTime = 0;
        } catch (e) {
            console.log('停止背景音乐出错:', e);
        }
    }

    // 评估表达式，考虑运算符优先级
    function evaluateExpression(numbers, operators) {
        // 如果只有一个数字，直接返回
        if (numbers.length === 1) return numbers[0];

        // 复制数组避免修改原数组
        let nums = [...numbers];
        let ops = [...operators];

        // 第一步：计算所有乘法和除法
        for (let i = 0; i < ops.length; i++) {
            if (ops[i] === '*' || ops[i] === '/') {
                let result;
                if (ops[i] === '*') {
                    result = nums[i] * nums[i + 1];
                } else {
                    result = nums[i] / nums[i + 1];
                }
                // 用计算结果替换这两个数字
                nums.splice(i, 2, result);
                // 删除已处理的运算符
                ops.splice(i, 1);
                // 因为数组长度变了，所以索引也要减1
                i--;
            }
        }

        // 第二步：从左到右计算所有加法和减法
        let result = nums[0];
        for (let i = 0; i < ops.length; i++) {
            if (ops[i] === '+') {
                result += nums[i + 1];
            } else if (ops[i] === '-') {
                result -= nums[i + 1];
            }
        }

        return result;
    }

    // 设置初始事件监听器
    setupKeyboardControl();

    // 射击子弹
    function shootBullet(targetElement) {
        // 直接调用保证命中的函数
        guaranteedShootBullet(targetElement, 10, false);
    }

    // 修改开始下一关函数
    function startNextLevel() {
        gameRoundId++;
        const currentRoundId = gameRoundId;
        hidePauseOverlay();
        stopEquationGeneration();
        clearInterval(timer);

        levelTransition.classList.remove('active');
        gameContainer.classList.remove('level-complete'); // 移除关卡完成类，显示炮塔
        level++;

        // 开始下一关时按当前屏幕宽度决定是否显示虚拟键盘
        if (shouldShowVirtualKeyboard()) {
            setTimeout(() => {
                if (gameActive && currentRoundId === gameRoundId && !levelTransition.classList.contains('active') && !gameOverPanel.classList.contains('active') && shouldShowVirtualKeyboard()) {
                    showVirtualKeyboard();
                }
            }, 300);
        } else {
            hideVirtualKeyboard();
        }

        // 移除可能存在的关卡标题元素
        const existingLevelTitles = document.querySelectorAll('.level-title');
        existingLevelTitles.forEach(element => element.remove());

        // 获取新关卡配置（30 关后自动进入无尽挑战模式）
        const levelConfig = getLevelConfig(level);

        // 更新关卡与进度显示
        levelElement.textContent = levelConfig.code;

        // 重置关卡进度
        levelProgress = 0;
        levelMultiplier += 0.1;

        // 重置关卡统计数据
        scoreThisLevel = 0;
        scoreElement.textContent = scoreThisLevel;
        attemptsThisLevel = 0;
        correctAttemptsThisLevel = 0;
        totalGenerated = 0;

        levelRequirement = levelConfig.requirement;
        updateProgressDisplay();
        console.log(`进入下一关：${levelConfig.code} (${levelConfig.title}) - 需要完成 ${levelRequirement} 道题目`);

        // 重新激活游戏状态
        hidePauseOverlay();
        gameActive = true;

        // 清空当前元素并重置战斗状态
        clearAllEquations();
        effectsContainer.innerHTML = '';
        resetCombatStates();

        // 重新聚焦输入框
        answerInput.value = '';
        answerDisplay.textContent = '';
        answerInput.focus();

        // 更新必杀技显示
        updateSpecialAttackDisplay();

        // 更新冲击波必杀技显示
        updateShockwaveAttackDisplay();

        // 重启计时器
        startTimer();

        // 播放背景音乐
        playBackgroundMusic();

        // 不再显示技能提示

        // 启动新关卡
        startLevel();
    }

    // 为关卡过渡画面添加键盘事件监听
    document.addEventListener('keydown', function (event) {
        // 如果关卡过渡画面活跃且按下回车键
        if (levelTransition.classList.contains('active') && event.key === 'Enter') {
            startNextLevel();
        }
    });

    // 新增：创建必杀技按键提示
    function createSpecialAttackHint() {
        // 如果提示已经显示过，或当前处于移动端虚拟键盘模式（已有对应图标），则不再显示
        if (hintDisplayed || shouldShowVirtualKeyboard()) return;

        // 检查是否已存在提示
        let hintElement = document.querySelector('.special-attack-hint');

        if (!hintElement) {
            hintElement = document.createElement('div');
            hintElement.className = 'special-attack-hint';
            hintElement.textContent = '按回车键使用雷霆冲击，按空格键使用星空扫射。';
            gameContainer.appendChild(hintElement);
        }

        // 确保在显示前移除之前的show类和任何待执行的隐藏定时器
        hintElement.classList.remove('show');
        if (hintElement._hideTimeout) {
            clearTimeout(hintElement._hideTimeout);
            hintElement._hideTimeout = null;
        }

        // 强制浏览器重新计算样式，以确保动画正确触发
        void hintElement.offsetWidth;

        // 显示提示，使用RAF确保下一帧添加show类
        requestAnimationFrame(() => {
            hintElement.classList.add('show');

            // 4秒后淡出提示（增加显示时间，因为文字变长了）
            hintElement._hideTimeout = setTimeout(() => {
                hintElement.classList.remove('show');
                // 设置全局标志，表示提示已经显示过
                hintDisplayed = true;
            }, 4000);
        });
    }

    // 新增：更新必杀技显示（子弹槽位图标）
    function updateSpecialAttackDisplay() {
        if (specialAttackCountElement) {
            renderSkillIcons(
                specialAttackCountElement,
                specialAttackCount,
                MAX_SPECIAL_ATTACK_COUNT,
                'skill-icon-bullet',
                BULLET_ICON_SVG,
                '星空扫射'
            );

            // 如果必杀技数量为0或在冷却中，保持冷却样式
            if (specialAttackCount <= 0 || specialAttackCooldown) {
                specialAttackCountElement.classList.add('special-attack-cooldown');
            } else {
                specialAttackCountElement.classList.remove('special-attack-cooldown');
            }
        }
    }

    // 新增：触发必杀技
    function triggerSpecialAttack() {
        // 检查是否可以使用必杀技
        if (!gameActive || isPaused || isSpecialAttackActive || specialAttackCooldown || specialAttackCount <= 0) {
            return;
        }

        // 标记必杀技为活跃状态
        const currentRoundId = gameRoundId;
        isSpecialAttackActive = true;
        specialAttackCooldown = true;

        // 减少必杀技数量
        specialAttackCount--;

        // 立即添加冷却效果样式
        if (specialAttackCountElement) {
            specialAttackCountElement.classList.add('special-attack-cooldown');
        }

        updateSpecialAttackDisplay();

        // 播放必杀技音效
        playSound('explosion', { volume: 0.8 });

        // 执行从左到右的扫射
        executeSpecialAttackSweep('left-to-right', currentRoundId, () => {
            if (!gameActive || currentRoundId !== gameRoundId) return;
            // 扫射完成后，执行从右到左的扫射
            executeSpecialAttackSweep('right-to-left', currentRoundId, () => {
                if (!gameActive || currentRoundId !== gameRoundId) return;
                // 完成所有扫射后的回调
                finishSpecialAttack(currentRoundId);
            });
        });
    }

    // 新增：执行必杀技扫射（保留每轮 20 颗子弹，动态覆盖左右边缘并消除穿题）
    function executeSpecialAttackSweep(direction, currentRoundId, callback) {
        const areaEl = gameAreaElement || document.querySelector('.game-area');
        const initialAreaRect = areaEl.getBoundingClientRect();
        updateShooterPosition();

        // 根据当前游戏区宽高与炮台位置动态计算扫射半角（封顶 ±78°），覆盖宽屏/横屏左右上角与中低侧盲区
        const initialCannonX = shooterPosition.x - initialAreaRect.left;
        const initialCannonY = shooterPosition.y - initialAreaRect.top;
        const areaWidth = equationsCanvasWidth || initialAreaRect.width || window.innerWidth || 800;
        const areaHeight = equationsCanvasHeight || initialAreaRect.height || window.innerHeight || 600;
        const maxSideDx = Math.max(initialCannonX, areaWidth - initialCannonX);
        const referenceTargetY = Math.min(initialCannonY - 80, areaHeight * 0.35);
        const refDy = Math.max(120, initialCannonY - referenceTargetY);
        const maxSweepAngle = Math.min(78, Math.max(45, Math.ceil(Math.atan2(maxSideDx, refDy) * (180 / Math.PI) + 4)));

        const startAngle = direction === 'left-to-right' ? -maxSweepAngle : maxSweepAngle;
        const endAngle = direction === 'left-to-right' ? maxSweepAngle : -maxSweepAngle;

        // 先禁用旋转过渡并旋转炮塔到起始位置，确保扫射时炮口与发射角度严格同步
        shooter.classList.add('sweeping');
        shooter.style.transform = `translate(-50%, -50%) rotate(${startAngle}deg)`;
        currentCannonAngle = startAngle; // 更新当前炮塔角度

        // 等待一小段时间让炮塔完成初始旋转（暂停时等待恢复后再开火）
        function startSweepLoop() {
            if (!gameActive || currentRoundId !== gameRoundId) return;
            if (isPaused) {
                setTimeout(startSweepLoop, 50);
                return;
            }

            // 保持原每轮 20 颗子弹不变，按 (totalBullets - 1) 等分以精确覆盖首尾角度
            const totalBullets = 20;
            const angleStep = totalBullets > 1 ? (endAngle - startAngle) / (totalBullets - 1) : 0;
            let bulletCount = 0;

            function finishSweepCallback() {
                if (!gameActive || currentRoundId !== gameRoundId) return;
                if (isPaused) {
                    setTimeout(finishSweepCallback, 50);
                    return;
                }
                if (callback) {
                    callback();
                }
            }

            // 创建发射子弹的定时器
            const shootTimer = setInterval(() => {
                if (!gameActive || currentRoundId !== gameRoundId) {
                    clearInterval(shootTimer);
                    return;
                }
                if (isPaused) {
                    return;
                }
                if (bulletCount >= totalBullets) {
                    clearInterval(shootTimer);
                    setTimeout(finishSweepCallback, 100);
                    return;
                }

                // 计算当前角度
                const currentAngle = startAngle + angleStep * bulletCount;

                // 旋转炮塔
                shooter.style.transform = `translate(-50%, -50%) rotate(${currentAngle}deg)`;
                currentCannonAngle = currentAngle; // 更新当前炮塔角度

                // 添加炮塔射击效果
                shooter.classList.add('shoot');
                setTimeout(() => {
                    shooter.classList.remove('shoot');
                }, 50);

                // 同步发射子弹（移除原有 120ms 异步延迟，避免两轮切换尾弹错位）
                const updatedAreaEl = gameAreaElement || document.querySelector('.game-area');
                const updatedGameAreaRect = updatedAreaEl.getBoundingClientRect();
                const shooterRect = shooter.getBoundingClientRect();
                const cannonCenter = {
                    x: shooterRect.left + shooterRect.width / 2 - updatedGameAreaRect.left,
                    y: shooterRect.top + shooterRect.height / 2 - updatedGameAreaRect.top
                };

                const angleRad = currentAngle * (Math.PI / 180);
                const barrelLength = getCannonTipRadius(); // 按实际炮尖位置发射
                const bulletStartPos = {
                    x: cannonCenter.x + Math.sin(angleRad) * barrelLength,
                    y: cannonCenter.y - Math.cos(angleRad) * barrelLength
                };

                // 播放射击音效
                playSound('shoot', { volume: 0.2 });

                // 创建闪光效果
                const muzzleFlash = document.createElement('div');
                muzzleFlash.className = 'muzzle-flash';
                muzzleFlash.style.left = `${bulletStartPos.x}px`;
                muzzleFlash.style.top = `${bulletStartPos.y}px`;
                muzzleFlash.style.transform = `rotate(${currentAngle}deg)`;
                updatedAreaEl.appendChild(muzzleFlash);
                setTimeout(() => {
                    if (muzzleFlash.parentNode) {
                        muzzleFlash.remove();
                    }
                }, 100);

                // 创建子弹
                const bullet = document.createElement('div');
                bullet.className = 'bullet';
                bullet.style.left = '0px';
                bullet.style.top = '0px';
                bullet.style.transform = `translate3d(${bulletStartPos.x}px, ${bulletStartPos.y}px, 0) rotate(${currentAngle}deg)`;
                updatedAreaEl.appendChild(bullet);

                // 计算子弹飞行方向
                const bulletDirX = Math.sin(angleRad);
                const bulletDirY = -Math.cos(angleRad);

                // 设置子弹飞行动画
                const bulletSpeed = 25; // 子弹速度
                const bulletLifetime = 1500; // 子弹生命周期（毫秒）
                let elapsed = 0;
                let lastFrameTime = 0;
                let prevX = bulletStartPos.x;
                let prevY = bulletStartPos.y;

                function animateBullet(currentTime) {
                    if (!gameActive || currentRoundId !== gameRoundId) {
                        if (bullet.parentNode) {
                            bullet.remove();
                        }
                        return;
                    }

                    // 暂停期间冻结扫射子弹飞行计时
                    if (isPaused) {
                        lastFrameTime = currentTime;
                        requestAnimationFrame(animateBullet);
                        return;
                    }

                    const dt = lastFrameTime ? Math.max(0, currentTime - lastFrameTime) : 0;
                    lastFrameTime = currentTime;
                    elapsed += dt;

                    // 如果子弹已经存在足够长时间，移除它
                    if (elapsed > bulletLifetime) {
                        if (bullet.parentNode) {
                            bullet.remove();
                        }
                        return;
                    }

                    // 计算新位置
                    const distance = bulletSpeed * (elapsed / 1000) * 60; // 基于时间的移动距离
                    const newX = bulletStartPos.x + bulletDirX * distance;
                    const newY = bulletStartPos.y + bulletDirY * distance;

                    // 使用 GPU 加速位移，避免每帧重排
                    bullet.style.transform = `translate3d(${newX}px, ${newY}px, 0) rotate(${currentAngle}deg)`;

                    // 使用线段扫掠检测与方程的碰撞，彻底防止高速穿题漏判
                    if (checkBulletCollisions(bullet, prevX, prevY, newX, newY)) {
                        return;
                    }

                    prevX = newX;
                    prevY = newY;

                    // 检查子弹是否仍在游戏区域内
                    const curAreaWidth = equationsCanvasWidth || updatedGameAreaRect.width;
                    const curAreaHeight = equationsCanvasHeight || updatedGameAreaRect.height;
                    if (newX < -50 || newX > curAreaWidth + 50 ||
                        newY < -50 || newY > curAreaHeight + 50) {
                        if (bullet.parentNode) {
                            bullet.remove();
                        }
                        return;
                    }

                    // 继续动画
                    requestAnimationFrame(animateBullet);
                }

                requestAnimationFrame(animateBullet);
                bulletCount++;
            }, 60); // 每60毫秒发射一颗子弹
        }

        setTimeout(startSweepLoop, 200); // 给炮塔200毫秒时间旋转到起始位置
    }

    // 新增：检测扫射子弹与方程的线段扫掠碰撞（直接读取内存坐标，优先击中最近交点）
    function checkBulletCollisions(bullet, prevX, prevY, bulletX, bulletY) {
        if (!gameActive) return false;

        let bestEq = null;
        let bestHit = null;

        for (let i = fallingEquations.length - 1; i >= 0; i--) {
            const eq = fallingEquations[i];
            if (!eq || eq.destroyed) continue;

            const eqRect = getEquationRect(eq);
            const hit = segmentIntersectsRect(prevX, prevY, bulletX, bulletY, eqRect, BULLET_HIT_PADDING);
            if (hit && (!bestHit || hit.t < bestHit.t)) {
                bestEq = eq;
                bestHit = hit;
            }
        }

        if (!bestEq || !bestHit) {
            return false;
        }

        const areaEl = gameAreaElement || document.querySelector('.game-area');
        const gameAreaRect = areaEl.getBoundingClientRect();
        const shooterRect = shooter.getBoundingClientRect();
        const shooterY = shooterRect.top + shooterRect.height / 2 - gameAreaRect.top;
        const gameAreaHeight = equationsCanvasHeight || gameAreaRect.height || 1;

        if (bullet.parentNode) {
            bullet.remove();
        }

        markEquationDestroyed(bestEq);

        const eqRect = getEquationRect(bestEq);
        const explosionX = eqRect.left + eqRect.width / 2;
        const explosionY = eqRect.top + eqRect.height / 2;
        createExplosion(explosionX, explosionY);

        const verticalDistance = Math.abs(explosionY - shooterY);
        const relativeDistance = Math.min(1, verticalDistance / (gameAreaHeight * 0.7));
        const calculatedScore = Math.round(5 + relativeDistance * 5);

        showScoreAnimation(explosionX, explosionY, calculatedScore);

        score += calculatedScore;
        scoreThisLevel += calculatedScore;
        scoreElement.textContent = scoreThisLevel;

        console.log(`扫射命中得分: ${calculatedScore}分 (垂直距离: ${Math.round(verticalDistance)}px, 相对距离: ${relativeDistance.toFixed(2)})`)

        totalAttempts++;
        correctAttempts++;
        attemptsThisLevel++;
        correctAttemptsThisLevel++;
        levelProgress++;
        updateProgressDisplay();

        playSound('correct');

        if (levelProgress >= levelRequirement) {
            completeLevel();
        }

        return true;
    }

    // 新增：完成必杀技
    function finishSpecialAttack(currentRoundId) {
        if (currentRoundId !== gameRoundId) return;

        // 重置必杀技状态
        isSpecialAttackActive = false;
        if (shooter) {
            shooter.classList.remove('sweeping');
        }

        // 冷却样式已在triggerSpecialAttack中添加，这里不需要重复添加

        // 设置冷却时间
        setTimeout(() => {
            if (currentRoundId !== gameRoundId) return;
            specialAttackCooldown = false;
            // 冷却结束后移除冷却样式
            if (specialAttackCountElement) {
                specialAttackCountElement.classList.remove('special-attack-cooldown');
            }
            updateSpecialAttackDisplay();
        }, 1500); // 增加冷却时间到1.5秒
    }

    // 重玩当前关卡
    function restartCurrentLevel() {
        gameRoundId++;
        const currentRoundId = gameRoundId;
        stopEquationGeneration();
        clearInterval(timer);

        // 隐藏游戏结束面板并恢复炮塔可见性
        gameOverPanel.classList.remove('active');
        gameContainer.classList.remove('level-complete');

        // 移除可能存在的关卡标题元素
        const existingLevelTitles = document.querySelectorAll('.level-title');
        existingLevelTitles.forEach(element => element.remove());

        // 恢复正常的星星状态
        clearNumberStars();

        // 恢复初始星星数量与正常夜空氛围
        const starryBackground = document.getElementById('starry-background');
        if (starryBackground) {
            starryBackground.classList.remove('is-game-over');
            createStars(starryBackground, DEFAULT_STAR_COUNT); // 恢复为默认数量
        }

        // 重置炮塔状态
        resetCannon();

        // 重置总分和当前关卡数据
        score = 0;
        scoreElement.textContent = '0';
        scoreThisLevel = 0;
        levelProgress = 0;
        attemptsThisLevel = 0;
        correctAttemptsThisLevel = 0;
        totalGenerated = 0; // 重置已生成方程计数

        // 同时重置总尝试次数和正确次数
        totalAttempts = 0;
        correctAttempts = 0;

        // 重置必杀技数量与射击/冷却状态，与开始新游戏时保持一致
        specialAttackCount = 1;
        shockwaveAttackCount = 1;
        resetCombatStates();

        // 清空当前元素并重置输入
        clearAllEquations();
        effectsContainer.innerHTML = '';
        answerInput.value = '';
        answerDisplay.textContent = '';

        // 重新激活游戏状态
        hidePauseOverlay();
        gameActive = true;

        // 更新关卡与进度显示
        const currentConfig = getLevelConfig(level);
        levelElement.textContent = currentConfig.code;
        levelRequirement = currentConfig.requirement;
        updateProgressDisplay();

        // 重新聚焦输入框
        answerInput.focus();

        // 重启计时器
        startTimer();

        // 播放背景音乐
        playBackgroundMusic();

        // 按当前屏幕宽度同步虚拟键盘
        if (shouldShowVirtualKeyboard()) {
            setTimeout(() => {
                if (gameActive && currentRoundId === gameRoundId && !levelTransition.classList.contains('active') && !gameOverPanel.classList.contains('active') && shouldShowVirtualKeyboard()) {
                    showVirtualKeyboard();
                }
            }, 300);
        } else {
            hideVirtualKeyboard();
        }

        // 启动关卡
        startLevel();
    }

    // 清理数字星星函数
    function clearNumberStars() {
        // 恢复原始星星颜色和样式
        const stars = document.querySelectorAll('.star');
        console.log(`恢复${stars.length}颗星星的原始样式`);

        stars.forEach(star => {
            // 保留过渡效果，使颜色恢复更平滑
            star.style.transition = 'background-color 1s ease, box-shadow 1s ease';

            // 移除颜色和滤镜相关的行内样式，恢复各自原始星色与光晕
            star.style.backgroundColor = '';
            star.style.boxShadow = '';
            star.style.filter = '';

            // 一段时间后移除过渡效果，避免影响正常的星星闪烁
            setTimeout(() => {
                star.style.transition = '';
            }, 1000); // 调整为1000毫秒以匹配1秒过渡时间
        });
    }

    // 星空背景相关函数
    function initStarryBackground() {
        const starryBackground = document.getElementById('starry-background');
        if (!starryBackground) return;

        // 创建低对比星空底图上的极少量动态亮星（页面打开即呈现，长间隔柔和闪烁）
        createStars(starryBackground, DEFAULT_STAR_COUNT);

        // 首页加载数秒后先划过一颗流星，后续定期低频出现
        setTimeout(() => {
            createShootingStar(starryBackground);
        }, 3500);
        setInterval(() => {
            createShootingStar(starryBackground);
        }, 22000);
    }

    function createStars(container, count) {
        // 使用 DocumentFragment 一次性插入，减少重排
        container.innerHTML = '';
        const fragment = document.createDocumentFragment();

        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        for (let i = 0; i < count; i++) {
            const star = document.createElement('div');
            const x = Math.round(Math.random() * viewportWidth);
            const y = Math.round(Math.random() * viewportHeight);

            // 底图已包含细腻远星，上层仅保留极少量长间隔呼吸闪烁亮星（支持 Game Over 变红）
            star.className = 'star star-bright-pulse';

            const size = 3.6 + Math.random() * 2.4;
            const opacity = 0.55 + Math.random() * 0.3;

            // 分配低饱和星色（冷蓝白 / 淡暖黄 / 极淡翡翠青 / 奶白）
            const colorRoll = Math.random();
            let color = '#ffffff';
            if (colorRoll < 0.28) {
                color = '#cce4ff';
            } else if (colorRoll < 0.48) {
                color = '#ffe7be';
            } else if (colorRoll < 0.58) {
                color = '#bcf4db';
            }

            // 长间隔呼吸闪烁（10s ~ 18s），柔和灵动不抢口算题
            const pulseDuration = (10 + Math.random() * 8).toFixed(2) + 's';
            const delay = -(Math.random() * 18).toFixed(2) + 's';
            star.style.cssText = `left:${x}px;top:${y}px;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;--star-opacity:${opacity.toFixed(2)};--star-color:${color};--pulse-duration:${pulseDuration};animation-delay:${delay};`;

            fragment.appendChild(star);
        }

        container.appendChild(fragment);
    }

    function createShootingStar(container) {
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        // 创建流星元素
        const shootingStar = document.createElement('div');
        shootingStar.className = 'shooting-star';

        // 随机起始位置 (在屏幕左上角区域)
        const startX = Math.random() * (viewportWidth * 0.7);
        const startY = Math.random() * (viewportHeight * 0.3);

        // 随机角度 (30-60度) - 对角线向下
        const angle = 30 + Math.random() * 30;

        // 随机长度 (100-300px)
        const length = 100 + Math.random() * 200;

        // 随机持续时间 (0.8-1.5秒)
        const duration = 0.8 + Math.random() * 0.7;

        // 计算移动距离 (对角线移动)
        const moveX = length * Math.cos(angle * Math.PI / 180);
        const moveY = length * Math.sin(angle * Math.PI / 180);

        // 设置样式
        shootingStar.style.cssText = `
            left: ${startX}px;
            top: ${startY}px;
            width: ${length}px;
            --rotation: ${angle}deg;
            --move-x: ${moveX}px;
            --move-y: ${moveY}px;
            --shooting-duration: ${duration}s;
        `;

        // 添加到容器
        container.appendChild(shootingStar);

        // 动画结束后移除
        setTimeout(() => {
            shootingStar.remove();
        }, duration * 1000 + 100); // 额外添加100ms确保动画完成
    }

    // 窗口大小改变时防抖重建星星、同步 Canvas 尺寸与虚拟键盘模式
    window.addEventListener('resize', () => {
        syncVirtualKeyboardMode();
        if (starResizeTimer) {
            clearTimeout(starResizeTimer);
        }
        starResizeTimer = setTimeout(() => {
            starResizeTimer = null;
            const starryBackground = document.getElementById('starry-background');
            if (starryBackground) {
                createStars(starryBackground, DEFAULT_STAR_COUNT);
            }
            resizeEquationsCanvas();
            if (fallingEquations.length > 0 || destroyedEquations.length > 0) {
                startEquationsRenderLoop();
            }
        }, 200);
    });



    // 更新冲击波必杀技显示（多层圆形波纹槽位图标）
    function updateShockwaveAttackDisplay() {
        if (shockwaveAttackCountElement) {
            renderSkillIcons(
                shockwaveAttackCountElement,
                shockwaveAttackCount,
                MAX_SHOCKWAVE_ATTACK_COUNT,
                'skill-icon-wave',
                WAVE_ICON_SVG,
                '雷霆冲击'
            );

            // 如果冲击波数量为0或在冷却中，保持冷却样式
            if (shockwaveAttackCount <= 0 || shockwaveAttackCooldown) {
                shockwaveAttackCountElement.classList.add('special-attack-cooldown');
            } else {
                shockwaveAttackCountElement.classList.remove('special-attack-cooldown');
            }
        }
    }

    // 新增：触发冲击波必杀技 (完全重写高效版)
    function triggerShockwaveAttack() {
        // 检查是否可以使用冲击波
        if (!gameActive || isShockwaveAttackActive || shockwaveAttackCooldown || shockwaveAttackCount <= 0) {
            return;
        }

        // 标记冲击波为活跃状态
        const currentRoundId = gameRoundId;
        isShockwaveAttackActive = true;
        shockwaveAttackCooldown = true;

        // 减少冲击波数量
        shockwaveAttackCount--;
        updateShockwaveAttackDisplay();

        // 获取炮塔位置
        updateShooterPosition();

        // 播放声音效果
        playSound('explosion', { volume: 0.8 });

        // 获取游戏区域和炮塔视觉中心位置
        const gameArea = document.querySelector('.game-area');
        const gameAreaRect = gameArea.getBoundingClientRect();
        const cannonElement = document.querySelector('.cannon');
        const cannonRect = cannonElement.getBoundingClientRect();

        // 使用炮塔视觉中心作为冲击波中心
        const centerX = cannonRect.left + cannonRect.width / 2 - gameAreaRect.left;
        const centerY = cannonRect.top + cannonRect.height / 2 - gameAreaRect.top;

        // 设置冲击波半径为游戏区域高度的70%
        const gameAreaHeight = gameArea.clientHeight;
        shockwaveAttackRadius = gameAreaHeight * 0.7;

        // 创建冲击波视觉效果
        createShockwave(centerX, centerY);

        // 获取所有方程元素及其位置信息
        const equationsInfo = getEquationsPositions(centerX, centerY);

        // 计算并设置碰撞检测时间线
        setupCollisionTimeline(centerX, centerY, equationsInfo, currentRoundId);

        // 添加冷却样式
        if (shockwaveAttackCountElement) {
            shockwaveAttackCountElement.classList.add('special-attack-cooldown');
        }

        // 冲击波动画结束后重置状态
        setTimeout(() => {
            if (currentRoundId !== gameRoundId) return;
            isShockwaveAttackActive = false;

            // 冷却时间结束后重置冷却状态
            setTimeout(() => {
                if (currentRoundId !== gameRoundId) return;
                shockwaveAttackCooldown = false;
                if (shockwaveAttackCountElement) {
                    shockwaveAttackCountElement.classList.remove('special-attack-cooldown');
                }
                updateShockwaveAttackDisplay();
            }, 1000); // 冷却时间
        }, 2600); // 略大于CSS中定义的2.4秒动画时间
    }

    // 获取所有方程的位置信息（直接读取内存坐标）
    function getEquationsPositions(centerX, centerY) {
        const equationsInfo = [];

        for (let i = 0; i < fallingEquations.length; i++) {
            const eq = fallingEquations[i];
            if (!eq || eq.destroyed || eq.isBeingProcessed) continue;

            const eqRect = getEquationRect(eq);
            const eqCenterX = eqRect.left + eqRect.width / 2;
            const eqCenterY = eqRect.top + eqRect.height / 2;

            const centerDistance = Math.sqrt(
                Math.pow(eqCenterX - centerX, 2) +
                Math.pow(eqCenterY - centerY, 2)
            );
            const eqRadius = Math.max(eqRect.width, eqRect.height) / 2;

            equationsInfo.push({
                eq: eq,
                centerX: eqCenterX,
                centerY: eqCenterY,
                distance: centerDistance,
                radius: eqRadius,
                hitTime: calculateHitTime(centerDistance, eqRadius)
            });
        }

        return equationsInfo.sort((a, b) => a.hitTime - b.hitTime);
    }

    // 计算冲击波击中方程的时间
    function calculateHitTime(distance, eqRadius) {
        const hitDistance = Math.max(0, distance - eqRadius);
        const hitTime = (hitDistance / shockwaveAttackRadius) * 1920;
        return Math.max(0, Math.min(hitTime, 2400));
    }

    // 设置碰撞检测时间线
    function setupCollisionTimeline(centerX, centerY, equationsInfo, currentRoundId) {
        const processedIds = new Set();

        equationsInfo.forEach(item => {
            const { eq, centerX: eqCenterX, centerY: eqCenterY, distance, radius: eqRadius, hitTime } = item;
            if (!eq || !eq.id) return;
            if (processedIds.has(eq.id)) return;
            processedIds.add(eq.id);

            eq.isBeingProcessed = true;

            setTimeout(() => {
                if (!gameActive || currentRoundId !== gameRoundId) return;
                handleEquationCollision(eq, centerX, centerY, eqCenterX, eqCenterY, distance, eqRadius);
            }, Math.max(16, hitTime));
        });
    }

    // 处理冲击波与方程碰撞（直接读取内存坐标）
    function handleEquationCollision(eq, centerX, centerY, eqCenterX, eqCenterY, distance, eqRadius) {
        if (!gameActive || !eq || eq.destroyed) return;

        const areaEl = gameAreaElement || document.querySelector('.game-area');
        const gameAreaRect = areaEl.getBoundingClientRect();
        const currentRect = getEquationRect(eq);
        const currentCenterX = currentRect.left + currentRect.width / 2;
        const currentCenterY = currentRect.top + currentRect.height / 2;

        markEquationDestroyed(eq);
        createExplosion(currentCenterX, currentCenterY);

        const shooterY = shooter.getBoundingClientRect().top + shooter.getBoundingClientRect().height / 2 - gameAreaRect.top;
        const verticalDistance = Math.abs(currentCenterY - shooterY);
        const gameAreaHeight = equationsCanvasHeight || gameAreaRect.height || 1;
        const relativeDistance = Math.min(1, verticalDistance / (gameAreaHeight * 0.7));
        const calculatedScore = Math.round(5 + relativeDistance * 5);

        showScoreAnimation(currentCenterX, currentCenterY, calculatedScore);

        score += calculatedScore;
        scoreThisLevel += calculatedScore;

        console.log(`冲击波命中得分: ${calculatedScore}分 (垂直距离: ${Math.round(verticalDistance)}px, 相对距离: ${relativeDistance.toFixed(2)})`)
        scoreElement.textContent = scoreThisLevel;
        totalAttempts++;
        correctAttempts++;
        attemptsThisLevel++;
        correctAttemptsThisLevel++;
        levelProgress++;
        updateProgressDisplay();

        playSound('correct', { volume: 1.0 });

        if (levelProgress >= levelRequirement) {
            completeLevel();
        }
    }

    // 创建冲击波视觉效果
    function createShockwave(x, y) {
        // 创建冲击波元素
        const shockwave = document.createElement('div');
        shockwave.className = 'shockwave';

        // 设置冲击波位置和大小
        shockwave.style.left = `${x}px`;
        shockwave.style.top = `${y}px`;
        shockwave.style.width = `${shockwaveAttackRadius * 2}px`;
        shockwave.style.height = `${shockwaveAttackRadius * 2}px`;

        // 添加到游戏区域
        const gameArea = document.querySelector('.game-area');
        gameArea.appendChild(shockwave);

        // 动画结束后移除元素
        setTimeout(() => {
            if (shockwave.parentNode) {
                shockwave.remove();
            }
        }, 2500); // 略大于CSS中定义的2.4秒动画时间
    }

    // 重置炮塔状态
    function resetCannon() {
        if (!shooter) return;

        // 移除被击中与扫射状态类
        shooter.classList.remove('hit', 'sweeping');

        // 重置炮塔透明度和变换
        shooter.style.opacity = '';
        shooter.style.transform = 'translate(-50%, -50%) rotate(0deg)';
        currentCannonAngle = 0;

        // 移除所有炮塔爆炸效果元素（闪核、双层冲击环、火花）
        const explosions = document.querySelectorAll('.cannon-explosion, .cannon-explosion-ring, .cannon-explosion-spark');
        explosions.forEach(element => element.remove());

        // 移除所有战机碎片
        const debris = document.querySelectorAll('.cannon-debris');
        debris.forEach(element => element.remove());
    }

    // ========================================
    // 移动端虚拟键盘功能
    // ========================================

    // 初始化虚拟键盘（幂等，只绑定一次事件）
    function initVirtualKeyboard() {
        if (virtualKeyboardInitialized || !virtualKeyboard) return;
        virtualKeyboardInitialized = true;

        console.log('初始化移动端虚拟键盘');

        // 移动端输入框获得焦点时显示键盘
        answerInput.addEventListener('focus', function () {
            if (gameActive && !levelTransition.classList.contains('active') && !gameOverPanel.classList.contains('active') && shouldShowVirtualKeyboard()) {
                showVirtualKeyboard();
            }
        });

        // 阻止虚拟键盘容器的滚动和触摸移动
        virtualKeyboard.addEventListener('touchmove', function (e) {
            e.preventDefault();
            e.stopPropagation();
        }, { passive: false });

        virtualKeyboard.addEventListener('touchstart', function (e) {
            e.stopPropagation();
        }, { passive: true });

        // 为所有虚拟键盘按钮添加事件监听
        const keyButtons = virtualKeyboard.querySelectorAll('.key-btn');
        keyButtons.forEach(button => {
            button.addEventListener('click', function (e) {
                e.preventDefault();
                handleVirtualKey(this.dataset.key);
            });

            // 添加触摸反馈
            button.addEventListener('touchstart', function (e) {
                e.preventDefault();
                this.style.transform = 'scale(0.95)';
            }, { passive: false });

            button.addEventListener('touchend', function (e) {
                e.preventDefault();
                this.style.transform = '';
                handleVirtualKey(this.dataset.key);
            }, { passive: false });

            button.addEventListener('touchcancel', function (e) {
                e.preventDefault();
                this.style.transform = '';
            }, { passive: false });
        });
    }

    // 动态测量虚拟键盘真实高度写入 CSS 变量，避免不同手机/浏览器下战机被遮挡
    function updateVirtualKeyboardHeight() {
        if (!virtualKeyboard || !gameContainer || !virtualKeyboard.classList.contains('show')) return;
        const rect = virtualKeyboard.getBoundingClientRect();
        if (rect.height > 0) {
            gameContainer.style.setProperty('--kb-height', `${Math.ceil(rect.height)}px`);
            resizeEquationsCanvas();
        }
    }

    window.addEventListener('orientationchange', () => {
        setTimeout(() => {
            syncVirtualKeyboardMode();
            updateVirtualKeyboardHeight();
        }, 120);
    });

    // 根据当前窗口与设备状态同步虚拟键盘和输入框模式
    function syncVirtualKeyboardMode() {
        const useVirtualKb = shouldShowVirtualKeyboard();
        if (document.body) {
            document.body.classList.toggle('is-mobile-os', useVirtualKb);
        }
        if (!virtualKeyboard || !answerInput) return;

        if (useVirtualKb) {
            initVirtualKeyboard();
            // 阻止移动设备上的原生键盘弹出
            answerInput.setAttribute('readonly', 'readonly');
            answerInput.setAttribute('inputmode', 'none');
            if (gameActive && !levelTransition.classList.contains('active') && !gameOverPanel.classList.contains('active')) {
                showVirtualKeyboard();
            } else {
                updateVirtualKeyboardHeight();
            }
        } else {
            // 宽屏下恢复原生物理键盘输入并隐藏虚拟键盘
            answerInput.removeAttribute('readonly');
            answerInput.setAttribute('inputmode', 'numeric');
            hideVirtualKeyboard();
        }
    }

    // 显示虚拟键盘
    function showVirtualKeyboard() {
        if (!virtualKeyboard || !shouldShowVirtualKeyboard()) return;

        virtualKeyboard.classList.add('show');
        gameContainer.classList.add('with-keyboard');

        // 强制固定键盘位置，防止飘移
        virtualKeyboard.style.position = 'fixed';
        virtualKeyboard.style.bottom = '0';
        virtualKeyboard.style.left = '0';
        virtualKeyboard.style.right = '0';

        // 防止页面滚动
        document.body.style.overflow = 'hidden';
        document.documentElement.style.overflow = 'hidden';

        // 立即及下一帧动态同步真实键盘高度，确保战机始终停在键盘上方且轨迹重瞄准确
        updateVirtualKeyboardHeight();
        requestAnimationFrame(updateVirtualKeyboardHeight);

        // 确保输入框获得焦点但不弹出原生键盘
        answerInput.focus();

        // 防止视口缩放和滚动
        window.scrollTo(0, 0);
    }

    // 隐藏虚拟键盘
    function hideVirtualKeyboard() {
        if (!virtualKeyboard) return;

        virtualKeyboard.classList.remove('show');
        gameContainer.classList.remove('with-keyboard');

        // 恢复页面滚动
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
    }

    // 处理虚拟键盘按键
    function handleVirtualKey(key) {
        if (!gameActive || isPaused || !shouldShowVirtualKeyboard()) return;

        const currentValue = answerInput.value;

        switch (key) {
            case 'settings':
                openInGameSettings();
                break;

            case 'backspace':
                // 删除最后一个字符
                if (currentValue.length > 0) {
                    answerInput.value = currentValue.slice(0, -1);
                    setAnswerDisplayText(answerInput.value);

                    // 播放按键音效
                    playSound('type', { volume: 0.3 });
                }
                break;

            case 'enter':
                // 提交答案或触发冲击波
                const answer = answerInput.value.trim();

                if (answer === '') {
                    // 空值时触发冲击波必杀技
                    triggerShockwaveAttack();
                } else if (!tryMatchAndShoot(answer)) {
                    handleWrongAnswer(answer);
                }
                break;

            case '.':
                // 小数点按键
                // 只允许输入一个小数点
                if (!currentValue.includes('.') && currentValue.length < 4) {
                    answerInput.value = currentValue + '.';
                    setAnswerDisplayText(answerInput.value);

                    // 播放按键音效
                    playSound('type', { volume: 0.3 });
                }
                break;

            case 'space':
                // 空格键 - 触发扫射必杀技（与键盘事件保持一致）
                triggerSpecialAttack();
                break;

            default:
                // 数字按键 (0-9)
                if (key >= '0' && key <= '9') {
                    // 限制最多4位数字
                    if (currentValue.length < 4) {
                        answerInput.value = currentValue + key;
                        setAnswerDisplayText(answerInput.value);

                        // 播放按键音效
                        playSound('type', { volume: 0.3 });

                        // 统一匹配并发射
                        tryMatchAndShoot(answerInput.value.trim());
                    }
                }
                break;
        }

        // 添加炮台视觉反馈
        pulseCannonActive();
    }

    // 初始化并同步虚拟键盘状态（在页面加载完成后）
    syncVirtualKeyboardMode();
});