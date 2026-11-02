# ติดตั้งบอทบน Render และ Supabase

Render Free และบริการ ping ไม่รับประกัน uptime บอทต้องออนไลน์เพื่อรับ Discord Gateway และ Audit Log เหตุการณ์ขณะออฟไลน์จะไม่ถูกดึงย้อนหลัง ส่วนโทษที่บันทึกไว้จะตรวจเมื่อเปิดใหม่ ตรวจข้อจำกัดแพ็กเกจฟรีและนโยบายบริการปัจจุบันก่อนใช้งาน

## เตรียม Supabase

1. สร้าง Supabase Project เลือก Postgres ปกติ เลือก region ใกล้ผู้ใช้ และตั้งรหัสผ่านที่ปลอดภัย ไม่ต้องเปิด Data API สำหรับบอทนี้
2. รอให้ project พร้อม จากปุ่ม Connect เลือก connection string แบบ **Session pooler** (ปกติพอร์ต 5432) ใช้รหัสผ่านฐานข้อมูลของ project ตรวจสอบว่า endpoint เข้าถึงได้จากเครื่องที่จะรัน migration และ Render ตัวเชื่อมต่อแบบ Transaction pooler พอร์ต 6543 ใช้ไม่ได้กับ session advisory lock
3. บอทต้องใช้การเชื่อมต่อ TLS ที่ตรวจสอบ certificate ไม่ปิดการตรวจสอบ หากการเชื่อมต่อไม่ผ่าน ให้ตรวจ hostname และ trust store ห้ามใช้การข้าม TLS verification ห้ามส่ง connection string หรือรหัสผ่านในแชท
4. ตั้งค่า connection string เป็น secret environment variable `DATABASE_URL` ในเครื่องที่ใช้ย้ายข้อมูลและใน Render เท่านั้น โค้ดใช้ schema `bot_private` และไม่เปิดตารางผ่าน Data API โดยตั้งใจ

## ย้าย SQLite เดิมก่อน deploy

1. **หยุดบอทเดิมและห้ามเปิดใหม่ระหว่างย้าย** เพื่อไม่ให้เกิดข้อมูลใหม่หลัง snapshot และไม่ให้มีบอทสองตัวจัดการสมาชิกพร้อมกัน สำรองฐานข้อมูลเดิมรวม WAL ด้วย SQLite backup API (การคัดลอกไฟล์ `.sqlite` เพียงไฟล์เดียวขณะบอททำงานอาจไม่ครบ)
2. ใน checkout ที่มีฐาน SQLite เดิม ตรวจว่ามี Node.js 24, ตั้ง `DATABASE_URL` อย่างปลอดภัยใน environment และหากต้องการตั้ง `SQLITE_PATH` ชี้ไฟล์ต้นฉบับ ค่าเริ่มต้นคือ `data/moderation.sqlite` ไม่ใส่รหัสผ่านใน shell history
3. รัน `npm ci`, `npm run build`, แล้ว `npm run migrate:sqlite -- --writer-stopped` ตัวนำเข้าจะสร้าง snapshot รวม WAL ในโฟลเดอร์ชั่วคราว นำเข้าภายใน transaction เดียว ตรวจข้อมูลทุกตาราง และลบ snapshot ชั่วคราวเมื่อจบ ต้นฉบับไม่ถูกลบ
4. หาก PostgreSQL ปลายทางมีข้อมูลอยู่แล้ว ตัวนำเข้าจะหยุดและ rollback ไม่ล้างข้อมูล ห้ามลบข้อมูลเพื่อแก้ปัญหาโดยไม่สำรองและตรวจสอบก่อน เก็บ SQLite ต้นฉบับไว้สำหรับย้อนกลับ ตรวจผลจำนวนแถวที่คำสั่งแสดง บอทใหม่จะไม่ล็อกอิน Discord จนมีเครื่องหมายย้ายข้อมูลสำเร็จ
5. รันบอทใหม่เพียงหนึ่ง instance PostgreSQL advisory lock ป้องกันหลาย instance ที่ใช้ฐาน PostgreSQL เดียวกัน แต่ **ล็อกนี้ไม่ป้องกันบอท SQLite เดิม** ตรวจให้แน่ใจว่าตัวเดิมหยุดก่อนตัดย้าย

## ตั้งค่า Render

เชื่อม repository ที่มีโค้ดรุ่นนี้ สร้าง Web Service ตาม `render.yaml` โดย build ใช้ `npm ci --include=dev && npm run build`, start ใช้ `npm start`, health check คือ `/health` และตั้งค่า secret `DISCORD_TOKEN`, `DATABASE_URL` กับ `DISCORD_GUILD_ID` ใน Render Dashboard เท่านั้น อย่าใส่ค่าเหล่านี้ใน repository หรือแชท `PORT` ให้ Render กำหนดโดยอัตโนมัติ

ก่อนใช้งานให้ลงทะเบียนคำสั่งใหม่ด้วย `npm run register` จากเครื่องที่มี `DISCORD_TOKEN` และ `DISCORD_GUILD_ID` อย่างปลอดภัย คำสั่งนี้เพิ่มหรืออัปเดตเฉพาะคำสั่งของบอทและไม่ลบคำสั่งอื่น เพื่อให้มี `/รายการค้าง` และ `/จัดการรายการค้าง`

หลังข้อมูลนำเข้าและค่า environment ถูกต้อง ให้เริ่ม service ตรวจ Log ว่าเชื่อมต่อสำเร็จและตรวจ `/health` ส่ง 200 เมื่อ Discord และฐานข้อมูลพร้อม หรือ 503 เมื่อไม่พร้อม Endpoint นี้ไม่รับคำสั่งจัดการสมาชิก จากนั้นตั้งบริการ ping ที่คุณเลือกให้ส่ง GET ไปยัง `/health` โดยไม่แนบ token แล้วตรวจ uptime และข้อจำกัดฟรีด้วยตัวเอง

หากเชื่อมต่อฐานข้อมูลแล้วพบ `SELF_SIGNED_CERT_IN_CHAIN` ให้ดาวน์โหลด root certificate ของโปรเจกต์จาก Supabase Dashboard → Database → SSL Configuration แล้วใส่เนื้อหา PEM ทั้งหมดใน environment variable `SUPABASE_CA_CERT` บน Render (รวมบรรทัด BEGIN และ END CERTIFICATE) ใช้เฉพาะ certificate ไม่ใช่ private key และอย่าปิดการตรวจสอบ TLS หากใช้คำสั่งย้ายข้อมูลผ่าน Node ให้ตั้งตัวแปรเดียวกันใน environment ของคำสั่งด้วย จากนั้นตรวจ log อีกครั้ง เพราะสาเหตุอาจมาจาก certificate chain อื่นได้เช่นกัน

หากฐานข้อมูลตัดการเชื่อมต่อ บอทจะหยุดเพื่อลดโอกาสเกิด instance ซ้อนกัน โดยรอให้ Render เริ่มใหม่ รายการที่ส่งผลต่อ Discord แต่ไม่สามารถบันทึกผลได้จะถูกเก็บให้ทีมงานตรวจสอบก่อนทำซ้ำ; ไม่ควรถือว่าการกระทำเหล่านั้นล้มเหลวโดยอัตโนมัติ

## รายการที่ต้องตรวจสอบ

ถ้าการเชื่อมต่อขัดข้องระหว่าง Discord ทำรายการ บอทจะแจ้ง Log ว่าผลไม่แน่นอน ผู้ดูแลใช้ `/รายการค้าง` เพื่อดูรหัสและตรวจ Audit Log กับสถานะจริงใน Discord ก่อน จากนั้นใช้ `/จัดการรายการค้าง` พร้อมรหัสและเลือกยืนยันเฉพาะเมื่อแน่ใจว่า Discord ทำรายการแล้ว หรือยกเลิกเมื่อแน่ใจว่าไม่ได้ทำ หากเป็นรายการยศที่ยังไม่แน่ใจ บอทจะเลื่อนการถอดยศที่ซ้อนกันไว้จนกว่าผู้ดูแลจะตรวจสอบ ไม่ควรยืนยันหรือยกเลิกจากการคาดเดา หากยืนยันยศที่หมดเวลาแล้ว บอทจะบันทึกเป็นประวัติย้อนหลังและไม่ถอดยศอัตโนมัติ ผู้ดูแลต้องตรวจสอบและถอดยศด้วยตนเองหากยังค้างอยู่

## หากเครื่องเดิมเชื่อมต่อ PostgreSQL ไม่ได้

หยุดบอท SQLite ก่อน จากโฟลเดอร์เดิมสร้าง snapshot ที่รวม WAL โดยใช้ `node --input-type=module -e "import {existsSync} from 'node:fs'; import {DatabaseSync,backup} from 'node:sqlite'; if (existsSync('data/migration-backup.sqlite')) throw new Error('Backup already exists'); const d=new DatabaseSync('data/moderation.sqlite',{readOnly:true}); try {await backup(d,'data/migration-backup.sqlite')} finally {d.close()}"` และเก็บต้นฉบับไว้ ตรวจไม่ให้ไฟล์ปลายทางมีอยู่ก่อนรัน จากนั้นนำ snapshot ผ่านช่องทางส่วนตัวที่ปลอดภัยไปยังเครื่องที่ติดตั้ง Node.js 24 และเชื่อมต่อ Supabase session pooler ได้ ตั้ง `SQLITE_PATH` ชี้ snapshot และทำขั้นตอน migration ตามด้านบน ห้ามเผยแพร่ไฟล์ฐานข้อมูล เพราะมีประวัติสมาชิก

## ย้อนกลับ

ก่อนตัดย้ายให้บันทึก commit ของบอท SQLite เดิม (`0e12165` ณ ตอนเตรียมคู่มือนี้) และสำรองข้อมูลด้วย SQLite backup API หลังหยุดตัวเขียน หากจำเป็นต้องย้อนกลับ ให้หยุดบอท Render/PostgreSQL ก่อน แล้วใช้โค้ด commit เดิมกับสำเนาฐาน SQLite เดิมในเครื่องที่ปลอดภัย หากบอท PostgreSQL ใหม่ได้เขียนข้อมูลหลังตัดย้ายแล้ว ฐาน SQLite เก่าจะไม่มีการเปลี่ยนแปลงเหล่านั้น ต้องสำรอง PostgreSQL และตรวจสอบ/กระทบยอดด้วยตนเองก่อนเริ่มบอทเก่า มิฉะนั้นประวัติและโทษใหม่อาจสูญหาย ห้ามรันทั้งสองตัวพร้อมกัน

## ทางเลือก: นำเข้าผ่าน Supabase SQL Editor

หากเครื่องที่เก็บ SQLite ไม่มีสิทธิ์เชื่อมต่อ TCP ไปยัง Supabase ให้หยุดบอทเดิมก่อน แล้วสร้างสคริปต์ส่วนตัวด้วย `npm run migrate:export -- --writer-stopped` คำสั่งใช้ SQLite backup API และจะไม่เขียนทับไฟล์เดิม ค่า `MIGRATION_SQL_PATH` ใช้ระบุชื่อไฟล์ใหม่ได้ ไฟล์มีข้อมูลสมาชิกและประวัติ **ห้าม commit เปิดเผย หรือส่งในแชท**; ต้องเก็บและถ่ายโอนผ่านช่องทางส่วนตัวเท่านั้น

เปิด SQL Editor ใน Supabase Project ที่ตั้งใจใช้ วางข้อความจากไฟล์ส่วนตัวลงใน editor โดยตรงและตรวจ Project ก่อนกด Run สคริปต์ใช้ transaction ตรวจว่าปลายทางว่าง เปรียบเทียบข้อมูลทุกตาราง และสร้าง marker เมื่อสำเร็จ ถ้า error ให้ตรวจผลใน dashboard และห้ามกดรันซ้ำโดยไม่ตรวจสถานะก่อน หากบอท SQLite ถูกเปิดหลัง snapshot ต้องหยุดและสร้างไฟล์ใหม่ ห้ามนำเข้าสำเนาที่เก่าแล้ว
