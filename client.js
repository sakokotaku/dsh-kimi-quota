/**
 * @local/kimi-quota — browser half.
 *
 * Renders the Kimi Code quota readout ("5h 32% · 周 41%") into the composer status
 * row, immediately LEFT of the host's own statistics pills (`168 tok/s`,
 * `缓存命中 95%`, `16%`).
 *
 * Where it lands: the `conversation.composer.dock` list slot. @deepseek-ai/dsh-client-ui-chat
 * contributes its two pills there as `activity` (order 0) and `usage` (order 1); the Host
 * renders the outlet and the ContextMeter in one centred flex row
 * (`.G..._dock{display:flex;justify-content:center;align-items:center;gap:12px}`), and the
 * outlet anchor is `display:contents`, so a third registration with `order: -1` becomes the
 * leftmost flex item of that same row. See slot-notes.md for the evidence chain.
 *
 * Typography is copied property-for-property from the host pill
 * (`StatsPills.module.css`), so the item inherits font, font-size, colour and format instead
 * of approximating them: the only colours used are theme tokens plus `currentColor`.
 *
 * Data: same-origin `GET /kimi-quota/status` (Host half, added by the integrating
 * maintainer) → `{ ok: true, windows: [{ id: 'fiveh' | 'week', label, usedPercent, resetsAt? }], fetchedAt }`.
 * Failure or a non-OK payload degrades to `5h — · 周 —`; the item is always mounted, so the
 * dock row never changes height.
 *
 * No build step: plain browser ESM + React from the page module table.
 */
window.__ModuleLoader__.load({
  id: '@local/kimi-quota',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /**
     * Everything tunable lives here. The Host route path must stay in sync with the
     * Host half of this bundle (the maintainer's route registration).
     */
    const CONFIG = {
      /** Same-origin status endpoint served by the Host half. */
      path: '/kimi-quota/status',
      /** Background refresh cadence; the tab also refreshes on focus / visibility. */
      pollMs: 60000,
      /** Countdown tick between polls so the reset time visibly counts down (ms). */
      tickMs: 30000,
      /** false renders bare percentages ("32% · 41%") without the window labels. */
      showLabels: true,
      /** Which windows carry the hourglass reset countdown: 'both' | 'fiveh' | 'off'. */
      countdown: 'both',
      /** Colour the reading by how full the window is (the official app's thresholds). */
      tone: false,
      /**
       * Colour strength: 'soft' (theme secondary state colours, the default), 'strong'
       * (theme primary state colours, the official app's own), or 'muted' (primary mixed
       * halfway into the neutral label colour).
       */
      tonePalette: 'soft',
      /** At or above this used percentage the reading turns amber. */
      warnAt: 50,
      /** At or above this used percentage the reading turns red. */
      dangerAt: 85,
      /** Dock list order. Host rows use 0 (activity) and 1 (usage); anything < 0 is left of them. */
      order: -1,
      /** DeepSeek balance pill sits immediately left of the Kimi quota pill. */
      balanceOrder: -2,
      /** Registration id (also the value of the `data-composer-stat` marker, per host convention). */
      id: 'quota',
      /** Leading 14px brand mark, matching the icon slot of the neighbouring host pills. */
      icon: true,
      /** Rendered for an unknown/loading reading. */
      unknown: '\u2014',
    };

    /** Client locale namespace; must equal the key used below and in locale/*.json. */
    const NS = 'kimi-quota';

    /** Bound translator set by apply(); the slot also injects the framework `t` seat. */
    let boundT = (key) => key;

    /**
     * Runtime dictionaries. Visible UI text must come from the Client locale service, and a
     * plain-JS bundle has no way to import its own locale/*.json at runtime, so the strings
     * are registered here. locale/en.json and locale/zh.json carry the same values under
     * `quota` for reference plus the `meta.*` display text the Plugin Manager reads.
     */
    const zh = {
      fiveHour: '5h',
      week: '周',
      fiveHourName: '5 小时限额',
      weekName: '每周限额',
      used: '{name}已用 {percent}',
      detail: '{used}，{resetsIn}',
      resetsIn: '{duration}后重置',
      day: '{n}天',
      hour: '{n}小时',
      minute: '{n}分',
      unitSep: '',
      deepseekName: 'DeepSeek 余额',
      deepseekBonus: '，赠金 {amount}',
      deepseekSignedOut: 'DeepSeek 未登录',
      deepseekFailed: 'DeepSeek 余额读取失败',
    };
    const en = {
      fiveHour: '5h',
      week: 'wk',
      fiveHourName: '5-hour limit',
      weekName: 'Weekly limit',
      used: '{name}: {percent} used',
      detail: '{used}, {resetsIn}',
      resetsIn: 'resets in {duration}',
      day: '{n}d',
      hour: '{n}h',
      minute: '{n}m',
      unitSep: ' ',
      deepseekName: 'DeepSeek balance',
      deepseekBonus: ', bonus {amount}',
      deepseekSignedOut: 'DeepSeek signed out',
      deepseekFailed: 'DeepSeek balance unavailable',
    };

    /**
     * Class names are the host pill's rule set with a plugin-private prefix (practices.md:
     * copy the host markup/CSS, rename under your own prefix, keep only `--dsw-*` tokens).
     * `kq_anchor` / `kq_pill` / `kq_label` / `kq_sep` mirror
     * dsh-client-ui-chat/lib/client.js StatsPills.module.css 1:1.
     */
    const CSS = [
      '.kq_anchor{min-width:0;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));display:inline-flex}',
      '.kq_pill{box-sizing:border-box;border-radius:var(--dsw-radius-sm);max-width:100%;color:var(--dsw-alias-label-tertiary);font:inherit;font-variant-numeric:tabular-nums;line-height:inherit;white-space:nowrap;background:0 0;border:none;align-items:center;gap:6px;padding:1px 8px;display:inline-flex}',
      '.kq_pill svg{flex:none;width:14px;height:14px}',
      '.kq_label{text-overflow:ellipsis;min-width:0;overflow:hidden}',
      '.kq_sep{color:var(--dsw-alias-separator-primary);margin:0 6px}',
      '.kq_seg{display:inline-flex;align-items:center;gap:4px;min-width:0}',
      '.kq_seg[data-tone=warn]{color:var(--kq-warn,var(--dsw-alias-state-warn-label))}',
      '.kq_seg[data-tone=danger]{color:var(--kq-danger,var(--dsw-alias-state-error-primary))}',
      '.kq_anchor[data-palette=soft]{--kq-warn:var(--dsw-alias-state-warn-secondary);--kq-danger:var(--dsw-alias-state-error-secondary)}',
      '.kq_anchor[data-palette=muted]{--kq-warn:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 55%,var(--dsw-alias-label-tertiary));--kq-danger:color-mix(in srgb,var(--dsw-alias-state-error-primary) 55%,var(--dsw-alias-label-tertiary))}',
      '.kq_mask{flex:none;display:inline-block;background-color:currentColor;mask-repeat:no-repeat;mask-position:center;mask-size:contain;-webkit-mask-repeat:no-repeat;-webkit-mask-position:center;-webkit-mask-size:contain}',
      '.kq_cd{display:inline-flex;align-items:center;gap:3px;color:var(--dsw-alias-label-caption)}',
      '.kq_cd svg{flex:none;width:12px;height:12px}',
    ].join('');

    const WINDOW_IDS = ['fiveh', 'week'];

    //#region quota store (one poller, started by the first mounted pill)
    const EMPTY = { phase: 'loading', windows: null, deepseek: null, fetchedAt: null, error: null };
    let snapshot = EMPTY;
    const listeners = new Set();
    let pollTimer = null;
    let tickTimer = null;
    let inflight = false;
    let started = false;

    function emit(next) {
      snapshot = next;
      for (const listener of Array.from(listeners)) {
        try {
          listener();
        } catch {
          /* one bad listener must not stop the poller */ }
      }
    }

    function percentOf(value) {
      return typeof value === 'number' && Number.isFinite(value)
        ? Math.max(0, Math.min(100, value))
        : null;
    }

    /** Accept only the documented contract; anything else is an error state, never a throw. */
    function normalize(payload) {
      if (payload === null || typeof payload !== 'object') return null;
      if (payload.ok !== true || !Array.isArray(payload.windows)) return null;
      const windows = [];
      for (const raw of payload.windows) {
        if (raw === null || typeof raw !== 'object') continue;
        const id = String(raw.id === undefined ? '' : raw.id);
        if (WINDOW_IDS.indexOf(id) === -1) continue;
        windows.push({
          id,
          label: typeof raw.label === 'string' ? raw.label : '',
          usedPercent: percentOf(raw.usedPercent),
          resetsAt: typeof raw.resetsAt === 'string' && raw.resetsAt !== '' ? raw.resetsAt : null,
        });
      }
      return windows.length > 0 ? windows : null;
    }

    /** DeepSeek balance half of the contract; absent or unreadable becomes null (renders "—"). */
    function normalizeBalance(raw) {
      if (raw === null || typeof raw !== 'object') return null;
      if (raw.ok === true && typeof raw.balance === 'string') {
        return {
          ok: true,
          currency: raw.currency === 'USD' ? 'USD' : 'CNY',
          balance: raw.balance,
          bonus: typeof raw.bonus === 'string' ? raw.bonus : null,
          error: null,
        };
      }
      return {
        ok: false,
        currency: null,
        balance: null,
        bonus: null,
        error: typeof raw.error === 'string' ? raw.error : 'unavailable',
      };
    }

    async function load() {
      if (inflight) return;
      inflight = true;
      let next = EMPTY;
      try {
        const response = await fetch(CONFIG.path, {
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { accept: 'application/json' },
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const payload = await response.json();
        const windows = normalize(payload);
        if (windows === null) throw new Error('unusable payload');
        next = {
          phase: 'ok',
          windows,
          deepseek: normalizeBalance(payload.deepseek),
          fetchedAt: typeof payload.fetchedAt === 'string' ? payload.fetchedAt : null,
          error: null,
        };
      } catch (failure) {
        next = {
          phase: 'error',
          windows: null,
          deepseek: null,
          fetchedAt: null,
          error: failure instanceof Error ? failure.message : String(failure),
        };
      } finally {
        inflight = false;
      }
      emit(next);
    }

    function onFocus() {
      void load();
    }

    function onVisibility() {
      if (!document.hidden) void load();
    }

    function start() {
      if (started) return;
      started = true;
      void load();
      pollTimer = setInterval(() => {
        if (!document.hidden) void load();
      }, CONFIG.pollMs);
      // Count the reset time down between fetches: same snapshot, new object so React re-renders.
      tickTimer = setInterval(() => {
        if (!document.hidden && snapshot.phase === 'ok') emit({ ...snapshot });
      }, CONFIG.tickMs);
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVisibility);
    }

    function stop() {
      started = false;
      if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (tickTimer !== null) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    }

    function subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) start();
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    }

    function useQuota() {
      const [state, setState] = React.useState(snapshot);
      React.useEffect(() => subscribe(() => setState(snapshot)), []);
      return state;
    }
    //#endregion

    //#region formatting
    function windowOf(state, id) {
      if (!Array.isArray(state.windows)) return null;
      for (const win of state.windows) if (win.id === id) return win;
      return null;
    }

    function percentText(value) {
      return value === null ? CONFIG.unknown : Math.round(value) + '%';
    }

    function nameOf(t, id) {
      return t(id === 'fiveh' ? 'fiveHourName' : 'weekName');
    }

    /**
     * Localized "1h 7m" / "6d 6h" style duration for the reset countdown, matching the
     * Kimi Code app's own `resets in {duration}` wording. Whole minutes; up to two units.
     */
    function durationText(t, ms) {
      const totalMinutes = Math.max(1, Math.round(ms / 60000));
      const days = Math.floor(totalMinutes / 1440);
      const hours = Math.floor((totalMinutes % 1440) / 60);
      const minutes = totalMinutes % 60;
      const parts = [];
      if (days > 0) parts.push(t('day', { n: days }));
      if (hours > 0 && days < 7) parts.push(t('hour', { n: hours }));
      if (minutes > 0 && days === 0) parts.push(t('minute', { n: minutes }));
      return parts.join(t('unitSep'));
    }

    /** "1h 7m" until the window resets, or null when the instant is missing/already past. */
    function resetInText(t, resetsAt, nowMs) {
      if (typeof resetsAt !== 'string' || resetsAt === '') return null;
      const at = Date.parse(resetsAt);
      if (!Number.isFinite(at)) return null;
      const remaining = at - nowMs;
      if (remaining <= 0) return null;
      return durationText(t, remaining);
    }

    function detailText(t, id, state, nowMs) {
      const win = windowOf(state, id);
      const name = nameOf(t, id);
      const percent = percentText(win === null ? null : win.usedPercent);
      const used = t('used', { name, percent });
      const reset = win === null ? null : resetInText(t, win.resetsAt, nowMs);
      if (reset === null) return used;
      return t('detail', { used, resetsIn: t('resetsIn', { duration: reset }) });
    }
    //#endregion

    //#region components
    /**
     * Brand marks drawn in `currentColor` so both read as part of the same neutral status
     * line. The DeepSeek whale is drawn as a rounded outline (the line-art style the user
     * referenced); the Kimi mark is their own "K" logo.
     * Sources: DeepSeek whale (dsh-api-dashboard icon set, MIT) and the Kimi "K" mark
     * (lobehub/icons-static-svg, MIT).
     */
    const DEEPSEEK_MARK = "M23.748 4.651c-.254-.124-.364.113-.512.233c-.051.04-.094.09-.137.137c-.372.397-.806.657-1.373.626c-.829-.046-1.537.214-2.163.848c-.133-.782-.575-1.248-1.247-1.548c-.352-.155-.708-.311-.955-.65c-.172-.24-.219-.509-.305-.774c-.055-.16-.11-.323-.293-.35c-.2-.031-.278.136-.356.276c-.313.572-.434 1.202-.422 1.84c.027 1.436.633 2.58 1.838 3.393c.137.094.172.187.129.323c-.082.28-.18.553-.266.833c-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836c.27-.098.094-.433-.778-.428c-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136a9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653c1.857 1.533 3.997 2.284 6.438 2.14c1.482-.085 3.132-.284 4.994-1.86c.47.234.962.328 1.78.398c.629.058 1.235-.031 1.705-.129c.735-.155.684-.836.418-.961c-2.155-1.004-1.682-.595-2.112-.926c1.095-1.295 2.768-3.598 3.284-6.733c.05-.346.115-.834.108-1.114c-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517c.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16c-.39.024-.32.472-.234.763c.09.288.207.487.371.74c.114.167.192.416-.113.603c-.673.416-1.842-.14-1.897-.168c-1.361-.801-2.5-1.86-3.301-3.306c-.775-1.393-1.225-2.888-1.299-4.482c-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774c.868.86 1.525 1.887 2.202 2.89c.72 1.066 1.494 2.082 2.48 2.915c.348.291.626.513.892.677c-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287a.3.3 0 0 1 .113.074a.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727c-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078a.253.253 0 0 1-.114-.358a1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016c.352.144.618.408 1.001.782c.392.451.462.576.685.915c.176.264.336.536.446.848c.066.194-.02.353-.25.45";
    /** Line-art whale-tail mark (the user's reference glyph), embedded as an alpha mask so
     * the CSS mask paints it in currentColor at any size. */
    const DEEPSEEK_TAIL_MASK = 'data:image/png;base64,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';
    const KIMI_MARK_DOT = "M21.846 0a1.923 1.923 0 110 3.846H20.15a.226.226 0 01-.227-.226V1.923C19.923.861 20.784 0 21.846 0z";
    const KIMI_MARK_BODY = "M11.065 11.199l7.257-7.2c.137-.136.06-.41-.116-.41H14.3a.164.164 0 00-.117.051l-7.82 7.756c-.122.12-.302.013-.302-.179V3.82c0-.127-.083-.23-.185-.23H3.186c-.103 0-.186.103-.186.23V19.77c0 .128.083.23.186.23h2.69c.103 0 .186-.102.186-.23v-3.25c0-.069.025-.135.069-.178l2.424-2.406a.158.158 0 01.205-.023l6.484 4.772a7.677 7.677 0 003.453 1.283c.108.012.2-.095.2-.23v-3.06c0-.117-.07-.212-.164-.227a5.028 5.028 0 01-2.027-.807l-5.613-4.064c-.117-.078-.132-.279-.028-.381z";

    /**
     * 14px brand mark matching the icon slot of the neighbouring host pills.
     * `outline` draws the same geometry as a rounded line instead of a solid silhouette.
     */
    function BrandIcon(props) {
      const size = props.size === undefined ? 14 : props.size;
      if (typeof props.mask === 'string') {
        const url = 'url("' + props.mask + '")';
        return h('span', {
          className: 'kq_mask',
          'aria-hidden': true,
          style: { width: size + 'px', height: size + 'px', maskImage: url, WebkitMaskImage: url },
        });
      }
      return h(
        'svg',
        {
          viewBox: props.viewBox,
          width: size,
          height: size,
          'aria-hidden': true,
          focusable: 'false',
          className: 'kq_mark',
        },
        props.paths.map((d, index) =>
          h('path', props.outline === true
            ? {
              key: index,
              d,
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: props.strokeWidth === undefined ? 1.9 : props.strokeWidth,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            }
            : { key: index, d, fill: 'currentColor' })),
      );
    }

    /** 12px hourglass preceding the reset countdown; inherits the muted `kq_cd` colour. */
    function HourglassIcon() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 12, height: 12, 'aria-hidden': true, focusable: 'false' },
        // Sand: two solid triangles make the glyph readable at 12px.
        h('path', { d: 'M5.4 3.4h5.2L8 7.1z', fill: 'currentColor' }),
        h('path', { d: 'M8 8.9 10.6 12.6H5.4z', fill: 'currentColor' }),
        // Frame and glass outline.
        h('path', {
          d: 'M3.8 2.2h8.4M3.8 13.8h8.4M4.9 2.2v1.7c0 1.5 1.4 2.8 3.1 4.1-1.7 1.3-3.1 2.6-3.1 4.1v1.7M11.1 2.2v1.7c0 1.5-1.4 2.8-3.1 4.1 1.7 1.3 3.1 2.6 3.1 4.1v1.7',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      );
    }

    /** Whether this window carries an inline countdown under the current CONFIG. */
    function countsDown(id) {
      return CONFIG.countdown === 'both' || (CONFIG.countdown === 'fiveh' && id === 'fiveh');
    }

    /** Severity of a reading, using the official Kimi Code app thresholds. */
    function toneOf(win) {
      if (!CONFIG.tone || win === null || typeof win.usedPercent !== 'number') return null;
      if (win.usedPercent >= CONFIG.dangerAt) return 'danger';
      if (win.usedPercent >= CONFIG.warnAt) return 'warn';
      return null;
    }

    /** One window segment: `5h 100%` plus the hourglass countdown when the reset is known. */
    function WindowSegment(props) {
      const { t, id, state, nowMs } = props;
      const win = windowOf(state, id);
      const percent = percentText(win === null ? null : win.usedPercent);
      const prefix = CONFIG.showLabels ? t(id === 'fiveh' ? 'fiveHour' : 'week') + ' ' : '';
      const reset = win !== null && countsDown(id) ? resetInText(t, win.resetsAt, nowMs) : null;
      const tone = toneOf(win);
      const children = [h('span', { key: 'reading' }, prefix + percent)];
      if (reset !== null) {
        children.push(
          h(
            'span',
            { className: 'kq_cd', key: 'countdown' },
            h(HourglassIcon, { key: 'hourglass' }),
            h('span', { key: 'duration' }, reset),
          ),
        );
      }
      return h(
        'span',
        { className: 'kq_seg', ...(tone === null ? {} : { 'data-tone': tone }) },
        children,
      );
    }

    /**
     * One compact reading, mirroring the host pill: anchor > pill > [icon, label[5h segment, sep, week segment]].
     * Always renders (even while loading), so the dock row keeps its single-reading height.
     */
    function KimiQuota(props) {
      const t = typeof props.t === 'function' ? props.t : boundT;
      const state = useQuota();
      const nowMs = Date.now();
      const title = detailText(t, 'fiveh', state, nowMs) + ' \u00b7 ' + detailText(t, 'week', state, nowMs);
      return h(
        'span',
        {
          className: 'kq_anchor',
          'data-kimi-quota': '',
          'data-composer-stat': CONFIG.id,
          ...(CONFIG.tone && CONFIG.tonePalette !== 'strong' ? { 'data-palette': CONFIG.tonePalette } : {}),
          'aria-live': 'off',
        },
        h(
          'span',
          { className: 'kq_pill', title, 'aria-label': title },
          CONFIG.icon ? h(BrandIcon, { key: 'icon', viewBox: '0 0 24 24', paths: [KIMI_MARK_DOT, KIMI_MARK_BODY] }) : null,
          h(
            'span',
            { className: 'kq_label', key: 'label' },
            h(WindowSegment, { key: 'fiveh', t, id: 'fiveh', state, nowMs }),
            h('span', { className: 'kq_sep', 'aria-hidden': true, key: 'sep' }, '\u00b7'),
            h(WindowSegment, { key: 'week', t, id: 'week', state, nowMs }),
          ),
        ),
      );
    }

    /** "¥12.34" / "$12.34"; null when the host has no usable wallet. */
    function moneyText(info) {
      if (info === null || info === undefined || typeof info.balance !== 'string') return null;
      const value = Number(info.balance);
      if (!Number.isFinite(value)) return null;
      return (info.currency === 'USD' ? '$' : '¥') + value.toFixed(2);
    }

    /**
     * DeepSeek Platform balance pill, immediately left of the Kimi quota pill, with the same
     * anchor/pill markup and typography as the host pills and the whale mark in currentColor.
     */
    function DeepseekBalance(props) {
      const t = typeof props.t === 'function' ? props.t : boundT;
      const state = useQuota();
      const info = state.deepseek === undefined ? null : state.deepseek;
      const amount = moneyText(info);
      const bonusText =
        info !== null && typeof info.bonus === 'string' && Number.isFinite(Number(info.bonus)) && Number(info.bonus) !== 0
          ? moneyText({ currency: info.currency, balance: info.bonus })
          : null;
      const title =
        amount === null
          ? t(info !== null && info.error === 'signed-out' ? 'deepseekSignedOut' : 'deepseekFailed')
          : t('deepseekName') + ' ' + amount +
            (bonusText === null ? '' : t('deepseekBonus', { amount: bonusText }));
      return h(
        'span',
        {
          className: 'kq_anchor',
          'data-kimi-quota-balance': '',
          'data-composer-stat': 'deepseek-balance',
          'aria-live': 'off',
        },
        h(
          'span',
          { className: 'kq_pill', title, 'aria-label': title },
          CONFIG.icon ? h(BrandIcon, { key: 'icon', mask: DEEPSEEK_TAIL_MASK }) : null,
          h('span', { className: 'kq_label', key: 'amount' }, amount === null ? CONFIG.unknown : amount),
        ),
      );
    }
    //#endregion

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        // Styles: one scoped <style> tag owned by this plugin's effect (same seam the host uses).
        ctx.effect(() => {
          if (typeof document === 'undefined') return () => {};
          const tag = document.createElement('style');
          tag.dataset.plugin = '@local/kimi-quota';
          tag.dataset.pluginCss = '@local/kimi-quota/KimiQuota.css';
          tag.textContent = CSS;
          document.head.appendChild(tag);
          return () => {
            tag.remove();
          };
        }, '@local/kimi-quota: styles');

        // Typed dictionaries for the pill's copy; slot-rendered text follows locale switches.
        ctx.effect(
          () => ctx.locale.register(NS, { zh, en }),
          '@local/kimi-quota: dictionaries',
        );
        boundT = ctx.locale.bind(NS);

        // The dock list slot: negative orders keep both pills left of `activity` (0); the
        // balance pill is the outer one and the quota pill sits between it and the host pills.
        ctx.slots.inject('conversation.composer.dock', function* () {
          yield ctx.slots.register(
            {
              name: 'conversation.composer.dock',
              id: 'deepseek-balance',
              order: CONFIG.balanceOrder,
              locale: NS,
              inject: () => ({ t: boundT }),
            },
            DeepseekBalance,
          );
          yield ctx.slots.register(
            {
              name: 'conversation.composer.dock',
              id: CONFIG.id,
              order: CONFIG.order,
              locale: NS,
              inject: () => ({ t: boundT }),
            },
            KimiQuota,
          );
        });
      },
    };
  },
});
