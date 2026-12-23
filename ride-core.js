// BKK MAP Ride — แกนกลางระบบเรียกรถ ใช้ร่วมกันระหว่างหน้าผู้โดยสาร (mapbox.html) และหน้าคนขับ (driver.html)
// ข้อมูลทั้งหมดอยู่ใน Cloud Firestore ของโปรเจกต์ Firebase ที่ตั้งค่าใน firebase-config.js
// - ตำแหน่งคนขับมาจาก GPS ของเครื่องคนขับจริงเท่านั้น ไม่มีการสร้างรถหรือตำแหน่งจำลอง
// - การจ่ายเงิน: ผู้โดยสารโอนเข้าพร้อมเพย์ของคนขับโดยตรง ระบบนี้ไม่รับ ไม่ถือ และไม่ตรวจสอบเงิน
(function () {
  'use strict';
  var FB_VER = '10.12.2', FB = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/';

  // ---------- อัตราค่าโดยสารของ BKK MAP Ride (กำหนดโดยโปรเจกต์นี้) ----------
  var VEH = {
    bike: { name: 'มอเตอร์ไซค์', seats: 1, base: 25, baseKm: 2, perKm: 8, icon: '🛵' },
    car: { name: 'รถยนต์ 4 ที่นั่ง', seats: 4, base: 40, baseKm: 1, perKm: 9, icon: '🚗' }
  };
  function fare(v, km) {
    var t = VEH[v]; if (!t) return 0;
    return Math.round(t.base + Math.max(0, km - t.baseKm) * t.perKm);
  }
  function fareText(v) {
    var t = VEH[v];
    return t.base + ' บาทแรก ' + t.baseKm + ' กม. แล้ว กม.ละ ' + t.perKm + ' บาท';
  }

  // ---------- พร้อมเพย์ (มาตรฐาน EMVCo QR ของธนาคารแห่งประเทศไทย) ----------
  function tlv(id, v) { return id + ('0' + v.length).slice(-2) + v; }
  function crc16(s) {
    var crc = 0xFFFF;
    for (var i = 0; i < s.length; i++) {
      crc ^= s.charCodeAt(i) << 8;
      for (var j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return ('000' + crc.toString(16).toUpperCase()).slice(-4);
  }
  // id: เบอร์มือถือ 10 หลัก, เลขบัตรประชาชน/ผู้เสียภาษี 13 หลัก หรือ e-Wallet ID 15 หลัก
  function ppCheck(id) {
    var d = String(id || '').replace(/\D/g, '');
    if (/^0\d{9}$/.test(d)) return { type: 'phone', d: d };
    if (/^\d{13}$/.test(d)) return { type: 'nid', d: d };
    if (/^\d{15}$/.test(d)) return { type: 'ewallet', d: d };
    return null;
  }
  function ppPayload(id, amount) {
    var c = ppCheck(id); if (!c) return null;
    var acc = c.type === 'phone' ? tlv('01', '0066' + c.d.slice(1)) : c.type === 'nid' ? tlv('02', c.d) : tlv('03', c.d);
    var p = tlv('00', '01') + tlv('01', amount ? '12' : '11') + tlv('29', tlv('00', 'A000000677010111') + acc) +
      tlv('58', 'TH') + tlv('53', '764') + (amount ? tlv('54', Number(amount).toFixed(2)) : '') + '6304';
    return p + crc16(p);
  }
  function qrSvg(text, px) {
    if (!window.QRMake) return '';
    var m = window.QRMake(text, 'M'), n = m.length, q = 4, s = n + q * 2, d = '';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (m[y][x]) d += 'M' + (x + q) + ' ' + (y + q) + 'h1v1h-1z';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + s + ' ' + s + '" width="' + (px || 220) + '" height="' + (px || 220) +
      '" shape-rendering="crispEdges" role="img" aria-label="QR พร้อมเพย์"><rect width="' + s + '" height="' + s + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  // ---------- โปรไฟล์ในเครื่อง ----------
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch (e) { return d } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) { } }
  function phoneOk(p) { return /^0[689]\d{8}$/.test(String(p || '').replace(/\D/g, '')) }

  // ---------- Firebase ----------
  var S = null, readyP = null;
  function configured() { return !!(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.projectId) }
  function ready() {
    if (!configured()) return Promise.reject(new Error('NOCONFIG'));
    if (readyP) return readyP;
    readyP = Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]).then(function (m) {
      var app = m[0].initializeApp(window.FIREBASE_CONFIG), auth = m[1].getAuth(app), fs = m[2], db = fs.getFirestore(app);
      S = { fs: fs, db: db, auth: auth };
      return new Promise(function (res, rej) {
        var done = false, un = m[1].onAuthStateChanged(auth, function (u) {
          if (u && !done) { done = true; S.uid = u.uid; res(S); }
        });
        m[1].signInAnonymously(auth).catch(function (e) { if (!done) { done = true; rej(e) } });
      });
    });
    readyP.catch(function () { readyP = null });
    return readyP;
  }
  function rideRef(id) { return S.fs.doc(S.db, 'rides', id) }
  function snapData(s) { var d = s.data(); if (d) d.id = s.id; return d }

  // ----- ผู้โดยสาร -----
  function createRide(r) {
    return ready().then(function () {
      var now = Date.now();
      var doc = {
        riderUid: S.uid, riderName: r.riderName, riderPhone: r.riderPhone, vehicle: r.vehicle,
        pickup: r.pickup, drop: r.drop, km: r.km, min: r.min, fare: r.fare,
        status: 'searching', driverUid: null, createdAt: now, updatedAt: now
      };
      return S.fs.addDoc(S.fs.collection(S.db, 'rides'), doc).then(function (ref) { return ref.id });
    });
  }
  function watchRide(id, cb, err) {
    var un = null, stop = false;
    ready().then(function () {
      if (stop) return;
      un = S.fs.onSnapshot(rideRef(id), function (s) { cb(s.exists() ? snapData(s) : null) }, err);
    }).catch(err || function () { });
    return function () { stop = true; if (un) un() };
  }
  function riderUpdate(id, patch) {
    return ready().then(function () { patch.updatedAt = Date.now(); return S.fs.updateDoc(rideRef(id), patch) });
  }
  function cancelRide(id, by) { return riderUpdate(id, { status: 'cancelled', cancelBy: by || 'rider' }) }
  function rateRide(id, stars) { return riderUpdate(id, { rating: stars }) }
  // คนขับที่ออนไลน์ (ส่งตำแหน่งภายใน 3 นาทีล่าสุด)
  function watchDrivers(vehicle, cb, err) {
    var un = null, stop = false;
    ready().then(function () {
      if (stop) return;
      var q = S.fs.query(S.fs.collection(S.db, 'drivers'), S.fs.where('online', '==', true), S.fs.where('vehicle', '==', vehicle));
      un = S.fs.onSnapshot(q, function (qs) {
        var t = Date.now(), a = [];
        qs.forEach(function (s) { var d = snapData(s); if (d && !d.busy && t - (d.updatedAt || 0) < 180000 && d.lat) a.push(d) });
        cb(a);
      }, err);
    }).catch(err || function () { });
    return function () { stop = true; if (un) un() };
  }

  // ----- คนขับ -----
  function driverSave(pub) {
    return ready().then(function () {
      pub.updatedAt = Date.now();
      return S.fs.setDoc(S.fs.doc(S.db, 'drivers', S.uid), pub, { merge: true });
    });
  }
  function watchOpen(vehicle, cb, err) {
    var un = null, stop = false;
    ready().then(function () {
      if (stop) return;
      var q = S.fs.query(S.fs.collection(S.db, 'rides'), S.fs.where('status', '==', 'searching'), S.fs.where('vehicle', '==', vehicle));
      un = S.fs.onSnapshot(q, function (qs) { var a = []; qs.forEach(function (s) { a.push(snapData(s)) }); cb(a) }, err);
    }).catch(err || function () { });
    return function () { stop = true; if (un) un() };
  }
  // รับงานแบบ transaction: ถ้ามีคนขับอื่นรับไปก่อน จะไม่ทับกัน
  function acceptRide(id, driver, loc) {
    return ready().then(function () {
      return S.fs.runTransaction(S.db, function (tx) {
        return tx.get(rideRef(id)).then(function (s) {
          if (!s.exists()) throw new Error('GONE');
          if (s.data().status !== 'searching') throw new Error('TAKEN');
          var now = Date.now();
          tx.update(rideRef(id), { status: 'accepted', driverUid: S.uid, driver: driver, driverLoc: loc || null, acceptedAt: now, updatedAt: now });
        });
      });
    });
  }
  function driverUpdate(id, patch) {
    return ready().then(function () { patch.updatedAt = Date.now(); return S.fs.updateDoc(rideRef(id), patch) });
  }

  // ---------- ตำแหน่งรถเมล์จริงจากผู้โดยสารที่แชร์ ----------
  // เก็บเฉพาะพิกัดรถ สาย และทิศ ไม่มีชื่อหรือเบอร์ เอกสารผูกกับบัญชีนิรนามของเครื่อง (ส่งได้คนละ 1 จุด)
  function shareBus(b) {
    return ready().then(function () {
      b.updatedAt = Date.now();
      return S.fs.setDoc(S.fs.doc(S.db, 'buses', S.uid), b);
    });
  }
  function stopBus() {
    if (!S) return Promise.resolve();
    return S.fs.deleteDoc(S.fs.doc(S.db, 'buses', S.uid));
  }
  function watchBuses(cb, err) {
    var un = null, stop = false;
    ready().then(function () {
      if (stop) return;
      var q = S.fs.query(S.fs.collection(S.db, 'buses'), S.fs.where('updatedAt', '>', Date.now() - 120000));
      un = S.fs.onSnapshot(q, function (qs) { var a = []; qs.forEach(function (s) { var d = snapData(s); if (d && typeof d.lat === 'number') a.push(d) }); cb(a) }, err);
    }).catch(err || function () { });
    return function () { stop = true; if (un) un() };
  }

  window.BKKRide = {
    shareBus: shareBus, stopBus: stopBus, watchBuses: watchBuses,
    VEH: VEH, fare: fare, fareText: fareText, ppCheck: ppCheck, ppPayload: ppPayload, qrSvg: qrSvg,
    lsGet: lsGet, lsSet: lsSet, phoneOk: phoneOk, configured: configured, ready: ready,
    uid: function () { return S && S.uid },
    createRide: createRide, watchRide: watchRide, cancelRide: cancelRide, rateRide: rateRide, watchDrivers: watchDrivers,
    driverSave: driverSave, watchOpen: watchOpen, acceptRide: acceptRide, driverUpdate: driverUpdate,
    STATUS: {
      searching: 'กำลังหาคนขับ', accepted: 'คนขับรับงานแล้ว กำลังมารับ', arrived: 'คนขับถึงจุดรับแล้ว', ontrip: 'กำลังเดินทาง',
      dropped: 'ถึงปลายทางแล้ว รอชำระเงิน', paid: 'ชำระเงินเรียบร้อย', cancelled: 'ยกเลิกแล้ว'
    }
  };
})();
