// ค่าตั้งค่า Firebase ของระบบเรียกรถ BKK MAP Ride
// วิธีได้ค่า: Firebase console → Project settings → Your apps → Web app → SDK setup and configuration → Config
// ค่าเหล่านี้เป็นค่าสาธารณะของเว็บแอป (ไม่ใช่รหัสลับ) ความปลอดภัยของข้อมูลอยู่ที่ไฟล์ firestore.rules
// ยังไม่ใส่ค่า (null) = ระบบเรียกรถจะขึ้นว่ายังไม่ได้ตั้งค่า และไม่ส่งข้อมูลไปไหน
window.FIREBASE_CONFIG = null;
/* ตัวอย่างรูปแบบ (แทนที่ null ด้วยค่าจริงของโปรเจกต์คุณ):
window.FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  storageBucket: "your-project.appspot.com",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abcdef"
};
*/
