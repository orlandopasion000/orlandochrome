/*!
 * OVPJ Seasonal Touch Engine — Calendar Multi-Season Rotation (Winter, Spring, Summer, Autumn)
 * Zero-dependency, HiDPI pre-baked sprites (zero shadowBlur), auto-pauses in background & arcade games.
 * Shared across orlandopasion000.github.io, OrlandoRecharge, OrlandoChrome, Orlando Timer, and OrlandoVault.
 */
(function () {
  'use strict';

  if (window.__OVPJ_SEASONAL_SNOW_INIT__) return;
  window.__OVPJ_SEASONAL_SNOW_INIT__ = true;

  var STORAGE_KEY = 'ovpj_seasonal_snow_hidden';
  var MODE_STORAGE_KEY = 'ovpj_seasonal_mode';
  var VALID_SEASONS = { winter: true, spring: true, summer: true, autumn: true };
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

  // Calendar schedule (Meteorological Seasons):
  // Dec–Feb -> Winter | Mar–May -> Spring | Jun–Aug -> Summer | Sep–Nov -> Autumn
  function getCalendarSeason(dateObj) {
    var d = dateObj || new Date();
    var m = d.getMonth(); // 0..11
    if (m === 11 || m === 0 || m === 1) return 'winter';
    if (m >= 2 && m <= 4) return 'spring';
    if (m >= 5 && m <= 7) return 'summer';
    return 'autumn';
  }

  function getSavedSeasonMode() {
    try {
      var v = window.localStorage.getItem(MODE_STORAGE_KEY);
      if (v && VALID_SEASONS[v]) return v;
    } catch (e) {}
    return 'auto';
  }

  function saveSeasonMode(mode) {
    try {
      if (!mode || mode === 'auto' || !VALID_SEASONS[mode]) {
        window.localStorage.removeItem(MODE_STORAGE_KEY);
      } else {
        window.localStorage.setItem(MODE_STORAGE_KEY, mode);
      }
    } catch (e) {}
  }

  function getQuerySeasonPreview() {
    try {
      if (window.location && window.location.search && typeof URLSearchParams !== 'undefined') {
        var qs = new URLSearchParams(window.location.search).get('season');
        if (qs) {
          qs = qs.toLowerCase();
          if (VALID_SEASONS[qs]) return qs;
        }
      }
    } catch (e) {}
    return '';
  }

  function resolveActiveSeason(mode) {
    if (mode && VALID_SEASONS[mode]) return mode;
    var preview = getQuerySeasonPreview();
    if (preview) return preview;
    return getCalendarSeason();
  }

  var SEASON_LABELS = {
    winter: 'Winter',
    spring: 'Spring',
    summer: 'Summer',
    autumn: 'Autumn'
  };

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

  // Winter organic snowdrift cap + delicate inner corner frost SVG
  function buildWinterCapSvg(w, h, rTL, rTR, seed, isPrimary, isLight) {
    var padTop = 10;
    var frostH = Math.max(12, Math.min(h, 54));
    var totalH = padTop + frostH;
    var uid = 'ovpj-sn-' + seed + '-' + Math.round(w);

    var maxR = Math.min(h * 0.5, w * 0.25, 28);
    var leftR = Math.max(0, Math.min(rTL, maxR));
    var rightR = Math.max(0, Math.min(rTR, maxR));
    var isPillL = leftR >= h * 0.36;
    var isPillR = rightR >= h * 0.36;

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

      var edgeDist = Math.min(t, 1 - t);
      var edgeFactor = Math.min(1, edgeDist / 0.085);
      edgeFactor = edgeFactor * edgeFactor * (3 - 2 * edgeFactor);

      var wave =
        Math.sin(t * Math.PI * (3.2 + (seed % 3)) + phase1) * 0.34 +
        Math.sin(t * Math.PI * (7.5 + (seed % 5)) + phase2) * 0.28 +
        Math.sin(t * Math.PI * (14.0 + (seed % 7)) + phase3) * 0.16 +
        (rand() - 0.5) * 0.22;

      var ridgeHeight = (2.9 + (wave + 0.65) * 2.45) * peakScale * edgeFactor;
      ridgeHeight = Math.max(0.4, Math.min(8.2, ridgeHeight));

      var cornerDrop = (1 - edgeFactor) * Math.min(3.5, (t < 0.5 ? leftR : rightR) * 0.16);
      var yTop = padTop - ridgeHeight + cornerDrop;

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

    var topStart = topPts[0];
    var driftD = 'M ' + topStart[0].toFixed(1) + ' ' + (padTop + 1.2).toFixed(1);
    driftD += smoothOpenPath(topPts, false);
    var botEnd = botPts[botPts.length - 1];
    driftD += ' Q ' + (botEnd[0] + 1.5).toFixed(1) + ' ' + (padTop + 1.0).toFixed(1) + ' ' + botEnd[0].toFixed(1) + ' ' + botEnd[1].toFixed(1);
    driftD += smoothOpenPath(botPts, true);
    driftD += ' Z';

    var specD = 'M ' + topStart[0].toFixed(1) + ' ' + topStart[1].toFixed(1) + smoothOpenPath(topPts, false).replace(/^ L [^ ]+ [^ ]+/, '');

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

    var frostMarkup = '';
    if (w >= 180 && h >= 48 && !isPillL && !isPillR && !isLight) {
      var frColor = 'rgba(226, 240, 255, 0.34)';
      var frSubColor = 'rgba(214, 234, 255, 0.20)';
      var glazeStart = 'rgba(220, 238, 255, 0.11)';
      var rx = w - 1;
      var ry = padTop + 1;
      var reach = Math.min(isPrimary ? 88 : 58, w * 0.26);
      var drop = Math.min(isPrimary ? 40 : 28, frostH - 4);

      frostMarkup =
        '<defs>' +
        '<clipPath id="' + uid + '-clip"><path d="' + boxClipD + '"/></clipPath>' +
        '<radialGradient id="' + uid + '-fgr" cx="98%" cy="4%" r="96%">' +
        '<stop offset="0%" stop-color="' + glazeStart + '"/>' +
        '<stop offset="55%" stop-color="rgba(210,232,255,0.03)"/>' +
        '<stop offset="100%" stop-color="rgba(255,255,255,0)"/>' +
        '</radialGradient>' +
        '<radialGradient id="' + uid + '-fgl" cx="2%" cy="4%" r="95%">' +
        '<stop offset="0%" stop-color="rgba(220,238,255,0.075)"/>' +
        '<stop offset="100%" stop-color="rgba(255,255,255,0)"/>' +
        '</radialGradient>' +
        '</defs>' +
        '<g clip-path="url(#' + uid + '-clip)">' +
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
      '<path d="' + driftD + '" fill="url(#' + uid + '-g)" stroke="' + contactStroke + '" stroke-width="0.6" stroke-linejoin="round"/>' +
      '<path d="' + specD + '" stroke="' + highlightStroke + '" stroke-width="0.85" stroke-linecap="round" opacity="0.85"/>' +
      '</svg>'
    );
  }

  // Spring / Summer / Autumn delicate top-rim seasonal accents
  function buildSeasonalRimSvg(season, w, h, rTL, rTR, seed, isPrimary, isLight) {
    var padTop = 10;
    var accentH = 18;
    var totalH = padTop + accentH;
    var uid = 'ovpj-' + season + '-' + seed + '-' + Math.round(w);

    var maxR = Math.min(h * 0.5, w * 0.25, 28);
    var leftR = Math.max(0, Math.min(rTL, maxR));
    var rightR = Math.max(0, Math.min(rTR, maxR));
    var isPillL = leftR >= h * 0.36;
    var isPillR = rightR >= h * 0.36;

    var startX = isPillL ? Math.max(6, leftR * 0.92) : Math.max(4, leftR * 0.45);
    var endX = w - (isPillR ? Math.max(6, rightR * 0.92) : Math.max(4, rightR * 0.45));
    var span = Math.max(24, endX - startX);
    var rand = createSeededRand(seed);

    var rimStart, rimMid, rimEnd;
    if (season === 'spring') {
      rimStart = isLight ? 'rgba(236, 72, 153, 0)' : 'rgba(249, 168, 212, 0)';
      rimMid = isLight ? 'rgba(236, 72, 153, 0.35)' : 'rgba(251, 207, 232, 0.52)';
      rimEnd = isLight ? 'rgba(236, 72, 153, 0)' : 'rgba(249, 168, 212, 0)';
    } else if (season === 'summer') {
      rimStart = isLight ? 'rgba(217, 119, 6, 0)' : 'rgba(253, 224, 71, 0)';
      rimMid = isLight ? 'rgba(217, 119, 6, 0.34)' : 'rgba(254, 240, 138, 0.54)';
      rimEnd = isLight ? 'rgba(217, 119, 6, 0)' : 'rgba(253, 224, 71, 0)';
    } else {
      rimStart = isLight ? 'rgba(180, 83, 9, 0)' : 'rgba(245, 158, 11, 0)';
      rimMid = isLight ? 'rgba(194, 65, 12, 0.38)' : 'rgba(251, 146, 60, 0.54)';
      rimEnd = isLight ? 'rgba(180, 83, 9, 0)' : 'rgba(245, 158, 11, 0)';
    }

    var motifs = '';
    var count = isPrimary ? Math.min(5, Math.max(2, Math.round(span / 160))) : Math.min(3, Math.max(1, Math.round(span / 200)));

    for (var i = 0; i < count; i++) {
      var frac = (i + 0.35 + rand() * 0.45) / (count + 0.25);
      var px = startX + frac * span;
      var py = padTop - 1.0 + rand() * 1.4;
      var rot = Math.round((rand() - 0.5) * 64);

      if (season === 'spring') {
        var pFill = rand() > 0.4 ? (isLight ? '#f472b6' : '#fbcfe8') : (isLight ? '#f9a8d4' : '#fff1f2');
        motifs +=
          '<path d="M 0 -3.2 C 2.4 -3.2 3.1 -0.6 1.5 1.8 C 0.6 2.8 -0.6 2.8 -1.5 1.8 C -3.1 -0.6 -2.4 -3.2 0 -3.2 Z" ' +
          'transform="translate(' + px.toFixed(1) + ',' + py.toFixed(1) + ') rotate(' + rot + ')" ' +
          'fill="' + pFill + '" fill-opacity="0.82"/>';
      } else if (season === 'summer') {
        var sRad = 1.6 + rand() * 1.2;
        var sCol = isLight ? '#d97706' : '#fef08a';
        motifs +=
          '<circle cx="' + px.toFixed(1) + '" cy="' + (py - 0.8).toFixed(1) + '" r="' + (sRad * 2.2).toFixed(1) + '" fill="' + sCol + '" fill-opacity="0.18"/>' +
          '<circle cx="' + px.toFixed(1) + '" cy="' + (py - 0.8).toFixed(1) + '" r="' + (sRad * 0.85).toFixed(1) + '" fill="' + (isLight ? '#f59e0b' : '#ffffff') + '" fill-opacity="0.88"/>';
      } else {
        var lColors = isLight ? ['#c2410c', '#d97706', '#b45309'] : ['#fb923c', '#f59e0b', '#fbbf24'];
        var lCol = lColors[Math.floor(rand() * lColors.length)];
        motifs +=
          '<path d="M 0 -3.6 C 2.3 -1.8 2.6 1.1 0 3.0 C -2.6 1.1 -2.3 -1.8 0 -3.6 Z" ' +
          'transform="translate(' + px.toFixed(1) + ',' + py.toFixed(1) + ') rotate(' + rot + ')" ' +
          'fill="' + lCol + '" fill-opacity="0.84"/>';
      }
    }

    return (
      '<svg xmlns="' + SVG_NS + '" width="' + w.toFixed(1) + '" height="' + totalH.toFixed(1) + '" viewBox="0 0 ' + w.toFixed(1) + ' ' + totalH.toFixed(1) + '" fill="none">' +
      '<defs>' +
      '<linearGradient id="' + uid + '-rim" x1="0%" y1="0%" x2="100%" y2="0%">' +
      '<stop offset="0%" stop-color="' + rimStart + '"/>' +
      '<stop offset="22%" stop-color="' + rimMid + '"/>' +
      '<stop offset="78%" stop-color="' + rimMid + '"/>' +
      '<stop offset="100%" stop-color="' + rimEnd + '"/>' +
      '</linearGradient>' +
      '</defs>' +
      '<path d="M ' + startX.toFixed(1) + ' ' + padTop + ' L ' + endX.toFixed(1) + ' ' + padTop + '" stroke="url(#' + uid + '-rim)" stroke-width="1.35" stroke-linecap="round"/>' +
      motifs +
      '</svg>'
    );
  }

  function buildCapSvgMarkup(season, w, h, rTL, rTR, seed, isPrimary, isLight) {
    if (season === 'winter') {
      return buildWinterCapSvg(w, h, rTL, rTR, seed, isPrimary, isLight);
    }
    return buildSeasonalRimSvg(season, w, h, rTL, rTR, seed, isPrimary, isLight);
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
      /* Ultra-compact, almost-transparent tap toggle for seasonal touches */
      '#ovpj-snow-toggle {',
      '  position: fixed;',
      '  right: 14px;',
      '  bottom: 14px;',
      '  z-index: 2147483002;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  width: 22px;',
      '  height: 22px;',
      '  padding: 0;',
      '  border-radius: 9999px;',
      '  background: rgba(16, 18, 24, 0.16);',
      '  color: rgba(242, 246, 252, 0.78);',
      '  border: 1px solid rgba(255, 255, 255, 0.10);',
      '  backdrop-filter: blur(6px);',
      '  -webkit-backdrop-filter: blur(6px);',
      '  opacity: 0.28;',
      '  cursor: pointer;',
      '  user-select: none;',
      '  -webkit-tap-highlight-color: transparent;',
      '  transition: opacity 0.22s ease, background 0.2s ease, border-color 0.2s ease, color 0.2s ease, transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), right 0.28s cubic-bezier(0.16, 1, 0.3, 1), bottom 0.28s cubic-bezier(0.16, 1, 0.3, 1);',
      '}',
      /* Invisible expanded 40x40 touch hit-area around the tiny visual 22x22 dot */
      '#ovpj-snow-toggle::after {',
      '  content: "";',
      '  position: absolute;',
      '  inset: -9px;',
      '  border-radius: 9999px;',
      '}',
      '#ovpj-snow-toggle:hover, #ovpj-snow-toggle:focus-visible {',
      '  opacity: 0.88;',
      '  background: rgba(18, 22, 30, 0.72);',
      '  border-color: rgba(255, 255, 255, 0.28);',
      '  color: #ffffff;',
      '  transform: scale(1.08);',
      '  outline: none;',
      '}',
      '#ovpj-snow-toggle:active {',
      '  transform: scale(0.94);',
      '}',
      '#ovpj-snow-toggle.is-light-theme {',
      '  background: rgba(255, 255, 255, 0.22);',
      '  color: rgba(30, 41, 59, 0.75);',
      '  border-color: rgba(15, 23, 42, 0.12);',
      '}',
      '#ovpj-snow-toggle.is-light-theme:hover, #ovpj-snow-toggle.is-light-theme:focus-visible {',
      '  background: rgba(255, 255, 255, 0.88);',
      '  border-color: rgba(15, 23, 42, 0.26);',
      '  color: #0f172a;',
      '}',
      '#ovpj-snow-toggle.is-hidden-state {',
      '  opacity: 0.18;',
      '}',
      '#ovpj-snow-toggle.is-hidden-state:hover, #ovpj-snow-toggle.is-hidden-state:focus-visible {',
      '  opacity: 0.82;',
      '}',
      '#ovpj-snow-toggle.is-suspended {',
      '  opacity: 0 !important;',
      '  pointer-events: none !important;',
      '}',
      '#ovpj-snow-toggle svg {',
      '  display: block;',
      '  pointer-events: none;',
      '}',
      '@media (max-width: 640px) {',
      '  #ovpj-snow-toggle {',
      '    right: 10px;',
      '    bottom: max(10px, env(safe-area-inset-bottom, 10px));',
      '    width: 22px;',
      '    height: 22px;',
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

  function createPetalSprite(radiusPx, mainColor, tipColor) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var size = Math.ceil((radiusPx * 2.8 + 4) * dpr);
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var g = c.getContext('2d');
    var half = size / 2;
    var s = radiusPx * dpr;
    g.translate(half, half);
    var grad = g.createLinearGradient(0, -s, 0, s);
    grad.addColorStop(0, tipColor);
    grad.addColorStop(1, mainColor);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, -s);
    g.bezierCurveTo(s * 0.9, -s * 0.45, s * 0.78, s * 0.55, 0, s * 0.85);
    g.bezierCurveTo(-s * 0.78, s * 0.55, -s * 0.9, -s * 0.45, 0, -s);
    g.closePath();
    g.fill();
    return c;
  }

  function createLeafSprite(radiusPx, fillColor, veinColor) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var size = Math.ceil((radiusPx * 3.0 + 4) * dpr);
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var g = c.getContext('2d');
    var half = size / 2;
    var s = radiusPx * dpr;
    g.translate(half, half);
    g.fillStyle = fillColor;
    g.beginPath();
    g.moveTo(0, -s * 1.05);
    g.bezierCurveTo(s * 0.85, -s * 0.35, s * 0.75, s * 0.55, 0, s * 1.0);
    g.bezierCurveTo(-s * 0.75, s * 0.55, -s * 0.85, -s * 0.35, 0, -s * 1.05);
    g.closePath();
    g.fill();
    g.strokeStyle = veinColor;
    g.lineWidth = Math.max(0.8, s * 0.14);
    g.beginPath();
    g.moveTo(0, -s * 0.72);
    g.lineTo(0, s * 0.85);
    g.stroke();
    return c;
  }

  function buildAllSeasonSprites() {
    return {
      winter: {
        dark: [
          createFlakeSprite(3, 'rgba(255,255,255,0.98)', 'rgba(232,243,255,0.52)', 'rgba(220,238,255,0)'),
          createFlakeSprite(5, 'rgba(255,255,255,0.95)', 'rgba(218,236,255,0.44)', 'rgba(205,230,255,0)'),
          createFlakeSprite(7, 'rgba(255,255,255,1.0)', 'rgba(226,242,255,0.55)', 'rgba(210,235,255,0)')
        ],
        light: [
          createFlakeSprite(3, 'rgba(130,175,222,0.92)', 'rgba(155,196,238,0.46)', 'rgba(180,215,248,0)'),
          createFlakeSprite(5, 'rgba(115,165,218,0.90)', 'rgba(148,192,236,0.42)', 'rgba(175,212,248,0)'),
          createFlakeSprite(7, 'rgba(105,158,215,0.95)', 'rgba(142,188,235,0.48)', 'rgba(170,210,248,0)')
        ],
        photo: [
          createFlakeSprite(3.4, 'rgba(255,255,255,1.0)', 'rgba(220,235,250,0.68)', 'rgba(100,130,165,0)'),
          createFlakeSprite(5.4, 'rgba(255,255,255,1.0)', 'rgba(210,230,248,0.62)', 'rgba(90,120,158,0)'),
          createFlakeSprite(7.4, 'rgba(255,255,255,1.0)', 'rgba(224,240,255,0.70)', 'rgba(85,115,155,0)')
        ]
      },
      spring: {
        dark: [
          createPetalSprite(3.4, 'rgba(251,207,232,0.86)', 'rgba(255,241,242,0.96)'),
          createPetalSprite(4.8, 'rgba(249,168,212,0.88)', 'rgba(253,230,241,0.96)'),
          createPetalSprite(6.2, 'rgba(244,114,182,0.82)', 'rgba(252,231,243,0.98)')
        ],
        light: [
          createPetalSprite(3.4, 'rgba(236,72,153,0.72)', 'rgba(249,168,212,0.88)'),
          createPetalSprite(4.8, 'rgba(219,39,119,0.74)', 'rgba(244,114,182,0.90)'),
          createPetalSprite(6.2, 'rgba(219,39,119,0.78)', 'rgba(249,168,212,0.92)')
        ],
        photo: [
          createPetalSprite(3.6, 'rgba(244,114,182,0.88)', 'rgba(255,241,242,0.98)'),
          createPetalSprite(5.0, 'rgba(236,72,153,0.88)', 'rgba(253,230,241,0.98)'),
          createPetalSprite(6.4, 'rgba(236,72,153,0.92)', 'rgba(252,231,243,1.0)')
        ]
      },
      summer: {
        dark: [
          createFlakeSprite(3.2, 'rgba(255,251,235,0.95)', 'rgba(253,224,71,0.46)', 'rgba(245,158,11,0)'),
          createFlakeSprite(5.2, 'rgba(254,249,195,0.96)', 'rgba(251,191,36,0.48)', 'rgba(245,158,11,0)'),
          createFlakeSprite(7.2, 'rgba(255,255,255,0.98)', 'rgba(253,224,71,0.52)', 'rgba(217,119,6,0)')
        ],
        light: [
          createFlakeSprite(3.2, 'rgba(217,119,6,0.92)', 'rgba(245,158,11,0.46)', 'rgba(251,191,36,0)'),
          createFlakeSprite(5.2, 'rgba(180,83,9,0.90)', 'rgba(217,119,6,0.44)', 'rgba(245,158,11,0)'),
          createFlakeSprite(7.2, 'rgba(217,119,6,0.95)', 'rgba(245,158,11,0.48)', 'rgba(251,191,36,0)')
        ],
        photo: [
          createFlakeSprite(3.6, 'rgba(255,251,235,1.0)', 'rgba(245,158,11,0.68)', 'rgba(180,83,9,0)'),
          createFlakeSprite(5.6, 'rgba(254,240,138,1.0)', 'rgba(217,119,6,0.65)', 'rgba(146,64,14,0)'),
          createFlakeSprite(7.4, 'rgba(255,251,235,1.0)', 'rgba(245,158,11,0.70)', 'rgba(146,64,14,0)')
        ]
      },
      autumn: {
        dark: [
          createLeafSprite(3.5, 'rgba(251,191,36,0.88)', 'rgba(180,83,9,0.55)'),
          createLeafSprite(4.8, 'rgba(251,146,60,0.88)', 'rgba(154,52,18,0.55)'),
          createLeafSprite(6.1, 'rgba(234,88,12,0.84)', 'rgba(254,215,170,0.45)')
        ],
        light: [
          createLeafSprite(3.5, 'rgba(217,119,6,0.82)', 'rgba(146,64,14,0.55)'),
          createLeafSprite(4.8, 'rgba(194,65,12,0.82)', 'rgba(124,45,18,0.55)'),
          createLeafSprite(6.1, 'rgba(180,83,9,0.84)', 'rgba(253,186,116,0.45)')
        ],
        photo: [
          createLeafSprite(3.7, 'rgba(245,158,11,0.92)', 'rgba(120,53,15,0.65)'),
          createLeafSprite(5.0, 'rgba(234,88,12,0.92)', 'rgba(124,45,18,0.65)'),
          createLeafSprite(6.3, 'rgba(217,119,6,0.92)', 'rgba(254,215,170,0.55)')
        ]
      }
    };
  }

  function getSeasonToggleSvg(season, isHidden) {
    if (season === 'spring') {
      return (
        '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="12" r="2.6"/>' +
        '<path d="M12 4a2.8 2.8 0 0 1 2.4 4.2A2.8 2.8 0 0 1 19 10.6a2.8 2.8 0 0 1-3 4.2A2.8 2.8 0 0 1 12 20a2.8 2.8 0 0 1-4-5.2 2.8 2.8 0 0 1-3-4.2 2.8 2.8 0 0 1 4.6-2.4A2.8 2.8 0 0 1 12 4z"/>' +
        (isHidden ? '<line x1="4" y1="20" x2="20" y2="4" stroke-width="2.2"/>' : '') +
        '</svg>'
      );
    }
    if (season === 'summer') {
      return (
        '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="12" r="4"/>' +
        '<line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/>' +
        '<line x1="4.9" y1="4.9" x2="7.1" y2="7.1"/><line x1="16.9" y1="16.9" x2="19.1" y2="19.1"/>' +
        '<line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/>' +
        '<line x1="4.9" y1="19.1" x2="7.1" y2="16.9"/><line x1="16.9" y1="7.1" x2="19.1" y2="4.9"/>' +
        (isHidden ? '<line x1="4" y1="20" x2="20" y2="4" stroke-width="2.2"/>' : '') +
        '</svg>'
      );
    }
    if (season === 'autumn') {
      return (
        '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/>' +
        '<path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>' +
        (isHidden ? '<line x1="4" y1="20" x2="20" y2="4" stroke-width="2.2"/>' : '') +
        '</svg>'
      );
    }
    return (
      '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<line x1="12" y1="2" x2="12" y2="22"/>' +
      '<line x1="2" y1="12" x2="22" y2="12"/>' +
      '<line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>' +
      '<line x1="19.07" y1="4.93" x2="4.93" y2="19.07"/>' +
      (isHidden ? '<circle cx="12" cy="12" r="9" stroke-width="1.6" stroke-dasharray="2.5 2.5"/>' : '') +
      '</svg>'
    );
  }

  function init() {
    if (!document.body) return;
    injectStyles();

    var isHidden = getHiddenPref();
    var isSuspended = false;
    var isLight = detectLightTheme();
    var seasonMode = getSavedSeasonMode();
    var currentSeason = resolveActiveSeason(seasonMode);

    // 1. Canvas Layer
    var canvas = document.createElement('canvas');
    canvas.id = 'ovpj-snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d', { alpha: true });

    // 2. Seasonal Card-Edge Cap & Frost Layer
    var capsHost = document.createElement('div');
    capsHost.id = 'ovpj-snow-caps';
    capsHost.setAttribute('aria-hidden', 'true');
    document.body.appendChild(capsHost);

    // 3. Almost-Transparent Mini Toggle Button
    var toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = 'ovpj-snow-toggle';
    document.body.appendChild(toggleBtn);

    function renderToggleButton() {
      var label = SEASON_LABELS[currentSeason] || 'Seasonal';
      toggleBtn.classList.toggle('is-hidden-state', isHidden);
      toggleBtn.classList.toggle('is-light-theme', isLight);
      toggleBtn.innerHTML = getSeasonToggleSvg(currentSeason, isHidden);
      if (isHidden) {
        toggleBtn.setAttribute('aria-label', 'Enable ' + label.toLowerCase() + ' seasonal touches');
        toggleBtn.title = label + ' (Off) · Tap to enable';
      } else {
        toggleBtn.setAttribute('aria-label', 'Disable ' + label.toLowerCase() + ' seasonal touches');
        toggleBtn.title = label + ' · Tap to disable';
      }
    }

    var spriteCatalog = buildAllSeasonSprites();

    // Particle pool
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var particles = [];
    var activeCapRects = [];

    function computeParticleCount() {
      var area = vw * vh;
      var divisor = currentSeason === 'winter' ? 21500 : currentSeason === 'summer' ? 29000 : 28000;
      var base = Math.round(area / divisor);
      if (vw <= 640) return Math.max(22, Math.min(44, base));
      if (currentSeason === 'winter') return Math.max(46, Math.min(86, base));
      return Math.max(30, Math.min(58, base));
    }

    function spawnParticle(randomY) {
      var r = Math.random();
      var layer = r < 0.46 ? 0 : r < 0.83 ? 1 : 2;
      var radius, vy, vx, baseAlpha, swayAmp, swayFreq, rotSpeed;

      if (currentSeason === 'summer') {
        // Warm rising fireflies / sun-motes
        radius = layer === 0 ? 1.1 + Math.random() * 0.6 : layer === 1 ? 1.6 + Math.random() * 0.8 : 2.3 + Math.random() * 1.1;
        vy = -(7 + Math.random() * 13 + layer * 3);
        vx = (Math.random() - 0.5) * 9;
        baseAlpha = 0.25 + layer * 0.2 + Math.random() * 0.25;
        swayAmp = 8 + Math.random() * 11;
        swayFreq = 0.45 + Math.random() * 0.45;
        rotSpeed = 0;
        return {
          layer: layer,
          x: Math.random() * (vw + 40) - 20,
          y: randomY ? Math.random() * vh : vh + 10 + Math.random() * 30,
          r: radius,
          vy: vy,
          vx: vx,
          alpha: baseAlpha,
          fade: 1,
          settling: false,
          swayAmp: swayAmp,
          swayFreq: swayFreq,
          phase: Math.random() * Math.PI * 2,
          rot: 0,
          rotSpeed: rotSpeed,
          canSettle: false
        };
      }

      if (currentSeason === 'spring' || currentSeason === 'autumn') {
        // Drifting petals or autumn leaves
        radius = layer === 0 ? 1.5 + Math.random() * 0.6 : layer === 1 ? 2.1 + Math.random() * 0.7 : 2.7 + Math.random() * 0.9;
        vy = (currentSeason === 'spring' ? 16 : 20) + layer * 9 + Math.random() * 11;
        vx = 5 + Math.random() * 11;
        baseAlpha = 0.34 + layer * 0.18 + Math.random() * 0.22;
        swayAmp = 12 + Math.random() * 14;
        swayFreq = 0.6 + Math.random() * 0.5;
        rotSpeed = (Math.random() - 0.5) * 1.7;
        return {
          layer: layer,
          x: Math.random() * (vw + 40) - 20,
          y: randomY ? Math.random() * vh : -12 - Math.random() * 35,
          r: radius,
          vy: vy,
          vx: vx,
          alpha: baseAlpha,
          fade: 1,
          settling: false,
          swayAmp: swayAmp,
          swayFreq: swayFreq,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: rotSpeed,
          canSettle: Math.random() < 0.28
        };
      }

      // Winter snowfall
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
        rot: 0,
        rotSpeed: 0,
        canSettle: Math.random() < 0.36
      };
    }

    function resetParticles() {
      particles = [];
      var target = computeParticleCount();
      for (var i = 0; i < target; i++) {
        particles.push(spawnParticle(true));
      }
    }

    function resizeCanvas() {
      vw = window.innerWidth;
      vh = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(vw * dpr));
      canvas.height = Math.max(1, Math.floor(vh * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var target = computeParticleCount();
      while (particles.length < target) particles.push(spawnParticle(true));
      if (particles.length > target) particles.length = target;
    }

    var capMap = new Map();
    var capOrderSeed = 1;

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
      var customRight = null;
      var customBottom = null;

      if (APP_ID === 'chrome') {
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
          customRight = (vw <= 640 ? 10 : 16) + 'px';
        }
      } else if (APP_ID === 'portfolio') {
        var toTop = document.querySelector('.to-top.show');
        if (toTop) {
          var tr = toTop.getBoundingClientRect();
          if (tr.width > 10 && tr.height > 10) {
            customRight = Math.round(vw - tr.left + 12) + 'px';
            customBottom = Math.round(vh - tr.bottom + (tr.height - 22) / 2) + 'px';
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
              customRight = '12px';
            }
          }
        }
      }

      toggleBtn.style.right = customRight !== null ? customRight : '';
      toggleBtn.style.bottom = customBottom !== null ? customBottom : '';
    }

    function updateCaps() {
      positionTogglePill();

      // Check calendar midnight rollover when in 'auto' mode
      var nextSeason = resolveActiveSeason(seasonMode);
      if (nextSeason !== currentSeason) {
        currentSeason = nextSeason;
        renderToggleButton();
        resetParticles();
        capMap.forEach(function (entry) {
          entry.lastKey = '';
        });
      }

      var lightNow = detectLightTheme();
      if (lightNow !== isLight) {
        isLight = lightNow;
        renderToggleButton();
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

      capsHost.style.zIndex = String(locked && cfg.lockCapZIndex ? cfg.lockCapZIndex : cfg.capZIndex);

      var topClip = getTopClipBound();
      if (topClip > 0) {
        capsHost.style.clipPath = 'inset(' + topClip + 'px 0px 0px 0px)';
      } else {
        capsHost.style.clipPath = '';
      }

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
          currentSeason + ':' + wRound + ':' + hRound + ':' + Math.round(rTL) + ':' + Math.round(rTR) + ':' + (item.primary ? 1 : 0) + ':' + (useLightCap ? 1 : 0);

        if (entry.lastKey !== rKey) {
          entry.lastKey = rKey;
          entry.node.innerHTML = buildCapSvgMarkup(currentSeason, r.width, r.height, rTL, rTR, entry.seed, item.primary, useLightCap);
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
      var bucket = spriteCatalog[currentSeason] || spriteCatalog.winter;
      if (isLight) return bucket.light;
      if (APP_ID === 'vault' && isVaultLocked()) return bucket.photo;
      return bucket.dark;
    }

    function drawStaticFrame() {
      ctx.clearRect(0, 0, vw, vh);
      var set = activeSpriteSet();
      for (var i = 0; i < particles.length; i++) {
        var f = particles[i];
        var sprite = set[f.layer];
        var d = f.r * 3.15;
        ctx.globalAlpha = f.alpha * 0.78;
        if (f.rot) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.drawImage(sprite, -d * 0.5, -d * 0.5, d, d);
          ctx.restore();
        } else {
          ctx.drawImage(sprite, f.x - d * 0.5, f.y - d * 0.5, d, d);
        }
      }
      ctx.globalAlpha = 1;
    }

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

      for (var i = 0; i < particles.length; i++) {
        var f = particles[i];
        if (f.settling) {
          f.fade -= dt * 2.4;
          if (f.fade <= 0) {
            particles[i] = spawnParticle(false);
            continue;
          }
        } else {
          f.y += f.vy * dt;
          f.x += (f.vx + wind * (0.45 + f.layer * 0.35) + Math.sin(tSec * f.swayFreq + f.phase) * f.swayAmp * 0.6) * dt;
          if (f.rotSpeed) {
            f.rot += f.rotSpeed * dt;
          }

          if (f.canSettle && activeCapRects.length) {
            for (var c = 0; c < activeCapRects.length; c++) {
              var cr = activeCapRects[c];
              if (f.x >= cr.left && f.x <= cr.right && f.y >= cr.top - 4 && f.y <= cr.top + 3) {
                f.settling = true;
                break;
              }
            }
          }

          if (f.vy < 0 && f.y < -16) {
            particles[i] = spawnParticle(false);
            continue;
          } else if (f.vy >= 0 && f.y > vh + 14) {
            particles[i] = spawnParticle(false);
            continue;
          }
          if (f.x < -24) f.x = vw + 20;
          else if (f.x > vw + 24) f.x = -20;
        }

        var sprite = set[f.layer];
        var drawSize = f.r * 3.15;
        var pulse = currentSeason === 'summer'
          ? 0.55 + 0.45 * Math.sin(tSec * 2.1 + f.phase)
          : 0.88 + 0.12 * Math.sin(tSec * 1.4 + f.phase);
        ctx.globalAlpha = f.alpha * f.fade * pulse;

        if (f.rot) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
          ctx.restore();
        } else {
          ctx.drawImage(sprite, f.x - drawSize * 0.5, f.y - drawSize * 0.5, drawSize, drawSize);
        }
      }
      ctx.globalAlpha = 1;

      animRaf = window.requestAnimationFrame(step);
    }

    function startLoop() {
      if (isHidden) return;
      if (reducedMotionMQ.matches) {
        drawStaticFrame();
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

    function applySeasonMode(mode) {
      seasonMode = mode && VALID_SEASONS[mode] ? mode : 'auto';
      saveSeasonMode(seasonMode);
      currentSeason = resolveActiveSeason(seasonMode);
      renderToggleButton();
      resetParticles();
      capMap.forEach(function (entry) {
        entry.lastKey = '';
      });
      scheduleCapsUpdate();
      if (!isHidden && reducedMotionMQ.matches) {
        drawStaticFrame();
      }
    }

    toggleBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setHidden(!isHidden);
    });

    window.addEventListener('resize', function () {
      resizeCanvas();
      scheduleCapsUpdate();
      if (!isHidden && reducedMotionMQ.matches) drawStaticFrame();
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
          if (!isHidden) drawStaticFrame();
        } else if (!isHidden) {
          startLoop();
        }
      });
    }

    resizeCanvas();
    isSuspended = isBlockingGameOrModalActive();
    renderToggleButton();
    syncVisibilityClasses();
    scheduleCapsUpdate();
    setTimeout(scheduleCapsUpdate, 320);
    setTimeout(scheduleCapsUpdate, 1100);
    if (!isHidden) {
      startLoop();
    }

    // Public control & calendar season API
    window.ovpjSeasonalSnow = {
      appId: APP_ID,
      show: function () { setHidden(false); },
      hide: function () { setHidden(true); },
      toggle: function () { setHidden(!isHidden); },
      isEnabled: function () { return !isHidden; },
      getSeason: function () { return currentSeason; },
      getSeasonMode: function () { return seasonMode; },
      getCalendarSeason: function (d) { return getCalendarSeason(d); },
      setSeason: function (mode) { applySeasonMode(mode); },
      refreshCaps: function () { updateCaps(); }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
