"""Apply v429: Tier IX Celestial Apex (All 3 Realms — Sovereign Hyper-Arc Matrix, Aether Prism Trident, Solar Cataclysm Crucible + Kinesthetic Feel)."""
import json
import pathlib

ROOT = pathlib.Path(r"C:\Users\Orlando\.gemini\antigravity\scratch\chrome-taskbar-command-center")


def replace_once(text: str, old: str, new: str, label: str) -> str:
    n = text.count(old)
    assert n == 1, f"{label}: expected 1 occurrence, found {n}"
    return text.replace(old, new, 1)


def replace_exact_count(text: str, old: str, new: str, expected: int, label: str) -> str:
    n = text.count(old)
    assert n == expected, f"{label}: expected {expected} occurrences, found {n}"
    return text.replace(old, new)


def main():
    # 1. core-geometry-db.json
    geom_path = ROOT / "assets" / "core-geometry-db.json"
    geom = json.loads(geom_path.read_text(encoding="utf-8"))
    geom["version"] = "v429_tier9_celestial"
    geom["tierMaxTipXRef"]["9"] = 540
    geom["tier9Specs"] = {
        "meteor": {
            "name": "METEOR DRAGON",
            "title": "SUPERNOVA FORGE SOVEREIGN",
            "width": 1024,
            "height": 682,
            "anchorX": 512,
            "anchorY": 272,
            "centerMuzzle": {"x": 512, "y": 14},
            "muzzleL": {"x": 368, "y": 49},
            "muzzleR": {"x": 656, "y": 49},
            "auxMuzzles": [{"x": 294, "y": 90}, {"x": 730, "y": 90}],
            "scaleMult": 1.30,
        },
        "helix": {
            "name": "HELIX UNICORN",
            "title": "CELESTIAL PRISM PARAGON",
            "width": 1024,
            "height": 682,
            "anchorX": 512,
            "anchorY": 296,
            "centerMuzzle": {"x": 512, "y": 12},
            "muzzleL": {"x": 366, "y": 54},
            "muzzleR": {"x": 658, "y": 54},
            "auxMuzzles": [{"x": 286, "y": 162}, {"x": 738, "y": 162}],
            "scaleMult": 1.30,
        },
        "dynamo": {
            "name": "DYNAMO PRINCESS",
            "title": "ASTRAL TEMPEST EMPRESS",
            "width": 1024,
            "height": 682,
            "anchorX": 512,
            "anchorY": 278,
            "centerMuzzle": {"x": 512, "y": 32},
            "muzzleL": {"x": 344, "y": 18},
            "muzzleR": {"x": 680, "y": 18},
            "auxMuzzles": [
                {"x": 266, "y": 140},
                {"x": 382, "y": 74},
                {"x": 642, "y": 74},
                {"x": 758, "y": 140},
            ],
            "scaleMult": 1.31,
        },
    }
    geom_path.write_text(json.dumps(geom, indent=2), encoding="utf-8")
    print("PATCHED -> assets/core-geometry-db.json")

    # 2. index.html, app.js, sw.js
    for fname in ("index.html", "app.js"):
        p = ROOT / fname
        txt = p.read_text(encoding="utf-8")
        assert "arcade428_tier8_sovereign" in txt, f"{fname} missing arcade428_tier8_sovereign"
        p.write_text(txt.replace("arcade428_tier8_sovereign", "arcade429_tier9_celestial"), encoding="utf-8")
        print(f"PATCHED -> {fname}")

    sw_path = ROOT / "sw.js"
    sw_txt = sw_path.read_text(encoding="utf-8")
    sw_txt = replace_once(
        sw_txt,
        "'./assets/core-meteor-t8-showcase.png?v=arcade428_tier8_sovereign',",
        """'./assets/core-meteor-t8-showcase.png?v=arcade429_tier9_celestial',
  './assets/core-dynamo-t9.png?v=arcade429_tier9_celestial',
  './assets/core-dynamo-t9-body.png?v=arcade429_tier9_celestial',
  './assets/core-dynamo-t9-guns.png?v=arcade429_tier9_celestial',
  './assets/core-dynamo-t9-showcase.png?v=arcade429_tier9_celestial',
  './assets/core-helix-t9.png?v=arcade429_tier9_celestial',
  './assets/core-helix-t9-body.png?v=arcade429_tier9_celestial',
  './assets/core-helix-t9-guns.png?v=arcade429_tier9_celestial',
  './assets/core-helix-t9-showcase.png?v=arcade429_tier9_celestial',
  './assets/core-meteor-t9.png?v=arcade429_tier9_celestial',
  './assets/core-meteor-t9-body.png?v=arcade429_tier9_celestial',
  './assets/core-meteor-t9-guns.png?v=arcade429_tier9_celestial',
  './assets/core-meteor-t9-showcase.png?v=arcade429_tier9_celestial',""",
        "sw.js add Tier IX assets",
    )
    sw_txt = sw_txt.replace("arcade428_tier8_sovereign", "arcade429_tier9_celestial")
    sw_path.write_text(sw_txt, encoding="utf-8")
    print("PATCHED -> sw.js")

    g_path = ROOT / "game.js"
    g = g_path.read_text(encoding="utf-8")

    # 3. Audio: playTier9Ascension + Tier IX primary weapon harmonic layer (zero sawtooth for Dynamo)
    g = replace_once(
        g,
        """      this._vibrate([35, 20, 70, 20, 110]);
    }

    playPhaseSwitch()""",
        """      this._vibrate([35, 20, 70, 20, 110]);
    }

    // === ADDED (v429): Grand 11-Note Celestial Apex Ascension Fanfare (Tier VIII -> Tier IX) ===
    playTier9Ascension(mode = 'dynamo') {
      if (this.isMuted) return;
      this.init();
      try {
        const ac = this.ctx;
        const t0 = ac.currentTime;
        const root = (mode === 'meteor') ? 220.00 : (mode === 'helix' ? 293.66 : 261.63);
        const ratios = [1.0, 1.25, 1.5, 1.875, 2.0, 2.25, 2.5, 3.0, 3.375, 4.0, 4.5];
        ratios.forEach((r, idx) => {
          const nt = t0 + 0.04 + idx * 0.056;
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.type = (idx % 3 === 0) ? 'triangle' : 'sine';
          o.frequency.setValueAtTime(root * r, nt);
          g.gain.setValueAtTime(0.001, nt);
          g.gain.linearRampToValueAtTime(0.17, nt + 0.025);
          g.gain.exponentialRampToValueAtTime(0.0008, nt + 0.82);
          o.connect(g);
          g.connect(ac.destination);
          o.start(nt);
          o.stop(nt + 0.86);
        });
      } catch (e) {}
      this._vibrate([40, 18, 80, 18, 125]);
    }

    playPhaseSwitch()""",
        "playTier9Ascension",
    )

    g = replace_once(
        g,
        "const pitchBoost = 1 + (Math.min(8, tier) - 1) * 0.045;",
        "const pitchBoost = 1 + (Math.min(9, tier) - 1) * 0.048;",
        "playCoreCannonShot pitchBoost T9",
    )
    g = replace_once(
        g,
        """          const tClamp = Math.max(1, Math.min(8, Number(tier) || 1));
          const tNorm = (tClamp - 1) / 7;""",
        """          const tClamp = Math.max(1, Math.min(9, Number(tier) || 1));
          const tNorm = (tClamp - 1) / 8;""",
        "Dynamo Audio T9 clamp",
    )
    g = replace_once(
        g,
        """          if (tClamp >= 8) {
            harmonics.push({ freq: fRoot * 2.502, type: 'sine', vol: 0.020 });
          }""",
        """          if (tClamp >= 8) {
            harmonics.push({ freq: fRoot * 2.502, type: 'sine', vol: 0.020 });
          }
          if (tClamp >= 9) {
            harmonics.push({ freq: fRoot * 3.005, type: 'sine', vol: 0.018 });
            harmonics.push({ freq: fRoot * 3.996, type: 'sine', vol: 0.014 });
          }""",
        "Dynamo Audio T9 celestial harmonics",
    )
    g = replace_once(
        g,
        """            const subStart = (tClamp >= 8) ? 140 : ((tClamp >= 7) ? 162 : 195);
            const subEnd = (tClamp >= 8) ? 48 : ((tClamp >= 7) ? 56 : 78);
            const subDur = 0.075 + ((tClamp >= 8) ? 0.048 : ((tClamp >= 7) ? 0.035 : 0));
            const subVol = (tClamp >= 8) ? 0.112 : ((tClamp >= 7) ? 0.095 : ((tClamp >= 6) ? 0.072 : 0.055));""",
        """            const subStart = (tClamp >= 9) ? 128 : ((tClamp >= 8) ? 140 : ((tClamp >= 7) ? 162 : 195));
            const subEnd = (tClamp >= 9) ? 42 : ((tClamp >= 8) ? 48 : ((tClamp >= 7) ? 56 : 78));
            const subDur = 0.075 + ((tClamp >= 9) ? 0.062 : ((tClamp >= 8) ? 0.048 : ((tClamp >= 7) ? 0.035 : 0)));
            const subVol = (tClamp >= 9) ? 0.125 : ((tClamp >= 8) ? 0.112 : ((tClamp >= 7) ? 0.095 : ((tClamp >= 6) ? 0.072 : 0.055)));""",
        "Dynamo Audio T9 sub punch",
    )

    # 4. CORE_GEOMETRY_DB & TIER9_SPECS & CoreGeometryDB
    g = replace_once(
        g,
        """    tipXRef: { 1: 168, 2: 256, 3: 336, 4: 416, 5: 496, 6: 516, 7: 524, 8: 532 },
    halfTopRef: { 1: 215, 2: 215, 3: 215, 4: 245, 5: 270, 6: 315, 7: 328, 8: 355 },
    halfBotRef: { 1: 215, 2: 215, 3: 215, 4: 235, 5: 260, 6: 435, 7: 445, 8: 460 }""",
        """    tipXRef: { 1: 168, 2: 256, 3: 336, 4: 416, 5: 496, 6: 516, 7: 524, 8: 532, 9: 540 },
    halfTopRef: { 1: 215, 2: 215, 3: 215, 4: 245, 5: 270, 6: 315, 7: 328, 8: 355, 9: 372 },
    halfBotRef: { 1: 215, 2: 215, 3: 215, 4: 235, 5: 260, 6: 435, 7: 445, 8: 460, 9: 472 }""",
        "CORE_GEOMETRY_DB T9 refs",
    )

    g = replace_once(
        g,
        """  const CoreGeometryDB = {
    data: null,
    TIER6_SPECS,
    TIER7_SPECS,
    TIER8_SPECS,
    load() {""",
        """  const TIER9_SPECS = {
    meteor: {
      name: 'METEOR DRAGON',
      title: 'SUPERNOVA FORGE SOVEREIGN',
      width: 1024,
      height: 682,
      anchorX: 512,
      anchorY: 272,
      centerMuzzle: { x: 512, y: 14 },
      muzzleL: { x: 368, y: 49 },
      muzzleR: { x: 656, y: 49 },
      auxMuzzles: [{ x: 294, y: 90 }, { x: 730, y: 90 }],
      scaleMult: 1.30
    },
    helix: {
      name: 'HELIX UNICORN',
      title: 'CELESTIAL PRISM PARAGON',
      width: 1024,
      height: 682,
      anchorX: 512,
      anchorY: 296,
      centerMuzzle: { x: 512, y: 12 },
      muzzleL: { x: 366, y: 54 },
      muzzleR: { x: 658, y: 54 },
      auxMuzzles: [{ x: 286, y: 162 }, { x: 738, y: 162 }],
      scaleMult: 1.30
    },
    dynamo: {
      name: 'DYNAMO PRINCESS',
      title: 'ASTRAL TEMPEST EMPRESS',
      width: 1024,
      height: 682,
      anchorX: 512,
      anchorY: 278,
      centerMuzzle: { x: 512, y: 32 },
      muzzleL: { x: 344, y: 18 },
      muzzleR: { x: 680, y: 18 },
      auxMuzzles: [
        { x: 266, y: 140 },
        { x: 382, y: 74 },
        { x: 642, y: 74 },
        { x: 758, y: 140 }
      ],
      scaleMult: 1.31
    }
  };

  const CoreGeometryDB = {
    data: null,
    TIER6_SPECS,
    TIER7_SPECS,
    TIER8_SPECS,
    TIER9_SPECS,
    load() {""",
        "TIER9_SPECS declaration",
    )

    g = replace_once(
        g,
        """              if (s && TIER8_SPECS[m]) {
                if (typeof s.anchorX === 'number') TIER8_SPECS[m].anchorX = s.anchorX;
                if (typeof s.anchorY === 'number') TIER8_SPECS[m].anchorY = s.anchorY;
                if (s.centerMuzzle) TIER8_SPECS[m].centerMuzzle = s.centerMuzzle;
                if (s.muzzleL) TIER8_SPECS[m].muzzleL = s.muzzleL;
                if (s.muzzleR) TIER8_SPECS[m].muzzleR = s.muzzleR;
                if (Array.isArray(s.auxMuzzles)) TIER8_SPECS[m].auxMuzzles = s.auxMuzzles;
                if (typeof s.scaleMult === 'number') TIER8_SPECS[m].scaleMult = s.scaleMult;
              }
            });
          }
        })""",
        """              if (s && TIER8_SPECS[m]) {
                if (typeof s.anchorX === 'number') TIER8_SPECS[m].anchorX = s.anchorX;
                if (typeof s.anchorY === 'number') TIER8_SPECS[m].anchorY = s.anchorY;
                if (s.centerMuzzle) TIER8_SPECS[m].centerMuzzle = s.centerMuzzle;
                if (s.muzzleL) TIER8_SPECS[m].muzzleL = s.muzzleL;
                if (s.muzzleR) TIER8_SPECS[m].muzzleR = s.muzzleR;
                if (Array.isArray(s.auxMuzzles)) TIER8_SPECS[m].auxMuzzles = s.auxMuzzles;
                if (typeof s.scaleMult === 'number') TIER8_SPECS[m].scaleMult = s.scaleMult;
              }
            });
          }
          if (json.tier9Specs) {
            ['meteor', 'helix', 'dynamo'].forEach((m) => {
              const s = json.tier9Specs[m];
              if (s && TIER9_SPECS[m]) {
                if (typeof s.anchorX === 'number') TIER9_SPECS[m].anchorX = s.anchorX;
                if (typeof s.anchorY === 'number') TIER9_SPECS[m].anchorY = s.anchorY;
                if (s.centerMuzzle) TIER9_SPECS[m].centerMuzzle = s.centerMuzzle;
                if (s.muzzleL) TIER9_SPECS[m].muzzleL = s.muzzleL;
                if (s.muzzleR) TIER9_SPECS[m].muzzleR = s.muzzleR;
                if (Array.isArray(s.auxMuzzles)) TIER9_SPECS[m].auxMuzzles = s.auxMuzzles;
                if (typeof s.scaleMult === 'number') TIER9_SPECS[m].scaleMult = s.scaleMult;
              }
            });
          }
        })""",
        "tier9Specs JSON loader",
    )

    g = replace_once(
        g,
        """    _interpMetric(map, tierVal) {
      const c = Math.max(1, Math.min(8, Number.isFinite(tierVal) ? tierVal : 1));
      const lo = Math.floor(c);
      const hi = Math.min(8, lo + 1);""",
        """    _interpMetric(map, tierVal) {
      const c = Math.max(1, Math.min(9, Number.isFinite(tierVal) ? tierVal : 1));
      const lo = Math.floor(c);
      const hi = Math.min(9, lo + 1);""",
        "_interpMetric clamp T9",
    )

    g = replace_once(
        g,
        "const tCur = Math.max(1, Math.min(8, Number.isFinite(tier) ? tier : 1));",
        "const tCur = Math.max(1, Math.min(9, Number.isFinite(tier) ? tier : 1));",
        "computeCoreMetrics tCur T9",
    )

    g = replace_once(
        g,
        """    clampCatcherPosition(rawX, rawY, canvasW, canvasH, tier, isTouchMode, isReflexMode, reflexBottomMargin) {""",
        """    getTier9DrawLayout(mode, u) {
      const mKey = (mode === 'realm') ? 'dynamo' : (mode || 'dynamo');
      const spec = TIER9_SPECS[mKey] || TIER9_SPECS.dynamo;
      const scale = (68.0 / 150.0) * u * (spec.scaleMult || 1.30);
      return {
        spec,
        scale,
        drawW: spec.width * scale,
        drawH: spec.height * scale,
        anchorOffX: spec.anchorX * scale,
        anchorOffY: spec.anchorY * scale
      };
    },
    getTier9Muzzles(mode, u, cx, cy, bankAngle = 0) {
      const lay = this.getTier9DrawLayout(mode, u);
      const rot = bankAngle || 0;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const toWorld = (m) => {
        const lx = (m.x - lay.spec.anchorX) * lay.scale;
        const ly = (m.y - lay.spec.anchorY) * lay.scale;
        return {
          x: cx + lx * cosR - ly * sinR,
          y: cy + lx * sinR + ly * cosR
        };
      };
      return {
        center: toWorld(lay.spec.centerMuzzle),
        left: toWorld(lay.spec.muzzleL),
        right: toWorld(lay.spec.muzzleR),
        aux: (lay.spec.auxMuzzles || []).map(toWorld),
        layout: lay
      };
    },
    clampCatcherPosition(rawX, rawY, canvasW, canvasH, tier, isTouchMode, isReflexMode, reflexBottomMargin) {""",
        "getTier9DrawLayout and getTier9Muzzles",
    )

    # 5. LayeredT4Assets preloads for Tier IX
    g = replace_once(
        g,
        """    coreT8Body: { dynamo: new Image(), helix: new Image(), meteor: new Image() },
    coreT8Guns: { dynamo: new Image(), helix: new Image(), meteor: new Image() },
    coreT8Showcase: { dynamo: new Image(), helix: new Image(), meteor: new Image() },""",
        """    coreT8Body: { dynamo: new Image(), helix: new Image(), meteor: new Image() },
    coreT8Guns: { dynamo: new Image(), helix: new Image(), meteor: new Image() },
    coreT8Showcase: { dynamo: new Image(), helix: new Image(), meteor: new Image() },
    coreT9Body: { dynamo: new Image(), helix: new Image(), meteor: new Image() },
    coreT9Guns: { dynamo: new Image(), helix: new Image(), meteor: new Image() },
    coreT9Showcase: { dynamo: new Image(), helix: new Image(), meteor: new Image() },""",
        "LayeredT4Assets T9 Image objects",
    )

    g = replace_once(
        g,
        """      coreT8Body: { dynamo: false, helix: false, meteor: false },
      coreT8Guns: { dynamo: false, helix: false, meteor: false },
      coreT8Showcase: { dynamo: false, helix: false, meteor: false },""",
        """      coreT8Body: { dynamo: false, helix: false, meteor: false },
      coreT8Guns: { dynamo: false, helix: false, meteor: false },
      coreT8Showcase: { dynamo: false, helix: false, meteor: false },
      coreT9Body: { dynamo: false, helix: false, meteor: false },
      coreT9Guns: { dynamo: false, helix: false, meteor: false },
      coreT9Showcase: { dynamo: false, helix: false, meteor: false },""",
        "LayeredT4Assets.loaded T9 flags",
    )

    g = replace_once(
        g,
        """    LayeredT4Assets.coreT8Showcase[m].onload = () => { LayeredT4Assets.loaded.coreT8Showcase[m] = true; };
    LayeredT4Assets.coreT8Showcase[m].src = `assets/core-${m}-t8-showcase.png?v=arcade428_tier8_sovereign`;

    for (let t = 1; t <= 8; t++) {""",
        """    LayeredT4Assets.coreT8Showcase[m].onload = () => { LayeredT4Assets.loaded.coreT8Showcase[m] = true; };
    LayeredT4Assets.coreT8Showcase[m].src = `assets/core-${m}-t8-showcase.png?v=arcade429_tier9_celestial`;

    LayeredT4Assets.coreT9Body[m].onload = () => { LayeredT4Assets.loaded.coreT9Body[m] = true; };
    LayeredT4Assets.coreT9Body[m].src = `assets/core-${m}-t9-body.png?v=arcade429_tier9_celestial`;

    LayeredT4Assets.coreT9Guns[m].onload = () => { LayeredT4Assets.loaded.coreT9Guns[m] = true; };
    LayeredT4Assets.coreT9Guns[m].src = `assets/core-${m}-t9-guns.png?v=arcade429_tier9_celestial`;

    LayeredT4Assets.coreT9Showcase[m].onload = () => { LayeredT4Assets.loaded.coreT9Showcase[m] = true; };
    LayeredT4Assets.coreT9Showcase[m].src = `assets/core-${m}-t9-showcase.png?v=arcade429_tier9_celestial`;

    for (let t = 1; t <= 9; t++) {""",
        "Preload Tier IX sprites loop",
    )

    # 6. CoreKinematics Tier IX Kinesthetic Feel System (afterimage ghosts, prism ribbons, molten ember wake, recoil kickback, deploy lock ring)
    g = replace_once(
        g,
        """    worldStreaks: [],

    reset() {""",
        """    worldStreaks: [],
    t9Feel: {
      deployLockUntil: 0,
      wasDeployed: false,
      recoilY: 0,
      recoilVel: 0,
      ghosts: [],
      lastGhostAt: 0,
      ribbonL: [],
      ribbonR: [],
      embers: [],
      heatRings: []
    },

    triggerTier9Recoil(mode = 'dynamo', cx = 0, cy = 0, u = 1) {
      const f = this.t9Feel;
      if (!f) return;
      const kick = (mode === 'meteor') ? 5.8 : (mode === 'dynamo' ? 3.8 : 2.5);
      f.recoilVel = Math.min(18.0, (f.recoilVel || 0) + kick);
      if (mode === 'meteor' && f.heatRings.length < 6) {
        f.heatRings.push({ x: cx, y: cy - 110 * u, r: 16 * u, maxR: 78 * u, alpha: 0.92, rot: Math.random() * 0.5 });
      }
    },

    reset() {""",
        "CoreKinematics t9Feel state",
    )

    g = replace_once(
        g,
        """      this.impactCinders = [];
      this.worldStreaks = [];
    },""",
        """      this.impactCinders = [];
      this.worldStreaks = [];
      this.t9Feel = {
        deployLockUntil: 0,
        wasDeployed: false,
        recoilY: 0,
        recoilVel: 0,
        ghosts: [],
        lastGhostAt: 0,
        ribbonL: [],
        ribbonR: [],
        embers: [],
        heatRings: []
      };
    },""",
        "CoreKinematics.reset t9Feel",
    )

    g = replace_once(
        g,
        """      // 10. Update Graze & Shield Deflection Sparks""",
        """      // 9B. Tier IX Kinesthetic Feel Physics (Spring Recoil, Deploy Lock-In, Movement Trails)
      const t9f = this.t9Feel;
      if (t9f) {
        const isDepNow = (typeof state !== 'undefined' && (state.gunDeployT || 0) > 0.2);
        if (isDepNow && !t9f.wasDeployed && targetTier >= 9) {
          t9f.deployLockUntil = now + 260;
        }
        t9f.wasDeployed = isDepNow;

        t9f.recoilVel = (t9f.recoilVel - t9f.recoilY * 0.34 * dt) * Math.pow(0.68, dt);
        t9f.recoilY = Math.max(0, Math.min(26, t9f.recoilY + t9f.recoilVel * dt));

        if (targetTier >= 9) {
          if (mode === 'dynamo') {
            if (Math.abs(this.vx) > 4.6 && (now - (t9f.lastGhostAt || 0)) > 26) {
              t9f.lastGhostAt = now;
              t9f.ghosts.push({ x: catcherPixelX, y: catcherPixelY, bank: this.bodyBank || 0, bornAt: now, maxAge: 210 });
              if (t9f.ghosts.length > 6) t9f.ghosts.shift();
            }
          } else if (mode === 'helix') {
            const span = 148 * Math.min(1.15, Math.max(0.6, (typeof CoreGeometryDB !== 'undefined' ? (CoreGeometryDB.getTier9DrawLayout('helix', 0.72).scale / 0.4) : 1)));
            const bk = (this.bodyBank || 0) * 0.42;
            const cosB = Math.cos(bk);
            const sinB = Math.sin(bk);
            const wtY = -12 + (this.tipY || 0) * 0.35;
            t9f.ribbonL.push({
              x: catcherPixelX + (-span * cosB - wtY * sinB),
              y: catcherPixelY + (-span * sinB + wtY * cosB),
              bornAt: now
            });
            t9f.ribbonR.push({
              x: catcherPixelX + (span * cosB - wtY * sinB),
              y: catcherPixelY + (span * sinB + wtY * cosB),
              bornAt: now
            });
            if (t9f.ribbonL.length > 15) t9f.ribbonL.shift();
            if (t9f.ribbonR.length > 15) t9f.ribbonR.shift();
          } else if (mode === 'meteor') {
            if (speed2D > 2.2 || isDepNow) {
              for (let ek = 0; ek < (isDepNow ? 2 : 1); ek++) {
                if (t9f.embers.length < 24) {
                  t9f.embers.push({
                    x: catcherPixelX + (Math.random() - 0.5) * 140,
                    y: catcherPixelY + 12 + (Math.random() - 0.5) * 28,
                    vx: -this.vx * 0.22 + (Math.random() - 0.5) * 1.4,
                    vy: 1.4 + Math.random() * 2.2,
                    r: 2.2 + Math.random() * 2.8,
                    life: 0,
                    maxLife: 16 + Math.random() * 10
                  });
                }
              }
            }
          }
        }

        for (let i = t9f.ghosts.length - 1; i >= 0; i--) {
          if ((now - t9f.ghosts[i].bornAt) >= t9f.ghosts[i].maxAge) t9f.ghosts.splice(i, 1);
        }
        while (t9f.ribbonL.length > 0 && (now - t9f.ribbonL[0].bornAt) > 260) t9f.ribbonL.shift();
        while (t9f.ribbonR.length > 0 && (now - t9f.ribbonR[0].bornAt) > 260) t9f.ribbonR.shift();
        for (let i = t9f.embers.length - 1; i >= 0; i--) {
          const e = t9f.embers[i];
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.life += dt;
          if (e.life >= e.maxLife) t9f.embers.splice(i, 1);
        }
        for (let i = t9f.heatRings.length - 1; i >= 0; i--) {
          const hr = t9f.heatRings[i];
          hr.r += (hr.maxR - hr.r) * 0.22 * dt;
          hr.alpha -= 0.085 * dt;
          if (hr.alpha <= 0.02) t9f.heatRings.splice(i, 1);
        }
      }

      // 10. Update Graze & Shield Deflection Sparks""",
        "CoreKinematics Tier IX feel loop",
    )

    # 7. Tier6HatchSystem direct evolution Tier VIII -> Tier IX (no egg revert)
    g = replace_once(
        g,
        """    start(mode, now, targetTier = 6) {
      const mKey = (mode === 'realm') ? 'dynamo' : (mode || 'dynamo');
      const tgt = (targetTier >= 8) ? 8 : ((targetTier >= 7) ? 7 : 6);""",
        """    start(mode, now, targetTier = 6) {
      const mKey = (mode === 'realm') ? 'dynamo' : (mode || 'dynamo');
      const tgt = (targetTier >= 9) ? 9 : ((targetTier >= 8) ? 8 : ((targetTier >= 7) ? 7 : 6));""",
        "Tier6HatchSystem.start targetTier T9",
    )

    g = replace_once(
        g,
        """      state.globalScreenShake = Math.max(state.globalScreenShake || 0, tgt >= 8 ? 18 : (tgt >= 7 ? 14 : 11));
      if (tgt >= 8 && typeof audio !== 'undefined' && audio.playTier8Ascension) {
        audio.playTier8Ascension(mKey);""",
        """      state.globalScreenShake = Math.max(state.globalScreenShake || 0, tgt >= 9 ? 21 : (tgt >= 8 ? 18 : (tgt >= 7 ? 14 : 11)));
      if (tgt >= 9 && typeof audio !== 'undefined' && audio.playTier9Ascension) {
        audio.playTier9Ascension(mKey);
      } else if (tgt >= 8 && typeof audio !== 'undefined' && audio.playTier8Ascension) {
        audio.playTier8Ascension(mKey);""",
        "Tier6HatchSystem playTier9Ascension",
    )

    g = replace_once(
        g,
        """    _renderTier7Evolution(ctx, mKey, u, now, elapsed, tgtTier = 7) {
      const isT8 = tgtTier >= 8;""",
        """    _renderTier7Evolution(ctx, mKey, u, now, elapsed, tgtTier = 7) {
      const isT9 = tgtTier >= 9;
      const isT8 = tgtTier === 8;""",
        "_renderTier7Evolution isT9 flag",
    )

    g = replace_once(
        g,
        """        if (isT8) QuantumRenderer._drawTier7Character(ctx, mKey, 0, 0, u, now, false);
        else QuantumRenderer._drawTier6Character(ctx, mKey, 0, 0, u, now, false);""",
        """        if (isT9) QuantumRenderer._drawTier8Character(ctx, mKey, 0, 0, u, now, false);
        else if (isT8) QuantumRenderer._drawTier7Character(ctx, mKey, 0, 0, u, now, false);
        else QuantumRenderer._drawTier6Character(ctx, mKey, 0, 0, u, now, false);""",
        "_renderTier7Evolution Phase 1 charge T9",
    )

    g = replace_once(
        g,
        """          if (isT8) {
            QuantumRenderer._drawTier8Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: pIn, settleProgress: 0.5 });
          } else {
            QuantumRenderer._drawTier7Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: pIn, settleProgress: 0.5 });
          }""",
        """          if (isT9) {
            QuantumRenderer._drawTier9Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: pIn, settleProgress: 0.5 });
          } else if (isT8) {
            QuantumRenderer._drawTier8Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: pIn, settleProgress: 0.5 });
          } else {
            QuantumRenderer._drawTier7Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: pIn, settleProgress: 0.5 });
          }""",
        "_renderTier7Evolution Phase 2 drawTier9",
    )

    g = replace_once(
        g,
        """        if (isT8) {
          QuantumRenderer._drawTier8Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: 1, settleProgress: p3 });
        } else {
          QuantumRenderer._drawTier7Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: 1, settleProgress: p3 });
        }""",
        """        if (isT9) {
          QuantumRenderer._drawTier9Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: 1, settleProgress: p3 });
        } else if (isT8) {
          QuantumRenderer._drawTier8Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: 1, settleProgress: p3 });
        } else {
          QuantumRenderer._drawTier7Character(ctx, mKey, 0, 0, u, now, false, { revealProgress: 1, settleProgress: p3 });
        }""",
        "_renderTier7Evolution Phase 3 drawTier9",
    )

    g = replace_once(
        g,
        """      const isT8Banner = (this.targetTier >= 8);
      const isT7Banner = (this.targetTier === 7);
      const spec = (isT8Banner ? TIER8_SPECS[this.mode] : (isT7Banner ? TIER7_SPECS[this.mode] : TIER6_SPECS[this.mode])) || TIER6_SPECS.dynamo;
      const bannerLabel = isT8Banner
        ? `TIER VIII · ${spec.title || spec.name}`
        : (isT7Banner ? `TIER VII · ${spec.title || spec.name}` : `TIER VI · ${spec.name}`);
      const col = isT8Banner ? '#a5f3fc' : (isT7Banner ? '#fde047' : ((this.mode === 'meteor') ? '#fbbf24' : (this.mode === 'helix' ? '#67e8f9' : '#e879f9')));""",
        """      const isT9Banner = (this.targetTier >= 9);
      const isT8Banner = (this.targetTier === 8);
      const isT7Banner = (this.targetTier === 7);
      const spec = (isT9Banner ? TIER9_SPECS[this.mode] : (isT8Banner ? TIER8_SPECS[this.mode] : (isT7Banner ? TIER7_SPECS[this.mode] : TIER6_SPECS[this.mode]))) || TIER6_SPECS.dynamo;
      const bannerLabel = isT9Banner
        ? `TIER IX · ${spec.title || spec.name}`
        : (isT8Banner
          ? `TIER VIII · ${spec.title || spec.name}`
          : (isT7Banner ? `TIER VII · ${spec.title || spec.name}` : `TIER VI · ${spec.name}`));
      const col = isT9Banner ? '#fef08a' : (isT8Banner ? '#a5f3fc' : (isT7Banner ? '#fde047' : ((this.mode === 'meteor') ? '#fbbf24' : (this.mode === 'helix' ? '#67e8f9' : '#e879f9'))));""",
        "Tier6HatchSystem renderBanner T9",
    )

    # 8. QuantumRenderer: _tier9RigCache, _getTier9ArticulatedRig, _drawTier9Character & hook in _drawLayeredWingedCore
    g = replace_once(
        g,
        """    _tier7RigCache: {},
    _tier8RigCache: {},""",
        """    _tier7RigCache: {},
    _tier8RigCache: {},
    _tier9RigCache: {},""",
        "_tier9RigCache",
    )

    g = replace_once(
        g,
        """    // Master Multi-Layered Chrome Core Renderer (Dynamo, Helix, Meteor — Tiers I through VIII)
    _drawLayeredWingedCore(ctx, mode, cx, cy, now, tier = 4, customScale = null, isPortalPreview = false, skipHatchOverride = false) {
      const tierIdx = Math.min(8, Math.max(1, tier | 0));""",
        """    _getTier9ArticulatedRig(mKey) {
      const bodySpr = LayeredT4Assets.coreT9Body && LayeredT4Assets.coreT9Body[mKey];
      const bodyOk = !!(LayeredT4Assets.loaded.coreT9Body && LayeredT4Assets.loaded.coreT9Body[mKey] && bodySpr && bodySpr.naturalWidth > 0);
      const gunsSpr = LayeredT4Assets.coreT9Guns && LayeredT4Assets.coreT9Guns[mKey];
      const gunsOk = !!(LayeredT4Assets.loaded.coreT9Guns && LayeredT4Assets.loaded.coreT9Guns[mKey] && gunsSpr && gunsSpr.naturalWidth > 0);
      const cached = this._tier9RigCache[mKey];
      if (cached && cached.hasSplitLayers === (bodyOk && gunsOk)) return cached;

      if (!bodyOk || !bodySpr) return null;
      const spr = bodySpr;
      const W = 1024, H = 682;
      const cfgMap = {
        dynamo: { seamL: 368, seamR: 656, seamBotY: 420, gunPivot: { x: 512, y: 175 }, headY: 180, flapAmp: 36, tailAmp: 22 },
        helix:  { seamL: 444, seamR: 580, seamBotY: 410, gunPivot: { x: 512, y: 188 }, headY: 175, flapAmp: 38, tailAmp: 23 },
        meteor: { seamL: 434, seamR: 590, seamBotY: 412, gunPivot: { x: 512, y: 172 }, headY: 120, flapAmp: 42, tailAmp: 23 }
      };
      const scratch = (cached && cached.bodyScratch) || document.createElement('canvas');
      scratch.width = W; scratch.height = H;
      const layers3d = (cached && cached.layers3d) || this._buildTier63DLayers(spr, mKey);
      const rig = {
        full: spr,
        body: spr,
        guns: (gunsOk ? gunsSpr : null),
        hasSplitLayers: Boolean(bodyOk && gunsOk),
        W,
        H,
        cfg: cfgMap[mKey] || cfgMap.dynamo,
        bodyScratch: scratch,
        bodyScratchCtx: scratch.getContext('2d'),
        layers3d
      };
      this._tier9RigCache[mKey] = rig;
      return rig;
    },

    _drawTier9MovementFeel(ctx, mKey, cx, cy, u, now, rig, lay) {
      const f = (typeof CoreKinematics !== 'undefined' && CoreKinematics.t9Feel) ? CoreKinematics.t9Feel : null;
      if (!f) return;

      // A. Dynamo Astral Sapphire Afterimage Ghosts during high-speed sweeps
      if (mKey === 'dynamo' && f.ghosts && f.ghosts.length > 0 && rig && rig.body) {
        for (let gi = 0; gi < f.ghosts.length; gi++) {
          const gh = f.ghosts[gi];
          const age = Math.max(0, now - gh.bornAt);
          const ga = Math.max(0, 1.0 - age / gh.maxAge);
          if (ga <= 0.02) continue;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = ga * 0.24;
          ctx.translate(gh.x, gh.y);
          ctx.rotate((gh.bank || 0) * 0.45);
          ctx.drawImage(rig.body, -lay.anchorOffX, -lay.anchorOffY, lay.drawW, lay.drawH);
          const glowSpr = this._getGlowSprite('cyan');
          const gR = 96 * u * ga;
          ctx.globalAlpha = ga * 0.22;
          ctx.drawImage(glowSpr, -gR, -gR * 0.65, gR * 2, gR * 1.3);
          ctx.restore();
        }
      }

      // B. Helix Dual Prismatic Wingtip Light Ribbons
      if (mKey === 'helix' && f.ribbonL && f.ribbonR) {
        const drawRibbon = (pts, colA, colB) => {
          if (!pts || pts.length < 2) return;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.lineCap = 'round';
          for (let i = 1; i < pts.length; i++) {
            const prog = i / pts.length;
            ctx.strokeStyle = (i % 2 === 0) ? colA : colB;
            ctx.globalAlpha = prog * 0.62;
            ctx.lineWidth = Math.max(1.8, (1.8 + prog * 5.2) * u);
            ctx.beginPath();
            ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
            ctx.lineTo(pts[i].x, pts[i].y);
            ctx.stroke();
          }
          ctx.restore();
        };
        drawRibbon(f.ribbonL, '#67e8f9', '#f472b6');
        drawRibbon(f.ribbonR, '#f472b6', '#a5f3fc');
      }

      // C. Meteor Molten Volcanic Ember Wake & Solar Heat Rings
      if (mKey === 'meteor') {
        if (f.embers && f.embers.length > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let ei = 0; ei < f.embers.length; ei++) {
            const em = f.embers[ei];
            const ea = Math.max(0, 1.0 - em.life / em.maxLife);
            ctx.fillStyle = (ei % 2 === 0) ? `rgba(253, 224, 71, ${ea * 0.85})` : `rgba(249, 115, 22, ${ea * 0.80})`;
            ctx.beginPath();
            ctx.arc(em.x, em.y, em.r * u * (0.4 + 0.6 * ea), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        if (f.heatRings && f.heatRings.length > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let ri = 0; ri < f.heatRings.length; ri++) {
            const hr = f.heatRings[ri];
            ctx.strokeStyle = `rgba(253, 224, 71, ${Math.max(0, hr.alpha * 0.78)})`;
            ctx.lineWidth = Math.max(1.8, 2.8 * u);
            ctx.beginPath();
            for (let v = 0; v <= 8; v++) {
              const ang = hr.rot + (v / 8) * Math.PI * 2;
              const px = hr.x + Math.cos(ang) * hr.r;
              const py = hr.y + Math.sin(ang) * hr.r * 0.44;
              if (v === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    },

    // Playable Tier IX Celestial Apex 3D Volumetric In-Game Model Renderer
    _drawTier9Character(ctx, mode, cx, cy, u, now, isPortalPreview = false, opts = null) {
      const mKey = (mode === 'realm') ? 'dynamo' : (mode || 'dynamo');
      const rig = this._getTier9ArticulatedRig(mKey);
      if (!rig || !rig.body) {
        this._drawTier8Character(ctx, mode, cx, cy, u, now, isPortalPreview, opts);
        return;
      }

      const lay = CoreGeometryDB.getTier9DrawLayout(mKey, u);
      const scale = lay.scale;
      const ancX = lay.spec.anchorX;
      const ancY = lay.spec.anchorY;
      const motionMult = _prefersReducedMotion ? 0.25 : 1.0;
      const t9f = (!isPortalPreview && typeof CoreKinematics !== 'undefined') ? CoreKinematics.t9Feel : null;
      const bankMult = (mKey === 'dynamo') ? 0.50 : (mKey === 'helix' ? 0.44 : 0.36);
      const bank = isPortalPreview ? (Math.sin(now * 0.0019) * 0.03) : ((CoreKinematics.bodyBank || 0) * bankMult);
      const pitchCompY = isPortalPreview ? 1.0 : (1.0 - Math.abs(CoreKinematics.pitchAngle || 0) * 0.17);
      const levY = Math.sin(now * 0.0040) * 3.8 * u * motionMult;
      const breath = 1.0 + Math.sin(now * 0.0048) * 0.017 * motionMult;
      const vxNorm = isPortalPreview ? Math.sin(now * 0.0015) * 0.25 : Math.max(-1.0, Math.min(1.0, (CoreKinematics.vx || 0) * 0.052));
      const bankCompressX = Math.max(0.87, 1.0 - Math.abs(bank) * 0.24);
      const physKickY = t9f ? (t9f.recoilY || 0) * u : 0;

      const pRev = (opts && typeof opts.revealProgress === 'number') ? Math.max(0, Math.min(1, opts.revealProgress)) : 1.0;
      const easeRev = 1.0 - Math.pow(1.0 - pRev, 3);
      const isUltActive = Boolean(!isPortalPreview && typeof SkillSystem !== 'undefined' && SkillSystem.activeNova && SkillSystem.activeNova.mode === mKey);

      const moveEnergy = isPortalPreview ? 0 : Math.min(1.0, Math.abs(vxNorm) * 0.65 + ((state.gunDeployT || 0) > 0.2 ? 0.45 : 0));
      const flapMult = (mKey === 'meteor') ? (1.0 + moveEnergy * 0.38) : (1.0 + moveEnergy * 0.20);
      const flapFreq = (isUltActive ? 0.012 : 0.0058 * flapMult) * motionMult;
      const flapPhase = now * flapFreq;
      const flapSin = Math.sin(flapPhase);
      const flapCos = Math.cos(flapPhase);
      const tailPhase = now * 0.0062 * motionMult;

      const gunRecoil = (!isPortalPreview && typeof SkillSystem !== 'undefined' && SkillSystem.gunRecoil) ? SkillSystem.gunRecoil : 0;
      const aimYaw = (!isPortalPreview && CoreKinematics.lockOnProximity > 0.1)
        ? Math.max(-0.20, Math.min(0.20, (CoreKinematics.lockOnDX || 0) * 0.0018))
        : (vxNorm * 0.06);
      const recGun = gunRecoil * 15.0 * (0.9 + 0.2 * Math.sin(now * 0.06)) + (t9f ? (t9f.recoilY || 0) * 1.45 : 0);

      // Realm-specific kinetic movement feel behind sprite (Afterimage ghosts / Wingtip ribbons / Molten embers)
      if (!isPortalPreview) {
        this._drawTier9MovementFeel(ctx, mKey, cx, cy, u, now, rig, lay);
      }

      ctx.save();
      ctx.translate(cx, cy + levY + physKickY * 0.42);
      ctx.rotate(bank);
      ctx.scale(breath * bankCompressX, (2.0 - breath * 0.99) * pitchCompY);

      // 1. Z-Sorted Back Halves of Quintuple 3D Celestial Astrolabe Gyro-Rings + 6 Orbiting Spheres
      const ultRamp3d = isUltActive ? Math.min(1, (now - SkillSystem.activeNova.startAt) / 220) : 0;
      const ringRx = 132 * u * (1.0 + 0.09 * ultRamp3d);
      const ringRy = 41 * u * (1.0 + 0.09 * ultRamp3d);
      const ringY = 12 * u;
      const gyroTiltA = 0.21 + Math.sin(now * 0.0015) * 0.06 * motionMult;
      const gyroTiltB = -0.20 + Math.cos(now * 0.0013) * 0.05 * motionMult;
      const gyroTiltC = 0.08 * Math.sin(now * 0.0022) * motionMult;
      const gyroTiltD = -0.09 * Math.cos(now * 0.0025) * motionMult;
      const gyroTiltE = 0.035 * Math.sin(now * 0.0031) * motionMult;
      const orbSpr = this._getGlowSprite(mKey === 'meteor' ? 'gold' : (mKey === 'helix' ? 'helix' : 'cyan'));

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(0, ringY);

      // Ring A (back) + 6 spheres back arc
      ctx.save();
      ctx.rotate(gyroTiltA);
      ctx.strokeStyle = mKey === 'meteor' ? 'rgba(251, 146, 60, 0.50)' : (mKey === 'helix' ? 'rgba(103, 232, 249, 0.50)' : 'rgba(165, 243, 252, 0.52)');
      ctx.lineWidth = Math.max(2.4, 5.0 * u);
      ctx.beginPath();
      ctx.ellipse(0, 0, ringRx, ringRy, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
      ctx.lineWidth = Math.max(1.2, 1.9 * u);
      ctx.beginPath();
      ctx.ellipse(0, 0, ringRx, ringRy, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      for (let sIdx = 0; sIdx < 6; sIdx++) {
        const th = (now * 0.0036 + sIdx * ((Math.PI * 2) / 6)) % (Math.PI * 2);
        const sinT = Math.sin(th);
        if (sinT < 0 && orbSpr) {
          const zSc = 0.60 + 0.36 * (1.0 + sinT);
          const ox = Math.cos(th) * ringRx;
          const oy = sinT * ringRy;
          const sr = 16 * u * zSc;
          ctx.globalAlpha = 0.60 * zSc;
          ctx.drawImage(orbSpr, ox - sr, oy - sr, sr * 2, sr * 2);
        }
      }
      ctx.restore();

      // Ring B..E back halves
      [
        { rot: gyroTiltB, mult: 0.90, col: mKey === 'meteor' ? 'rgba(239, 68, 68, 0.42)' : (mKey === 'helix' ? 'rgba(244, 114, 182, 0.42)' : 'rgba(59, 130, 246, 0.46)'), w: 1.9, dash: false },
        { rot: gyroTiltC, mult: 1.12, col: 'rgba(253, 224, 71, 0.38)', w: 1.6, dash: true },
        { rot: gyroTiltD, mult: 1.22, col: mKey === 'meteor' ? 'rgba(253, 224, 71, 0.32)' : 'rgba(165, 243, 252, 0.36)', w: 1.4, dash: false },
        { rot: gyroTiltE, mult: 1.32, col: 'rgba(255, 255, 255, 0.28)', w: 1.2, dash: true }
      ].forEach((rg, idx) => {
        ctx.save();
        ctx.rotate(rg.rot);
        ctx.strokeStyle = rg.col;
        if (rg.dash) {
          ctx.setLineDash([12 * u, 7 * u]);
          ctx.lineDashOffset = (idx % 2 === 0 ? -1 : 1) * now * 0.04;
        }
        ctx.lineWidth = Math.max(1.0, rg.w * u);
        ctx.beginPath();
        ctx.ellipse(0, 0, ringRx * rg.mult, ringRy * rg.mult, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        if (rg.dash) ctx.setLineDash([]);
        ctx.restore();
      });
      ctx.restore();

      // 1B. Volumetric Z-Depth Drop Shadow Silhouette
      if (rig.layers3d && rig.layers3d.shadowSil) {
        ctx.save();
        const shX = (-vxNorm * 14 + 8) * u;
        const shY = (16 + flapSin * 4.2) * u;
        ctx.globalAlpha = 0.52;
        ctx.drawImage(rig.layers3d.shadowSil, -ancX * scale + shX, -ancY * scale + shY, rig.W * scale, rig.H * scale);
        ctx.restore();
      }

      // 2. Seamless 1:1 Partition 3D Perspective Strip-Mesh Body & Wings
      this._renderTier6StripMeshToScratch(rig, flapPhase, tailPhase, vxNorm, bank, easeRev);
      ctx.drawImage(rig.bodyScratch, -ancX * scale, -ancY * scale, rig.W * scale, rig.H * scale);

      // 2B. Dynamic Sobel Normal-Mapped 3D Rim & Key Light Cross-Fade
      if (rig.layers3d) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const baseSpec = Math.max(0.16, flapCos * 0.18) + (isUltActive ? 0.24 : 0.12);
        const leftWeight = Math.min(0.90, Math.max(0.14, baseSpec + Math.max(0, -vxNorm) * 0.45 + Math.max(0, -flapSin) * 0.14));
        const rightWeight = Math.min(0.90, Math.max(0.14, baseSpec + Math.max(0, vxNorm) * 0.45 + Math.max(0, flapSin) * 0.14));
        ctx.globalAlpha = leftWeight;
        ctx.drawImage(rig.layers3d.rimLeft, -ancX * scale, -ancY * scale, rig.W * scale, rig.H * scale);
        ctx.globalAlpha = rightWeight;
        ctx.drawImage(rig.layers3d.rimRight, -ancX * scale, -ancY * scale, rig.W * scale, rig.H * scale);
        ctx.restore();
      }

      // 3. Deployed Unified Tier IX Ultimate Hardware Layer (Strictly Hidden When Idle!)
      const s2Deploy = Boolean(!isPortalPreview && state.tier6Skill2CastUntil && now < state.tier6Skill2CastUntil);
      const isT9UltCast = Boolean(isUltActive && SkillSystem.activeNova && SkillSystem.activeNova.isTier6);
      const gunDeployAlpha = isPortalPreview ? 0 : Math.max(state.gunDeployT || 0, (s2Deploy || isT9UltCast) ? 1.0 : 0);
      if (gunDeployAlpha > 0.02 && rig.guns) {
        const emergeDrop = (1.0 - gunDeployAlpha) * 22.0;
        const gAlpha = Math.min(1.0, gunDeployAlpha * 1.45);
        const piv = rig.cfg.gunPivot || { x: 512, y: 175 };

        // Lock-In Shockwave Halo on rapid weapon deployment
        if (t9f && t9f.deployLockUntil > now) {
          const dp = 1.0 - (t9f.deployLockUntil - now) / 260;
          const dRad = (45 + dp * 145) * u;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = mKey === 'meteor' ? `rgba(253, 224, 71, ${(1 - dp) * 0.90})` : (mKey === 'helix' ? `rgba(103, 232, 249, ${(1 - dp) * 0.90})` : `rgba(165, 243, 252, ${(1 - dp) * 0.95})`);
          ctx.lineWidth = Math.max(2.0, 3.8 * (1 - dp * 0.5) * u);
          ctx.beginPath();
          ctx.ellipse(0, (piv.y - ancY - 22) * scale, dRad, dRad * 0.36, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.globalAlpha *= gAlpha;
        ctx.translate((piv.x - ancX) * scale, (piv.y - ancY + recGun + emergeDrop) * scale);
        ctx.rotate(aimYaw * 0.45);
        ctx.drawImage(rig.guns, -piv.x * scale, -piv.y * scale, rig.W * scale, rig.H * scale);
        ctx.restore();
      }

      // 4. Z-Sorted Front Halves of Quintuple 3D Gyroscopic Rings + 6 Near-Side Orbiting Spheres
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(0, ringY);

      ctx.save();
      ctx.rotate(gyroTiltA);
      ctx.strokeStyle = mKey === 'meteor' ? 'rgba(253, 224, 71, 0.74)' : (mKey === 'helix' ? 'rgba(103, 232, 249, 0.74)' : 'rgba(165, 243, 252, 0.78)');
      ctx.lineWidth = Math.max(2.0, 4.0 * u);
      ctx.beginPath();
      ctx.ellipse(0, 0, ringRx, ringRy, 0, 0, Math.PI);
      ctx.stroke();
      for (let sIdx = 0; sIdx < 6; sIdx++) {
        const th = (now * 0.0036 + sIdx * ((Math.PI * 2) / 6)) % (Math.PI * 2);
        const sinT = Math.sin(th);
        if (sinT >= 0 && orbSpr) {
          const zSc = 0.92 + 0.32 * sinT;
          const ox = Math.cos(th) * ringRx;
          const oy = sinT * ringRy;
          const sr = 16 * u * zSc;
          ctx.globalAlpha = 0.90;
          ctx.drawImage(orbSpr, ox - sr, oy - sr, sr * 2, sr * 2);
        }
      }
      ctx.restore();

      [
        { rot: gyroTiltB, mult: 0.90, col: mKey === 'meteor' ? 'rgba(251, 146, 60, 0.60)' : (mKey === 'helix' ? 'rgba(244, 114, 182, 0.60)' : 'rgba(59, 130, 246, 0.65)'), w: 2.3, dash: false },
        { rot: gyroTiltC, mult: 1.12, col: 'rgba(253, 224, 71, 0.48)', w: 1.6, dash: true },
        { rot: gyroTiltD, mult: 1.22, col: mKey === 'meteor' ? 'rgba(253, 224, 71, 0.44)' : 'rgba(165, 243, 252, 0.48)', w: 1.6, dash: false },
        { rot: gyroTiltE, mult: 1.32, col: 'rgba(255, 255, 255, 0.40)', w: 1.4, dash: true }
      ].forEach((rg, idx) => {
        ctx.save();
        ctx.rotate(rg.rot);
        ctx.strokeStyle = rg.col;
        if (rg.dash) {
          ctx.setLineDash([12 * u, 7 * u]);
          ctx.lineDashOffset = (idx % 2 === 0 ? -1 : 1) * now * 0.04;
        }
        ctx.lineWidth = Math.max(1.1, rg.w * u);
        ctx.beginPath();
        ctx.ellipse(0, 0, ringRx * rg.mult, ringRy * rg.mult, 0, 0, Math.PI);
        ctx.stroke();
        if (rg.dash) ctx.setLineDash([]);
        ctx.restore();
      });
      ctx.restore();

      ctx.restore();
    },

    // Master Multi-Layered Chrome Core Renderer (Dynamo, Helix, Meteor — Tiers I through IX)
    _drawLayeredWingedCore(ctx, mode, cx, cy, now, tier = 4, customScale = null, isPortalPreview = false, skipHatchOverride = false) {
      const tierIdx = Math.min(9, Math.max(1, tier | 0));""",
        "QuantumRenderer Tier IX articulated rig & feel renderer",
    )

    g = replace_once(
        g,
        """        if (tierIdx >= 8) {
          this._drawTier8Character(ctx, mode, cx, cy, u, now, isPortalPreview);""",
        """        if (tierIdx >= 9) {
          this._drawTier9Character(ctx, mode, cx, cy, u, now, isPortalPreview);
          if (!isPortalPreview) {
            const activeShield9 = state.getBuff ? state.getBuff('shield', now) : (state.activeBuff?.type === 'shield' ? state.activeBuff : null);
            if (activeShield9 && activeShield9.expiresAt > now) {
              CoreKinematics.drawAegisForcefield(ctx, cx, cy, u, now, activeShield9.expiresAt - now, mode);
            }
            Tier6HatchSystem.renderBanner(ctx, cx, cy, u, now);
          }
          return;
        }
        if (tierIdx >= 8) {
          this._drawTier8Character(ctx, mode, cx, cy, u, now, isPortalPreview);""",
        "_drawLayeredWingedCore dispatch Tier IX",
    )

    # 9. Skill 2 & Skill 3 Muzzles support Tier IX
    g = replace_once(
        g,
        """        const mTier = curTierNow >= 8 ? 8 : (curTierNow >= 7 ? 7 : 6);
        const uNow = CoreGeometryDB.computeCoreMetrics(w, h, mTier, w < 600, null).u;
        const bank = (CoreKinematics && CoreKinematics.bodyBank) ? (CoreKinematics.bodyBank * 0.42) : 0;
        t6Muzzles = (mTier >= 8)
          ? CoreGeometryDB.getTier8Muzzles(vMode, uNow, cx, cy, bank)
          : ((mTier >= 7)
            ? CoreGeometryDB.getTier7Muzzles(vMode, uNow, cx, cy, bank)
            : CoreGeometryDB.getTier6Muzzles(vMode, uNow, cx, cy, bank));""",
        """        const mTier = curTierNow >= 9 ? 9 : (curTierNow >= 8 ? 8 : (curTierNow >= 7 ? 7 : 6));
        const uNow = CoreGeometryDB.computeCoreMetrics(w, h, mTier, w < 600, null).u;
        const bank = (CoreKinematics && CoreKinematics.bodyBank) ? (CoreKinematics.bodyBank * 0.42) : 0;
        t6Muzzles = (mTier >= 9)
          ? CoreGeometryDB.getTier9Muzzles(vMode, uNow, cx, cy, bank)
          : ((mTier >= 8)
            ? CoreGeometryDB.getTier8Muzzles(vMode, uNow, cx, cy, bank)
            : ((mTier >= 7)
              ? CoreGeometryDB.getTier7Muzzles(vMode, uNow, cx, cy, bank)
              : CoreGeometryDB.getTier6Muzzles(vMode, uNow, cx, cy, bank)));""",
        "Skill 2 _launchVolley T9 muzzles",
    )

    g = replace_once(
        g,
        """      const ultTier = (state.coreTier || 1) >= 8 ? 8 : ((state.coreTier || 1) >= 7 ? 7 : 6);
      const u = CoreGeometryDB.computeCoreMetrics(w, h, ultTier, isMob, null).u;
      const rampIn = Math.min(1.0, elapsed / 170);
      const rx = (isMob ? 132 : 178) * rampIn;
      const ry = rx * 0.33;
      const bank = (CoreKinematics && CoreKinematics.bodyBank) ? (CoreKinematics.bodyBank * 0.44) : 0;
      const mzs = (ultTier >= 8)
        ? CoreGeometryDB.getTier8Muzzles(mKey, u, nv.x, nv.y, bank)
        : ((ultTier >= 7)
          ? CoreGeometryDB.getTier7Muzzles(mKey, u, nv.x, nv.y, bank)
          : CoreGeometryDB.getTier6Muzzles(mKey, u, nv.x, nv.y, bank));""",
        """      const ultTier = (state.coreTier || 1) >= 9 ? 9 : ((state.coreTier || 1) >= 8 ? 8 : ((state.coreTier || 1) >= 7 ? 7 : 6));
      const u = CoreGeometryDB.computeCoreMetrics(w, h, ultTier, isMob, null).u;
      const rampIn = Math.min(1.0, elapsed / 170);
      const rx = (isMob ? 132 : 178) * rampIn;
      const ry = rx * 0.33;
      const bank = (CoreKinematics && CoreKinematics.bodyBank) ? (CoreKinematics.bodyBank * 0.44) : 0;
      const mzs = (ultTier >= 9)
        ? CoreGeometryDB.getTier9Muzzles(mKey, u, nv.x, nv.y, bank)
        : ((ultTier >= 8)
          ? CoreGeometryDB.getTier8Muzzles(mKey, u, nv.x, nv.y, bank)
          : ((ultTier >= 7)
            ? CoreGeometryDB.getTier7Muzzles(mKey, u, nv.x, nv.y, bank)
            : CoreGeometryDB.getTier6Muzzles(mKey, u, nv.x, nv.y, bank)));""",
        "Skill 3 _drawTier6UltFront T9 muzzles",
    )

    # 10. RoundBossEngine.updateAndDrawPlayerWeapon: Tier IX Fastest Cadence, Strongest Weapons & Super-Beams
    g = replace_once(
        g,
        """      const fireInterval = (tier >= 8)
        ? 56
        : ((tier >= 7)
          ? 72
          : ((isTouchMode || isKeyAHeld)
            ? FIRE_DELAY
            : ((tier >= 6) ? 82 : ((tier >= 5) ? 88 : (tier === 4 ? 98 : (tier >= 2 ? 108 : 122))))));""",
        """      const fireInterval = (tier >= 9)
        ? 50
        : ((tier >= 8)
          ? 56
          : ((tier >= 7)
            ? 72
            : ((isTouchMode || isKeyAHeld)
              ? FIRE_DELAY
              : ((tier >= 6) ? 82 : ((tier >= 5) ? 88 : (tier === 4 ? 98 : (tier >= 2 ? 108 : 122)))))));""",
        "Tier IX fireInterval",
    )

    g = replace_once(
        g,
        """      const t7Bank = (CoreKinematics && CoreKinematics.bodyBank) ? (CoreKinematics.bodyBank * 0.44) : 0;
      const mzs8W = (tier >= 8 && typeof CoreGeometryDB !== 'undefined')
        ? CoreGeometryDB.getTier8Muzzles(mode, u, cx, cy, t7Bank)
        : null;""",
        """      const t7Bank = (CoreKinematics && CoreKinematics.bodyBank) ? (CoreKinematics.bodyBank * 0.44) : 0;
      const mzs9W = (tier >= 9 && typeof CoreGeometryDB !== 'undefined')
        ? CoreGeometryDB.getTier9Muzzles(mode, u, cx, cy, t7Bank)
        : null;
      const mzs8W = (tier === 8 && typeof CoreGeometryDB !== 'undefined')
        ? CoreGeometryDB.getTier8Muzzles(mode, u, cx, cy, t7Bank)
        : null;""",
        "Tier IX mzs9W resolution",
    )

    g = replace_once(
        g,
        """        audio.playCoreCannonShot(mode, tier);""",
        """        audio.playCoreCannonShot(mode, tier);
        if (tier >= 9 && typeof CoreKinematics !== 'undefined' && CoreKinematics.triggerTier9Recoil) {
          CoreKinematics.triggerTier9Recoil(mode, cx, cy, u);
        }""",
        "Trigger Tier IX recoil kickback on shot",
    )

    g = replace_once(
        g,
        """        if (tier >= 8 && mzs8W) {""",
        """        if (tier >= 9 && mzs9W) {
          const cmx = mzs9W.center.x - cx;
          const cmy = mzs9W.center.y - cy;
          const lx9 = mzs9W.left.x - cx;
          const ly9 = mzs9W.left.y - cy - 4 * u;
          const rx9 = mzs9W.right.x - cx;
          const ry9 = mzs9W.right.y - cy - 4 * u;

          if (mode === 'helix') {
            // AETHER PRISM TRIDENT CANNON: Celestial Star-Prism Convergence Lance + Dual-Barrel Squared Railguns + Focus Vanes
            pushShot(cmx, cmy - 14 * u, 0, 7.2, true, 0, {
              vy: -34.0, isTier9: true, t9Kind: 'aether_trident_beam', pierce: 12, hitRadius: 72
            });
            pushShot(lx9, ly9, 0, 3.2, true, 0, {
              vy: -31.0, isTier9Side: true, t9SideKind: 'aether_rail_bolt', pierce: 6, hitRadius: 34
            });
            pushShot(rx9, ry9, 0, 3.2, true, Math.PI, {
              vy: -31.0, isTier9Side: true, t9SideKind: 'aether_rail_bolt', pierce: 6, hitRadius: 34
            });
            if (mzs9W.aux && mzs9W.aux.length >= 2) {
              pushShot(mzs9W.aux[0].x - cx, mzs9W.aux[0].y - cy, -0.55, 2.2, true, 0.7, {
                vy: -29.0, isTier9Side: true, t9SideKind: 'aether_rail_bolt', pierce: 4, hitRadius: 28
              });
              pushShot(mzs9W.aux[1].x - cx, mzs9W.aux[1].y - cy, 0.55, 2.2, true, 2.3, {
                vy: -29.0, isTier9Side: true, t9SideKind: 'aether_rail_bolt', pierce: 4, hitRadius: 28
              });
            }
          } else if (mode === 'meteor') {
            // SOLAR CATACLYSM CRUCIBLE: 5-Way Octagonal Supernova Core Blast + Heavy Dorsal Magma Mortars + Side Ember Lances
            pushShot(cmx, cmy - 12 * u, 0, 5.8, true, 0, {
              vy: -22.5, isTier9: true, t9Kind: 'supernova_crucible_beam', pierce: 99, hitRadius: 110, splashR: 185
            });
            pushShot(cmx - 22 * u, cmy - 4 * u, -3.2, 3.4, true, 1.2, {
              vy: -21.0, isTier9: true, t9Kind: 'supernova_crucible_beam', pierce: 99, hitRadius: 84
            });
            pushShot(cmx + 22 * u, cmy - 4 * u, 3.2, 3.4, true, 2.4, {
              vy: -21.0, isTier9: true, t9Kind: 'supernova_crucible_beam', pierce: 99, hitRadius: 84
            });
            pushShot(lx9, ly9, -0.95, 3.0, true, 0.5, {
              vy: -26.0, isTier9Side: true, t9SideKind: 'supernova_mortar', pierce: 4, hitRadius: 42, splashR: 118
            });
            pushShot(rx9, ry9, 0.95, 3.0, true, 2.5, {
              vy: -26.0, isTier9Side: true, t9SideKind: 'supernova_mortar', pierce: 4, hitRadius: 42, splashR: 118
            });
            if (mzs9W.aux && mzs9W.aux.length >= 2) {
              pushShot(mzs9W.aux[0].x - cx, mzs9W.aux[0].y - cy, -1.6, 2.1, true, 0.9, {
                vy: -24.5, isTier9Side: true, t9SideKind: 'supernova_mortar', pierce: 3, hitRadius: 30, splashR: 78
              });
              pushShot(mzs9W.aux[1].x - cx, mzs9W.aux[1].y - cy, 1.6, 2.1, true, 2.1, {
                vy: -24.5, isTier9Side: true, t9SideKind: 'supernova_mortar', pierce: 3, hitRadius: 30, splashR: 78
              });
            }
          } else {
            // SOVEREIGN HYPER-ARC MATRIX: Central Star-Sapphire Singularity Core Shell + Twin Tesla Lances + 4 Pylon Feeds
            pushShot(cmx, cmy - 18 * u, 0, 8.5, true, 0, {
              vy: -29.0, isTier9: true, t9Kind: 'astral_singularity_beam', pierce: 6, hitRadius: 80, splashR: 220
            });
            pushShot(lx9, ly9, -0.45, 3.3, true, 0, {
              vy: -29.5, isTier9Side: true, t9SideKind: 'astral_coil_lance', pierce: 4, hitRadius: 36
            });
            pushShot(rx9, ry9, 0.45, 3.3, true, Math.PI, {
              vy: -29.5, isTier9Side: true, t9SideKind: 'astral_coil_lance', pierce: 4, hitRadius: 36
            });
            if (mzs9W.aux && mzs9W.aux.length >= 4) {
              pushShot(mzs9W.aux[0].x - cx, mzs9W.aux[0].y - cy, -1.35, 2.3, true, 0.8, {
                vy: -27.5, isTier9Side: true, t9SideKind: 'astral_coil_lance', pierce: 3, hitRadius: 28
              });
              pushShot(mzs9W.aux[3].x - cx, mzs9W.aux[3].y - cy, 1.35, 2.3, true, 2.3, {
                vy: -27.5, isTier9Side: true, t9SideKind: 'astral_coil_lance', pierce: 3, hitRadius: 28
              });
            }
          }
        } else if (tier >= 8 && mzs8W) {""",
        "Tier IX projectile salvo emitter",
    )

    g = replace_once(
        g,
        """        // Mount Configuration Adaptable to Tiers I through VIII:
        if (tier >= 8 && typeof CoreGeometryDB !== 'undefined') {""",
        """        // Mount Configuration Adaptable to Tiers I through IX:
        if (tier >= 9 && typeof CoreGeometryDB !== 'undefined') {
          if (mfActive) {
            const mzs9L = CoreGeometryDB.getTier9Muzzles(mode, u, 0, 0, 0);
            const flashCol = lowAmmo ? '#f43f5e' : (mode === 'meteor' ? '#fde047' : (mode === 'helix' ? '#a5f3fc' : '#67e8f9'));
            [mzs9L.center, mzs9L.left, mzs9L.right].forEach((mTip) => {
              ctx.save();
              ctx.translate(mTip.x, mTip.y);
              ctx.fillStyle = flashCol;
              ctx.globalAlpha = 0.95 * mfT;
              ctx.beginPath();
              ctx.arc(0, 0, 12 * u, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            });
          }
        } else if (tier >= 8 && typeof CoreGeometryDB !== 'undefined') {""",
        "Tier IX muzzle flash mount guard",
    )

    g = replace_once(
        g,
        """      // ─── TIER VIII APEX SINGULARITY ULTIMATE WEAPON SUPER-BEAMS ───
      if (tier >= 8 && mzs8W && wantsFire && hasAmmo) {""",
        """      // ─── TIER IX CELESTIAL APEX STRONGEST-YET ULTIMATE WEAPON SUPER-BEAMS ───
      if (tier >= 9 && mzs9W && wantsFire && hasAmmo) {
        const mfActive9 = Boolean(state.muzzleFlashUntil && now < state.muzzleFlashUntil);
        const mfT9 = mfActive9 ? Math.max(0, (state.muzzleFlashUntil - now) / 65) : 0.62;
        const cX = mzs9W.center.x;
        const cY = mzs9W.center.y;
        const sideColA = mode === 'meteor' ? '#fb923c' : (mode === 'helix' ? '#67e8f9' : '#38bdf8');
        const sideColB = mode === 'meteor' ? '#fde047' : (mode === 'helix' ? '#f472b6' : '#fef08a');

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        [mzs9W.left, mzs9W.right].concat(mzs9W.aux || []).forEach((sm, sIdx) => {
          const isMainSide = sIdx < 2;
          const flR = ((isMainSide ? 25 : 15) + 12 * mfT9) * u;
          const sg = ctx.createRadialGradient(sm.x, sm.y, 2 * u, sm.x, sm.y, flR);
          sg.addColorStop(0.0, 'rgba(255, 255, 255, 0.99)');
          sg.addColorStop(0.42, mode === 'meteor' ? 'rgba(251, 146, 60, 0.88)' : 'rgba(103, 232, 249, 0.88)');
          sg.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(sm.x, sm.y, flR, 0, Math.PI * 2);
          ctx.fill();
          CoreKinematics._drawStarGlint(ctx, sm.x, sm.y - 3 * u, ((isMainSide ? 18 : 11) + 7 * mfT9) * u, sIdx % 2 === 0 ? sideColA : sideColB);
        });

        if (mode === 'helix') {
          // AETHER PRISM TRIDENT CANNON: 14-Diamond Celestial Tri-Prism Convergence + Twin Dual-Barrel Laser Rails!
          const beamTop = -40;
          const beamLen = Math.max(180, cY - beamTop);
          const beamHalfW = (62 + Math.sin(now * 0.038) * 6) * u;

          [mzs9W.left, mzs9W.right].concat(mzs9W.aux || []).forEach((sm, sIdx) => {
            ctx.strokeStyle = sIdx % 2 === 0 ? 'rgba(103, 232, 249, 0.86)' : 'rgba(244, 114, 182, 0.86)';
            ctx.lineWidth = Math.max(2.0, 3.4 * u);
            ctx.beginPath();
            ctx.moveTo(sm.x, sm.y + 6 * u);
            ctx.lineTo(cX, cY + 24 * u);
            ctx.stroke();

            if (sIdx < 2) {
              const sideHW = 14 * u;
              const sGrad = ctx.createLinearGradient(sm.x - sideHW, 0, sm.x + sideHW, 0);
              sGrad.addColorStop(0.0, 'rgba(34, 211, 238, 0)');
              sGrad.addColorStop(0.30, 'rgba(103, 232, 249, 0.84)');
              sGrad.addColorStop(0.50, 'rgba(255, 255, 255, 0.99)');
              sGrad.addColorStop(0.70, 'rgba(244, 114, 182, 0.80)');
              sGrad.addColorStop(1.0, 'rgba(34, 211, 238, 0)');
              ctx.fillStyle = sGrad;
              ctx.fillRect(sm.x - sideHW, beamTop, sideHW * 2, Math.max(120, sm.y - beamTop));
            }
          });

          const gradOuter = ctx.createLinearGradient(cX - beamHalfW * 1.75, 0, cX + beamHalfW * 1.75, 0);
          gradOuter.addColorStop(0.0, 'rgba(34, 211, 238, 0)');
          gradOuter.addColorStop(0.24, 'rgba(56, 189, 248, 0.42)');
          gradOuter.addColorStop(0.50, 'rgba(244, 114, 182, 0.56)');
          gradOuter.addColorStop(0.76, 'rgba(254, 240, 138, 0.40)');
          gradOuter.addColorStop(1.0, 'rgba(34, 211, 238, 0)');
          ctx.fillStyle = gradOuter;
          ctx.fillRect(cX - beamHalfW * 1.75, beamTop, beamHalfW * 3.5, beamLen);

          const gradH = ctx.createLinearGradient(cX - beamHalfW, 0, cX + beamHalfW, 0);
          gradH.addColorStop(0.0, 'rgba(34, 211, 238, 0)');
          gradH.addColorStop(0.16, 'rgba(99, 102, 241, 0.72)');
          gradH.addColorStop(0.32, 'rgba(244, 114, 182, 0.92)');
          gradH.addColorStop(0.45, 'rgba(103, 232, 249, 0.99)');
          gradH.addColorStop(0.50, '#ffffff');
          gradH.addColorStop(0.55, 'rgba(103, 232, 249, 0.99)');
          gradH.addColorStop(0.68, 'rgba(244, 114, 182, 0.92)');
          gradH.addColorStop(0.84, 'rgba(192, 132, 252, 0.72)');
          gradH.addColorStop(1.0, 'rgba(244, 114, 182, 0)');
          ctx.fillStyle = gradH;
          ctx.fillRect(cX - beamHalfW, beamTop, beamHalfW * 2, beamLen);

          const machPhase = (now * 0.009) % 1.0;
          for (let md = 0; md < 14; md++) {
            const mf = ((md / 14) + machPhase) % 1.0;
            const my = cY - mf * beamLen;
            const mRad = (28 + (1 - mf) * 12) * u;
            ctx.fillStyle = md % 2 === 0 ? 'rgba(255, 255, 255, 0.98)' : 'rgba(254, 240, 138, 0.90)';
            ctx.beginPath();
            ctx.moveTo(cX, my - mRad * 1.50);
            ctx.lineTo(cX + mRad * 0.62, my);
            ctx.lineTo(cX, my + mRad * 1.20);
            ctx.lineTo(cX - mRad * 0.62, my);
            ctx.closePath();
            ctx.fill();
          }

          for (let strand = 0; strand < 3; strand++) {
            const sOff = strand * ((Math.PI * 2) / 3);
            ctx.strokeStyle = strand === 0 ? 'rgba(103, 232, 249, 0.94)' : (strand === 1 ? 'rgba(244, 114, 182, 0.94)' : 'rgba(254, 240, 138, 0.88)');
            ctx.lineWidth = Math.max(2.4, 4.0 * u);
            ctx.beginPath();
            for (let sIdx = 0; sIdx <= 32; sIdx++) {
              const f = sIdx / 32;
              const yy = cY - f * beamLen;
              const xx = cX + Math.sin(f * Math.PI * 9.0 - now * 0.030 + sOff) * (beamHalfW * 0.90);
              if (sIdx === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
            }
            ctx.stroke();
          }

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.99)';
          ctx.lineWidth = Math.max(12.0, 21.0 * u);
          ctx.beginPath();
          ctx.moveTo(cX, cY);
          ctx.lineTo(cX, beamTop);
          ctx.stroke();
          CoreKinematics._drawStarGlint(ctx, cX, cY - 2 * u, 44 * u * (0.9 + 0.2 * mfT9), '#a5f3fc');
          CoreKinematics._drawStarGlint(ctx, cX, cY - 2 * u, 26 * u, '#ffffff');

          for (let pIdx = state.particles.length - 1; pIdx >= 0; pIdx--) {
            const pt = state.particles[pIdx];
            if (!pt || !isHazardNode(pt.nodeClass)) continue;
            const hr = (pt.headR || 28);
            const hitCenter = (pt.y <= cY + 18 && Math.abs(pt.x - cX) < hr + 72);
            const hitSide = (!hitCenter && pt.y <= mzs9W.left.y + 14 && (Math.abs(pt.x - mzs9W.left.x) < hr + 34 || Math.abs(pt.x - mzs9W.right.x) < hr + 34));
            if (hitCenter || hitSide) {
              if (pt.shotHp === undefined) pt.shotHp = (pt.nodeClass === 'volatile') ? 3 : 5;
              pt.shotHp -= (hitCenter ? 0.98 : 0.62) * Math.max(0.5, dtScale || 1);
              if (Math.random() < 0.55) this._spawnHitSparks(pt.x, pt.y, '#67e8f9', 4);
              if (pt.shotHp <= 0) {
                state.score += 380;
                this._spawnHitSparks(pt.x, pt.y, '#f472b6', 16);
                audio.playMissileHit();
                state.particles.splice(pIdx, 1);
                SkillSystem.onEnemyDestroyed();
                updateHeaderUI();
              }
            }
          }
          if (state.bossBullets && state.bossBullets.length > 0) {
            for (let bIdx = state.bossBullets.length - 1; bIdx >= 0; bIdx--) {
              const bb = state.bossBullets[bIdx];
              if (bb.y <= cY && (Math.abs(bb.x - cX) <= 84 || Math.abs(bb.x - mzs9W.left.x) <= 30 || Math.abs(bb.x - mzs9W.right.x) <= 30)) {
                this._spawnHitSparks(bb.x, bb.y, '#a5f3fc', 3);
                state.bossBullets.splice(bIdx, 1);
              }
            }
          }
        } else if (mode === 'meteor') {
          // SOLAR CATACLYSM CRUCIBLE: Colossal Supernova Flame Column + Octagonal Solar Shock-Rings + Thermal Blast!
          const pxScale = Math.max(0.20, (mzs9W.right.x - mzs9W.left.x) / 220);
          const flameTexList = QuantumRenderer._getDragonFlameTextures();
          const mWispsImg = VfxUltraAssets.novaWisps && VfxUltraAssets.novaWisps.meteor;
          const mWispsReady = Boolean(VfxUltraAssets.loaded && VfxUltraAssets.loaded.novaWisps && VfxUltraAssets.loaded.novaWisps.meteor && mWispsImg && mWispsImg.naturalWidth > 0);
          const bFrames = VfxUltraAssets.meteorBreathFrames || [];
          const bReady = Boolean(VfxUltraAssets.loaded && VfxUltraAssets.loaded.meteorBreath && bFrames.length >= 4);
          if (!this._t7DragonFlames) this._t7DragonFlames = [];
          if (!this._t7DragonEmbers) this._t7DragonEmbers = [];

          for (let sp = 0; sp < 6; sp++) {
            if (this._t7DragonFlames.length < 72) {
              const spread = (Math.random() - 0.5) * 0.68;
              this._t7DragonFlames.push({
                x: cX + (Math.random() - 0.5) * 32 * u,
                y: cY,
                vx: Math.sin(spread) * (6.2 + Math.random() * 6.0),
                vy: -(18.0 + Math.random() * 10.0),
                size: (96 + Math.random() * 58) * u,
                grow: 6.0 * u,
                rot: (Math.random() - 0.5) * 0.7,
                vRot: (Math.random() - 0.5) * 0.055,
                texIdx: Math.floor(Math.random() * flameTexList.length),
                turbPhase: Math.random() * Math.PI * 2,
                life: 0,
                maxLife: 24 + Math.random() * 10
              });
            }
          }
          for (let ep = 0; ep < 6; ep++) {
            if (this._t7DragonEmbers.length < 88) {
              const spread = (Math.random() - 0.5) * 0.92;
              this._t7DragonEmbers.push({
                x: cX + (Math.random() - 0.5) * 34 * u,
                y: cY,
                vx: Math.sin(spread) * (11.5 + Math.random() * 11.5),
                vy: -(20.5 + Math.random() * 14.0),
                len: (18 + Math.random() * 26) * u,
                life: 0,
                maxLife: 22 + Math.random() * 12
              });
            }
          }

          const coneLen = Math.min(700, Math.max(440, h * 0.84));
          ctx.save();
          ctx.translate(cX, cY - coneLen * 0.45);
          ctx.scale(0.92, 1.0);
          const washR = coneLen * 0.80;
          const washGrad = ctx.createRadialGradient(0, washR * 0.42, 16 * u, 0, 0, washR);
          washGrad.addColorStop(0.0, 'rgba(255, 250, 215, 0.88)');
          washGrad.addColorStop(0.28, 'rgba(251, 146, 60, 0.64)');
          washGrad.addColorStop(0.62, 'rgba(220, 38, 38, 0.38)');
          washGrad.addColorStop(1.0, 'rgba(127, 29, 29, 0)');
          ctx.fillStyle = washGrad;
          ctx.beginPath();
          ctx.arc(0, 0, washR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          const boreY = cY + 24 * pxScale;
          const mCor = VfxUltraAssets.novaCorona && VfxUltraAssets.novaCorona.meteor;
          if (VfxUltraAssets.loaded && VfxUltraAssets.loaded.novaCorona && VfxUltraAssets.loaded.novaCorona.meteor && mCor && mCor.naturalWidth > 0) {
            ctx.save();
            ctx.translate(cX, boreY);
            ctx.rotate(now * 0.009);
            const cs = (175 + 18 * mfT9) * u;
            ctx.globalAlpha = 0.92;
            ctx.drawImage(mCor, -cs * 0.5, -cs * 0.5, cs, cs);
            ctx.restore();
          }
          const octPhase = (now * 0.0068) % 1.0;
          for (let ox = 0; ox < 5; ox++) {
            const hf = ((ox / 5) + octPhase) % 1.0;
            const hy = cY - hf * (coneLen * 0.70);
            const hr = (40 + hf * 78) * u;
            ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - hf) * 0.86})`;
            ctx.lineWidth = Math.max(2.0, 3.2 * u);
            ctx.beginPath();
            for (let v = 0; v <= 8; v++) {
              const a = (v / 8) * Math.PI * 2;
              const px = cX + Math.cos(a) * hr;
              const py = hy + Math.sin(a) * hr * 0.38;
              if (v === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }

          if (bReady) {
            const bPhase = (now * 0.018) % 4;
            const bI0 = Math.floor(bPhase);
            const bI1 = (bI0 + 1) % 4;
            const bMix = bPhase - bI0;
            const bW = 480 * u + Math.sin(now * 0.022) * 16 * u;
            const bBaseY = cY + 26 * pxScale;
            const bH = coneLen + 46 * u;
            const sway = Math.sin(now * 0.016) * 9 * u;
            ctx.save();
            ctx.globalAlpha = (1.0 - bMix) * 0.98;
            ctx.drawImage(bFrames[bI0], cX - bW * 0.5 + sway, bBaseY - bH, bW, bH);
            ctx.globalAlpha = bMix * 0.98;
            ctx.drawImage(bFrames[bI1], cX - bW * 0.5 - sway * 0.7, bBaseY - bH, bW, bH);
            ctx.restore();
          }

          if (mWispsReady) {
            ctx.save();
            const sheetH = 460 * u;
            const scrB = (now * 1.18) % sheetH;
            for (let yTile = cY - coneLen - sheetH; yTile < cY + 40; yTile += sheetH) {
              const drawYB = yTile - scrB;
              const topProg = Math.max(0, Math.min(1, (cY - (drawYB + sheetH * 0.5)) / coneLen));
              const wSheet = (195 + topProg * 310) * u;
              const swayX = Math.sin(now * 0.016 + yTile * 0.024) * 28 * u;
              ctx.globalAlpha = 0.82 * (1.0 - topProg * 0.35);
              ctx.drawImage(mWispsImg, cX - wSheet * 0.5 + swayX, drawYB, wSheet, sheetH + 16 * u);
            }
            ctx.restore();
          }

          for (let fIdx = this._t7DragonFlames.length - 1; fIdx >= 0; fIdx--) {
            const fl = this._t7DragonFlames[fIdx];
            const dS = Math.max(0.5, dtScale || 1);
            fl.x += (fl.vx + Math.sin(now * 0.022 + fl.turbPhase) * 1.8) * dS;
            fl.y += fl.vy * dS;
            fl.size += fl.grow * dS;
            fl.rot += fl.vRot * dS;
            fl.life += dS;
            if (fl.life >= fl.maxLife) { this._t7DragonFlames.splice(fIdx, 1); continue; }
            const tF = fl.life / fl.maxLife;
            ctx.save();
            ctx.translate(fl.x, fl.y);
            ctx.rotate(fl.rot);
            ctx.globalAlpha = Math.sin((1.0 - tF) * Math.PI * 0.5) * 0.82;
            ctx.drawImage(flameTexList[fl.texIdx], -fl.size * 0.5, -fl.size * 0.5, fl.size, fl.size);
            ctx.restore();
          }

          for (let eIdx = this._t7DragonEmbers.length - 1; eIdx >= 0; eIdx--) {
            const em = this._t7DragonEmbers[eIdx];
            const dS = Math.max(0.5, dtScale || 1);
            em.x += em.vx * dS;
            em.y += em.vy * dS;
            em.life += dS;
            if (em.life >= em.maxLife) { this._t7DragonEmbers.splice(eIdx, 1); continue; }
            const ea = 1.0 - (em.life / em.maxLife);
            ctx.strokeStyle = `rgba(254, 240, 138, ${0.99 * ea})`;
            ctx.lineWidth = Math.max(2.0, 3.0 * u);
            ctx.beginPath();
            ctx.moveTo(em.x, em.y);
            ctx.lineTo(em.x - em.vx * 0.72, em.y - em.vy * 0.72);
            ctx.stroke();
          }

          for (let pIdx = state.particles.length - 1; pIdx >= 0; pIdx--) {
            const pt = state.particles[pIdx];
            if (!pt || !isHazardNode(pt.nodeClass)) continue;
            const dyFront = cY - pt.y;
            if (dyFront >= -34 && dyFront <= coneLen) {
              const maxSpan = 88 + Math.max(0, dyFront) * 0.52;
              if (Math.abs(pt.x - cX) <= maxSpan + (pt.headR || 26)) {
                if (pt.shotHp === undefined) pt.shotHp = (pt.nodeClass === 'volatile') ? 3 : 5;
                pt.shotHp -= 1.75 * Math.max(0.5, dtScale || 1);
                if (Math.random() < 0.55) this._spawnHitSparks(pt.x, pt.y, '#fde047', 4);
                if (pt.shotHp <= 0) {
                  state.score += 400;
                  this._spawnHitSparks(pt.x, pt.y, '#fb923c', 18);
                  audio.playMissileHit();
                  state.particles.splice(pIdx, 1);
                  SkillSystem.onEnemyDestroyed();
                  updateHeaderUI();
                }
              }
            }
          }
          if (state.bossBullets && state.bossBullets.length > 0) {
            for (let bIdx = state.bossBullets.length - 1; bIdx >= 0; bIdx--) {
              const bb = state.bossBullets[bIdx];
              const dyB = cY - bb.y;
              if (dyB >= -10 && dyB <= coneLen && Math.abs(bb.x - cX) <= 88 + Math.max(0, dyB) * 0.52) {
                this._spawnHitSparks(bb.x, bb.y, '#fde047', 3);
                state.bossBullets.splice(bIdx, 1);
              }
            }
          }
        } else {
          // SOVEREIGN HYPER-ARC MATRIX (Dynamo Tier IX): Crescent Halo Feed -> Star-Sapphire Singularity Railbeam + 260px Lightning Storm!
          const dFlameImg = VfxUltraAssets.novaFlame && VfxUltraAssets.novaFlame.dynamo;
          const dWispsImg = VfxUltraAssets.novaWisps && VfxUltraAssets.novaWisps.dynamo;
          const dPlasmaReady = Boolean(VfxUltraAssets.loaded && VfxUltraAssets.loaded.novaFlame && VfxUltraAssets.loaded.novaFlame.dynamo && dFlameImg && dFlameImg.naturalWidth > 0 && dWispsImg && dWispsImg.naturalWidth > 0);
          const originX = cX;
          const originY = cY + 10 * u;
          const beamTop = -40;
          const beamLen = Math.max(180, originY - beamTop);
          const halfBeam = (82 + Math.sin(now * 0.042) * 8) * u;
          const lTick = Math.floor(now / 34);

          const feedList = (mzs9W.aux && mzs9W.aux.length) ? mzs9W.aux.concat([mzs9W.left, mzs9W.right]) : [mzs9W.left, mzs9W.right];
          feedList.forEach((fPt, fIdx) => {
            CoreKinematics._drawLightningSprite(ctx, fPt.x, fPt.y, originX, originY + 10 * u, 36 * u, lTick + fIdx * 2, 0.95);
          });

          const originGlow = QuantumRenderer._getGlowSprite('cyan');
          ctx.save();
          ctx.globalAlpha = 0.90;
          ctx.drawImage(originGlow, originX - 134 * u, originY - 134 * u, 268 * u, 268 * u);
          ctx.restore();

          ctx.save();
          const bGrad = ctx.createLinearGradient(originX - halfBeam * 1.18, 0, originX + halfBeam * 1.18, 0);
          bGrad.addColorStop(0.0, 'rgba(37, 99, 235, 0)');
          bGrad.addColorStop(0.14, 'rgba(56, 189, 248, 0.54)');
          bGrad.addColorStop(0.30, 'rgba(139, 92, 246, 0.86)');
          bGrad.addColorStop(0.42, 'rgba(254, 240, 138, 0.92)');
          bGrad.addColorStop(0.50, '#ffffff');
          bGrad.addColorStop(0.58, 'rgba(254, 240, 138, 0.92)');
          bGrad.addColorStop(0.70, 'rgba(139, 92, 246, 0.86)');
          bGrad.addColorStop(0.86, 'rgba(56, 189, 248, 0.54)');
          bGrad.addColorStop(1.0, 'rgba(37, 99, 235, 0)');
          ctx.fillStyle = bGrad;
          ctx.fillRect(originX - halfBeam * 1.18, beamTop, halfBeam * 2.36, beamLen);

          // Twin Parallel Tesla Coil Side Beams shooting straight up from Golden Tesla Lances!
          [mzs9W.left, mzs9W.right].forEach((sm, sIdx) => {
            const sideHW = 14 * u;
            const sGrad = ctx.createLinearGradient(sm.x - sideHW, 0, sm.x + sideHW, 0);
            sGrad.addColorStop(0.0, 'rgba(56, 189, 248, 0)');
            sGrad.addColorStop(0.35, 'rgba(103, 232, 249, 0.82)');
            sGrad.addColorStop(0.50, '#ffffff');
            sGrad.addColorStop(0.65, 'rgba(253, 224, 71, 0.78)');
            sGrad.addColorStop(1.0, 'rgba(56, 189, 248, 0)');
            ctx.fillStyle = sGrad;
            ctx.fillRect(sm.x - sideHW, beamTop, sideHW * 2, Math.max(120, sm.y - beamTop));
            CoreKinematics._drawLightningSprite(ctx, sm.x, sm.y, sm.x + Math.sin(now * 0.03 + sIdx) * 14 * u, beamTop + 12, 46 * u, lTick + sIdx * 5, 0.88);
          });

          if (dPlasmaReady) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(originX - halfBeam * 1.05, beamTop, halfBeam * 2.1, beamLen);
            ctx.clip();
            const dSheetH = 440 * u;
            const dScr1 = (now * 1.18) % dSheetH;
            const dScr2 = (now * 1.56) % dSheetH;
            for (let yT = beamTop - dSheetH; yT < originY + dSheetH; yT += dSheetH) {
              ctx.globalAlpha = 0.72;
              ctx.drawImage(dFlameImg, originX - halfBeam * 0.98, yT - dScr1, halfBeam * 1.96, dSheetH + 16 * u);
              ctx.globalAlpha = 0.84;
              ctx.drawImage(dWispsImg, originX - halfBeam * 0.92, yT - dScr2, halfBeam * 1.84, dSheetH + 16 * u);
            }
            ctx.restore();
          }

          // Racing Golden Faraday Wave-Discs inside the central beam
          const wPhase = (now * 0.0085) % 1.0;
          for (let wd = 0; wd < 7; wd++) {
            const wf = ((wd / 7) + wPhase) % 1.0;
            const wy = originY - wf * beamLen;
            const wrx = (28 + (1 - wf) * 26) * u;
            ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - wf * 0.5) * 0.85})`;
            ctx.lineWidth = Math.max(1.8, 2.8 * u);
            ctx.beginPath();
            ctx.ellipse(originX, wy, wrx, wrx * 0.30, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();

          for (let li = 0; li < 8; li++) {
            const xOff = Math.sin(li * 1.55 + now * 0.026) * halfBeam * 0.58;
            const bw = (li < 2 ? 172 : 118) * u;
            CoreKinematics._drawLightningSprite(ctx, originX + xOff * 0.35, originY, originX + xOff * 1.25, beamTop + 8, bw, lTick + li * 3, 0.98);
          }

          if (VfxUltraAssets.loaded.dynamoOriginBurst && VfxUltraAssets.dynamoOriginBurst && VfxUltraAssets.dynamoOriginBurst.naturalWidth > 0) {
            ctx.save();
            ctx.translate(originX, originY - 6 * u);
            ctx.rotate(Math.sin(now * 0.018) * 0.22);
            const bSize = (205 + 22 * mfT9) * u;
            ctx.drawImage(VfxUltraAssets.dynamoOriginBurst, -bSize * 0.5, -bSize * 0.5, bSize, bSize);
            ctx.restore();
          }

          for (let pIdx = state.particles.length - 1; pIdx >= 0; pIdx--) {
            const pt = state.particles[pIdx];
            if (!pt || !isHazardNode(pt.nodeClass)) continue;
            const dxAbs = Math.abs(pt.x - originX);
            const hr = (pt.headR || 28);
            const inMain = (pt.y <= originY + 26 && dxAbs < hr + 98);
            const inChain = (!inMain && pt.y <= originY + 45 && dxAbs < hr + 260);
            if (inMain || inChain) {
              CoreKinematics._drawLightningSprite(ctx, originX, Math.max(20, pt.y + 42), pt.x, pt.y, (inMain ? 52 : 36) * u, lTick + pIdx * 2, 0.96);
              if (pt.shotHp === undefined) pt.shotHp = (pt.nodeClass === 'volatile') ? 3 : 5;
              pt.shotHp -= (inMain ? 1.15 : 0.54) * Math.max(0.5, dtScale || 1);
              if (Math.random() < 0.55) this._spawnHitSparks(pt.x, pt.y, '#67e8f9', 4);
              if (pt.shotHp <= 0) {
                state.score += 400;
                this._spawnHitSparks(pt.x, pt.y, '#fde047', 16);
                audio.playMissileHit();
                state.particles.splice(pIdx, 1);
                SkillSystem.onEnemyDestroyed();
                updateHeaderUI();
              }
            }
          }
          if (state.bossBullets && state.bossBullets.length > 0) {
            for (let bIdx = state.bossBullets.length - 1; bIdx >= 0; bIdx--) {
              const bb = state.bossBullets[bIdx];
              if (bb.y <= originY && Math.abs(bb.x - originX) <= 112) {
                this._spawnHitSparks(bb.x, bb.y, '#a5f3fc', 3);
                state.bossBullets.splice(bIdx, 1);
              }
            }
          }
        }
        ctx.restore();
      } else if (tier >= 8 && mzs8W && wantsFire && hasAmmo) {""",
        "Tier IX super-beam renderers & beam damage",
    )

    # 11. Boss hit radius & Tier IX projectile renderers
    g = replace_once(
        g,
        """          const rx = boss.hitR * 1.22 + (s.isTier8 ? 30 : (s.isTier7 ? 20 : 0));
          const ry = boss.hitR * 0.86 + (s.isTier8 ? 24 : (s.isTier7 ? 16 : 0));
          if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.0) {
            this.damageBoss(s.dmg, now, false, s.x, s.y);
            if ((s.mode === 'meteor' || s.t7Kind === 'princess_cannon' || s.t8Kind === 'royal_sapphire_shell' || s.t8Kind === 'solar_forge_core') && boss.pylons) {
              for (let pIdx = 0; pIdx < boss.pylons.length; pIdx++) {
                const pyl = boss.pylons[pIdx];
                if (pyl.hp > 0 && Math.hypot(s.x - pyl.x, s.y - pyl.y) < (s.splashR || 75)) {
                  this.damagePylon(pyl, s.isTier8 ? 1.8 : (s.t7Kind === 'princess_cannon' ? 1.2 : 0.35), now, pyl.x, pyl.y);""",
        """          const rx = boss.hitR * 1.22 + (s.isTier9 ? 38 : (s.isTier8 ? 30 : (s.isTier7 ? 20 : 0)));
          const ry = boss.hitR * 0.86 + (s.isTier9 ? 30 : (s.isTier8 ? 24 : (s.isTier7 ? 16 : 0)));
          if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.0) {
            this.damageBoss(s.dmg, now, false, s.x, s.y);
            if ((s.mode === 'meteor' || s.t7Kind === 'princess_cannon' || s.t8Kind === 'royal_sapphire_shell' || s.t8Kind === 'solar_forge_core' || s.t9Kind === 'astral_singularity_beam' || s.t9Kind === 'supernova_crucible_beam') && boss.pylons) {
              for (let pIdx = 0; pIdx < boss.pylons.length; pIdx++) {
                const pyl = boss.pylons[pIdx];
                if (pyl.hp > 0 && Math.hypot(s.x - pyl.x, s.y - pyl.y) < (s.splashR || 75)) {
                  this.damagePylon(pyl, s.isTier9 ? 2.4 : (s.isTier8 ? 1.8 : (s.t7Kind === 'princess_cannon' ? 1.2 : 0.35)), now, pyl.x, pyl.y);""",
        "Boss hit radius & splash T9",
    )

    g = replace_once(
        g,
        """              this._spawnHitSparks(s.x, s.y, (s.t7Kind === 'princess_cannon' || s.t8Kind === 'royal_sapphire_shell') ? '#38bdf8' : '#fbbf24', s.isTier8 ? 12 : (s.isTier7 ? 8 : 5));""",
        """              this._spawnHitSparks(s.x, s.y, (s.t7Kind === 'princess_cannon' || s.t8Kind === 'royal_sapphire_shell' || s.t9Kind === 'astral_singularity_beam') ? '#38bdf8' : '#fbbf24', s.isTier9 ? 15 : (s.isTier8 ? 12 : (s.isTier7 ? 8 : 5)));""",
        "Hit sparks T9",
    )

    g = replace_once(
        g,
        """          if (s.isFifth || s.isTier7 || s.isTier8) {""",
        """          if (s.isFifth || s.isTier7 || s.isTier8 || s.isTier9) {""",
        "Consumed shockwave T9",
    )

    g = replace_once(
        g,
        """        if (s.isTier8) {""",
        """        if (s.isTier9) {
          if (s.t9Kind === 'astral_singularity_beam') {
            const pGlow = QuantumRenderer._getGlowSprite('cyan');
            ctx.drawImage(pGlow, -70, -70, 140, 140);
            if (VfxUltraAssets.loaded.dynamoOriginBurst && VfxUltraAssets.dynamoOriginBurst && VfxUltraAssets.dynamoOriginBurst.naturalWidth > 0) {
              ctx.save();
              ctx.rotate(now * 0.018 + s.phase);
              ctx.drawImage(VfxUltraAssets.dynamoOriginBurst, -62, -62, 124, 124);
              ctx.restore();
            }
            if (VfxUltraAssets.loaded.dynamoTeslaBolt && VfxUltraAssets.dynamoTeslaBolt && VfxUltraAssets.dynamoTeslaBolt.naturalWidth > 0) {
              ctx.drawImage(VfxUltraAssets.dynamoTeslaBolt, -38, -74, 76, 140);
            }
            CoreKinematics._drawLightningSprite(ctx, 0, 12, Math.sin(now * 0.05 + s.phase) * 12, 96, 48, Math.floor(now / 34) + Math.floor(s.phase * 10), 0.98);
          } else if (s.t9Kind === 'supernova_crucible_beam') {
            const ftList = QuantumRenderer._getDragonFlameTextures();
            const fImg = ftList[Math.floor((s.phase * 10 + now * 0.014) % ftList.length)];
            ctx.globalAlpha = 0.95;
            ctx.drawImage(fImg, -64, -64, 128, 128);
          } else {
            const pl = ctx.createLinearGradient(0, -60, 0, 52);
            pl.addColorStop(0.0, '#ffffff');
            pl.addColorStop(0.30, '#fef08a');
            pl.addColorStop(0.55, '#67e8f9');
            pl.addColorStop(0.80, '#f472b6');
            pl.addColorStop(1.0, 'rgba(192, 132, 252, 0)');
            ctx.fillStyle = pl;
            ctx.beginPath();
            ctx.moveTo(0, -60);
            ctx.lineTo(18, 0);
            ctx.lineTo(0, 52);
            ctx.lineTo(-18, 0);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          continue;
        }

        if (s.isTier9Side) {
          if (s.t9SideKind === 'aether_rail_bolt') {
            const hg = ctx.createLinearGradient(0, -36, 0, 36);
            hg.addColorStop(0.0, '#ffffff');
            hg.addColorStop(0.35, '#fef08a');
            hg.addColorStop(0.65, '#67e8f9');
            hg.addColorStop(1.0, 'rgba(244, 114, 182, 0)');
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.moveTo(0, -36);
            ctx.lineTo(10, -2);
            ctx.lineTo(0, 32);
            ctx.lineTo(-10, -2);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.ellipse(0, -4, 3.4, 16, 0, 0, Math.PI * 2);
            ctx.fill();
          } else if (s.t9SideKind === 'supernova_mortar') {
            if (VfxUltraAssets.loaded.meteorFireMissile && VfxUltraAssets.meteorFireMissile && VfxUltraAssets.meteorFireMissile.naturalWidth > 0) {
              ctx.drawImage(VfxUltraAssets.meteorFireMissile, -32, -30, 64, 92);
            } else {
              const fg = QuantumRenderer._getGlowSprite('amber');
              ctx.drawImage(fg, -34, -34, 68, 68);
            }
          } else {
            if (VfxUltraAssets.loaded.dynamoTeslaBolt && VfxUltraAssets.dynamoTeslaBolt && VfxUltraAssets.dynamoTeslaBolt.naturalWidth > 0) {
              ctx.drawImage(VfxUltraAssets.dynamoTeslaBolt, -26, -52, 52, 104);
            }
            CoreKinematics._drawLightningSprite(ctx, 0, -18, 0, 42, 30, Math.floor(now / 34) + Math.floor(s.phase * 7), 0.86);
          }
          ctx.restore();
          continue;
        }

        if (s.isTier8) {""",
        "Tier IX projectile renderers",
    )

    # 12. state.tier9HatchLock, all 4 tierFloorCombo downgrades, evaluateCoreTierFromCombo (120x -> Tier IX), HUD, debrief, cycleCoreTier, setTier, checkUrlAutoLaunch
    g = replace_once(
        g,
        """    tier6HatchLock: false,
    tier7HatchLock: false,
    tier8HatchLock: false,""",
        """    tier6HatchLock: false,
    tier7HatchLock: false,
    tier8HatchLock: false,
    tier9HatchLock: false,""",
        "state.tier9HatchLock decl",
    )

    g = replace_exact_count(
        g,
        """        const tierFloorCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90 };
        state.combo = tierFloorCombo[state.coreTier] || 0;
        if (state.coreTier < 8) state.tier8HatchLock = false;""",
        """        const tierFloorCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90, 9: 120 };
        state.combo = tierFloorCombo[state.coreTier] || 0;
        if (state.coreTier < 9) state.tier9HatchLock = false;
        if (state.coreTier < 8) state.tier8HatchLock = false;""",
        2,
        "tierFloorCombo (Voidbloom + Boss hit)",
    )

    g = replace_once(
        g,
        """              const tierFloorCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90 };
              state.combo = tierFloorCombo[state.coreTier] || 0;
              if (state.coreTier < 8) state.tier8HatchLock = false;""",
        """              const tierFloorCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90, 9: 120 };
              state.combo = tierFloorCombo[state.coreTier] || 0;
              if (state.coreTier < 9) state.tier9HatchLock = false;
              if (state.coreTier < 8) state.tier8HatchLock = false;""",
        "tierFloorCombo hazard contact",
    )

    g = replace_once(
        g,
        """            const tierFloorCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90 };
            state.combo = tierFloorCombo[state.coreTier] || 0;
            if (state.coreTier < 8) state.tier8HatchLock = false;""",
        """            const tierFloorCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90, 9: 120 };
            state.combo = tierFloorCombo[state.coreTier] || 0;
            if (state.coreTier < 9) state.tier9HatchLock = false;
            if (state.coreTier < 8) state.tier8HatchLock = false;""",
        "tierFloorCombo missed node",
    )

    g = replace_exact_count(
        g,
        """        state.tier6HatchLock = false;
        state.tier7HatchLock = false;
        state.tier8HatchLock = false;""",
        """        state.tier6HatchLock = false;
        state.tier7HatchLock = false;
        state.tier8HatchLock = false;
        state.tier9HatchLock = false;""",
        2,
        "reset locks on coreTier<=1 (Voidbloom + Boss)",
    )
    g = replace_once(
        g,
        """              state.tier6HatchLock = false;
              state.tier7HatchLock = false;
              state.tier8HatchLock = false;""",
        """              state.tier6HatchLock = false;
              state.tier7HatchLock = false;
              state.tier8HatchLock = false;
              state.tier9HatchLock = false;""",
        "reset locks hazard contact",
    )
    g = replace_once(
        g,
        """            state.tier6HatchLock = false;
            state.tier7HatchLock = false;
            state.tier8HatchLock = false;""",
        """            state.tier6HatchLock = false;
            state.tier7HatchLock = false;
            state.tier8HatchLock = false;
            state.tier9HatchLock = false;""",
        "reset locks missed node",
    )

    g = replace_once(
        g,
        """    const nextTier = (c >= 90) ? 8 : ((c >= 65) ? 7 : ((c >= 35) ? 6 : (c >= 28 ? 5 : (c >= 21 ? 4 : (c >= 14 ? 3 : (c >= 7 ? 2 : 1))))));
    if (nextTier === 8) {""",
        """    const nextTier = (c >= 120) ? 9 : ((c >= 90) ? 8 : ((c >= 65) ? 7 : ((c >= 35) ? 6 : (c >= 28 ? 5 : (c >= 21 ? 4 : (c >= 14 ? 3 : (c >= 7 ? 2 : 1)))))));
    if (nextTier === 9) {
      const crossedT9 = (prevC < 120 && c >= 120);
      state.tier6HatchLock = true;
      state.tier7HatchLock = true;
      state.tier8HatchLock = true;
      if (allowHatch && !state.tier9HatchLock && (crossedT9 || (state.coreTier || 1) < 9)) {
        state.tier9HatchLock = true;
        state.coreTier = 9;
        state.isOverdrive = true;
        if (typeof CoreKinematics !== 'undefined') CoreKinematics.continuousTier = 9;
        const mMode = (state.catcherType === 'helix') ? 'helix' : (state.catcherType === 'meteor' ? 'meteor' : 'dynamo');
        if (typeof Tier6HatchSystem !== 'undefined') {
          Tier6HatchSystem.start(mMode, now, 9);
        }
      } else {
        state.tier9HatchLock = true;
        state.coreTier = 9;
        state.isOverdrive = true;
        if (!allowHatch && typeof CoreKinematics !== 'undefined') CoreKinematics.continuousTier = 9;
      }
    } else if (nextTier === 8) {
      if (c < 120) state.tier9HatchLock = false;""",
        "evaluateCoreTierFromCombo Tier IX branch",
    )

    g = replace_once(
        g,
        """    } else if (nextTier === 7) {
      if (c < 90) state.tier8HatchLock = false;""",
        """    } else if (nextTier === 7) {
      if (c < 120) state.tier9HatchLock = false;
      if (c < 90) state.tier8HatchLock = false;""",
        "evaluateCoreTierFromCombo T7 unlock T9",
    )
    g = replace_once(
        g,
        """    } else if (nextTier === 6) {
      if (c < 90) state.tier8HatchLock = false;""",
        """    } else if (nextTier === 6) {
      if (c < 120) state.tier9HatchLock = false;
      if (c < 90) state.tier8HatchLock = false;""",
        "evaluateCoreTierFromCombo T6 unlock T9",
    )
    g = replace_once(
        g,
        """    } else {
      if (c < 90) state.tier8HatchLock = false;""",
        """    } else {
      if (c < 120) state.tier9HatchLock = false;
      if (c < 90) state.tier8HatchLock = false;""",
        "evaluateCoreTierFromCombo <6 unlock T9",
    )

    g = replace_once(
        g,
        """    if (state.gameType === 'dynamo' || state.gameType === 'realm') {
      nextTitle = state.coreTier >= 8
        ? 'CHROME DYNAMO · ROYAL SAPPHIRE SOVEREIGN'
        : (state.coreTier >= 7
        ? 'CHROME DYNAMO · CELESTIAL EMPRESS'
        : (state.coreTier >= 6 ? 'CHROME DYNAMO · DYNAMO PRINCESS' : (state.coreTier === 5 ? 'CHROME DYNAMO · SERAPHIC ARCHON' : 'CHROME DYNAMO')));
      nextSub = state.coreTier >= 8
        ? `💎 Tier VIII Apex Singularity · Royal Sapphire 6-Pod Cannon Sovereign · Round ${state.currentRound || 1}`""",
        """    if (state.gameType === 'dynamo' || state.gameType === 'realm') {
      nextTitle = state.coreTier >= 9
        ? 'CHROME DYNAMO · ASTRAL TEMPEST EMPRESS'
        : (state.coreTier >= 8
        ? 'CHROME DYNAMO · ROYAL SAPPHIRE SOVEREIGN'
        : (state.coreTier >= 7
        ? 'CHROME DYNAMO · CELESTIAL EMPRESS'
        : (state.coreTier >= 6 ? 'CHROME DYNAMO · DYNAMO PRINCESS' : (state.coreTier === 5 ? 'CHROME DYNAMO · SERAPHIC ARCHON' : 'CHROME DYNAMO'))));
      nextSub = state.coreTier >= 9
        ? `✨ Tier IX Celestial Apex · Sovereign Hyper-Arc Matrix Empress · Round ${state.currentRound || 1}`
        : (state.coreTier >= 8
        ? `💎 Tier VIII Apex Singularity · Royal Sapphire 6-Pod Cannon Sovereign · Round ${state.currentRound || 1}`""",
        "HUD Dynamo T9 title",
    )
    g = replace_once(
        g,
        """: `Faraday Singularity Core · Plasma Orbs · Offense Cannon [F] · Round ${state.currentRound || 1}`)));
    } else if (state.gameType === 'helix') {
      nextTitle = state.coreTier >= 8
        ? 'CHROME HELIX · PRISM RAIL SERAPH'
        : (state.coreTier >= 7
        ? 'CHROME HELIX · SERAPHIC PEGASUS'
        : (state.coreTier >= 6 ? 'CHROME HELIX · HELIX UNICORN' : (state.coreTier === 5 ? 'CHROME HELIX · PRISM ARCHON' : 'CHROME HELIX')));
      nextSub = state.coreTier >= 8
        ? `💎 Tier VIII Apex Singularity · Prism Rail Accelerator Seraph · Round ${state.currentRound || 1}`""",
        """: `Faraday Singularity Core · Plasma Orbs · Offense Cannon [F] · Round ${state.currentRound || 1}`))));
    } else if (state.gameType === 'helix') {
      nextTitle = state.coreTier >= 9
        ? 'CHROME HELIX · CELESTIAL PRISM PARAGON'
        : (state.coreTier >= 8
        ? 'CHROME HELIX · PRISM RAIL SERAPH'
        : (state.coreTier >= 7
        ? 'CHROME HELIX · SERAPHIC PEGASUS'
        : (state.coreTier >= 6 ? 'CHROME HELIX · HELIX UNICORN' : (state.coreTier === 5 ? 'CHROME HELIX · PRISM ARCHON' : 'CHROME HELIX'))));
      nextSub = state.coreTier >= 9
        ? `✨ Tier IX Celestial Apex · Aether Prism Trident Paragon · Round ${state.currentRound || 1}`
        : (state.coreTier >= 8
        ? `💎 Tier VIII Apex Singularity · Prism Rail Accelerator Seraph · Round ${state.currentRound || 1}`""",
        "HUD Helix T9 title",
    )
    g = replace_once(
        g,
        """: `Harmonic Bio-Lattice Core · Nucleotide Pearls · Offense Cannon [F] · Round ${state.currentRound || 1}`)));
    } else if (state.gameType === 'meteor') {
      nextTitle = state.coreTier >= 8
        ? 'CHROME METEOR · SOLAR FORGE EMPEROR'
        : (state.coreTier >= 7
        ? 'CHROME METEOR · SOLAR WYRM SOVEREIGN'
        : (state.coreTier >= 6 ? 'CHROME METEOR · METEOR DRAGON' : (state.coreTier === 5 ? 'CHROME METEOR · MAGNETAR SERAPH' : 'CHROME METEOR')));
      nextSub = state.coreTier >= 8
        ? `🔥 Tier VIII Apex Singularity · Hexagonal Solar Forge Emperor · Round ${state.currentRound || 1}`""",
        """: `Harmonic Bio-Lattice Core · Nucleotide Pearls · Offense Cannon [F] · Round ${state.currentRound || 1}`))));
    } else if (state.gameType === 'meteor') {
      nextTitle = state.coreTier >= 9
        ? 'CHROME METEOR · SUPERNOVA FORGE SOVEREIGN'
        : (state.coreTier >= 8
        ? 'CHROME METEOR · SOLAR FORGE EMPEROR'
        : (state.coreTier >= 7
        ? 'CHROME METEOR · SOLAR WYRM SOVEREIGN'
        : (state.coreTier >= 6 ? 'CHROME METEOR · METEOR DRAGON' : (state.coreTier === 5 ? 'CHROME METEOR · MAGNETAR SERAPH' : 'CHROME METEOR'))));
      nextSub = state.coreTier >= 9
        ? `🔥 Tier IX Celestial Apex · Solar Cataclysm Crucible Sovereign · Round ${state.currentRound || 1}`
        : (state.coreTier >= 8
        ? `🔥 Tier VIII Apex Singularity · Hexagonal Solar Forge Emperor · Round ${state.currentRound || 1}`""",
        "HUD Meteor T9 title",
    )
    g = replace_once(
        g,
        ": `Aegis Caldera Core · Molten Bolides · Offense Cannon [F] · Round ${state.currentRound || 1}`)));",
        ": `Aegis Caldera Core · Molten Bolides · Offense Cannon [F] · Round ${state.currentRound || 1}`))));",
        "HUD Meteor close paren",
    )

    g = replace_once(
        g,
        """      const tierMap = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII' };
      const colorMap = { 1: '#00f0ff', 2: '#38bdf8', 3: '#c084fc', 4: '#fef08a', 5: '#f43f5e', 6: '#f472b6', 7: '#fde047', 8: '#a5f3fc' };""",
        """      const tierMap = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX' };
      const colorMap = { 1: '#00f0ff', 2: '#38bdf8', 3: '#c084fc', 4: '#fef08a', 5: '#f43f5e', 6: '#f472b6', 7: '#fde047', 8: '#a5f3fc', 9: '#fef08a' };""",
        "HUD tierMap & colorMap T9",
    )
    g = replace_once(
        g,
        "tierPillEl.title = `Core Evolution Tier: Tier I (0-6x), Tier II (7-13x), Tier III (14-20x), Tier IV (21-27x), Tier V (28-34x), Tier VI (35-64x), Tier VII (65-89x), Tier VIII (90x+ Apex Singularity — Click to Cycle Tier I→VIII!)`;",
        "tierPillEl.title = `Core Evolution Tier: Tier I (0-6x), Tier II (7-13x), Tier III (14-20x), Tier IV (21-27x), Tier V (28-34x), Tier VI (35-64x), Tier VII (65-89x), Tier VIII (90-119x), Tier IX (120x+ Celestial Apex — Click to Cycle Tier I→IX!)`;",
        "tierPillEl tooltip T9",
    )

    g = replace_once(
        g,
        """    state.tier6HatchLock = false;
    state.tier7HatchLock = false;
    state.tier8HatchLock = false;
    if (typeof Tier6HatchSystem !== 'undefined') Tier6HatchSystem.reset();
    updateHeaderUI();""",
        """    state.tier6HatchLock = false;
    state.tier7HatchLock = false;
    state.tier8HatchLock = false;
    state.tier9HatchLock = false;
    if (typeof Tier6HatchSystem !== 'undefined') Tier6HatchSystem.reset();
    updateHeaderUI();""",
        "openGame reset locks",
    )

    g = replace_once(
        g,
        """    if (typeof Tier6HatchSystem !== 'undefined') Tier6HatchSystem.reset();
    state.tier6HatchLock = false;
    state.tier7HatchLock = false;
    state.tier8HatchLock = false;
    // === CHANGED (v387): Stop music""",
        """    if (typeof Tier6HatchSystem !== 'undefined') Tier6HatchSystem.reset();
    state.tier6HatchLock = false;
    state.tier7HatchLock = false;
    state.tier8HatchLock = false;
    state.tier9HatchLock = false;
    // === CHANGED (v387): Stop music""",
        "handleGameOver reset locks",
    )

    g = replace_once(
        g,
        """      const tierRoman = { 1: 'TIER I', 2: 'TIER II', 3: 'TIER III', 4: 'TIER IV', 5: 'TIER V', 6: 'TIER VI', 7: 'TIER VII', 8: 'TIER VIII' }[peakTier] || 'TIER I';
      const emblemSrc = (peakTier >= 8)
        ? `assets/core-${rKey}-t8-showcase.png?v=arcade428_tier8_sovereign`
        : ((peakTier >= 7)
          ? `assets/core-${rKey}-t7-showcase.png?v=arcade428_tier8_sovereign`
          : cfg.emblem);""",
        """      const tierRoman = { 1: 'TIER I', 2: 'TIER II', 3: 'TIER III', 4: 'TIER IV', 5: 'TIER V', 6: 'TIER VI', 7: 'TIER VII', 8: 'TIER VIII', 9: 'TIER IX' }[peakTier] || 'TIER I';
      const emblemSrc = (peakTier >= 9)
        ? `assets/core-${rKey}-t9-showcase.png?v=arcade429_tier9_celestial`
        : ((peakTier >= 8)
          ? `assets/core-${rKey}-t8-showcase.png?v=arcade429_tier9_celestial`
          : ((peakTier >= 7)
            ? `assets/core-${rKey}-t7-showcase.png?v=arcade429_tier9_celestial`
            : cfg.emblem));""",
        "Debrief showcase T9",
    )

    g = replace_once(
        g,
        """    state.coreTier = 1; // Tier I - VIII
    state.tier6HatchLock = false;
    state.tier7HatchLock = false;
    state.tier8HatchLock = false;""",
        """    state.coreTier = 1; // Tier I - IX
    state.tier6HatchLock = false;
    state.tier7HatchLock = false;
    state.tier8HatchLock = false;
    state.tier9HatchLock = false;""",
        "startReflexGame tier9HatchLock reset",
    )

    g = replace_once(
        g,
        """    // Cycle Tier (I -> II -> III -> IV -> V -> VI -> VII -> VIII -> I) on clicking the TIER pill or pressing 'T'
    function cycleCoreTier() {
      if (!state.active) return;
      const curT = state.coreTier || 1;
      const nextTierCombo = { 1: 7, 2: 14, 3: 21, 4: 28, 5: 35, 6: 65, 7: 90, 8: 0 };
      const nextT = (curT >= 8) ? 1 : (curT + 1);
      state.combo = (nextTierCombo[curT] !== undefined) ? nextTierCombo[curT] : 0;
      if (nextT < 8) state.tier8HatchLock = false;""",
        """    // Cycle Tier (I -> II -> III -> IV -> V -> VI -> VII -> VIII -> IX -> I) on clicking the TIER pill or pressing 'T'
    function cycleCoreTier() {
      if (!state.active) return;
      const curT = state.coreTier || 1;
      const nextTierCombo = { 1: 7, 2: 14, 3: 21, 4: 28, 5: 35, 6: 65, 7: 90, 8: 120, 9: 0 };
      const nextT = (curT >= 9) ? 1 : (curT + 1);
      state.combo = (nextTierCombo[curT] !== undefined) ? nextTierCombo[curT] : 0;
      if (nextT < 9) state.tier9HatchLock = false;
      if (nextT < 8) state.tier8HatchLock = false;""",
        "cycleCoreTier T9",
    )

    g = replace_once(
        g,
        """    setTier: (t, allowHatch = true) => {
      const nextCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90 };
      state.combo = (nextCombo[t] !== undefined) ? nextCombo[t] : 90;
      if ((Number(t) || 1) < 8) state.tier8HatchLock = false;""",
        """    setTier: (t, allowHatch = true) => {
      const nextCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90, 9: 120 };
      state.combo = (nextCombo[t] !== undefined) ? nextCombo[t] : 120;
      if ((Number(t) || 1) < 9) state.tier9HatchLock = false;
      if ((Number(t) || 1) < 8) state.tier8HatchLock = false;""",
        "window.chromeSynapseGame.setTier T9",
    )

    g = replace_once(
        g,
        """          if (cParam >= 1 || (t >= 1 && t <= 8)) {
            setTimeout(() => {
              const nextCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90 };
              const targetC = (cParam >= 1) ? cParam : ((nextCombo[t] !== undefined) ? nextCombo[t] : 90);""",
        """          if (cParam >= 1 || (t >= 1 && t <= 9)) {
            setTimeout(() => {
              const nextCombo = { 1: 0, 2: 7, 3: 14, 4: 21, 5: 28, 6: 50, 7: 65, 8: 90, 9: 120 };
              const targetC = (cParam >= 1) ? cParam : ((nextCombo[t] !== undefined) ? nextCombo[t] : 120);""",
        "checkUrlAutoLaunch T9",
    )

    g = g.replace("arcade428_tier8_sovereign", "arcade429_tier9_celestial")
    g_path.write_text(g, encoding="utf-8")
    print("PATCHED -> game.js")


if __name__ == "__main__":
    main()
