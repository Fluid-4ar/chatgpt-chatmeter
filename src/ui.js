'use strict';

globalThis.MeterUI = (() => {
  const C = MeterCore;
  const fmt = C.fmt;
  const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
  const shortStat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const readout = n => n >= 1000000 ? compact.format(n) : fmt(n);
  const symbols = {
    meter: '<path d="M5 19a9 9 0 1 1 14 0M12 12l4-4M10 19h4"/><circle cx="12" cy="12" r="1"/>',
    settings: '<path d="M3 7h5m4 0h9M3 17h9m4 0h5"/><circle cx="10" cy="7" r="2.3"/><circle cx="14" cy="17" r="2.3"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    back: '<path d="m14 5-7 7 7 7"/>',
    scan: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M4 12h16"/>',
    file: '<path d="M14 3H6v18h12V7zM14 3v5h4M9 13h6m-6 4h4"/>',
    arrow: '<path d="m9 6 6 6-6 6"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
  };
  const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;

  // Sweep clockwise from the vertical zero tick to three o'clock.
  const angleAt = percent => 90 + 2.7 * percent;
  function dial(small) {
    const [x, y, radius, steps, length] = small ? [23, 23, 21.5, 30, 6] : [171, 130, 124, 80, 16];
    const marks = Array.from({ length: steps + 1 }, (_, i) => {
      const percent = (i * 100) / steps;
      const major = i % (steps / 10) === 0;
      const angle = angleAt(percent) * Math.PI / 180;
      const point = r => `${(x + r * Math.cos(angle)).toFixed(3)} ${(y + r * Math.sin(angle)).toFixed(3)}`;
      const inner = radius - (major ? length : length);
      return `<path class="tick ${major ? 'major' : ''}" data-percent="${percent}" d="M${point(inner)} L${point(radius)}"/>`;
    }).join('');
    return `<svg aria-hidden="true" class="arc" viewBox="${small ? '0 0 46 46' : '0 0 342 264'}">
      <g id="${small ? 'miniTicks' : 'ticks'}">${marks}</g>
      ${small
        ? '<g transform="translate(23 23)"><path id="needle" class="needle" d="M14.5 0 C11 .65 4.4 1.65 0 1.65 A1.65 1.65 0 0 1 0 -1.65 C4.4 -1.65 11 -.65 14.5 0 Z" hidden/></g>'
        : '<circle class="threshold-dot warn" id="firstDot" r="1.5" hidden/><circle class="threshold-dot red" id="secondDot" r="1.5" hidden/><path class="dial-rule" id="centerRule" d="M82 130H260"/><path class="dial-rule group-rule" d="M171 145V220"/>'}
    </svg>`;
  }

  const styles = `
    :host {
      all: initial;
      color-scheme: light dark;
      --bg: #fff;
      --fg: #162422;
      --muted: #586963;
      --edge: #dfe8e4;
      --soft: #f2f6f4;
      --track: #c3cec9;
      --track-major: #aebdb7;
      --accent: #166955;
      --button: #126153;
      --amber: #92540e;
      --red: #ad3444;
      --shadow: 0 9px 32px #142a231e, 0 2px 5px #142a2312;
    }
    :host([data-theme=dark]) {
      color-scheme: dark;
      --bg: #202624;
      --fg: #edf4f0;
      --muted: #aebdb6;
      --edge: #3b4741;
      --soft: #28332d;
      --track: #46534e;
      --track-major: #56635e;
      --accent: #79dfbe;
      --button: #166251;
      --amber: #ffbe75;
      --red: #ff929e;
      --shadow: 0 9px 32px #0007;
    }
    @media (prefers-color-scheme: dark) {
      :host(:not([data-theme=light])) {
        --bg: #202624; --fg: #edf4f0; --muted: #aebdb6; --edge: #3b4741;
        --soft: #28332d; --track: #46534e; --track-major: #56635e; --accent: #79dfbe; --button: #166251;
        --amber: #ffbe75; --red: #ff929e; --shadow: 0 9px 32px #0007;
      }
    }
    :host([data-theme=light]) { color-scheme: light; }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .root {
      color: var(--fg); --tone: var(--accent); text-align: left; direction: ltr;
      font: 13px/1.45 "Segoe UI", system-ui, sans-serif; font-variant-numeric: tabular-nums;
    }
    .root[data-level="1"] { --tone: var(--amber); }
    .root:is([data-level="2"],[data-level="3"],[data-level="4"]) { --tone: var(--red); }
    .float {
      position: fixed; z-index: 2147483645; top: 72px; right: 18px; display: flex;
      flex-direction: column; align-items: flex-end; gap: 8px;
      max-height: calc(100dvh - 88px); pointer-events: none;
    }
    .float > * { pointer-events: auto; }
    .float.left { right: auto; left: 18px; align-items: flex-start; }
    .float.bottom { top: auto; bottom: max(20px, env(safe-area-inset-bottom)); flex-direction: column-reverse; max-height: calc(100dvh - 40px); }
    .card { background: var(--bg); border: 1px solid var(--edge); box-shadow: var(--shadow); }
    .card {
      width: min(360px, calc(100vw - 36px)); min-height: 0; border-radius: 15px; overflow: auto;
      overscroll-behavior: contain; scrollbar-width: thin;
    }
    .popup .card { width: 100%; border: 0; border-radius: 0; box-shadow: none; max-height: 590px; }
    .head {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 51px;
      padding: 9px 11px 9px 16px; border-bottom: 1px solid var(--edge);
    }
    .head strong { font-size: 14px; font-weight: 650; }
    .flex { display: flex; align-items: center; gap: 8px; }
    .spread { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .pad { padding: 14px 17px 14px; }
    .logo { display: grid; place-items: center; width: 25px; height: 25px; background: var(--soft); color: var(--accent); border-radius: 7px; }
    svg { width: 16px; height: 16px; flex: none; }
    button, input, select { font: inherit; color: inherit; }
    button {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      padding: 6px 10px; min-height: 34px; border: 1px solid var(--edge); border-radius: 8px;
      background: var(--bg); font-weight: 550; cursor: pointer;
    }
    button:hover { background: var(--soft); }
    button:disabled { opacity: .45; cursor: default; }
    button:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .ico { padding: 0; width: 31px; min-height: 31px; border: 0; color: var(--muted); }
    .primary { background: var(--button); border-color: var(--button); color: white; }
    .primary:hover { background: #0c5447; }
    .pill, .pill:hover { position: relative; display: block; flex: none; width: 68px; height: 48px; padding: 0; border: 0; background: transparent; border-radius: 24px; }
    .pill b { position: absolute; bottom: 3px; right: 0; color: var(--tone); font-size: 13px; font-weight: 650; line-height: 1; white-space: nowrap; }
    .pill b.long { font-size: 10px; }
    .pill b.wide { font-size: 8px; }
    .pill .arc { position: absolute; left: 1px; top: 1px; width: 46px; height: 46px; }
    .arc { display: block; overflow: visible; fill: none; stroke-linecap: round; }
    .tick { stroke: var(--track); stroke-width: .95; }
    .tick.major { stroke: var(--track-major); stroke-width: 2.45; }
    .tick.lit { stroke: var(--accent); stroke-width: 1.35; }
    .tick.major.lit { stroke-width: 3; }
    .tick.warn { stroke: color-mix(in srgb, var(--amber) 65%, var(--track)); }
    .tick.red { stroke: color-mix(in srgb, var(--red) 69%, var(--track)); }
    .tick.warn:is(.lit, .boundary) { stroke: var(--amber); }
    .tick.red:is(.lit, .boundary) { stroke: var(--red); }
    .tick.boundary { stroke-width: 3; }
    .threshold-dot.warn { fill: var(--amber); }
    .threshold-dot.red { fill: var(--red); }
    .pill .tick { stroke: var(--muted); opacity: .78; stroke-width: .82; }
    .pill .tick.major { opacity: 1; stroke-width: 1.25; }
    .pill:hover .tick { opacity: 1; }
    .needle { fill: var(--tone); transition: transform .18s ease-out; }
    .dial {
      position: relative; display: grid; width: 100%; padding-bottom: 10px; container-type: inline-size;
      --inset: 4.4cqi; --cut: calc(130 * 100cqi / 342); --detail-top: calc(var(--cut) + var(--inset));
      --column-gap: 3.5cqi;
    }
    #dial { grid-area: 1 / 1; align-self: start; min-width: 0; }
    .dial .arc { width: 100%; height: auto; }
    .dial-rule { stroke: var(--edge); stroke-width: 1; }
    #dial[data-unknown] .tick { opacity: .6; }
    .dial-copy {
      position: absolute; top: 0; height: var(--cut); inset-inline: 27%; padding-top: 12cqi;
      display: grid; place-items: center; text-align: center;
    }
    .dial-value { display: flex; justify-content: center; align-items: baseline; gap: .5cqi; font-size: 15.8cqi; font-weight: 650; letter-spacing: -.065em; line-height: 1.1; white-space: nowrap; }
    .dial-value.long { font-size: 12cqi; }
    .dial-value.wide { font-size: 8cqi; }
    .dial-value .pct-sign { font-size: .57em; letter-spacing: -.035em; }
    .root:not([data-level="0"]) .dial-value { color: var(--tone); }
    .cal-range { margin: 4px 0 0; font-size: 11px; color: var(--muted); flex-wrap: wrap; }
    .cal-range b { color: var(--fg); font-weight: 550; }
    .numbers {
      position: absolute; top: var(--detail-top); left: 19%; right: calc(50% + var(--column-gap));
      display: grid; gap: .55cqi; text-align: right; white-space: nowrap;
    }
    .numbers span { color: var(--muted); font-size: 3.55cqi; line-height: 1.2; }
    .numbers strong { font-size: 5.75cqi; font-weight: 630; letter-spacing: -.025em; line-height: 1.07; }
    .numbers strong.long { font-size: 5.1cqi; }
    .numbers #limit { font-size: 3.45cqi; }
    .meter-tools {
      grid-area: 1 / 1; align-self: start; min-width: 0;
      margin: var(--detail-top) var(--inset) 0 calc(50% + var(--column-gap));
      display: grid; gap: 1.45cqi; --ease: cubic-bezier(.22, 1, .36, 1);
    }
    .tool-heading {
      display: flex; width: 100%; align-items: center; justify-content: space-between; gap: .8cqi;
      min-width: 0; min-height: 8.3cqi; padding: 0 1.55cqi; border-radius: 7px; white-space: nowrap;
    }
    .tool-heading > strong { font-size: 3.6cqi; font-weight: 620; }
    .history-status { display: flex; align-items: center; gap: .7cqi; color: var(--muted); font-size: 3.1cqi; font-weight: 450; }
    .history-status svg { width: 3cqi; height: 3cqi; transition: transform 220ms var(--ease); }
    .tool-heading[aria-expanded="true"] svg { transform: rotate(90deg); }
    .history-dot { width: 1.2cqi; height: 1.2cqi; flex: none; border-radius: 50%; background: var(--muted); }
    [data-status="verified"] .history-dot { background: var(--accent); }
    [data-status="partial"] .history-dot { background: var(--amber); }
    [data-status="error"] .history-dot { background: var(--red); }
    .history-content { position: relative; }
    .tool-buttons {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.45cqi;
      visibility: visible; transition: opacity 170ms var(--ease) 145ms, visibility 0s linear 145ms;
    }
    .tool-buttons button {
      min-width: 0; min-height: 8.4cqi; padding: 0 1cqi; gap: 1cqi; border-radius: 7px;
      background: color-mix(in srgb, var(--soft) 65%, var(--bg)); font-size: 3.45cqi; font-weight: 500; line-height: 1; white-space: nowrap;
    }
    .tool-buttons button:hover { background: var(--soft); border-color: var(--muted); }
    .tool-buttons svg { width: 3.7cqi; height: 3.7cqi; color: var(--muted); }
    .tool-buttons #calibrate { grid-column: 1 / -1; font-size: 3.23cqi; }
    .drawer {
      position: absolute; inset: 0; overflow: hidden; opacity: 0;
      clip-path: inset(0 0 100% 0 round 7px);
      transition: clip-path 260ms var(--ease), opacity 170ms var(--ease);
    }
    .meter-tools[data-open] .tool-buttons {
      opacity: 0; visibility: hidden; transition: opacity 125ms var(--ease), visibility 0s linear 125ms;
    }
    .meter-tools[data-open] .drawer { clip-path: inset(0 0 0 0 round 7px); opacity: 1; transition-delay: 80ms; }
    @container (max-width: 250px) {
      .meter-tools { grid-area: 2 / 1; gap: 5px; margin: 0 9px; }
      .group-rule { display: none; }
      .tool-heading, .tool-buttons button { min-height: 28px; }
      .tool-heading > strong, .tool-buttons button, .tool-buttons #calibrate { font-size: 12px; }
      .history-status { font-size: 11px; }
    }
    .muted { color: var(--muted); }
    .small { font-size: 12px; }
    .meta {
      height: 100%; margin: 0; padding: 0 6px; display: grid; align-content: center;
      grid-template-columns: minmax(0, 1fr) auto; gap: 1px 4px;
      border: 1px solid var(--edge); border-radius: 7px; background: var(--soft);
      font-size: clamp(9px, 2.95cqi, 11px); line-height: 1.13; white-space: nowrap;
    }
    .meta dt { color: var(--muted); }
    .meta dd { margin: 0; text-align: right; font-weight: 600; }
    .actor-counts { display: flex; justify-content: flex-end; gap: 4px; }
    .actor-counts abbr { font-size: .8em; font-weight: 450; color: var(--muted); text-decoration: none; }
    .drawer[data-dense] .actor-counts abbr { display: none; }
    @supports (grid-template-columns: subgrid) {
      .meta { grid-template-columns: minmax(0, 1fr) auto auto; }
      .meta dd { grid-column: 2 / -1; }
      .actor-counts { display: grid; grid-template-columns: subgrid; align-items: baseline; }
    }
    @container (250px < width < 315px) {
      .meta { padding-inline: 4px; }
      .actor-counts { gap: 3px; }
      .actor-counts abbr { display: none; }
    }
    .tip { margin: 0 15px 12px; padding: 8px 9px; border-radius: 8px; background: var(--soft); font-size: 12px; overflow-wrap: anywhere; }
    .actions { display: flex; gap: 7px; margin-top: 10px; }
    .actions > button { flex: 1; }
    .text-btn { border: 0; border-radius: 4px; background: transparent; color: var(--accent); min-height: 26px; padding: 0 2px; font-size: 11px; }
    .text-btn:hover { background: transparent; text-decoration: underline; }
    .cal { margin: 5px auto 0; display: flex; }
    .flash { margin: 0 17px 12px; color: var(--accent); overflow-wrap: anywhere; font-size: 12px; }
    .flash.error { color: var(--red); }
    label.field { display: block; font-weight: 550; margin: 10px 0 0; }
    label.field:first-child { margin-top: 0; }
    input[type=number], select { width: 100%; min-width: 0; margin-top: 4px; background: var(--bg); padding: 6px 8px; border: 1px solid var(--edge); border-radius: 7px; }
    button.profile { margin: 0; min-height: 28px; padding: 0 1px; border: 0; gap: 6px; font-size: 11px; color: var(--muted); white-space: nowrap; }
    .profile[data-profile="chat"] .mode-chat, .profile[data-profile="work"] .mode-work { color: var(--accent); font-weight: 650; }
    .mode-track {
      display: flex; align-items: center; width: 28px; height: 14px; padding: 2px; border-radius: 10px;
      background: color-mix(in srgb, var(--accent) 18%, var(--soft));
      border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--edge));
    }
    .mode-thumb { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); transition: transform .15s ease; }
    [aria-checked="true"] .mode-thumb { transform: translateX(14px); }
    @media (max-width: 315px) {
      .head { gap: 4px; padding-inline: 9px; }
      .head > .flex { gap: 4px; }
      .head strong { font-size: 12px; }
      .head .ico { width: 24px; }
      button.profile { gap: 4px; font-size: 10px; }
    }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
    .pair label.field { margin-top: 10px; }
    .check { margin: 6px 0; min-height: 24px; }
    .check input { accent-color: var(--button); width: 15px; height: 15px; margin: 0; }
    .group { border-top: 1px solid var(--edge); margin-top: 9px; padding-top: 3px; }
    .sample-row { min-height: 26px; }
    .thresholds { margin: 6px 0 0; font-size: 11px; color: var(--muted); }
    .sample-details { font-size: 11px; color: var(--muted); margin: 7px 0 0; }
    .sample-details summary { cursor: pointer; }
    .empty { margin: 0; }
    #confirm p { margin: 0 0 8px; }
    @media (prefers-reduced-motion: reduce) {
      .mode-thumb, .needle, .history-status svg, .drawer, .tool-buttons { transition: none !important; }
    }
  `;

  const template = `
    <div class="root">
      <button class="pill" id="pill" aria-expanded="false" aria-controls="card" title="Chat Meter" aria-label="Chat Meter">
        ${dial(true)}<b id="pillValue">—</b>
      </button>
      <section class="card" id="card" aria-label="Chat Meter" hidden>
        <header class="head">
          <div class="flex"><span class="logo" id="logo">${icon('meter')}</span>
            <button class="ico" id="back" aria-label="Back" hidden>${icon('back')}</button>
            <strong id="title">Chat Meter</strong>
          </div>
          <div class="flex"><button type="button" class="profile" id="profile" role="switch" aria-checked="false" aria-label="Work mode">
            <span class="mode-chat" aria-hidden="true">Chat</span><span class="mode-track" aria-hidden="true"><span class="mode-thumb"></span></span><span class="mode-work" aria-hidden="true">Work</span>
          </button><button class="ico" id="settings" aria-label="Settings" title="Settings">${icon('settings')}</button>
            <button class="ico" id="close" aria-label="Close" title="Close">${icon('close')}</button>
          </div>
        </header>
        <p id="empty" class="pad empty">Open a ChatGPT conversation.</p>
        <div id="main">
          <div class="dial">
            <div id="dial" role="progressbar" aria-label="Share of the alert line used">
              ${dial(false)}
              <div class="dial-copy"><strong class="dial-value" id="pct"><span id="pctValue">—</span><span id="pctSign" class="pct-sign"></span></strong></div>
            </div>
            <div class="numbers">
              <span id="usedLabel">Token usage</span><strong id="used">—</strong><span id="limit"></span>
            </div>
            <div class="meter-tools" id="meterTools">
              <button type="button" class="tool-heading" id="historyStatus" aria-controls="details" aria-expanded="false">
                <strong>History</strong>
                <span class="history-status"><i class="history-dot" aria-hidden="true"></i><span id="historyLabel"></span>${icon('arrow')}</span>
              </button>
              <div class="history-content">
                <div class="tool-buttons" id="toolButtons">
                  <button id="scan" title="Load and check earlier turns">${icon('scan')}Scan</button>
                  <button id="import" title="Open a local ChatGPT export">${icon('file')}Import</button>
                  <button id="calibrate" title="Use a chat that reached the conversation length limit">${icon('plus')}Use chat to calibrate</button>
                </div>
                <div class="drawer" id="details" inert>
                  <dl class="meta">
                    <dt>Messages</dt><dd id="messages"></dd>
                    <dt>Characters</dt><dd id="chars"></dd>
                    <dt>You</dt>
                    <dd class="actor-counts" id="you">
                      <span><b id="users"></b> <abbr title="messages">msg</abbr></span>
                      <span><b id="userTokens"></b> <abbr title="tokens">tok</abbr></span>
                    </dd>
                    <dt>ChatGPT</dt>
                    <dd class="actor-counts" id="gpt">
                      <span><b id="replies"></b> <abbr title="messages">msg</abbr></span>
                      <span><b id="replyTokens"></b> <abbr title="tokens">tok</abbr></span>
                    </dd>
                  </dl>
                </div>
              </div>
            </div>
          </div>
          <p class="tip" id="problem" role="status" hidden></p>
        </div>
        <form class="pad" id="form" hidden>
          <label class="field">Alert line
            <select id="mode"><option value="default">Default · 100,000 tokens</option><option value="manual">Custom</option><option value="sample" id="sampleOption">Calibrated</option></select>
          </label>
          <label class="field" id="limitField">Text tokens <input id="number" type="number" min="1" max="1000000000" step="1" required></label>
          <details class="sample-details" id="sampleDetails"><summary id="sampleSummary"></summary><div id="samples"></div></details>
          <p class="thresholds" id="modeHint" hidden></p>
          <div class="cal-range spread" id="calRange" hidden><span id="rangeLabel"></span><b id="rangeValue"></b></div>
          <p class="thresholds" id="unassigned" hidden></p>
          <div class="pair">
            <label class="field">First alert (%) <input id="first" type="number" min="1" max="98" required></label>
            <label class="field">Second alert (%) <input id="second" type="number" min="2" max="99" required></label>
          </div>
          <p class="thresholds" id="thresholds"></p>
          <div class="group">
            <label class="check spread">Alerts <input type="checkbox" id="alerts"></label>
            <label class="check spread" id="desktopRow">Desktop notifications <input type="checkbox" id="desktop"></label>
            <label class="check spread" title="Turning this off and saving clears saved counts.">Remember counts <input type="checkbox" id="remember"></label>
            <p class="thresholds" id="clearHint" hidden>Saving will clear cached counts.</p>
            <label class="check spread">Page button <input type="checkbox" id="widget"></label>
            <label class="field" id="cornerField">Button position
              <select id="corner"><option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option><option value="top-right">Top right</option><option value="top-left">Top left</option></select>
            </label>
          </div>
          <div class="actions"><button type="button" id="cancel">Cancel</button><button type="submit" class="primary">Save</button></div>
          <button type="button" class="text-btn cal" id="backup">Settings backup ${icon('arrow')}</button>
        </form>
        <div class="pad" id="confirm" hidden>
          <p id="sampleText"></p>
          <p id="sampleCheck" class="small muted">Only add a chat that reached ChatGPT's length limit.</p>
          <div class="actions"><button id="never">Cancel</button><button id="accept" class="primary">Confirm and add</button></div>
          <button class="text-btn cal" id="assign" hidden></button>
        </div>
        <p id="flash" class="flash" role="status" hidden></p>
      </section>
    </div>`;

  function mount(host, popup, send) {
    const shadow = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(styles);
    shadow.adoptedStyleSheets = [sheet];

    const content = document.createElement('template');
    content.innerHTML = template;
    shadow.append(content.content.cloneNode(true));
    shadow.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });

    const $ = id => shadow.getElementById(id);
    const root = shadow.querySelector('.root');
    root.classList.add(popup ? 'popup' : 'float');
    let open = popup;
    let screen = 'main';
    let state = null;
    let candidate = null;
    let sampleSignature = '';
    let scanIcon = 'scan';
    const mainTicks = Array.from($('ticks').children, mark => [mark, Number(mark.dataset.percent)]);
    let progress = null;
    let zones = '';

    const set = (id, value) => {
      const el = $(id);
      if (el.textContent !== String(value)) el.textContent = String(value);
    };
    const hide = (id, hidden) => { $(id).hidden = !!hidden; };
    const click = (id, fn) => { $(id).onclick = fn; };
    function showDetails(visible) {
      $('meterTools').toggleAttribute('data-open', visible);
      $('details').inert = !visible;
      $('toolButtons').inert = visible;
      $('historyStatus').setAttribute('aria-expanded', String(visible));
    }
    function fitValue(id, text, long, wide) {
      const el = $(id);
      el.classList.toggle('long', text.length >= long);
      el.classList.toggle('wide', text.length >= wide);
    }
    function flash(message = '', error = false) {
      set('flash', message);
      hide('flash', !message);
      $('flash').classList.toggle('error', error);
    }
    async function act(action) {
      flash();
      try {
        const next = await send(action);
        if (next) update(next);
        return true;
      } catch (error) {
        flash(error.message || 'Try refreshing this chat.', true);
        return false;
      }
    }
    function go(next) {
      screen = next;
      flash();
      if (next === 'settings' && state) loadForm();
      paint();
      $('card').scrollTop = 0;
    }
    function close() {
      open = popup;
      showDetails(false);
      go('main');
    }
    function eligible(report) {
      return report.complete && !report.pending && !report.streaming && !report.holding && !report.unsettled && !report.error && !report.busy && !report.sweep && report.tokens > 0;
    }
    click('pill', () => { open = !open; go('main'); });
    click('close', () => { close(); $('pill').focus(); });
    click('settings', () => go('settings'));
    click('backup', () => act({ type: 'backup' }));
    click('profile', async () => {
      if (!state?.saved) return;
      const button = $('profile');
      const choice = state.profile === 'work' ? 'chat' : 'work';
      button.disabled = true;
      try {
        await act({ type: 'profile', key: state.key, choice });
      } finally {
        button.disabled = false;
      }
    });
    click('historyStatus', () => showDetails($('details').inert));
    for (const id of ['back', 'cancel', 'never']) click(id, () => go('main'));
    click('scan', () => act({ type: state?.report.sweep ? 'stop' : 'scan' }));
    click('import', () => act({ type: 'archive' }));
    click('calibrate', () => {
      const r = state.report;
      candidate = { key: state.key, profile: state.profile, tokens: r.tokens };
      const valid = eligible(r);
      set('sampleText', valid
        ? `${fmt(r.tokens)} text tokens${isEstimate(r) ? ' (estimate)' : ''}.`
        : 'Scan the complete chat before adding a sample.');
      hide('sampleCheck', !valid);
      set('sampleCheck', 'Add this sample if the chat reached its length limit in ' + C.profileName(state.profile) + '.');
      go('confirm');
    });
    click('accept', async () => {
      if (await act({ type: 'sample', ...candidate })) go('main');
    });
    click('assign', async () => {
      if (await act({ type: 'assignSample', key: candidate.key, profile: candidate.profile })) go('main');
    });
    const isEstimate = r => r.estimated || ['dom', 'live'].includes(r.source);
    function loadForm() {
      const prefs = state.prefs;
      for (const key of ['mode', 'first', 'second', 'corner']) $(key).value = prefs[key];
      $('number').value = prefs.limit;
      for (const key of ['alerts', 'desktop', 'widget', 'remember']) $(key).checked = prefs[key];
      formHint();
    }
    function formHint() {
      if (!state) return;
      const s = state.prefs;
      const mode = $('mode').value;
      const summary = C.calibration(s.samples);
      $('sampleOption').disabled = !summary;
      hide('limitField', mode !== 'manual');
      $('number').disabled = mode !== 'manual';
      hide('desktopRow', !popup);
      hide('cornerField', !$('widget').checked);
      hide('clearHint', !s.remember || $('remember').checked);
      $('desktop').disabled = !$('alerts').checked;
      const limit = mode === 'sample' ? summary?.line : mode === 'manual' ? Number($('number').value) : C.defaults.limit;
      const first = Number($('first').value);
      const second = Number($('second').value);
      const valid = C.int(first, 1, 98) && C.int(second, first + 1, 99) && C.int(limit, 1, 1e9);
      set('thresholds', valid
        ? `Alerts at ${[Math.ceil(limit * first / 100), Math.ceil(limit * second / 100), limit].map(fmt).join(' / ')} tokens`
        : 'Enter valid thresholds in ascending order.');
      hide('modeHint', mode !== 'sample' || !summary);
      hide('calRange', mode !== 'sample' || !summary);
      hide('unassigned', !state.previousSampleCount);
      set('unassigned', state.previousSample
        ? 'This chat has a saved sample. Assign it under Calibration.'
        : state.previousSampleCount + ' unassigned ' + (state.previousSampleCount === 1 ? 'sample' : 'samples') + ' from v1.2.');
      if (summary) {
        set('modeHint', summary.provisional
          ? `Provisional · median of ${summary.count} ${summary.count === 1 ? 'sample' : 'samples'}`
          : `Median ${fmt(summary.median)} · Alert line ${fmt(summary.line)} tokens`);
        set('rangeLabel', summary.provisional ? 'Provisional calibration' : 'Sample range · middle 50%');
        set('rangeValue', summary.provisional
          ? summary.count + (summary.count === 1 ? ' sample' : ' samples')
          : fmt(summary.low) + '–' + fmt(summary.high));
      }
      hide('sampleDetails', !summary);
      if (!summary) {
        $('samples').replaceChildren();
        sampleSignature = '';
        return;
      }
      set('sampleSummary', summary.count + (summary.count === 1 ? ' saved sample' : ' saved samples'));
      const signature = JSON.stringify(s.samples);
      if (sampleSignature === signature) return;
      sampleSignature = signature;
      const items = s.samples.map((sample, i) => {
        const row = document.createElement('div');
        row.className = 'spread sample-row';
        const text = document.createElement('span');
        text.textContent = `${i + 1}. ${fmt(sample.tokens)} tokens${sample.key === state.key ? ' · This chat' : ''}`;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'text-btn';
        button.textContent = 'Remove';
        button.setAttribute('aria-label', 'Remove sample ' + (i + 1));
        button.onclick = async () => {
          if (await act({ type: 'remove', key: state.key, profile: state.profile, sampleKey: sample.key })) loadForm();
        };
        row.append(text, button);
        return row;
      });
      $('samples').replaceChildren(...items);
    }
    $('form').oninput = formHint;
    $('form').onsubmit = async e => {
      e.preventDefault();
      const action = {
        type: 'prefs', key: state.key, profile: state.profile, mode: $('mode').value, limit: Number($('number').value) || C.defaults.limit,
        first: Number($('first').value), second: Number($('second').value), alerts: $('alerts').checked,
        widget: $('widget').checked, remember: $('remember').checked, corner: $('corner').value,
      };
      if (popup) {
        action.desktop = $('desktop').checked;
        if (action.desktop && action.alerts) {
          try {
            if (!await chrome.permissions.request({ permissions: ['notifications'] })) {
              flash('Allow notifications or turn them off to save.', true);
              return;
            }
          } catch {
            flash('Chrome could not enable notifications.', true);
            return;
          }
        }
      }
      if (await act(action)) go('main');
    };

    function paintDial(report, value, prefs) {
      const r = report;
      const { known, limit, ratio } = value;
      const dial = $('dial');
      dial.toggleAttribute('data-unknown', !known && !r.full);
      const number = (Math.floor(r.tokens * 1000 / limit) / 10).toLocaleString('en-US', {
        minimumFractionDigits: 1, maximumFractionDigits: 1,
      });
      const percentage = number + '%';
      const showProgress = known && !r.full;
      const fill = r.full ? 100 : showProgress ? ratio * 100 : null;
      const { first, second } = prefs;
      const zoneKey = first + '/' + second;
      if (zoneKey !== zones) {
        zones = zoneKey;
        for (const [mark, level] of mainTicks) {
          mark.classList.toggle('warn', level >= first && level < second);
          mark.classList.toggle('red', level >= second);
          mark.classList.toggle('boundary', level === first || level === second || level === 100);
        }
        for (const [id, threshold] of [['firstDot', first], ['secondDot', second]]) {
          const dot = $(id);
          const exact = mainTicks.some(([, level]) => level === threshold);
          const angle = angleAt(threshold) * Math.PI / 180;
          dot.toggleAttribute('hidden', exact);
          dot.setAttribute('cx', 171 + 127.5 * Math.cos(angle));
          dot.setAttribute('cy', 130 + 127.5 * Math.sin(angle));
        }
      }
      if (progress !== fill) {
        progress = fill;
        for (const [mark, level] of mainTicks) mark.classList.toggle('lit', fill > 0 && level <= fill);
        if (fill !== null) $('needle').style.transform = `rotate(${angleAt(fill)}deg)`;
      }
      $('needle').toggleAttribute('hidden', fill === null);
      const text = r.full ? 'Full' : showProgress ? percentage : '—';
      set('pctValue', showProgress ? number : text);
      set('pctSign', showProgress ? '%' : '');
      fitValue('pct', text, 7, 10);
      const pillText = r.sweep && !r.full ? '…' : text;
      set('pillValue', pillText);
      fitValue('pillValue', pillText, 7, 10);
      $('pill').title = showProgress ? `Chat Meter · ${percentage} of alert line` : `Chat Meter · ${fmt(r.tokens)} text tokens`;
      if (fill !== null) dial.setAttribute('aria-valuenow', String(fill));
      else dial.removeAttribute('aria-valuenow');
      dial.setAttribute('aria-valuetext', r.full ? 'Chat full' : showProgress ? percentage + ' of alert line' : 'Incomplete count');
    }
    function paint() {
      const active = !!state?.active;
      const main = screen === 'main';
      hide('card', !open || (!active && !popup));
      hide('empty', active);
      hide('pill', popup || !active || !state.prefs.widget);
      $('pill').setAttribute('aria-expanded', String(open));
      hide('main', !active || !main);
      hide('form', !active || screen !== 'settings');
      hide('confirm', !active || screen !== 'confirm');
      hide('back', main);
      hide('logo', !main);
      hide('settings', !active || !main);
      hide('profile', !active || !main || !state.saved);
      hide('close', popup);
      const profileTitle = state?.profile ? C.profileName(state.profile) + ' ' : '';
      set('title', main ? 'Chat Meter' : screen === 'settings' ? profileTitle + 'Settings' : profileTitle + 'Calibration');
      if (!active) return;
      const { report: r, prefs: s } = state;
      $('profile').dataset.profile = state.profile;
      $('profile').setAttribute('aria-checked', String(state.profile === 'work'));
      $('profile').title = C.profileName(state.profile) + (state.manualProfile
        ? ' · Saved choice'
        : state.detected ? ' · Detected' : ' · Default until detected');

      const value = C.status(r, s);
      root.classList.toggle('left', s.corner.endsWith('left'));
      root.classList.toggle('bottom', s.corner.startsWith('bottom'));
      root.dataset.level = String(value.level);
      paintDial(r, value, s);

      const limitText = `${fmt(value.limit)} tokens`;
      set('limit', 'of ' + readout(value.limit));
      $('limit').title = r.full ? `ChatGPT limit reached · ${limitText} alert line` : `${limitText} alert line`;
      const samples = s.mode === 'sample' ? C.calibration(s.samples) : null;
      if (samples) {
        $('limit').title += samples.provisional
          ? ` · Provisional, ${samples.count} ${samples.count === 1 ? 'sample' : 'samples'}`
          : ` · Sample range ${fmt(samples.low)}–${fmt(samples.high)} tokens`;
      }
      const count = r.users + r.replies;
      set('usedLabel', r.holding ? 'Last verified' : value.known ? 'Token usage' : 'Scanned tokens');
      set('used', count || value.known ? readout(r.tokens) : '—');
      $('used').title = `${fmt(r.tokens)} text tokens`;
      fitValue('used', $('used').textContent, 7, 10);

      if (value.remaining !== null) {
        const remaining = Math.abs(value.remaining);
        const label = value.remaining < 0 ? 'over alert line' : 'remaining';
        $('limit').title += ` · ${isEstimate(r) ? '≈' : ''}${fmt(remaining)} tokens ${label}`;
      }
      set('messages', fmt(count));
      set('chars', r.chars >= 1000000 ? shortStat.format(r.chars) : fmt(r.chars));
      $('chars').title = `${fmt(r.chars)} characters`;
      let denseStats = false;
      for (const [id, messageKey, tokenKey] of [
        ['you', 'users', 'userTokens'], ['gpt', 'replies', 'replyTokens'],
      ]) {
        const messages = r[messageKey];
        const tokens = r[tokenKey];
        const messageText = messages >= 1000 ? shortStat.format(messages) : fmt(messages);
        const tokenText = tokens >= 100000 ? shortStat.format(tokens) : fmt(tokens);
        set(messageKey, messageText);
        set(tokenKey, tokenText);
        denseStats ||= messageText.length + tokenText.length >= 10;
        const summary = `${fmt(messages)} messages · ${fmt(tokens)} tokens`;
        $(id).title = summary;
        $(id).setAttribute('aria-label', summary);
      }
      $('details').toggleAttribute('data-dense', denseStats);
      const sources = {
        tree: 'Branch verified', list: 'History verified', archive: 'Export snapshot',
        cache: 'Saved counts matched', live: 'History + rendered text', dom: 'Rendered text estimate',
      };
      const source = value.known ? sources[r.source] || '' : count ? 'Partial history' : '';
      const history = r.error ? 'Scan issue' : r.sweep ? 'Scanning' : r.busy ? 'Counting'
        : r.pending || r.streaming || r.holding || r.unsettled ? 'Updating'
        : !value.known ? 'Partial' : r.archive ? 'Imported' : isEstimate(r) ? 'Estimated' : 'Verified';
      set('historyLabel', history);
      const historyStatus = $('historyStatus');
      historyStatus.dataset.status = r.error ? 'error' : history === 'Partial' ? 'partial' : history === 'Verified' ? 'verified' : '';
      historyStatus.setAttribute('aria-label', `History details · ${history}`);
      historyStatus.title = (source || history) + (source && r.archive && r.date ? ' · ' + r.date : '');

      const reasons = {
        page: 'Scan history to include earlier turns.',
        gap: 'History has gaps. Scan again or import history.',
        missing: 'Earlier turns are missing. Scan history.',
        conflict: 'Branch changed. Scan history to refresh.',
      };
      const problem = r.error || (r.sweep ? r.progress || 'Scanning history…'
        : r.full ? '' : r.holding || r.unsettled ? 'Updating the latest turn…' : r.busy ? 'Counting…' : r.cacheFailed ? 'Could not save counts on this device.'
        : !value.known ? r.note || (r.cacheMismatch ? 'Saved counts do not match. Scan history.' : reasons[r.reason])
        : r.note === 'Scan stopped.' ? r.note : '');
      set('problem', problem || '');
      hide('problem', !problem);

      const nextScan = r.sweep ? 'stop' : 'scan';
      if (nextScan !== scanIcon) {
        scanIcon = nextScan;
        $('scan').innerHTML = icon(nextScan) + (r.sweep ? 'Stop' : 'Scan');
        $('scan').title = r.sweep ? 'Stop scan' : 'Load and check earlier turns';
      }
      $('import').disabled = !state.saved || r.sweep;
      if (screen === 'settings') formHint();
      if (screen === 'confirm') {
        const matches = candidate?.key === state.key && candidate?.profile === state.profile;
        $('accept').disabled = !matches || !eligible(r) || candidate?.tokens !== r.tokens;
        hide('assign', !matches || !state.previousSample);
        if (state.previousSample) set('assign', 'Assign prior sample to ' + C.profileName(state.profile) + ' · ' + fmt(state.previousSample) + ' tokens');
      }
    }

    function update(next) {
      const reset = next?.key !== state?.key;
      const changedProfile = next?.profile !== state?.profile;
      state = next;
      if (reset) {
        screen = 'main';
        open = popup;
        sampleSignature = '';
        showDetails(false);
        flash();
      }
      if (changedProfile && !reset) {
        screen = 'main';
        sampleSignature = '';
        showDetails(false);
        flash();
      }
      if (!popup && !state?.prefs?.widget) open = false;
      paint();
    }
    paint();
    // The v1.4 content script can still forward a background alert.
    return { update, close, opened: () => open, notify() {} };
  }
  return { mount };
})();

