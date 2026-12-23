// Service worker ของ BKK MAP: ทำให้ติดตั้งเป็นแอปได้ และเปิดหน้าแอปได้แม้เน็ตหลุด
// - หน้าแอปและสคริปต์: ดึงจากเน็ตก่อน (ได้เวอร์ชันล่าสุดเสมอ) ถ้าไม่มีเน็ตใช้ตัวที่เก็บไว้
// - ข้อมูลรถเมล์ (bus/): ดึงจากเน็ตก่อนเหมือนกัน (ข้อมูลต้องเป็นชุดล่าสุดเสมอ) ไม่มีเน็ตจึงใช้ชุดที่เก็บไว้
// - ไม่แตะ Firebase, Mapbox tiles/API และข้อมูลตำแหน่ง/เวลาจริง (ต้องสดจากเซิร์ฟเวอร์เสมอ)
const V = 'bkkmap-v2';
const SHELL = ['mapbox.html', 'driver.html', 'ride-core.js', 'qr.js', 'firebase-config.js', 'manifest.webmanifest', 'driver.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'driver-192.png', 'driver-apple.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const STATIC_X = /^https:\/\/(api\.mapbox\.com\/mapbox-gl-js\/|fonts\.googleapis\.com\/|fonts\.gstatic\.com\/|www\.gstatic\.com\/firebasejs\/)/;
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    e.respondWith(netFirst(r)); return;
  }
  if (STATIC_X.test(r.url)) e.respondWith(cacheFirst(r)); // ไฟล์ไลบรารีที่ระบุเวอร์ชัน ไม่เปลี่ยน
});
async function netFirst(r) {
  const c = await caches.open(V);
  try { const res = await fetch(r); if (res.ok) c.put(r, res.clone()); return res; }
  catch (e) { const hit = await c.match(r, { ignoreSearch: true }); if (hit) return hit; throw e; }
}
async function cacheFirst(r) {
  const c = await caches.open(V), hit = await c.match(r); if (hit) return hit;
  const res = await fetch(r); if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res;
}
