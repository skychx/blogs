import React, { useEffect, useRef, useState } from 'react';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import styles from './codexBrowserUxDemo.module.css';

// 1:1 复刻 Codex 扩展 content-scripts/codex.js 中的指针路径与状态配色
const POINTER_PATH =
  'M3.04536 4.45259C2.7582 3.60299 3.60299 2.7582 4.45259 3.04536L14.1828 6.33403C15.1637 6.66558 15.0872 8.08006 14.0715 8.39045L10.2994 9.54319C9.93919 9.65327 9.65327 9.93919 9.54319 10.2994L8.39046 14.0715C8.08007 15.1637 6.66558 15.1637 6.33404 14.1828L3.04536 4.45259Z';

const COPY = {
  zh: {
    stateOptions: [
      { id: 'normal', label: '原始' },
      { id: 'active', label: '控制中' },
      { id: 'deliverable', label: '交付页' },
      { id: 'handoff', label: '需接管' },
    ],
    stateMeta: {
      normal: {
        title: '原始状态',
        desc: '网页原本的图标，任务结束或释放控制后自动还原',
      },
      active: {
        title: '控制中（active）',
        desc: '原图标变暗并叠加黑色指针，切到其他标签页也能看出被 Codex 控制',
      },
      deliverable: {
        title: '交付页（deliverable）',
        desc: '任务结束后保留给用户的成果页，右下角显示小绿点',
      },
      handoff: {
        title: '需接管（handoff）',
        desc: '遇到登录、验证码或支付等需人工介入的场景，右下角显示小黄点',
      },
    },
    infobarTitle: 'Chrome 原生调试提示横幅',
    tabTitle: '今日上海天气 - Google 搜索',
    addressUrl: 'https://www.google.com/search?q=今日上海天气',
    infobarText: '“ChatGPT”已开始调试此浏览器',
    infobarCancel: '取消',
    infobarDismissTitle: '隐藏横幅（不中断控制）',
    infobarDismissAria: '隐藏横幅',
    infobarHiddenMsg: '已隐藏横幅（Codex 仍在控制当前页面，顶部标签指针角标保持亮起）。',
    infobarShowAgain: '重新显示',
    infobarDetachedMsg: '已取消控制，调试器已断开，标签图标恢复原状。',
    infobarReattach: '重新挂载',
    viewportHint: '网页内容区域',
    infobarNotePrefix: '扩展通过 ',
    infobarNoteSuffix: ' 接管页面时由浏览器强制弹出；点击蓝色「取消」会直接断开控制，点击右侧「×」仅隐藏横幅',
    tabGroupDemoTitle: 'Tab 群组语义命名 + 动态 Favicon 角标',
    tabGroupToggleTitle: '点击折叠/展开标签组',
    tabGroupName: '上海天气截图',
    cursorDemoTitle: '页面内虚拟小鼠标（弹簧轨迹 + 透明覆盖层）',
    showWireframe: '显示覆盖层边界',
    autoPilot: '自动演示',
    cursorTopBarHint: '点击下方卡片或画布任意位置，体验带蓝光的弹簧移动轨迹与点击反馈',
    card1: '今日上海天气',
    card2: '未来 7 天预报',
    card3: '截取天气卡片',
  },
  en: {
    stateOptions: [
      { id: 'normal', label: 'Normal' },
      { id: 'active', label: 'Active' },
      { id: 'deliverable', label: 'Deliverable' },
      { id: 'handoff', label: 'Handoff' },
    ],
    stateMeta: {
      normal: {
        title: 'Normal',
        desc: "The page's original favicon, automatically restored once the task ends or control is released",
      },
      active: {
        title: 'Active',
        desc: 'Original favicon dims with a black pointer overlay, so you can tell Codex is controlling it even from another tab',
      },
      deliverable: {
        title: 'Deliverable',
        desc: 'Result page kept open for the user after the task finishes, marked with a green dot at the bottom-right',
      },
      handoff: {
        title: 'Handoff',
        desc: 'Waiting for human intervention (login, CAPTCHA, payment, etc.), marked with a yellow dot at the bottom-right',
      },
    },
    infobarTitle: 'Native Chrome Debugger Infobar',
    tabTitle: 'Shanghai Weather Today - Google Search',
    addressUrl: 'https://www.google.com/search?q=Shanghai+weather+today',
    infobarText: '"ChatGPT" started debugging this browser',
    infobarCancel: 'Cancel',
    infobarDismissTitle: 'Hide banner (keeps control active)',
    infobarDismissAria: 'Hide banner',
    infobarHiddenMsg: 'Banner hidden (Codex is still controlling this page; the pointer badge on the tab stays active).',
    infobarShowAgain: 'Show again',
    infobarDetachedMsg: 'Control cancelled — debugger detached and the tab favicon is back to normal.',
    infobarReattach: 'Reattach',
    viewportHint: 'Webpage content area',
    infobarNotePrefix: 'Shown automatically by Chrome whenever an extension attaches via ',
    infobarNoteSuffix: '; clicking the blue "Cancel" detaches control immediately, while "×" only hides the banner',
    tabGroupDemoTitle: 'Semantic Tab Groups + Dynamic Favicon Badges',
    tabGroupToggleTitle: 'Click to collapse/expand tab group',
    tabGroupName: 'Shanghai weather screenshot',
    cursorDemoTitle: 'In-Page Virtual Cursor (Spring Trajectory + Transparent Overlay)',
    showWireframe: 'Show overlay bounds',
    autoPilot: 'Auto demo',
    cursorTopBarHint: 'Click any card or anywhere on the canvas to see the spring cursor trail and click ripple',
    card1: 'Shanghai Weather Today',
    card2: '7-Day Forecast',
    card3: 'Capture Weather Card',
  },
};

function useDemoCopy() {
  const { i18n } = useDocusaurusContext();
  return i18n.currentLocale === 'en' ? COPY.en : COPY.zh;
}

function BadgedGoogleFavicon({ state, size = 18 }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <g opacity={state === 'active' ? 0.3 : 1}>
        <circle cx="16" cy="16" r="14" fill="#ffffff" />
        <path
          d="M27.5 16.3c0-.9-.1-1.7-.2-2.5H16v4.8h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9z"
          fill="#4285F4"
        />
        <path
          d="M16 28c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H5.2v3.1C7.2 25.3 11.3 28 16 28z"
          fill="#34A853"
        />
        <path
          d="M9.2 18.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3v-3.1H5.2C4.4 12.2 4 14 4 16s.4 3.8 1.2 5.4l4-3.1z"
          fill="#FBBC05"
        />
        <path
          d="M16 8.7c1.8 0 3.3.6 4.6 1.8l3.4-3.4C22 5.2 19.2 4 16 4 11.3 4 7.2 6.7 5.2 10.6l4 3.1c1-2.9 3.6-5 6.8-5z"
          fill="#EA4335"
        />
      </g>
      {state === 'active' && (
        <path
          d={POINTER_PATH}
          fill="#000000"
          stroke="#ffffff"
          strokeWidth="1.5"
          strokeLinejoin="round"
          paintOrder="stroke fill"
          transform="translate(-2 -2) scale(2.1)"
        />
      )}
      {state === 'deliverable' && (
        <circle cx="24" cy="24" r="7" fill="#22c55e" stroke="#ffffff" strokeWidth="1.5" />
      )}
      {state === 'handoff' && (
        <circle cx="24" cy="24" r="7" fill="#facc15" stroke="#ffffff" strokeWidth="1.5" />
      )}
    </svg>
  );
}

function createSpring(val, response = 0.24, dampingFraction = 0.88) {
  return { value: val, target: val, velocity: 0, response, dampingFraction };
}

function stepSpring(spring, dt) {
  const k = Math.pow((2 * Math.PI) / spring.response, 2);
  const c = 2 * spring.dampingFraction * Math.sqrt(k);
  const force = (spring.target - spring.value) * k - spring.velocity * c;
  spring.velocity += force * dt;
  spring.value += spring.velocity * dt;
}

/** 组件 1：Chrome 原生调试提示横幅 */
export const CodexChromeInfobarDemo = () => {
  const t = useDemoCopy();
  // 'attached' | 'hidden' | 'detached'
  const [infobarMode, setInfobarMode] = useState('attached');

  return (
    <div className={styles.wrapper}>
      <div className={styles.section}>
        <div className={styles.header}>
          <div className={styles.title}>{t.infobarTitle}</div>
        </div>

        <div className={styles.chromeInfobarBox}>
          <div className={styles.browserFrame}>
            <div className={styles.browserTopBar}>
              <div className={styles.trafficLights} aria-hidden="true">
                <span className={`${styles.dot} ${styles.dotRed}`} />
                <span className={`${styles.dot} ${styles.dotYellow}`} />
                <span className={`${styles.dot} ${styles.dotGreen}`} />
              </div>
              <div className={styles.browserTab}>
                <BadgedGoogleFavicon
                  state={infobarMode === 'detached' ? 'normal' : 'active'}
                  size={14}
                />
                <span className={styles.browserTabTitle}>{t.tabTitle}</span>
              </div>
            </div>

            <div className={styles.browserToolbar}>
              <div className={styles.navIcons} aria-hidden="true">
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M10 3.5L5.5 8L10 12.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" opacity="0.45">
                  <path
                    d="M6 3.5L10.5 8L6 12.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M12.5 8A4.5 4.5 0 1 1 11.2 4.8M12.5 3.5V5.5H10.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <div className={styles.addressBar}>
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect
                    x="3.5"
                    y="7"
                    width="9"
                    height="6.5"
                    rx="1.5"
                    stroke="currentColor"
                    strokeWidth="1.3"
                  />
                  <path
                    d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"
                    stroke="currentColor"
                    strokeWidth="1.3"
                  />
                </svg>
                <span className={styles.addressUrl}>
                  {t.addressUrl}
                </span>
              </div>
            </div>

            {infobarMode === 'attached' && (
              <div className={styles.infobarBanner}>
                <div className={styles.infobarCenter}>
                  <span className={styles.infobarText}>{t.infobarText}</span>
                  <button
                    type="button"
                    className={styles.infobarCancel}
                    onClick={() => setInfobarMode('detached')}
                  >
                    {t.infobarCancel}
                  </button>
                </div>
                <button
                  type="button"
                  className={styles.infobarDismiss}
                  onClick={() => setInfobarMode('hidden')}
                  title={t.infobarDismissTitle}
                  aria-label={t.infobarDismissAria}
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path
                      d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
            )}

            {infobarMode === 'hidden' && (
              <div className={styles.infobarDetached}>
                <span>{t.infobarHiddenMsg}</span>
                <button
                  type="button"
                  className={styles.btn}
                  onClick={() => setInfobarMode('attached')}
                >
                  {t.infobarShowAgain}
                </button>
              </div>
            )}

            {infobarMode === 'detached' && (
              <div className={styles.infobarDetached}>
                <span>{t.infobarDetachedMsg}</span>
                <button
                  type="button"
                  className={styles.btn}
                  onClick={() => setInfobarMode('attached')}
                >
                  {t.infobarReattach}
                </button>
              </div>
            )}

            <div className={styles.browserViewportHint}>{t.viewportHint}</div>
          </div>

          <div className={styles.infobarNote}>
            {t.infobarNotePrefix}<code>chrome.debugger</code>{t.infobarNoteSuffix}
          </div>
        </div>
      </div>
    </div>
  );
};

/** 组件 2：Tab 群组语义命名 + 动态 Favicon 状态角标 */
export const CodexTabGroupFaviconDemo = () => {
  const t = useDemoCopy();
  const [badgeState, setBadgeState] = useState('active');
  const [groupCollapsed, setGroupCollapsed] = useState(false);
  const meta = t.stateMeta[badgeState];

  return (
    <div className={styles.wrapper}>
      <div className={styles.section}>
        <div className={styles.header}>
          <div className={styles.title}>{t.tabGroupDemoTitle}</div>
          <div className={styles.controls}>
            {t.stateOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`${styles.btn} ${badgeState === opt.id ? styles.btnActive : ''}`}
                onClick={() => setBadgeState(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.topGrid}>
          <div className={styles.chromeSidebar}>
            <button
              type="button"
              className={styles.tabGroupHeader}
              onClick={() => setGroupCollapsed((v) => !v)}
              title={t.tabGroupToggleTitle}
            >
              <span className={styles.tabGroupTitle}>
                <span aria-hidden="true">🌤️</span>
                <span>{t.tabGroupName}</span>
              </span>
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                className={`${styles.chevron} ${groupCollapsed ? styles.chevronCollapsed : ''}`}
                aria-hidden="true"
              >
                <path
                  d="M4 10L8 6L12 10"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            {!groupCollapsed && (
              <div className={styles.groupTabs}>
                <div className={styles.groupRail} />
                <div className={styles.tabList}>
                  <div className={styles.tabPill}>
                    <div className={styles.tabPillLeft}>
                      <BadgedGoogleFavicon state={badgeState} size={18} />
                      <span className={styles.tabTitle}>{t.tabTitle}</span>
                    </div>
                    <span className={styles.tabClose} aria-hidden="true">
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                        <path
                          d="M3 3L9 9M9 3L3 9"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className={styles.inspector}>
            <div className={styles.zoomBox}>
              <BadgedGoogleFavicon state={badgeState} size={40} />
            </div>
            <div className={styles.inspectorMeta}>
              <div className={styles.inspectorTitle}>{meta.title}</div>
              <div className={styles.inspectorDesc}>{meta.desc}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** 组件 3：页面内虚拟小鼠标（弹簧轨迹 + 透明覆盖层） */
export const CodexVirtualCursorDemo = () => {
  const t = useDemoCopy();
  const [showWireframe, setShowWireframe] = useState(false);
  const [ripples, setRipples] = useState([]);

  const stageRef = useRef(null);
  const cursorRef = useRef(null);
  const cursorSvgRef = useRef(null);
  const trailPathRef = useRef(null);
  const autoTimerRef = useRef(null);

  const springRef = useRef({
    x: createSpring(148, 0.24, 0.88),
    y: createSpring(64, 0.24, 0.88),
    rot: createSpring(0, 0.16, 0.85),
    scale: createSpring(1, 0.12, 0.82),
    arrived: true,
  });

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 1 / 30);
      lastTime = now;

      const s = springRef.current;
      const prevX = s.x.value;
      stepSpring(s.x, dt);
      stepSpring(s.y, dt);

      const vx = (s.x.value - prevX) / Math.max(dt, 0.001);
      s.rot.target = Math.max(-18, Math.min(18, vx * 0.025));
      stepSpring(s.rot, dt);
      stepSpring(s.scale, dt);

      if (cursorRef.current) {
        cursorRef.current.style.transform = `translate3d(${s.x.value.toFixed(2)}px, ${s.y.value.toFixed(2)}px, 0)`;
      }
      if (cursorSvgRef.current) {
        cursorSvgRef.current.style.transform = `rotate(${s.rot.value.toFixed(2)}deg) scale(${s.scale.value.toFixed(3)})`;
      }

      const dist = Math.hypot(s.x.target - s.x.value, s.y.target - s.y.value);
      const speed = Math.hypot(s.x.velocity, s.y.velocity);
      if (!s.arrived && dist < 1.2 && speed < 14) {
        s.arrived = true;
        s.scale.value = 0.84;
        s.scale.target = 1;
        const id = `${now}-${Math.random()}`;
        const rx = s.x.target + 4;
        const ry = s.y.target + 4;
        setRipples((prev) => [...prev, { id, x: rx, y: ry }]);
        window.setTimeout(() => {
          setRipples((prev) => prev.filter((item) => item.id !== id));
        }, 500);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (autoTimerRef.current) {
        window.clearInterval(autoTimerRef.current);
      }
    };
  }, []);

  const moveTo = (x, y) => {
    const s = springRef.current;
    const startX = s.x.value;
    const startY = s.y.value;
    if (trailPathRef.current) {
      const mx = (startX + x) / 2;
      const my = (startY + y) / 2 - Math.min(28, Math.hypot(x - startX, y - startY) * 0.18);
      trailPathRef.current.setAttribute(
        'd',
        `M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`
      );
    }
    s.x.target = x;
    s.y.target = y;
    s.arrived = false;
  };

  const handleStageClick = (e) => {
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    moveTo(e.clientX - rect.left - 4, e.clientY - rect.top - 4);
  };

  const handleAutoPilot = () => {
    if (!stageRef.current) return;
    if (autoTimerRef.current) {
      window.clearInterval(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    const cards = Array.from(stageRef.current.querySelectorAll('button[data-demo-card]'));
    if (cards.length === 0) return;

    let idx = 0;
    const runStep = () => {
      if (!stageRef.current) return;
      const el = cards[idx];
      const sr = stageRef.current.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      moveTo(er.left - sr.left + er.width * 0.55, er.top - sr.top + er.height * 0.55);
      idx += 1;
      if (idx >= cards.length && autoTimerRef.current) {
        window.clearInterval(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };

    runStep();
    autoTimerRef.current = window.setInterval(runStep, 950);
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.section}>
        <div className={styles.header}>
          <div className={styles.title}>{t.cursorDemoTitle}</div>
          <div className={styles.controls}>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={showWireframe}
                onChange={(e) => setShowWireframe(e.target.checked)}
              />
              {t.showWireframe}
            </label>
            <button type="button" className={styles.btn} onClick={handleAutoPilot}>
              {t.autoPilot}
            </button>
          </div>
        </div>

        <div ref={stageRef} className={styles.stage} onClick={handleStageClick}>
          <div className={styles.mockPage}>
            <div className={styles.mockTopBar}>
              <span>{t.cursorTopBarHint}</span>
            </div>

            <div className={styles.mockGrid}>
              <button type="button" data-demo-card="true" className={styles.mockCard}>
                <div className={styles.mockLabel}>{t.card1}</div>
              </button>
              <button type="button" data-demo-card="true" className={styles.mockCard}>
                <div className={styles.mockLabel}>{t.card2}</div>
              </button>
              <button
                type="button"
                data-demo-card="true"
                className={styles.mockCard}
              >
                <div className={styles.mockLabel}>{t.card3}</div>
              </button>
            </div>
          </div>

          <div
            className={`${styles.overlayLayer} ${showWireframe ? styles.overlayWireframe : ''}`}
          >
            <svg className={styles.trailSvg}>
              <path
                ref={trailPathRef}
                fill="none"
                stroke="#339cff"
                strokeOpacity="0.38"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
            </svg>

            {ripples.map((r) => (
              <div
                key={r.id}
                className={styles.ripple}
                style={{ left: `${r.x}px`, top: `${r.y}px` }}
              />
            ))}

            <div
              ref={cursorRef}
              className={styles.agentCursor}
              style={{ transform: 'translate3d(148px, 64px, 0)' }}
            >
              <svg
                ref={cursorSvgRef}
                width="24"
                height="24"
                viewBox="0 0 24 24"
                className={styles.cursorGlow}
              >
                <path
                  d={POINTER_PATH}
                  fill="#111827"
                  stroke="#ffffff"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                  paintOrder="stroke fill"
                  transform="scale(1.3)"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** 保留组合版导出，便于需要一次性展示三项时使用 */
export const CodexBrowserUxDemo = () => (
  <>
    <CodexChromeInfobarDemo />
    <CodexTabGroupFaviconDemo />
    <CodexVirtualCursorDemo />
  </>
);
