/* OrlandoChrome · Offline-First Service Worker (PWA Ready) */
const CACHE_NAME = 'orlandochrome-v503_10_signature_arsenal';
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=arcade479_clean_aura_compact_menus',
  './game.js?v=arcade503_10_signature_arsenal',
  './assets/vfx-ext-f-dynamo.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-f-helix.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-f-meteor.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-g-dynamo.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-g-helix.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-g-meteor.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-h-dynamo.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-h-helix.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-h-meteor.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-j-dynamo.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-j-helix.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-j-meteor.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-k-dynamo.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-k-helix.png?v=arcade515_all10_boss_grade_3d',
  './assets/vfx-ext-k-meteor.png?v=arcade515_all10_boss_grade_3d',
  './assets/seasonal-snow.js?v=seasonal2026',
  './assets/core-geometry-db.json?v=arcade452_sovereign_final',
  './assets/core-dynamo-t1.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t2.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t3.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t4.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t5.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t6.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t6-body.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t6-guns.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t6-showcase.png?v=arcade452_sovereign_final',
  './assets/core-helix-t1.png?v=arcade452_sovereign_final',
  './assets/core-helix-t2.png?v=arcade452_sovereign_final',
  './assets/core-helix-t3.png?v=arcade452_sovereign_final',
  './assets/core-helix-t4.png?v=arcade452_sovereign_final',
  './assets/core-helix-t5.png?v=arcade452_sovereign_final',
  './assets/core-helix-t6.png?v=arcade452_sovereign_final',
  './assets/core-helix-t6-body.png?v=arcade452_sovereign_final',
  './assets/core-helix-t6-guns.png?v=arcade452_sovereign_final',
  './assets/core-helix-t6-showcase.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t1.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t2.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t3.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t4.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t5.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t6.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t6-body.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t6-guns.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t6-showcase.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t7.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t7-body.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t7-guns.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t7-showcase.png?v=arcade452_sovereign_final',
  './assets/core-helix-t7.png?v=arcade452_sovereign_final',
  './assets/core-helix-t7-body.png?v=arcade452_sovereign_final',
  './assets/core-helix-t7-guns.png?v=arcade452_sovereign_final',
  './assets/core-helix-t7-showcase.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t7.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t7-body.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t7-guns.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t7-showcase.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-wing-r-t2.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-wing-r-t3.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-wing-r-t4.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-wing-r-t5.png?v=arcade452_sovereign_final',
  './assets/core-helix-wing-r-t2.png?v=arcade452_sovereign_final',
  './assets/core-helix-wing-r-t3.png?v=arcade452_sovereign_final',
  './assets/core-helix-wing-r-t4.png?v=arcade452_sovereign_final',
  './assets/core-helix-wing-r-t5.png?v=arcade452_sovereign_final',
  './assets/core-meteor-wing-r-t2.png?v=arcade452_sovereign_final',
  './assets/core-meteor-wing-r-t3.png?v=arcade452_sovereign_final',
  './assets/core-meteor-wing-r-t4.png?v=arcade452_sovereign_final',
  './assets/core-meteor-wing-r-t5.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-bezel-t5.png?v=arcade452_sovereign_final',
  './assets/core-helix-bezel-t5.png?v=arcade452_sovereign_final',
  './assets/core-helix-glass-shell.png?v=arcade452_sovereign_final',
  './assets/voidbloom-3d.png?v=arcade388_voidbloom3d',
  './assets/boss-r1-sentinel.png?v=arcade389_boss_nova',
  './assets/boss-r2-corruptor.png?v=arcade389_boss_nova',
  './assets/boss-r3-singularity.png?v=arcade389_boss_nova',
  './assets/boss-r4-tempest.png?v=arcade389_boss_nova',
  './assets/boss-r5-omega.png?v=arcade389_boss_nova',
  './assets/boss-r6-cryo-leviathan.png?v=arcade470_20boss',
  './assets/boss-r7-nebula-weaver.png?v=arcade470_20boss',
  './assets/boss-r8-rail-colossus.png?v=arcade470_20boss',
  './assets/boss-r9-maelstrom-kraken.png?v=arcade470_20boss',
  './assets/boss-r10-solar-seraph.png?v=arcade470_20boss',
  './assets/boss-r11-phantom-wraith.png?v=arcade470_20boss',
  './assets/boss-r12-bio-matriarch.png?v=arcade470_20boss',
  './assets/boss-r13-obsidian-juggernaut.png?v=arcade470_20boss',
  './assets/boss-r14-quantum-chimera.png?v=arcade470_20boss',
  './assets/boss-r15-hypernova-valkyrie.png?v=arcade470_20boss',
  './assets/boss-r16-void-dreadcore.png?v=arcade470_20boss',
  './assets/boss-r17-starforge-titan.png?v=arcade470_20boss',
  './assets/boss-r18-thunder-sovereign.png?v=arcade470_20boss',
  './assets/boss-r19-eclipse-harbinger.png?v=arcade470_20boss',
  './assets/boss-r20-apex-sovereign.png?v=arcade470_20boss',
  './assets/vfx-nova-flame-meteor.png?v=arcade390_vfx_ultra',
  './assets/vfx-nova-wisps-meteor.png?v=arcade390_vfx_ultra',
  './assets/vfx-nova-corona-meteor.png?v=arcade390_vfx_ultra',
  './assets/vfx-nova-flame-dynamo.png?v=arcade390_vfx_ultra',
  './assets/vfx-nova-wisps-dynamo.png?v=arcade390_vfx_ultra',
  './assets/vfx-nova-corona-dynamo.png?v=arcade390_vfx_ultra',
  './assets/vfx-nova-flame-helix.png?v=arcade390_vfx_ultra',
  './assets/vfx-nova-wisps-helix.png?v=arcade390_vfx_ultra',
  './assets/vfx-nova-corona-helix.png?v=arcade390_vfx_ultra',
  './assets/vfx-gun-bolt-meteor.png?v=arcade390_vfx_ultra',
  './assets/vfx-gun-bolt-dynamo.png?v=arcade390_vfx_ultra',
  './assets/vfx-gun-bolt-helix.png?v=arcade390_vfx_ultra',
  './assets/vfx-seeker-missile-3d.png?v=arcade390_vfx_ultra',
  './assets/vfx-t7-dynamo-cannon-3d.png?v=arcade452_sovereign_final',
  './assets/vfx-meteor-fire-missile.png?v=arcade452_sovereign_final',
  './assets/vfx-dynamo-arc-0.png?v=arcade452_sovereign_final',
  './assets/vfx-dynamo-arc-1.png?v=arcade452_sovereign_final',
  './assets/vfx-dynamo-arc-2.png?v=arcade452_sovereign_final',
  './assets/vfx-dynamo-arc-3.png?v=arcade452_sovereign_final',
  './assets/vfx-dynamo-tesla-bolt.png?v=arcade452_sovereign_final',
  './assets/vfx-dynamo-origin-burst.png?v=arcade452_sovereign_final',
  './assets/vfx-meteor-breath-0.png?v=arcade452_sovereign_final',
  './assets/vfx-meteor-breath-1.png?v=arcade452_sovereign_final',
  './assets/vfx-meteor-breath-2.png?v=arcade452_sovereign_final',
  './assets/vfx-meteor-breath-3.png?v=arcade452_sovereign_final',
  './assets/vfx-meteor-cheek-vents.png?v=arcade452_sovereign_final',
  './assets/vfx-meteor-t7-snout-fg.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t8.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t8-body.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t8-guns.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t8-showcase.png?v=arcade452_sovereign_final',
  './assets/core-helix-t8.png?v=arcade452_sovereign_final',
  './assets/core-helix-t8-body.png?v=arcade452_sovereign_final',
  './assets/core-helix-t8-guns.png?v=arcade452_sovereign_final',
  './assets/core-helix-t8-showcase.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t8.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t8-body.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t8-guns.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t8-showcase.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t9.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t9-body.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t9-guns.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t9-showcase.png?v=arcade452_sovereign_final',
  './assets/core-helix-t9.png?v=arcade452_sovereign_final',
  './assets/core-helix-t9-body.png?v=arcade452_sovereign_final',
  './assets/core-helix-t9-guns.png?v=arcade452_sovereign_final',
  './assets/core-helix-t9-showcase.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t9.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t9-body.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t9-guns.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t9-showcase.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t10.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t10-body.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t10-body-nostow.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t10-stowed-cannon.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t10-scepter.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t10-guns.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t10-prism.png?v=arcade452_sovereign_final',
  './assets/core-dynamo-t10-showcase.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t10.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t10-body.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t10-body-nostow.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t10-stowed-cannon.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t10-guns.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t10-magma.png?v=arcade452_sovereign_final',
  './assets/core-meteor-t10-showcase.png?v=arcade452_sovereign_final',
  './assets/core-helix-t10.png?v=arcade452_sovereign_final',
  './assets/core-helix-t10-body.png?v=arcade452_sovereign_final',
  './assets/core-helix-t10-rails.png?v=arcade452_sovereign_final',
  './assets/core-helix-t10-guns.png?v=arcade452_sovereign_final',
  './assets/core-helix-t10-ice.png?v=arcade452_sovereign_final',
  './assets/core-helix-t10-showcase.png?v=arcade452_sovereign_final',
  './assets/shield-barrier-dynamo.png?v=arcade452_sovereign_final',
  './assets/shield-barrier-helix.png?v=arcade452_sovereign_final',
  './assets/shield-barrier-meteor.png?v=arcade452_sovereign_final',
  './assets/powerup-shield-dynamo.png?v=arcade452_sovereign_final',
  './assets/powerup-shield-helix.png?v=arcade452_sovereign_final',
  './assets/powerup-shield-meteor.png?v=arcade452_sovereign_final',
  './assets/hazard-core-dynamo-3d.png?v=arcade452_sovereign_final',
  './assets/hazard-core-helix-3d.png?v=arcade452_sovereign_final',
  './assets/hazard-core-meteor-3d.png?v=arcade452_sovereign_final',
  './assets/powerup-missiles-3d.png?v=arcade452_sovereign_final',
  './assets/powerup-cluster-3d.png?v=arcade452_sovereign_final',
  './assets/powerup-supercharge-3d.png?v=arcade452_sovereign_final',
  './assets/powerup-chronos-3d.png?v=arcade452_sovereign_final',
  './assets/powerup-singularity-3d.png?v=arcade452_sovereign_final',
  './assets/powerup-catalyst-3d.png?v=arcade452_sovereign_final',
  './assets/powerup-dynamo-missiles.png?v=arcade452_sovereign_final',
  './assets/powerup-dynamo-cluster.png?v=arcade452_sovereign_final',
  './assets/powerup-dynamo-supercharge.png?v=arcade452_sovereign_final',
  './assets/powerup-dynamo-chronos.png?v=arcade452_sovereign_final',
  './assets/powerup-dynamo-singularity.png?v=arcade452_sovereign_final',
  './assets/powerup-helix-missiles.png?v=arcade452_sovereign_final',
  './assets/powerup-helix-cluster.png?v=arcade452_sovereign_final',
  './assets/powerup-helix-supercharge.png?v=arcade452_sovereign_final',
  './assets/powerup-helix-chronos.png?v=arcade452_sovereign_final',
  './assets/powerup-helix-singularity.png?v=arcade452_sovereign_final',
  './assets/powerup-meteor-missiles.png?v=arcade452_sovereign_final',
  './assets/powerup-meteor-cluster.png?v=arcade452_sovereign_final',
  './assets/powerup-meteor-supercharge.png?v=arcade452_sovereign_final',
  './assets/powerup-meteor-chronos.png?v=arcade452_sovereign_final',
  './assets/powerup-meteor-singularity.png?v=arcade452_sovereign_final',
  './assets/hazard-seeker-ring-3d.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-dynamo-hyper_comet.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-dynamo-corruptor_laser.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-dynamo-gravity_well.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-dynamo-emp_detonator.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-dynamo-phase_stalker.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-helix-hyper_comet.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-helix-corruptor_laser.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-helix-gravity_well.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-helix-emp_detonator.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-helix-phase_stalker.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-meteor-hyper_comet.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-meteor-corruptor_laser.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-meteor-gravity_well.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-meteor-emp_detonator.png?v=arcade452_sovereign_final',
  './assets/hazard-powered-meteor-phase_stalker.png?v=arcade452_sovereign_final',
  './qrcode.min.js',
  './app.js?v=arcade470_20boss_leaderboard',
  './sound.js?v=pure240',
  './oc-logo.png',
  './oc-logo.svg',
  './oc-logo.png?v=oc314',
  './oc-logo.svg?v=oc314',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable.png',
  './favicon.ico',
  './favicon-32.png',
  './favicon-16.png',
  './manifest.json',
  './manifest.json?v=oc314'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  // Always bypass live cloud sync streams (Google Firebase Firestore & ntfy)
  if (event.request.url.includes('firestore.googleapis.com') || event.request.url.includes('ntfy.sh')) return;
  
  // Navigation requests: always fetch fresh from network to prevent stale HTML
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request, { cache: 'no-cache' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

/* OrlandoChrome v100 Centennial Service Worker Background Storage Guard */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'STORE_MASTER_BACKUP') {
    event.waitUntil(
      caches.open('orlandochrome-master-backup-v1').then((cache) => {
        return cache.put(
          new Request('/__orlandochrome_master_state.json'),
          new Response(JSON.stringify(event.data.payload), {
            headers: {
              'Content-Type': 'application/json',
              'X-Backup-Timestamp': String(Date.now()),
              'X-Centennial-Version': 'v100'
            }
          })
        );
      }).catch(() => {})
    );
  }
});
