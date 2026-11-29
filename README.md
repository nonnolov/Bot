# Discord Community Management Bot

ระบบบริหารจัดการชุมชนออนไลน์อัตโนมัติบน Discord

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Discord.js](https://img.shields.io/badge/Discord.js-v14-5865F2?style=flat-square&logo=discord&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=flat-square&logo=supabase&logoColor=white)
![Render](https://img.shields.io/badge/Render-000000?style=flat-square&logo=render&logoColor=white)

## Project Overview | ที่มาและแนวคิด

โปรเจกต์นี้เกิดจากแนวคิดในการนำเทคโนโลยีมาช่วยลดภาระของผู้ดูแลชุมชนออนไลน์บน Discord โดยรวมระบบจัดการสมาชิก การตรวจสอบสิทธิ์ การบันทึกประวัติ และกิจกรรมส่งเสริมการมีส่วนร่วมไว้ในบอทเดียว เพื่อให้การบริหารเซิร์ฟเวอร์สะดวกและเป็นระบบมากขึ้น

ระบบพัฒนาด้วย TypeScript บน Node.js เชื่อมต่อ Discord API ผ่าน Discord.js และจัดเก็บข้อมูลด้วย PostgreSQL โดยมีการนำ AI มาเป็นเครื่องมือช่วยพัฒนาซอฟต์แวร์

## Key Features | ฟังก์ชันหลัก

| ระบบ | รายละเอียด |
| --- | --- |
| Moderation | จัดการสมาชิก ยศลงโทษ การหมดเวลา การแบน และประวัติการดำเนินงาน |
| Permission Management | ตรวจสอบสิทธิ์ของทีมงานและผู้ดูแลบอท |
| Voice Points | บันทึกเวลาเข้าร่วมห้องเสียงและสะสมแต้ม |
| Event Management | จัดกิจกรรมตามระยะเวลาที่กำหนดและแจ้งเตือนสมาชิก |
| Staff Application | รับสมัครทีมงานผ่านแบบฟอร์มและห้องส่วนตัวสำหรับพิจารณา |
| Message Board | ฝากข้อความและรองรับการตอบกลับแบบส่วนตัว |
| Voice Invitation | ส่งคำชวนเข้าร่วมห้องเสียง |
| Quiz System | เกมตอบคำถาม คะแนน และตารางอันดับรายสัปดาห์ |
| Monitoring & Backup | ตรวจสอบความพร้อมของระบบและรองรับการสำรองข้อมูลตามเงื่อนไข |

## Interface Preview | ตัวอย่างองค์ประกอบหน้าตาระบบ

ภาพด้านล่างเป็นกราฟิกประกอบฟังก์ชันที่อยู่ในโปรเจกต์ ไม่ใช่ภาพหน้าจอการใช้งานจริง

| เกมตอบคำถาม | ตารางอันดับ |
| --- | --- |
| ![Quiz](assets/quiz-game.png) | ![Leaderboard](assets/quiz-leaderboard.png) |
| **รับสมัครทีมงาน** | **ชวนเข้าห้องเสียง** |
| ![Staff application](assets/staff-application-banner.png) | ![Voice invitation](assets/voice-invite-banner.png) |

## System Architecture | สถาปัตยกรรมระบบ

ระบบมีลักษณะเป็น Modular Monolith โดยแยกความรับผิดชอบเป็นโมดูลภายในโปรเซสเดียว และใช้แนวคิด Event-Driven ในการรับเหตุการณ์จาก Discord รวมถึงมีงานตามเวลาเพื่อตรวจสอบสถานะและประมวลผลกิจกรรม

```mermaid
flowchart TD
    U[Discord Members and Staff] <--> D[Discord API and Gateway]
    subgraph APP[Node.js Application / Render configuration]
        D <--> C[Bot Core - index.ts]
        C --> R[Interaction Router]
        C --> V[Voice Gateway and Tracker]
        C --> S[Scheduled Tasks]
        R --> M[Moderation and Community Modules]
        R --> Q[Quiz Integration]
        M --> P[Postgres Store]
        M --> T[Transactional Stores]
        Q --> T
        V --> T
        S --> P
        S --> T
        C --> H[HTTP Health Check]
    end
    P <--> DB[(PostgreSQL / Supabase)]
    T <--> DB
```

แผนภาพเป็นภาพรวมเชิงแนวคิด ไม่ได้แสดงทุกโมดูลและทุกเส้นทางการประมวลผล ดูจุดเริ่มต้นใน [`src/index.ts`](src/index.ts) และตัวจัดเส้นทางใน [`src/interaction-routing.ts`](src/interaction-routing.ts)

## Database Design | การออกแบบฐานข้อมูล

ใช้ PostgreSQL ภายใต้ schema `bot_private` โดยแยกตารางตามหน้าที่ของข้อมูล และใช้ Primary Key กับ Database Transaction ในส่วนที่ต้องรักษาความถูกต้องของข้อมูล

| ตัวอย่างตาราง | หน้าที่ |
| --- | --- |
| `config` | การตั้งค่าของเซิร์ฟเวอร์ |
| `staff_roles` | ยศที่ได้รับสิทธิ์ทีมงาน |
| `punishments` | ข้อมูลการลงโทษสมาชิก |
| `audit_events` | ประวัติเหตุการณ์สำหรับตรวจสอบ |
| `voice_accounts` | เวลาเข้าห้องเสียงและแต้มสะสม |
| `quiz_questions` | คลังคำถาม |
| `quiz_scores` | คะแนนรายสัปดาห์ |
| `quiz_sessions` | สถานะการเล่นเกมตอบคำถาม |
| `staff_application_settings` | การตั้งค่าระบบรับสมัคร |

ดูโครงสร้างฐานข้อมูลจริงที่ [`src/postgres-store.ts`](src/postgres-store.ts)

## Engineering Highlights | แนวคิดทางวิศวกรรม

- **Event-Driven:** รับและประมวลผลเหตุการณ์จาก Discord Gateway
- **Database Transactions:** จัดการการเปลี่ยนแปลงข้อมูลที่เกี่ยวข้องให้เป็นหน่วยเดียว พร้อม rollback เมื่อเกิดข้อผิดพลาด
- **Concurrency Control:** ใช้ advisory lock ป้องกันบอทหลาย instance ที่ใช้ฐานข้อมูลเดียวกัน และใช้ key-based locking ในบางกระบวนการ
- **Access Control:** ตรวจสอบสิทธิ์ Discord และยศที่ได้รับมอบหมายก่อนดำเนินการสำคัญ
- **Reliability:** มี heartbeat, health endpoint และกลไกตรวจสอบรายการที่ผลลัพธ์ไม่แน่นอน
- **Automated Testing:** มีชุดทดสอบสำหรับโมดูลและการจัดการข้อมูลในโฟลเดอร์ `test/`

## AI-Assisted Development | การประยุกต์ใช้ AI

นำ AI มาเป็นเครื่องมือช่วยในกระบวนการพัฒนา ทั้งการวิเคราะห์ปัญหาและปรับปรุงโค้ด โดยให้ความสำคัญกับการทำความเข้าใจโครงสร้างระบบ การตรวจสอบผลลัพธ์ และการทดสอบความถูกต้องก่อนนำไปใช้งาน

AI ในส่วนนี้หมายถึงเครื่องมือช่วยพัฒนา ไม่ได้หมายความว่าตัวบอทใช้โมเดล AI ในการประมวลผลคำสั่งของผู้ใช้

## Technology Stack | เทคโนโลยีที่ใช้

| Technology | Purpose |
| --- | --- |
| TypeScript | Application development |
| Node.js | JavaScript runtime |
| Discord.js | Discord API integration |
| PostgreSQL / pg | Database and data access |
| Supabase | PostgreSQL hosting option |
| Render | Cloud deployment configuration |
| Node Test Runner / PGlite | Automated testing |
| Git / GitHub | Version control and source code management |

## Project Structure | โครงสร้างโปรเจกต์

```text
Bot/
├── assets/                # ภาพประกอบและคลังคำถาม
├── docs/                  # เอกสารและแผนการพัฒนา
├── src/                   # Source code
│   ├── index.ts           # Application entry point
│   ├── commands.ts        # Slash command definitions
│   ├── interaction-routing.ts
│   ├── database.ts        # Database connection
│   ├── postgres-store.ts  # Database schema and storage
│   ├── voice-tracker.ts   # Voice activity tracking
│   ├── quiz-discord.ts    # Quiz integration
│   ├── quiz-store.ts      # Quiz data access
│   └── health.ts          # Health endpoint
├── test/                  # Automated tests
├── embeds.json            # Embed templates
├── render.yaml            # Deployment configuration
└── package.json           # Dependencies and scripts
```

## Getting Started | การติดตั้งและทดสอบ

สิ่งที่ต้องเตรียม: Node.js 24, Discord Bot Application และ PostgreSQL ที่เชื่อมต่อผ่าน TLS

```bash
git clone https://github.com/nonnolov/Bot.git
cd Bot
npm ci
npm run build
npm test
```

ก่อนเริ่มระบบ ต้องตั้งค่าฐานข้อมูลและดำเนินการ migration ให้เรียบร้อย รวมถึงกำหนด environment variables อย่างปลอดภัย:

- `DISCORD_TOKEN` — Token ของบอท
- `DATABASE_URL` — PostgreSQL connection string
- `SUPABASE_CA_CERT` — CA certificate เมื่อจำเป็น
- `DISCORD_GUILD_ID` — สำหรับลงทะเบียนคำสั่งแบบ manual

เมื่อเตรียมครบแล้วจึงใช้ `npm start` โดยดูรายละเอียดจาก [คู่มือ Render และ Supabase](docs/render-supabase.md) บอทจะไม่เริ่มทำงานหากยังไม่มีเครื่องหมาย migration สำเร็จ

ระบบสำรองข้อมูลอัตโนมัติถูกออกแบบสำหรับเครื่อง Windows ที่มีพื้นที่จัดเก็บถาวร และไม่ทำงานบน Render ส่วนการทำงานต่อเนื่องขึ้นกับสภาพแวดล้อมและแพ็กเกจ hosting

**Security:** ห้าม commit Token, รหัสผ่าน, connection string หรือไฟล์สำรองข้อมูลขึ้น GitHub

## What I Learned | สิ่งที่ได้รับจากการพัฒนา

โปรเจกต์นี้เป็นโอกาสในการฝึกวิเคราะห์ปัญหา ออกแบบสถาปัตยกรรมซอฟต์แวร์ จัดการฐานข้อมูล เชื่อมต่อ API และศึกษาแนวทางทดสอบระบบ รวมถึงการใช้ AI เป็นเครื่องมือช่วยพัฒนาอย่างมีวิจารณญาณ โดยมุ่งเน้นการนำความรู้ด้านคอมพิวเตอร์มาประยุกต์ใช้กับปัญหาในการบริหารชุมชนออนไลน์

## Documentation

- [Render & Supabase Setup](docs/render-supabase.md)
- [Quiz Requirements](docs/quiz-requirements.md)
- [Quiz Implementation Plan](docs/quiz-implementation-plan.md)
- [Design Specifications](docs/superpowers/specs)
- [Source Code](https://github.com/nonnolov/Bot/tree/main/src)

---

Creative Project · Software Engineering & Backend Development
