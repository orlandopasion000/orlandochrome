/*!
 * OVPJ Seasonal Winter Engine — Antigravity-Inspired Snowfall, Organic Snowdrifts & Corner Frost
 * Zero-dependency, HiDPI pre-baked sprites (zero shadowBlur), auto-pauses in background & arcade games.
 * Shared across orlandopasion000.github.io, OrlandoRecharge, OrlandoChrome, Orlando Timer, and OrlandoVault.
 */
(function () {
  'use strict';

  if (window.__OVPJ_SEASONAL_SNOW_INIT__) return;
  window.__OVPJ_SEASONAL_SNOW_INIT__ = true;

  var STORAGE_KEY = 'ovpj_seasonal_snow_hidden';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var MAX_CAPS = 10;

  var reducedMotionMQ = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  function detectAppId() {
    var cur = document.currentScript;
    if (cur && cur.getAttribute('data-seasonal-app')) {
      return cur.getAttribute('data-seasonal-app');
    }
    var scripts = document.querySelectorAll('script[data-seasonal-app]');
    if (scripts.length) {
      return scripts[scripts.length - 1].getAttribute('data-seasonal-app');
    }
    var p = (window.location && window.location.pathname ? window.location.pathname : '').toLowerCase();
    if (p.indexOf('orlandorecharge') !== -1) return 'recharge';
    if (p.indexOf('orlandochrome') !== -1) return 'chrome';
    if (p.indexOf('orlandotimer') !== -1) return 'timer';
    if (p.indexOf('orlandovault') !== -1) return 'vault';
    return 'portfolio';
  }

  var APP_ID = detectAppId();

  var APP_CONFIGS = {
    portfolio: {
      capZIndex: 40,
      topClipSelector: 'nav.nav',
      targets: [
        { selector: '.stats-bar', primary: true, max: 1 },
        { selector: '.hub-card', primary: false, max: 5 },
        { selector: '.exp-card', primary: false, max: 4 }
      ]
    },
    recharge: {
      capZIndex: 35,
      topClipSelector: null,
      targets: [
        { selector: '#controlsConsole', primary: true, max: 1 },
        { selector: '#ritualCard', primary: true, max: 1 },
        { selector: '#yirumaPianoCard', primary: false, max: 1 },
        { selector: '#appDistSection', primary: false, max: 1 },
        { selector: '#list > li.cur, #list > li.next-up', primary: false, max: 2 }
      ]
    },
    chrome: {
      capZIndex: 35,
      topClipSelector: 'header.app-topbar',
      targets: [
        { selector: '.composer-input-wrap', primary: true, max: 1 },
        { selector: '.welcome-card, .empty-state-card, .chat-empty-state', primary: true, max: 1 }
      ]
    },
    timer: {
      capZIndex: 35,
      topClipSelector: null,
      targets: [
        { selector: '.customization-cockpit', primary: true, max: 1 },
        { selector: '#panel-timer.active .timer-inputs-wrapper', primary: true, max: 1 },
        { selector: '#panel-alarm.active .alarm-create-card', primary: true, max: 1 },
        { selector: '#whisperFlowStudio.is-open, #whisperFlowStudio[aria-hidden="false"]', primary: true, max: 1 },
        { selector: '#funMicroCockpit.is-open, #funMicroCockpit.open, #funMicroCockpit.active', primary: false, max: 1 }
      ]
    },
    vault: {
      capZIndex: 35,
      lockCapZIndex: 100001,
      topClipSelector: 'header.vault-topbar',
      lockTargets: [
        { selector: '#vaultGateCard:not(.google-signin-only)', primary: true, max: 1 },
        { selector: '#vaultGateCard.google-signin-only .btn-google-vault-signin', primary: false, max: 1, lightSurface: true }
      ],
      targets: [
        { selector: '#vaultViewSubbar', primary: true, max: 1 },
        { selector: '.vault-card-compact.is-priority-pinned', primary: false, max: 4 },
        { selector: '#cardHoloQr, #cardSheetSync', primary: false, max: 2 }
      ]
    }
  };

  function getHiddenPref() {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function setHiddenPref(hidden) {
    try {
      if (hidden) {
        window.localStorage.setItem(STORAGE_KEY, '1');
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {}
  }

  function detectLightTheme() {
    var b = document.body;
    if (!b) return false;
    var appTheme = (b.getAttribute('data-app-theme') || '').toLowerCase();
    var clockTheme = (b.getAttribute('data-clock-theme') || '').toLowerCase();
    if (
      appTheme === 'minimal-white' ||
      appTheme === 'pure-white' ||
      clockTheme === 'minimal-white' ||
      clockTheme === 'pure-white'
    ) {
      return true;
    }
    return false;
  }

  function isVaultLocked() {
    if (APP_ID !== 'vault') return false;
    var overlay = document.getElementById('vaultLockOverlay');
    if (!overlay) return false;
    if (overlay.classList.contains('unlocked')) return false;
    var cs = window.getComputedStyle(overlay);
    return cs.display !== 'none' && parseFloat(cs.opacity || '1') > 0.05;
  }

  function isBlockingGameOrModalActive() {
    var b = document.body;
    if (!b) return false;
    // Active full-screen arcade games: pause snow completely for native 60/120fps gameplay
    if (b.classList.contains('arcade-active') || b.classList.contains('universe-game-active')) {
      return true;
    }
    var cgModal = document.getElementById('chromeGameModal');
    if (cgModal && cgModal.classList.contains('active')) {
      return true;
    }
    var qDiv = document.getElementById('quantumDivisorOverlay') || document.querySelector('.quantum-divisor-overlay');
    if (qDiv) {
      var qcs = window.getComputedStyle(qDiv);
      if (qcs.display !== 'none' && qcs.visibility !== 'hidden' && parseFloat(qcs.opacity || '1') > 0.1) {
        return true;
      }
    }
    var qGame = document.getElementById('quantumGameOverlay');
    if (qGame && qGame.classList.contains('active')) {
      return true;
    }
    return false;
  }

  function isOverlayModalOpen() {
    // Check if an interactive modal backdrop is covering normal page cards
    var selectors = [
      '.cmd-palette-backdrop.open',
      '.cmd-palette-backdrop.active',
      '.cmd-palette-modal.open',
      '.cmd-palette-modal.active',
      '.spotlight-backdrop.open',
      '.spotlight-backdrop.active',
      '.modal-backdrop.open',
      '.modal-backdrop.active',
      '.modal-wrap.show',
      '.modal-wrap.open',
      '.holo-vault-modal.open',
      '.holo-vault-modal.active',
      '.ot-qr-modal-backdrop.open',
      '.ot-qr-modal-backdrop.active',
      '.mobile-menu.open',
      '#rest.show'
    ];
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el) {
        var cs = window.getComputedStyle(el);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.1) {
          return true;
        }
      }
    }
    return false;
  }

  function hashString(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0;
    }
    return Math.abs(h >>> 0);
  }

  function createSeededRand(seed) {
    var s = (seed || 1337) % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  // Generate organic snowdrift cap + delicate inner corner frost SVG matching Antigravity's aesthetic
  function buildCapSvgMarkup(w, h, rTL, rTR, seed, isPrimary, isLight) {
    var padTop = 10;
    var frostH = Math.max(12, Math.min(h, 54));
    var totalH = padTop + frostH;
    var uid = 'ovpj-sn-' + seed + '-' + Math.round(w);

    var maxR = Math.min(h * 0.5, w * 0.25, 28);
    var leftR = Math.max(0, Math.min(rTL, maxR));
    var rightR = Math.max(0, Math.min(rTR, maxR));
    var isPillL = leftR >= h * 0.36;
    var isPillR = rightR >= h * 0.36;

    // Where the snow ridge starts and ends along the top rim (snug on pill roofs, curved on rounded cards)
    var startX = isPillL ? Math.max(4, leftR * 0.88) : Math.max(2, leftR * 0.36);
    var endX = w - (isPillR ? Math.max(4, rightR * 0.88) : Math.max(2, rightR * 0.36));
    var span = Math.max(24, endX - startX);

    var rand = createSeededRand(seed);
    var segCount = Math.max(12, Math.min(48, Math.round(span / 22)));
    var phase1 = rand() * Math.PI * 2;
    var phase2 = rand() * Math.PI * 2;
    var phase3 = rand() * Math.PI * 2;
    var peakScale = isPrimary ? 1.0 : 0.84;

    var topPts = [];
    var botPts = [];

    for (var i = 0; i <= segCount; i++) {
      var t = i / segCount;
      var x = startX + t * span;

      // Smooth cosine-tapered envelope at left & right edges so snow melts organically onto rounded corners
      var edgeDist = Math.min(t, 1 - t);
      var edgeFactor = Math.min(1, edgeDist / 0.085);
      edgeFactor = edgeFactor * edgeFactor * (3 - 2 * edgeFactor);

      // Multi-octave organic pillowy drift profile
      var wave =
        Math.sin(t * Math.PI * (3.2 + (seed % 3)) + phase1) * 0.34 +
        Math.sin(t * Math.PI * (7.5 + (seed % 5)) + phase2) * 0.28 +
        Math.sin(t * Math.PI * (14.0 + (seed % 7)) + phase3) * 0.16 +
        (rand() - 0.5) * 0.22;

      var ridgeHeight = (2.9 + (wave + 0.65) * 2.45) * peakScale * edgeFactor;
      ridgeHeight = Math.max(0.4, Math.min(8.2, ridgeHeight));

      // Slight downward dip at the very tips to follow the curved top corner
      var cornerDrop = (1 - edgeFactor) * Math.min(3.5, (t < 0.5 ? leftR : rightR) * 0.16);
      var yTop = padTop - ridgeHeight + cornerDrop;

      // Soft slightly uneven lower overhang hugging the top border
      var overhang = (0.85 + Math.sin(t * Math.PI * 9.0 + phase2) * 0.45 + rand() * 0.35) * edgeFactor;
      var yBot = padTop + overhang + cornerDrop;

      topPts.push([x, yTop]);
      botPts.push([x, yBot]);
    }

    function smoothOpenPath(pts, reverse) {
      var arr = reverse ? pts.slice().reverse() : pts;
      var d = '';
      for (var k = 0; k < arr.length - 1; k++) {
        var p0 = arr[k];
        var p1 = arr[k + 1];
        var mx = (p0[0] + p1[0]) * 0.5;
        var my = (p0[1] + p1[1]) * 0.5;
        if (k === 0) {
          d += ' L ' + p0[0].toFixed(1) + ' ' + p0[1].toFixed(1);
        }
        d += ' Q ' + p0[0].toFixed(1) + ' ' + p0[1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1);
      }
      var last = arr[arr.length - 1];
      d += ' L ' + last[0].toFixed(1) + ' ' + last[1].toFixed(1);
      return d;
    }

    // Closed organic snowdrift silhouette
    var topStart = topPts[0];
    var driftD = 'M ' + topStart[0].toFixed(1) + ' ' + (padTop + 1.2).toFixed(1);
    driftD += smoothOpenPath(topPts, false);
    var botEnd = botPts[botPts.length - 1];
    driftD += ' Q ' + (botEnd[0] + 1.5).toFixed(1) + ' ' + (padTop + 1.0).toFixed(1) + ' ' + botEnd[0].toFixed(1) + ' ' + botEnd[1].toFixed(1);
    driftD += smoothOpenPath(botPts, true);
    driftD += ' Z';

    // Top specular highlight path
    var specD = 'M ' + topStart[0].toFixed(1) + ' ' + topStart[1].toFixed(1) + smoothOpenPath(topPts, false).replace(/^ L [^ ]+ [^ ]+/, '');

    // Rounded box clip path for inner corner frost cracks (starting at y = padTop)
    var crL = leftR;
    var crR = rightR;
    var boxClipD =
      'M ' + crL.toFixed(1) + ' ' + padTop +
      ' L ' + (w - crR).toFixed(1) + ' ' + padTop +
      ' Q ' + w.toFixed(1) + ' ' + padTop + ' ' + w.toFixed(1) + ' ' + (padTop + crR).toFixed(1) +
      ' L ' + w.toFixed(1) + ' ' + totalH.toFixed(1) +
      ' L 0 ' + totalH.toFixed(1) +
      ' L 0 ' + (padTop + crL).toFixed(1) +
      ' Q 0 ' + padTop + ' ' + crL.toFixed(1) + ' ' + padTop + ' Z';

    // Delicate inner crystalline frost filigree on taller rounded cards (skip compact pill bars & bright white buttons)
    var frostMarkup = '';
    if (w >= 180 && h >= 48 && !isPillL && !isPillR && !isLight) {
      var frColor = isLight ? 'rgba(110, 155, 205, 0.34)' : 'rgba(226, 240, 255, 0.34)';
      var frSubColor = isLight ? 'rgba(120, 165, 215, 0.22)' : 'rgba(214, 234, 255, 0.20)';
      var glazeStart = isLight ? 'rgba(147, 197, 253, 0.14)' : 'rgba(220, 238, 255, 0.11)';
      var rx = w - 1;
      var ry = padTop + 1;
      var reach = Math.min(isPrimary ? 88 : 58, w * 0.26);
      var drop = Math.min(isPrimary ? 40 : 28, frostH - 4);

      frostMarkup =
        '<defs>' +
        '<clipPath id="' + uid + '-clip"><path d="' + boxClipD + '"/></clipPath>' +
        '<radialGradient id="' + uid + '-fgr" cx="98%" cy="4%" r="96%">' +
        '<stop offset="0%" stop-color="' + glazeStart + '"/>' +
        '<stop offset="55%" stop-color="' + (isLight ? 'rgba(147,197,253,0.04)' : 'rgba(210,232,255,0.03)') + '"/>' +
        '<stop offset="100%" stop-color="rgba(255,255,255,0)"/>' +
        '</radialGradient>' +
        '<radialGradient id="' + uid + '-fgl" cx="2%" cy="4%" r="95%">' +
        '<stop offset="0%" stop-color="' + (isLight ? 'rgba(147,197,253,0.10)' : 'rgba(220,238,255,0.075)') + '"/>' +
        '<stop offset="100%" stop-color="rgba(255,255,255,0)"/>' +
        '</radialGradient>' +
        '</defs>' +
        '<g clip-path="url(#' + uid + '-clip)">' +
        // Top-right icy glaze + branching hairline frost fractures
        '<rect x="' + (w - reach - 12).toFixed(1) + '" y="' + padTop + '" width="' + (reach + 14).toFixed(1) + '" height="' + (drop + 10).toFixed(1) + '" fill="url(#' + uid + '-fgr)"/>' +
        '<g fill="none" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M ' + rx.toFixed(1) + ' ' + (ry + 3).toFixed(1) +
          ' L ' + (rx - reach * 0.22).toFixed(1) + ' ' + (ry + drop * 0.26).toFixed(1) +
          ' L ' + (rx - reach * 0.44).toFixed(1) + ' ' + (ry + drop * 0.42).toFixed(1) +
          ' L ' + (rx - reach * 0.68).toFixed(1) + ' ' + (ry + drop * 0.68).toFixed(1) +
          '" stroke="' + frColor + '" stroke-width="0.72"/>' +
        '<path d="M ' + (rx - reach * 0.14).toFixed(1) + ' ' + (ry + 0.5).toFixed(1) +
          ' L ' + (rx - reach * 0.34).toFixed(1) + ' ' + (ry + drop * 0.18).toFixed(1) +
          ' L ' + (rx - reach * 0.64).toFixed(1) + ' ' + (ry + drop * 0.22).toFixed(1) +
          ' L ' + (rx - reach * 0.92).toFixed(1) + ' ' + (ry + drop * 0.36).toFixed(1) +
          '" stroke="' + frSubColor + '" stroke-width="0.6"/>' +
        '<path d="M ' + (rx - reach * 0.22).toFixed(1) + ' ' + (ry + drop * 0.26).toFixed(1) +
          ' L ' + (rx - reach * 0.16).toFixed(1) + ' ' + (ry + drop * 0.62).toFixed(1) +
          ' L ' + (rx - reach * 0.26).toFixed(1) + ' ' + (ry + drop * 0.92).toFixed(1) +
          '" stroke="' + frSubColor + '" stroke-width="0.55"/>' +
        '<path d="M ' + (rx - reach * 0.44).toFixed(1) + ' ' + (ry + drop * 0.42).toFixed(1) +
          ' L ' + (rx - reach * 0.36).toFixed(1) + ' ' + (ry + drop * 0.66).toFixed(1) +
          ' M ' + (rx - reach * 0.34).toFixed(1) + ' ' + (ry + drop * 0.18).toFixed(1) +
          ' L ' + (rx - reach * 0.50).toFixed(1) + ' ' + (ry + drop * 0.08).toFixed(1) +
          ' M ' + (rx - reach * 0.06).toFixed(1) + ' ' + (ry + drop * 0.34).toFixed(1) +
          ' L ' + (rx - reach * 0.02).toFixed(1) + ' ' + (ry + drop * 0.78).toFixed(1) +
          '" stroke="' + frSubColor + '" stroke-width="0.48"/>' +
        // Subtle balanced top-left frost whisper
        '<rect x="0" y="' + padTop + '" width="' + (reach * 0.62).toFixed(1) + '" height="' + (drop * 0.72).toFixed(1) + '" fill="url(#' + uid + '-fgl)"/>' +
        '<path d="M 1 ' + (ry + 3).toFixed(1) +
          ' L ' + (reach * 0.18).toFixed(1) + ' ' + (ry + drop * 0.24).toFixed(1) +
          ' L ' + (reach * 0.42).toFixed(1) + ' ' + (ry + drop * 0.34).toFixed(1) +
          ' M ' + (reach * 0.18).toFixed(1) + ' ' + (ry + drop * 0.24).toFixed(1) +
          ' L ' + (reach * 0.12).toFixed(1) + ' ' + (ry + drop * 0.56).toFixed(1) +
          '" stroke="' + frSubColor + '" stroke-width="0.52" opacity="0.72"/>' +
        '</g></g>';
    }

    var gradStops = isLight
      ? '<stop offset="0%" stop-color="#ffffff"/>' +
        '<stop offset="52%" stop-color="#e5f1fc"/>' +
        '<stop offset="100%" stop-color="#adc8e8"/>'
      : '<stop offset="0%" stop-color="#ffffff"/>' +
        '<stop offset="48%" stop-color="#eff6ff"/>' +
        '<stop offset="84%" stop-color="#d2e2f5"/>' +
        '<stop offset="100%" stop-color="#afc8e4"/>';

    var contactStroke = isLight ? 'rgba(98, 140, 188, 0.38)' : 'rgba(15, 23, 42, 0.34)';
    var highlightStroke = isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.88)';

    return (
      '<svg xmlns="' + SVG_NS + '" width="' + w.toFixed(1) + '" height="' + totalH.toFixed(1) + '" viewBox="0 0 ' + w.toFixed(1) + ' ' + totalH.toFixed(1) + '" fill="none">' +
      '<defs>' +
      '<linearGradient id="' + uid + '-g" x1="0" y1="0" x2="0" y2="1">' + gradStops + '</linearGradient>' +
      '</defs>' +
      frostMarkup +
      // Whisper-soft contact edge + main snowdrift ridge
      '<path d="' + driftD + '" fill="url(#' + uid + '-g)" stroke="' + contactStroke + '" stroke-width="0.6" stroke-linejoin="round"/>' +
      '<path d="' + specD + '" stroke="' + highlightStroke + '" stroke-width="0.85" stroke-linecap="round" opacity="0.85"/>' +
      '</svg>'
    );
  }

  function injectStyles() {
    if (document.getElementById('ovpj-seasonal-snow-style')) return;
    var style = document.createElement('style');
    style.id = 'ovpj-seasonal-snow-style';
    style.textContent = [
      '#ovpj-snow-canvas {',
      '  position: fixed;',
      '  inset: 0;',
      '  width: 100vw;',
      '  height: 100vh;',
      '  pointer-events: none;',
      '  z-index: 2147483000;',
      '  transition: opacity 0.42s cubic-bezier(0.16, 1, 0.3, 1);',
      '  will-change: opacity;',
      '}',
      '#ovpj-snow-canvas.is-hidden, #ovpj-snow-canvas.is-suspended {',
      '  opacity: 0 !important;',
      '}',
      '#ovpj-snow-caps {',
      '  position: fixed;',
      '  inset: 0;',
      '  width: 100vw;',
      '  height: 100vh;',
      '  pointer-events: none;',
      '  overflow: hidden;',
      '  z-index: 35;',
      '  transition: opacity 0.42s cubic-bezier(0.16, 1, 0.3, 1);',
      '}',
      '#ovpj-snow-caps.is-hidden, #ovpj-snow-caps.is-suspended {',
      '  opacity: 0 !important;',
      '}',
      '.ovpj-snow-cap {',
      '  position: fixed;',
      '  top: 0;',
      '  left: 0;',
      '  pointer-events: none;',
      '  will-change: transform, opacity;',
      '  transform-origin: center 10px;',
      '  animation: ovpjSnowSettle 0.85s cubic-bezier(0.16, 1, 0.3, 1) both;',
      '}',
      '.ovpj-snow-cap svg {',
      '  display: block;',
      '  overflow: visible;',
      '}',
      '@keyframes ovpjSnowSettle {',
      '  0% { opacity: 0; }',
      '  100% { opacity: 1; }',
      '}',
      '#ovpj-snow-toggle {',
      '  position: fixed;',
      '  right: 20px;',
      '  bottom: 18px;',
      '  z-index: 2147483002;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 7px;',
      '  height: 32px;',
      '  padding: 0 12px 0 14px;',
      '  border-radius: 9999px;',
      '  background: rgba(16, 18, 22, 0.80);',
      '  color: rgba(242, 245, 250, 0.92);',
      '  border: 1px solid rgba(255, 255, 255, 0.14);',
      '  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.06);',
      '  backdrop-filter: blur(12px) saturate(140%);',
      '  -webkit-backdrop-filter: blur(12px) saturate(140%);',
      '  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;',
      '  font-size: 12.5px;',
      '  font-weight: 500;',
      '  line-height: 1;',
      '  letter-spacing: 0.01em;',
      '  cursor: pointer;',
      '  user-select: none;',
      '  -webkit-tap-highlight-color: transparent;',
      '  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease, opacity 0.28s ease, transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), right 0.28s cubic-bezier(0.16, 1, 0.3, 1), bottom 0.28s cubic-bezier(0.16, 1, 0.3, 1), width 0.24s ease, padding 0.24s ease;',
      '}',
      '#ovpj-snow-toggle:hover {',
      '  background: rgba(26, 30, 38, 0.94);',
      '  border-color: rgba(255, 255, 255, 0.26);',
      '  color: #ffffff;',
      '  transform: translateY(-1px);',
      '}',
      '#ovpj-snow-toggle:active {',
      '  transform: translateY(0) scale(0.97);',
      '}',
      '#ovpj-snow-toggle.is-light-theme {',
      '  background: rgba(255, 255, 255, 0.84);',
      '  color: rgba(22, 32, 48, 0.90);',
      '  border-color: rgba(15, 23, 42, 0.14);',
      '  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.12);',
      '}',
      '#ovpj-snow-toggle.is-light-theme:hover {',
      '  background: rgba(255, 255, 255, 0.96);',
      '  border-color: rgba(15, 23, 42, 0.24);',
      '  color: #0f172a;',
      '}',
      '#ovpj-snow-toggle.is-hidden-state {',
      '  width: 32px;',
      '  height: 32px;',
      '  padding: 0;',
      '  gap: 0;',
      '  opacity: 0.46;',
      '}',
      '#ovpj-snow-toggle.is-hidden-state:hover {',
      '  opacity: 0.96;',
      '}',
      '#ovpj-snow-toggle.is-suspended {',
      '  opacity: 0 !important;',
      '  pointer-events: none !important;',
      '}',
      '#ovpj-snow-toggle .ovpj-st-x {',
      '  opacity: 0.78;',
      '  transition: opacity 0.15s ease;',
      '  flex-shrink: 0;',
      '}',
      '#ovpj-snow-toggle:hover .ovpj-st-x {',
      '  opacity: 1;',
      '}',
      '@media (max-width: 640px) {',
      '  #ovpj-snow-toggle {',
      '    right: 12px;',
      '    bottom: max(12px, env(safe-area-inset-bottom, 12px));',
      '    height: 30px;',
      '    padding: 0 10px 0 12px;',
      '    font-size: 11.5px;',
      '  }',
      '  #ovpj-snow-toggle.is-hidden-state {',
      '    width: 30px;',
      '    height: 30px;',
      '    padding: 0;',
      '  }',
      '}',
      '@media print {',
      '  #ovpj-snow-canvas, #ovpj-snow-caps, #ovpj-snow-toggle { display: none !important; }',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function createFlakeSprite(radiusPx, innerColor, midColor, outerColor) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var size = Math.ceil((radiusPx * 2 + 4) * dpr);
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var g = c.getContext('2d');
    var half = size / 2;
    var grad = g.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.42, midColor);
    grad.addColorStop(1, outerColor);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(half, half, half, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  function init() {
    if (!document.body) return;
    injectStyles();

    var isHidden = getHiddenPref();
    var isSuspended = false;
    var isLight = detectLightTheme();

    // 1. Canvas Layer
    var canvas = document.createElement('canvas');
    canvas.id = 'ovpj-snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d', { alpha: true });

    // 2. Organic Snowdrift & Corner Frost Overlay Layer
    var capsHost = document.createElement('div');
    capsHost.id = 'ovpj-snow-caps';
    capsHost.setAttribute('aria-hidden', 'true');
    document.body.appendChild(capsHost);

    // 3. Signature "Hide snow ×" Floating Pill Button
    var toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = 'ovpj-snow-toggle';
    document.body.appendChild(toggleBtn);

    var X_ICON =
      '<svg class="ovpj-st-x" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">' +
      '<line x1="2.5" y1="2.5" x2="9.5" y2="9.5"/>' +
      '<line x1="9.5" y1="2.5" x2="2.5" y2="9.5"/>' +
      '</svg>';

    var FLAKE_ICON =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<line x1="12" y1="2" x2="12" y2="22"/>' +
      '<line x1="2" y1="12" x2="22" y2="12"/>' +
      '<line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>' +
      '<line x1="19.07" y1="4.93" x2="4.93" y2="19.07"/>' +
      '</svg>';

    function renderToggleButton() {
      toggleBtn.classList.toggle('is-hidden-state', isHidden);
      toggleBtn.classList.toggle('is-light-theme', isLight);
      if (isHidden) {
        toggleBtn.innerHTML = FLAKE_ICON;
        toggleBtn.setAttribute('aria-label', 'Show snow');
        toggleBtn.title = 'Show snow';
      } else {
        toggleBtn.innerHTML = '<span>Hide snow</span>' + X_ICON;
        toggleBtn.setAttribute('aria-label', 'Hide snow');
        toggleBtn.title = 'Hide seasonal snow';
      }
    }

    // Pre-baked HiDPI sprites (dark theme & light theme sets)
    var spritesDark = [
      createFlakeSprite(3, 'rgba(255,255,255,0.98)', 'rgba(232,243,255,0.52)', 'rgba(220,238,255,0)'),
      createFlakeSprite(5, 'rgba(255,255,255,0.95)', 'rgba(218,236,255,0.44)', 'rgba(205,230,255,0)'),
      createFlakeSprite(7, 'rgba(255,255,255,1.0)', 'rgba(226,242,255,0.55)', 'rgba(210,235,255,0)')
    ];
    var spritesLight = [
      createFlakeSprite(3, 'rgba(130,175,222,0.92)', 'rgba(155,196,238,0.46)', 'rgba(180,215,248,0)'),
      createFlakeSprite(5, 'rgba(115,165,218,0.90)', 'rgba(148,192,236,0.42)', 'rgba(175,212,248,0)'),
      createFlakeSprite(7, 'rgba(105,158,215,0.95)', 'rgba(142,188,235,0.48)', 'rgba(170,210,248,0)')
    ];
    // Luminous white snow with subtle cool-slate edge contrast for bright photo lock screens
    var spritesPhoto = [
      createFlakeSprite(3.4, 'rgba(255,255,255,1.0)', 'rgba(220,235,250,0.68)', 'rgba(100,130,165,0)'),
      createFlakeSprite(5.4, 'rgba(255,255,255,1.0)', 'rgba(210,230,248,0.62)', 'rgba(90,120,158,0)'),
      createFlakeSprite(7.4, 'rgba(255,255,255,1.0)', 'rgba(224,240,255,0.70)', 'rgba(85,115,155,0)')
    ];

    // Flake pool
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var flakes = [];
    var activeCapRects = [];

    function computeFlakeCount() {
      var area = vw * vh;
      var base = Math.round(area / 21500);
      if (vw <= 640) return Math.max(28, Math.min(46, base));
      return Math.max(46, Math.min(86, base));
    }

    function spawnFlake(randomY) {
      var r = Math.random();
      var layer = r < 0.46 ? 0 : r < 0.83 ? 1 : 2;
      var radius, vy, baseAlpha, swayAmp, swayFreq;
      if (layer === 0) {
        radius = 0.85 + Math.random() * 0.7;
        vy = 11 + Math.random() * 13;
        baseAlpha = 0.16 + Math.random() * 0.22;
        swayAmp = 4 + Math.random() * 6;
        swayFreq = 0.35 + Math.random() * 0.35;
      } else if (layer === 1) {
        radius = 1.45 + Math.random() * 0.9;
        vy = 22 + Math.random() * 17;
        baseAlpha = 0.36 + Math.random() * 0.30;
        swayAmp = 7 + Math.random() * 10;
        swayFreq = 0.45 + Math.random() * 0.45;
      } else {
        radius = 2.15 + Math.random() * 1.25;
        vy = 34 + Math.random() * 22;
        baseAlpha = 0.64 + Math.random() * 0.30;
        swayAmp = 10 + Math.random() * 12;
        swayFreq = 0.55 + Math.random() * 0.5;
      }
      return {
        layer: layer,
        x: Math.random() * (vw + 40) - 20,
        y: randomY ? Math.random() * vh : -10 - Math.random() * 35,
        r: radius,
        vy: vy,
        vx: (Math.random() - 0.5) * 6,
        alpha: baseAlpha,
        fade: 1,
        settling: false,
        swayAmp: swayAmp,
        swayFreq: swayFreq,
        phase: Math.random() * Math.PI * 2,
        canSettle: Math.random() < 0.36
      };
    }

    function resizeCanvas() {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(vw * dpr));
      canvas.height = Math.max(1, Math.floor(vh * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var target = computeFlakeCount();
      while (flakes.length < target) flakes.push(spawnFlake(true));
      if (flakes.length > target) flakes.length = target;
    }

    // Tracked cap entries keyed by DOM Element
    var capMap = new Map();
    var capOrderSeed = 1;

    function clearAllCaps() {
      capMap.forEach(function (entry) {
        if (entry.node && entry.node.parentNode) {
          entry.node.parentNode.removeChild(entry.node);
        }
      });
      capMap.clear();
      activeCapRects = [];
    }

    function getTopClipBound() {
      var cfg = APP_CONFIGS[APP_ID] || APP_CONFIGS.portfolio;
      if (!cfg.topClipSelector) return 0;
      if (APP_ID === 'vault' && isVaultLocked()) return 0;
      var header = document.querySelector(cfg.topClipSelector);
      if (!header) return 0;
      var hr = header.getBoundingClientRect();
      if (hr.height > 0 && hr.top <= 4 && hr.bottom > 0 && hr.bottom < vh * 0.4) {
        return Math.ceil(hr.bottom);
      }
      return 0;
    }

    function positionTogglePill() {
      // Clear any dynamic inline overrides first
      var customRight = null;
      var customBottom = null;

      if (APP_ID === 'chrome') {
        // Stay cleanly above both the composer bar and the Quick Task templates bar (+ Template button)
        var bottomDockEls = document.querySelectorAll('.composer-bar, .quick-templates-bar, .mobile-thumb-actions');
        var highestTop = vh;
        var foundDock = false;
        for (var b = 0; b < bottomDockEls.length; b++) {
          var br = bottomDockEls[b].getBoundingClientRect();
          if (br.width > 120 && br.height > 18 && br.bottom > vh - 140 && br.top > vh * 0.45 && br.top < vh) {
            if (br.top < highestTop) highestTop = br.top;
            foundDock = true;
          }
        }
        if (foundDock) {
          customBottom = Math.round(vh - highestTop + 10) + 'px';
          customRight = (vw <= 640 ? 12 : 22) + 'px';
        }
      } else if (APP_ID === 'portfolio') {
        var toTop = document.querySelector('.to-top.show');
        if (toTop) {
          var tr = toTop.getBoundingClientRect();
          if (tr.width > 10 && tr.height > 10) {
            customRight = Math.round(vw - tr.left + 12) + 'px';
            customBottom = Math.round(vh - tr.bottom + (tr.height - 32) / 2) + 'px';
          }
        }
      } else if (APP_ID === 'vault' && !isVaultLocked()) {
        var mobileBar = document.querySelector('.mobile-thumb-bar');
        if (mobileBar) {
          var mcs = window.getComputedStyle(mobileBar);
          if (mcs.display !== 'none') {
            var mr = mobileBar.getBoundingClientRect();
            if (mr.height > 10 && mr.top < vh) {
              customBottom = Math.round(vh - mr.top + 10) + 'px';
              customRight = '14px';
            }
          }
        }
      }

      toggleBtn.style.right = customRight !== null ? customRight : '';
      toggleBtn.style.bottom = customBottom !== null ? customBottom : '';
    }

    function updateCaps() {
      positionTogglePill();

      var lightNow = detectLightTheme();
      if (lightNow !== isLight) {
        isLight = lightNow;
        renderToggleButton();
        // Force SVG rebuild for theme palette shift
        capMap.forEach(function (entry) {
          entry.lastKey = '';
        });
      }

      if (isHidden || isSuspended) {
        activeCapRects = [];
        return;
      }

      var cfg = APP_CONFIGS[APP_ID] || APP_CONFIGS.portfolio;
      var locked = isVaultLocked();

      // Adjust cap z-index cleanly (above lock overlay when Vault is locked, below navbars/modals otherwise)
      capsHost.style.zIndex = String(locked && cfg.lockCapZIndex ? cfg.lockCapZIndex : cfg.capZIndex);

      var topClip = getTopClipBound();
      if (topClip > 0) {
        capsHost.style.clipPath = 'inset(' + topClip + 'px 0px 0px 0px)';
      } else {
        capsHost.style.clipPath = '';
      }

      // Hide background caps cleanly when an overlay modal covers normal page cards
      if (!locked && isOverlayModalOpen()) {
        capMap.forEach(function (entry) {
          entry.node.style.display = 'none';
        });
        activeCapRects = [];
        return;
      }

      var targetSpecs = locked && cfg.lockTargets ? cfg.lockTargets : cfg.targets;
      var chosen = [];
      var seenEls = new Set();

      for (var s = 0; s < targetSpecs.length; s++) {
        var spec = targetSpecs[s];
        var matched;
        try {
          matched = document.querySelectorAll(spec.selector);
        } catch (e) {
          continue;
        }
        var addedForSpec = 0;
        for (var i = 0; i < matched.length; i++) {
          if (chosen.length >= MAX_CAPS || addedForSpec >= (spec.max || 3)) break;
          var el = matched[i];
          if (seenEls.has(el)) continue;

          var rect = el.getBoundingClientRect();
          if (rect.width < 110 || rect.height < 22) continue;
          if (rect.bottom <= topClip + 12 || rect.top >= vh - 8 || rect.right <= 8 || rect.left >= vw - 8) continue;
          // Skip cards whose top edge is clipped above header/viewport
          if (rect.top < topClip - 4) continue;

          var cs = window.getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          var op = parseFloat(cs.opacity || '1');
          if (op < 0.08) continue;

          seenEls.add(el);
          chosen.push({
            el: el,
            rect: rect,
            cs: cs,
            opacity: Math.max(0.76, Math.min(1, op)),
            primary: !!spec.primary,
            lightSurface: !!spec.lightSurface
          });
          addedForSpec++;
        }
      }

      // Remove stale caps
      capMap.forEach(function (entry, el) {
        if (!seenEls.has(el)) {
          if (entry.node && entry.node.parentNode) {
            entry.node.parentNode.removeChild(entry.node);
          }
          capMap.delete(el);
        }
      });

      var nextRects = [];

      for (var c = 0; c < chosen.length; c++) {
        var item = chosen[c];
        var el2 = item.el;
        var r = item.rect;
        var cs2 = item.cs;
        var rTL = parseFloat(cs2.borderTopLeftRadius) || 0;
        var rTR = parseFloat(cs2.borderTopRightRadius) || 0;

        var entry = capMap.get(el2);
        if (!entry) {
          var div = document.createElement('div');
          div.className = 'ovpj-snow-cap';
          capsHost.appendChild(div);
          var seedBase = (el2.id || el2.className || 'card') + '-' + (capOrderSeed++);
          entry = {
            node: div,
            seed: hashString(String(seedBase)),
            lastKey: ''
          };
          capMap.set(el2, entry);
        }

        var wRound = Math.round(r.width);
        var hRound = Math.min(54, Math.round(r.height));
        var useLightCap = isLight || item.lightSurface;
        var rKey =
          wRound + ':' + hRound + ':' + Math.round(rTL) + ':' + Math.round(rTR) + ':' + (item.primary ? 1 : 0) + ':' + (useLightCap ? 1 : 0);

        if (entry.lastKey !== rKey) {
          entry.lastKey = rKey;
          entry.node.innerHTML = buildCapSvgMarkup(r.width, r.height, rTL, rTR, entry.seed, item.primary, useLightCap);
        }

        entry.node.style.display = 'block';
        entry.node.style.opacity = String(item.opacity);
        entry.node.style.transform =
          'translate3d(' + r.left.toFixed(1) + 'px,' + (r.top - 10).toFixed(1) + 'px,0)';

        nextRects.push({
          left: r.left + 8,
          right: r.right - 8,
          top: r.top
        });
      }

      activeCapRects = nextRects;
    }

    var capsRaf = null;
    function scheduleCapsUpdate() {
      if (capsRaf !== null) return;
      capsRaf = window.requestAnimationFrame(function () {
        capsRaf = null;
        updateCaps();
      });
    }

    function activeSpriteSet() {
      if (isLight) return spritesLight;
      if (APP_ID === 'vault' && isVaultLocked()) return spritesPhoto;
      return spritesDark;
    }

    // Render one static frame (used when prefers-reduced-motion is active)
    function drawStaticFlakes() {
      ctx.clearRect(0, 0, vw, vh);
      var set = activeSpriteSet();
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        var sprite = set[f.layer];
        var d = f.r * 3.1;
        ctx.globalAlpha = f.alpha * 0.78;
        ctx.drawImage(sprite, f.x - d * 0.5, f.y - d * 0.5, d, d);
      }
      ctx.globalAlpha = 1;
    }

    // Main animation loop
    var animRaf = null;
    var lastTime = 0;
    var stateCheckAccum = 0;

    function syncVisibilityClasses() {
      canvas.classList.toggle('is-hidden', isHidden);
      capsHost.classList.toggle('is-hidden', isHidden);
      canvas.classList.toggle('is-suspended', isSuspended);
      capsHost.classList.toggle('is-suspended', isSuspended);
      toggleBtn.classList.toggle('is-suspended', isSuspended);
    }

    function step(now) {
      animRaf = null;
      if (isHidden || document.hidden) return;

      if (!lastTime) lastTime = now;
      var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Periodically re-check arcade-game suspension & dynamic layout
      stateCheckAccum += dt;
      if (stateCheckAccum >= 0.45) {
        stateCheckAccum = 0;
        var nextSuspended = isBlockingGameOrModalActive();
        if (nextSuspended !== isSuspended) {
          isSuspended = nextSuspended;
          syncVisibilityClasses();
          if (!isSuspended) scheduleCapsUpdate();
        }
        if (!isSuspended) {
          updateCaps();
        }
      }

      if (isSuspended) {
        animRaf = window.requestAnimationFrame(step);
        return;
      }

      ctx.clearRect(0, 0, vw, vh);
      var set = activeSpriteSet();
      var wind = Math.sin(now * 0.00028) * 7.5;
      var tSec = now * 0.001;

      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        if (f.settling) {
          f.fade -= dt * 2.4;
          if (f.fade <= 0) {
            flakes[i] = spawnFlake(false);
            continue;
          }
        } else {
          f.y += f.vy * dt;
          f.x += (f.vx + wind * (0.45 + f.layer * 0.35) + Math.sin(tSec * f.swayFreq + f.phase) * f.swayAmp * 0.6) * dt;

          // Subtle settling when a flake touches the top snowdrift of a visible card
          if (f.canSettle && activeCapRects.length) {
            for (var c = 0; c < activeCapRects.length; c++) {
              var cr = activeCapRects[c];
              if (f.x >= cr.left && f.x <= cr.right && f.y >= cr.top - 4 && f.y <= cr.top + 3) {
                f.settling = true;
                break;
              }
            }
          }

          if (f.y > vh + 12) {
            flakes[i] = spawnFlake(false);
            continue;
          }
          if (f.x < -24) f.x = vw + 20;
          else if (f.x > vw + 24) f.x = -20;
        }

        var sprite = set[f.layer];
        var drawSize = f.r * 3.15;
        var twinkle = 0.88 + 0.12 * Math.sin(tSec * 1.4 + f.phase);
        ctx.globalAlpha = f.alpha * f.fade * twinkle;
        ctx.drawImage(sprite, f.x - drawSize * 0.5, f.y - drawSize * 0.5, drawSize, drawSize);
      }
      ctx.globalAlpha = 1;

      animRaf = window.requestAnimationFrame(step);
    }

    function startLoop() {
      if (isHidden) return;
      if (reducedMotionMQ.matches) {
        drawStaticFlakes();
        return;
      }
      if (animRaf === null && !document.hidden) {
        lastTime = 0;
        animRaf = window.requestAnimationFrame(step);
      }
    }

    function stopLoop() {
      if (animRaf !== null) {
        window.cancelAnimationFrame(animRaf);
        animRaf = null;
      }
    }

    function setHidden(nextHidden) {
      isHidden = !!nextHidden;
      setHiddenPref(isHidden);
      renderToggleButton();
      syncVisibilityClasses();
      if (isHidden) {
        stopLoop();
        ctx.clearRect(0, 0, vw, vh);
      } else {
        isSuspended = isBlockingGameOrModalActive();
        syncVisibilityClasses();
        scheduleCapsUpdate();
        startLoop();
      }
    }

    toggleBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setHidden(!isHidden);
    });

    // React to layout, scroll, resize, visibility, and DOM/theme mutations
    window.addEventListener('resize', function () {
      resizeCanvas();
      scheduleCapsUpdate();
      if (!isHidden && reducedMotionMQ.matches) drawStaticFlakes();
    }, { passive: true });

    window.addEventListener('scroll', scheduleCapsUpdate, { passive: true, capture: true });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopLoop();
      } else if (!isHidden) {
        scheduleCapsUpdate();
        startLoop();
      }
    });

    if (typeof MutationObserver !== 'undefined') {
      var mo = new MutationObserver(function () {
        var nextSus = isBlockingGameOrModalActive();
        if (nextSus !== isSuspended) {
          isSuspended = nextSus;
          syncVisibilityClasses();
        }
        scheduleCapsUpdate();
      });
      mo.observe(document.body, {
        attributes: true,
        attributeFilter: ['class', 'data-app-theme', 'data-clock-theme', 'style'],
        childList: true,
        subtree: false
      });

      // Also watch app-specific dynamic containers (OrlandoChrome chat pane, Vault lock overlay, Timer tabs)
      var dynamicWatchIds = [
        'chatMain',
        'vaultLockOverlay',
        'controlsConsole',
        'whisperFlowStudio',
        'funMicroCockpit',
        'panel-timer',
        'panel-stopwatch',
        'panel-alarm',
        'chromeGameModal',
        'quantumDivisorOverlay'
      ];
      for (var d = 0; d < dynamicWatchIds.length; d++) {
        var elWatch = document.getElementById(dynamicWatchIds[d]);
        if (elWatch) {
          mo.observe(elWatch, {
            attributes: true,
            attributeFilter: ['class', 'style', 'aria-hidden'],
            childList: dynamicWatchIds[d] === 'chatMain'
          });
        }
      }
    }

    if (reducedMotionMQ && typeof reducedMotionMQ.addEventListener === 'function') {
      reducedMotionMQ.addEventListener('change', function () {
        if (reducedMotionMQ.matches) {
          stopLoop();
          if (!isHidden) drawStaticFlakes();
        } else if (!isHidden) {
          startLoop();
        }
      });
    }

    // Initial bootstrap
    resizeCanvas();
    isSuspended = isBlockingGameOrModalActive();
    renderToggleButton();
    syncVisibilityClasses();
    scheduleCapsUpdate();
    // Second pass after web fonts / dynamic JS render settle
    setTimeout(scheduleCapsUpdate, 320);
    setTimeout(scheduleCapsUpdate, 1100);
    if (!isHidden) {
      startLoop();
    }

    // Public control API
    window.ovpjSeasonalSnow = {
      appId: APP_ID,
      show: function () { setHidden(false); },
      hide: function () { setHidden(true); },
      toggle: function () { setHidden(!isHidden); },
      isEnabled: function () { return !isHidden; },
      refreshCaps: function () { updateCaps(); }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
