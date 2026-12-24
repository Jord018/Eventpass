# EventPass — Implementation Blueprint v1.0 (ฉบับภาษาไทย)

17 ธ.ค. 2026 · pp

> หมายเหตุผู้แปล: แปลจากเอกสาร Implementation Blueprint v1.0 (รวมหัวข้อ 13 ที่เพิ่มเมื่อ 19 ธ.ค. 2026) ศัพท์เทคนิค ชื่อตาราง/คอลัมน์ โค้ด SQL ชื่อสถานะ และรหัสอ้างอิง (APPROVED, PROPOSED, OPEN, PENDING, K-xx, OD-xx, CT-xx, R-xx, RDB-xx) คงเป็นภาษาอังกฤษ ในต้นฉบับสรรพนาม "I" หมายถึงผู้เขียน blueprint และ "you" หมายถึงเจ้าของโครงการ ส่วนแผนภาพ module dependency ใน 2.3 ไม่อยู่ในไฟล์นี้ (ดูในเอกสารต้นฉบับ)

EventPass ยังไม่มี repository ดังนั้น blueprint นี้จึงเป็นแผนแบบ greenfield แปลง PRD, สถาปัตยกรรม, การออกแบบฐานข้อมูล และ technology stack ที่อนุมัติแล้วให้เป็นลำดับการสร้างพร้อมเกณฑ์การยอมรับ (acceptance criteria) ยังไม่มีอะไรถูก implement ติดตั้ง migrate หรือทดสอบ; ข้อกล่าวอ้างเรื่องความเข้ากันได้ในเอกสารนี้ยังไม่ได้รับการตรวจสอบ

## วิธีอ่านเอกสารนี้

ทุกการตัดสินใจมีป้ายกำกับหนึ่งในสี่แบบ สิ่งใดที่ไม่ได้ติดป้าย APPROVED ต้องได้รับการลงนามอนุมัติจากคุณก่อน implement

| ป้าย | ความหมาย |
| --- | --- |
| **APPROVED** | ตัดสินใจแล้วใน Task 1.1, 1.2, 1.3.x หรือ TS-01 ถึง TS-10.10 นำมาระบุซ้ำที่นี่ ไม่ได้เปลี่ยน |
| **PROPOSED** | ข้อเสนอของผู้เขียนเพื่อเติมช่องว่างที่การออกแบบที่อนุมัติแล้วยังเปิดไว้ ต้องได้รับอนุมัติจากคุณ |
| **OPEN** | การตัดสินใจทางธุรกิจหรือผลิตภัณฑ์ที่ผู้เขียนไม่ควรตัดสินเอง ต้องการคำตอบจากคุณ |
| **PENDING** | งานตรวจสอบจาก R-01 ถึง R-13 หรือ RDB-01 ถึง RDB-10 ยังไม่ได้ทำ |

สำหรับการตัดสินใจที่สำคัญที่สุด เหตุผลเรียงตามรูปแบบคงที่: Input, Conditions, Processing, Output แล้วตามด้วยกรณี Normal, Boundary, Failure และ Concurrency

## KISS simplification (2026-12-17)

pp ตัด Redis ออกและขอการออกแบบที่เรียบง่ายที่สุดที่ยังตอบกฎธุรกิจที่อนุมัติแล้ว การตัด Redis (K-01) เป็น DECIDED โดย pp ส่วนการตัดอื่น ๆ ถูกนำมาใช้ทั่วเอกสารนี้ในสถานะ PROPOSED และแต่ละข้อย้อนกลับได้แยกกัน

| ID | สิ่งที่ตัด | แทนที่ด้วย | สิ่งที่สละ |
| --- | --- | --- | --- |
| K-01 | Redis container และ package `redis` กับ `rate-limit-redis` (DECIDED) | ไม่มี; PostgreSQL เป็น data store เดียว | R-06, R-09, R-10, R-11 ไม่ใช้อีก ลดบริการหนึ่งตัวที่ต้องรัน สำรอง และรักษาความปลอดภัย |
| K-02 | Cache สำหรับการอ่านกิจกรรมสาธารณะ | Query PostgreSQL ตรงบน index ที่อนุมัติแล้ว | อ่านฐานข้อมูลมากขึ้นเล็กน้อย ไม่มีผลที่ปริมาณทราฟฟิกระดับ portfolio |
| K-03 | Rate limiting บน Redis พร้อมนโยบาย fail-open และ fail-closed | `express-rate-limit` กับ memory store ในตัว เฉพาะ login, register, refresh และการสร้าง reservation | ตัวนับรีเซ็ตเมื่อรีสตาร์ทและแยกตาม process; ต้องเปลี่ยนหาก API รันมากกว่าหนึ่ง container |
| K-04 | `event_id` ที่เสนอให้ copy ไว้บน tickets และ check\_ins และ composite FK เพิ่มเติม | Join ticket → ticket\_type → event ตอน check-in และใน query สรุปของ organizer | การตรวจความสอดคล้องของฐานข้อมูลลดลงสองจุด composite FK ที่ APPROVED สามตัวยังคงอยู่ |
| K-05 | `release_reason` บน inventory\_allocations | สถานะของ reservation บันทึกเหตุผลอยู่แล้ว (EXPIRED หรือ CANCELLED) | ไม่มี |
| K-06 | Refresh token family (`family_id`, `replaced_by_id`, `revoke_reason`) | หมุน token ด้วย `revoked_at`; การนำ token ที่ถูกเพิกถอนแต่ยังไม่หมดอายุมาใช้จะเพิกถอนทุก session ของผู้ใช้นั้น | ปฏิกิริยาต่อการใช้ token ซ้ำหยาบขึ้น |
| K-07 | แยก database role ของเจ้าของและของแอปพลิเคชัน | ผู้ใช้ฐานข้อมูลคนเดียวสำหรับ API, Worker และ migrate | ป้องกันน้อยลงหากเกิด SQL injection |
| K-08 | ตรวจ schema version ตอน API เริ่ม; endpoint heartbeat ของ worker | ขั้นตอน migrate แยกที่ APPROVED รันก่อน; นโยบาย restart ของ Docker และ log | Worker ที่ค้างแต่ยังรันอยู่จะไม่ถูกรีสตาร์ทอัตโนมัติ |
| K-09 | Advisory lock ในคำสั่ง migrate | GitHub Actions `concurrency` group ให้ deploy รันได้ครั้งละหนึ่ง | การรัน migrate ขนานด้วยมือไม่ได้รับการป้องกัน |
| K-10 | Loop กู้ lease แยกต่างหาก | Claim query หยิบแถว PROCESSING ที่ `locked_until` ผ่านไปแล้วด้วย | ไม่มี; lease token ยังกัน worker ที่ล้าสมัย (CT-10) |
| K-11 | Dependency เพิ่มเติม (`helmet`, ESLint boundaries plugin) | `no-restricted-imports` ที่มีในตัว ESLint; security header ตั้งโดย reverse proxy | ชุด header เล็กลงเล็กน้อย |
| K-12 | Materialized view, สถานะกิจกรรม SUSPENDED ของ admin, OpenAPI diff ใน CI | SQL view ธรรมดา; admin ควบคุมดูแลโดยยกเลิกหรือเก็บถาวร (archive); OpenAPI เสิร์ฟที่ `/openapi.json` | ไม่มีสิ่งสำคัญ |

คงไว้โดยตั้งใจ เพราะเป็น APPROVED และเป็นสิ่งที่โครงการ portfolio นี้ต้องการแสดง: PostgreSQL เป็น source of truth, row lock, allocation ledger, outbox, idempotency key, worker lease พร้อม lease token, การประมวลผล webhook แบบอะซิงโครนัส, CT-01 ถึง CT-10, CI สามขั้นตอนพร้อม SonarQube และการ deploy พร้อม health check และ rollback

**ตัดขอบเขต (2026-12-18, DECIDED โดย pp):** ทุกอย่างที่เคยเลื่อนไปหลังแผน 2 สัปดาห์ถูกถอดออกจากโครงการ ไม่ใช่เลื่อน ได้แก่ Phase 14 (k6, การทบทวน EXPLAIN ANALYZE, benchmark Argon2 สุดท้ายบน VPS, restore drill, admin MFA), payment provider จริง (FakePaymentProvider ใช้ถาวร), การส่งอีเมลจริง (ใช้ log adapter เท่านั้น), reporting view มากกว่าหนึ่งตัว, การควบคุมดูแลของ admin แบบเต็ม, และ metrics หรือ tracing ผลที่ตามมา: ระบบรับเงินจริงไม่ได้ backup มีแต่ restore ไม่เคยได้รับการพิสูจน์ และไม่ควรเปิดสู่สาธารณะ

**การตัดเพิ่มเติม (2026-12-18, DECIDED โดย pp):**

| ID | สิ่งที่ตัด | แทนที่ด้วย |
| --- | --- | --- |
| K-13 | Notification module, ตาราง `notification_jobs` และ worker loop ของมัน | ไม่มี Outbox ยังขับการออกบัตรและการคืนเงิน schema หลักเหลือ 15 ตาราง |
| K-14 | Reporting module และ view ของมัน | ยอดขายและจำนวน check-in ของ organizer มาจาก query ธรรมดาหนึ่งตัวใน event module |
| K-15 | Job ล้างข้อมูลและเก็บรักษาข้อมูล (RDB-05) | ไม่ลบอะไรตามกำหนดเวลา ปริมาณข้อมูลในโครงการ portfolio น้อยมาก |

## 1. Repository Assessment

Repository อยู่ที่ `C:\Users\ken98\Desktop\port\Eventpass` และว่างเปล่า: git ถูก init บน `main` โดยไม่มี commit และไม่มีไฟล์ (ตรวจแบบอ่านอย่างเดียวเมื่อ 2026-12-18) ยังไม่ยืนยัน GitHub remote

| รายการที่ตรวจ | สิ่งที่พบ |
| --- | --- |
| โครงสร้างไดเรกทอรี | มีเพียง `.git/` บน branch `main` ไม่มี commit |
| Source code | ไม่มี |
| package.json และ lockfile | ไม่มี |
| การตั้งค่า TypeScript | ไม่มี |
| Dockerfile และไฟล์ Compose | ไม่มี |
| GitHub Actions workflow | ไม่มี |
| การตั้งค่าฐานข้อมูลและ migration | ไม่มี |
| Tests | ไม่มี |
| เอกสาร | ไม่มีใน repo เอกสารออกแบบอยู่ที่ `C:\Users\ken98\Desktop\port\Docs` |

**ความหมายของสิ่งนี้**

- ไม่มีอะไรขัดแย้งกับการตัดสินใจที่อนุมัติแล้ว เพราะยังไม่มีอะไรอยู่
- ไม่มีอะไรนำกลับมาใช้ได้ ดังนั้นทุก artifact ในหัวข้อ 8 สร้างขึ้นใหม่ทั้งหมด
- ข้อความส่งต่องาน (handoff) เป็นแหล่งข้อมูลจริงเพียงแหล่งเดียวที่ผู้เขียนมี ในจุดที่ข้อความเงียบ (ความยาวคอลัมน์, ชื่อสถานะ, อายุ token) เอกสารนี้ระบุช่องว่างเป็น PROPOSED หรือ OPEN แทนการเดา

**สิ่งที่คุณต้องทำ:** หาก PRD, ADR หรือการออกแบบฐานข้อมูลโดยละเอียดมีอยู่เป็นไฟล์ที่อื่น โปรดแชร์ก่อนอนุมัติ รายการ OPEN หลายข้อในหัวข้อ 9 อาจมีคำตอบอยู่ที่นั่นแล้ว

## 2. สถาปัตยกรรมและโครงสร้าง module

pnpm package เดียว Docker image เดียว entry point สามตัว (API, Worker, Migrate) และ feature module เก้าตัวที่สื่อสารกันผ่าน `index.ts` สาธารณะของแต่ละ module เท่านั้น สิ่งนี้คง modular monolith ที่ APPROVED ไว้ และไม่เพิ่มสถาปัตยกรรมใหม่

### 2.1 โครงสร้าง repository ที่แนะนำ (PROPOSED)

```text
eventpass/
  src/
    entrypoints/
      api.ts              # HTTP server bootstrap
      worker.ts           # worker loop bootstrap
      migrate.ts          # one-shot migration runner
    config/
      env.ts              # Zod-validated environment, loaded once
    shared/               # infrastructure only, no business rules
      db/                 # pg Pool, Drizzle instance, withTransaction(), DbExecutor type
      http/               # app factory, error middleware, auth guard, rate limiter, validate(), request id
      errors/             # AppError hierarchy and error codes
      logging/            # Pino root logger, redaction list
      clock/              # Clock interface, SystemClock, test FixedClock
      worker-kit/         # claim / lease / backoff / dead-letter helpers
      openapi/            # registry and document builder
    modules/
      auth/  event/  ticket/  reservation/  order/  payment/  checkin/
        index.ts          # the ONLY file other modules may import
        http/             # routes, request and response Zod schemas
        application/      # use cases, transaction boundaries
        domain/           # pure rules, state machines (unit tested)
        persistence/      # Drizzle table definitions + repository (private)
        jobs/             # worker handlers this module owns (if any)
    db/
      schema.ts           # re-exports every module's tables for Drizzle Kit
  drizzle/                # generated + hand-edited SQL migrations, meta journal
  test/                   # see Section 6.1
  docker/
    Dockerfile
    compose.yaml          # production stack
  .github/workflows/      # see Section 7.3
  docs/
    adr/                  # decisions, including this blueprint's approvals
  drizzle.config.ts  tsconfig.json  eslint.config.js  vitest.config.ts
  sonar-project.properties  package.json  pnpm-lock.yaml
```

เหตุผล: layout แบบ feature-first ทำให้ขอบเขต module มองเห็นได้ในโครงสร้างไฟล์ จึงใช้ lint rule บังคับได้ ทางเลือกที่พิจารณา: โฟลเดอร์แบบ layer-first (`controllers/`, `services/`) ซ่อนความเป็นเจ้าของของ module; pnpm workspace ที่แยก package ต่อ module บังคับขอบเขตได้เข้มกว่าแต่เพิ่มภาระ build ที่ MVP ที่มีนักพัฒนาคนเดียวไม่ต้องการ ความเสี่ยง: กฎของโฟลเดอร์เป็นเพียงธรรมเนียมหากไม่บังคับ การทดสอบ: rule `no-restricted-imports` ที่มีในตัว ESLint (K-11, ไม่ใช้ plugin เพิ่ม) ทำให้ CI ล้มเมื่อ module หนึ่ง import internals ของอีก module

### 2.2 ความเป็นเจ้าของของ module (module APPROVED, ตารางที่เป็นเจ้าของ PROPOSED)

| Module | ตารางที่เป็นเจ้าของ | ตัวอย่าง public API | Worker job ที่เป็นเจ้าของ |
| --- | --- | --- | --- |
| auth | users, refresh\_sessions | `authenticate`, `requireRole`, `getUserById` | ไม่มี |
| event | events | `getEventForOrganizer`, `assertPublished`, สรุปยอดขายและ check-in ของ organizer (K-14) | ไม่มี |
| ticket | ticket\_types, inventory\_allocations, tickets | `allocate`, `release`, `consume`, `reacquire`, `issueTickets`, `findTicketByQrToken` | ไม่มี (ถูกเรียกโดยผู้อื่น) |
| reservation | reservations, reservation\_items | `createReservation`, `expireDueReservations` | reservation expiration |
| order | orders | `createOrderForReservation`, `onPaymentSucceeded`, `onPaymentFailed` | ไม่มี |
| payment | payments, webhook\_events, refunds | `startPaymentAttempt`, `recordWebhook`, `requestRefund` | webhook processing, refund execution |
| checkin | check\_ins | `checkIn` | ไม่มี |
| shared/worker-kit | outbox\_events, idempotency\_keys | `enqueueOutbox(tx, …)`, idempotency middleware | outbox publisher |

Reporting และ Notification module ถูกตัด (K-13, K-14) ความเป็นเจ้าของของ outbox\_events และ idempotency\_keys ไม่ได้ระบุในการออกแบบที่อนุมัติ; ผู้เขียนเสนอให้อยู่ใน shared infrastructure เพราะหลาย module เขียนลงตารางเหล่านี้

ประเด็นเปิด: ความเป็นเจ้าของของ outbox\_events และ idempotency\_keys ไม่ได้ระบุในการออกแบบที่อนุมัติ เสนอให้อยู่ใน shared infrastructure เพราะทุก module เขียนลงตารางเหล่านี้

### 2.3 ทิศทางการพึ่งพา (Dependency direction)

*แผนภาพ: การพึ่งพาระหว่าง module ชี้ทางเดียว ความต้องการย้อนกลับผ่าน outbox (module dependency direction · 9 modules + shared) — ดูแผนภาพในเอกสารต้นฉบับ*

Ticket เป็นศูนย์กลางเพราะเป็นเจ้าของสต็อกและการออกบัตร; reservation, order และ checkin เรียก ticket และสิ่งที่ ticket เรียกไม่ชี้กลับขึ้นไป Checkin ตรวจความเป็นเจ้าของกิจกรรมผ่านกิจกรรมของบัตร และทุก module ใช้ shared infrastructure ได้ ซึ่งไม่ import module ใด

กฎ (PROPOSED บังคับใช้กฎขอบเขตที่ APPROVED):

1. Module หนึ่ง import อีก module ผ่าน `index.ts` เท่านั้น ห้ามแตะ `persistence/`
2. การพึ่งพาชี้ทางเดียว การเรียกที่จะชี้ย้อนกลับ (order ต้องการให้ payment คืนเงิน) ผ่าน outbox event แทน
3. การเขียนข้าม module ที่ต้อง atomic ใช้ transaction เดียวกัน: ผู้เรียกเป็นเจ้าของ transaction และส่ง `DbExecutor` (transaction handle ของ Drizzle) เข้าไปในฟังก์ชันสาธารณะของผู้ถูกเรียก ตัวอย่าง: `reservation.createReservation` เปิด transaction และเรียก `ticket.allocate(tx, …)`
4. Reporting module ถูกตัด (K-14) สรุปยอดขายและ check-in ของ organizer เป็น query อ่านอย่างเดียวหนึ่งตัวใน event module
5. Foreign key ข้ามขอบเขต module ได้ (APPROVED) query สรุปของ organizer เป็นจุดเดียวที่โค้ด join ตารางของ module อื่น และอ่านอย่างเดียว

ความเสี่ยง: การส่ง `tx` ข้าม module ผูกขอบเขต transaction ของพวกมันเข้าด้วยกัน นี่เป็นความตั้งใจ เพราะกฎ APPROVED ต้องการให้ reservation และ allocation อยู่ใน transaction เดียว การทดสอบ: integration test ที่บังคับให้ล้มหลัง `ticket.allocate` แล้วยืนยันว่าไม่มีแถว reservation และตัวนับไม่เปลี่ยน

### 2.4 Shared infrastructure (PROPOSED)

| ส่วนประกอบ | หน้าที่ | เหตุผล |
| --- | --- | --- |
| `withTransaction(fn)` | เปิด transaction แบบ Read Committed ส่ง `tx` แล้ว commit หรือ rollback | จุดเดียวสำหรับ isolation level ที่ APPROVED; ห้าม transaction ซ้อนแบบ ad-hoc |
| `Clock` | `now()` ที่ inject เข้า service และ worker | นาฬิกาที่ควบคุมได้ตาม APPROVED สำหรับ test |
| `AppError` | Error แบบมีชนิดพร้อม code, HTTP status, ข้อความที่ปลอดภัย | สัญญา error ที่สอดคล้อง (หัวข้อ 4.4) |
| Logger | Pino พร้อม request id, job id, redaction | Pino ที่ APPROVED |
| Rate limiter | `express-rate-limit` กับ memory store ในตัวบน route ของ auth และ reservation | พอสำหรับ API container เดียว ไม่ต้องมี service เพิ่ม (K-01, K-03) |
| worker-kit | Claim ด้วย SKIP LOCKED (รวม lease ที่หมดอายุ), lease token, backoff พร้อม jitter, DEAD | กฎ worker ที่ APPROVED เขียนครั้งเดียว |

ไม่มี generic repository base class, ไม่มี DI container, ไม่มี event bus library ฟังก์ชันธรรมดาที่รับพารามิเตอร์ชัดเจนก็พอสำหรับขนาดนี้

### 2.5 Configuration และ environment variable (PROPOSED)

Zod schema เดียวใน `src/config/env.ts` parse `process.env` ตอนเริ่ม config ที่ไม่ถูกต้องหรือขาดทำให้ process ล้มก่อนเปิด port หรือหยิบงานใด

| ตัวแปร | ใช้โดย | หมายเหตุ |
| --- | --- | --- |
| `NODE_ENV` | ทั้งหมด | `development`, `test`, `production` |
| `DATABASE_URL` | ทั้งหมด | ผู้ใช้ฐานข้อมูลคนเดียวสำหรับ API, Worker และ migrate (K-07) |
| `DB_POOL_MAX` | api, worker | กำหนดขนาดเทียบกับ `max_connections` ของ PostgreSQL; PENDING R-08 |
| `JWT_ACCESS_SECRET` | api | ดูหัวข้อ 5 |
| `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_SECONDS` | api | ค่า OPEN |
| `RESERVATION_TTL_SECONDS` | api, worker | เริ่มต้น 600 (APPROVED เป็นค่าเริ่มต้น ขึ้นกับการทบทวน) |
| `MAX_TICKETS_PER_ORDER` | api | เริ่มต้น 5 (PROPOSED ใน PRD ขึ้นกับการทบทวน) |
| `CURRENCY` | api | สกุลเงินเดียวของแพลตฟอร์ม (APPROVED, OD-03) |
| `PAYMENT_PROVIDER`, API key ของ provider, webhook secret | api, worker | Provider เป็น OPEN; secret ไม่เก็บในฐานข้อมูล (APPROVED) |
| `WORKER_POLL_INTERVAL_MS`, `WORKER_BATCH_SIZE`, `WORKER_LEASE_SECONDS`, `WORKER_MAX_ATTEMPTS` | worker | ค่าเริ่มต้น PROPOSED ในหัวข้อ 3.8 |
| `LOG_LEVEL` | ทั้งหมด | |
| `ARGON2_*` | api | PENDING benchmark R-07 |

Secret มาจากไฟล์ `.env` ที่อ่านได้เฉพาะ root บน VPS ซึ่ง Compose อ่าน ไม่ถูกฝังใน image ไม่ถูก commit มี `.env.example` ค่าจำลองที่ commit การทดสอบ: unit test ของ `env.ts` ที่ยืนยันว่าการเริ่มต้นล้มเมื่อขาดตัวแปรที่จำเป็นแต่ละตัว
## 3. สเปกการ implement ฐานข้อมูล

ตารางที่เหลืออีก 15 ตาราง (16 ตามที่ APPROVED หัก notification\_jobs ที่ pp ตัดออก, K-13) ระบุไว้ด้านล่างพร้อมชนิดข้อมูล key constraint และ index รายการตาราง ความสัมพันธ์ คอลัมน์วงจรชีวิต คอลัมน์ webhook กฎ allocation และ index ที่ตั้งชื่อไว้เป็น APPROVED ส่วนชนิดคอลัมน์ ความยาว ค่าเริ่มต้น และชื่อสถานะนอกเหนือจากนั้นเป็น PROPOSED และจะปิด RDB-01 หลังคุณทบทวนเท่านั้น

### 3.1 ข้อตกลงร่วม (PROPOSED)

| หัวข้อ | ข้อเสนอ | เหตุผล | ทางเลือกที่พิจารณา |
| --- | --- | --- | --- |
| Primary key | `uuid` พร้อม `DEFAULT uuidv7()` (มีในตัว PostgreSQL 18) | เรียงตามเวลา การ insert ใน B-tree จึงอยู่ใกล้กัน; เปิดเผยใน URL ได้อย่างปลอดภัย | `bigint identity` เล็กกว่าแต่เผยปริมาณและลำดับ |
| Timestamp | `timestamptz`, `created_at DEFAULT now()`; `updated_at` ตั้งโดยโค้ดแอปพลิเคชัน | โมเดลเขตเวลาเดียว ไม่มี trigger ซ่อน | Trigger สำหรับ `updated_at` ซ่อนการเขียนจากการ review โค้ด |
| คอลัมน์สถานะ | `text` + `CHECK (status IN (...))` | การเพิ่มหรือลบค่าเป็น migration แบบ Expand-and-Contract ปกติ | PostgreSQL `ENUM` ลบค่าไม่ได้โดยไม่สร้างชนิดใหม่ |
| เงิน | `bigint` หน่วยย่อย + `currency char(3)` | ไม่มีการปัดเศษแบบ float | `numeric` แม่นยำแต่ช้ากว่าและใช้ผิดง่าย |
| สตริง | `text` + `CHECK (char_length(...) <= n)` | พื้นที่จัดเก็บเท่า `varchar(n)`; เปลี่ยนขีดจำกัดได้ถูก | `varchar(n)` ต้องเปลี่ยนชนิดเมื่อขยาย |
| เวลาใน SQL | Worker ส่ง `$now` จาก Clock ที่ inject แทนการเรียก `now()` ใน claim query | ทำให้นาฬิกาที่ควบคุมได้ตาม APPROVED ใช้ได้ใน integration test | `now()` ทุกที่ง่ายกว่าแต่ทดสอบการหมดอายุไม่ได้ |
| Hash และ token | `bytea` SHA-256 ของ secret ไม่เก็บ secret เอง | ฐานข้อมูลรั่วก็ไม่ทำให้ token ที่ใช้ได้รั่ว | เก็บ token แบบ plaintext |

รายการค่าสถานะด้านล่างที่ระบุ PROPOSED ขึ้นกับ RDB-03 (การเปลี่ยนสถานะที่สมบูรณ์) ซึ่งยัง PENDING

### 3.2 ตารางด้านตัวตน (auth module)

**users**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| email | text | no |  | `char_length <= 254`; `UNIQUE (lower(email))` APPROVED |
| password\_hash | text | no |  | สตริงที่เข้ารหัสแบบ argon2id; พารามิเตอร์ PENDING R-07 |
| display\_name | text | no |  | `1..100` ตัวอักษร PROPOSED; ต้องมีชื่อหรือไม่เป็น OPEN |
| role | text | no | ‘CUSTOMER’ | `IN ('CUSTOMER','ORGANIZER','ADMIN')` ค่า APPROVED; default PROPOSED |
| account\_status | text | no | ‘ACTIVE’ | คอลัมน์ APPROVED; ค่า `ACTIVE`, `DISABLED` PROPOSED |
| disabled\_at | timestamptz | yes |  | APPROVED; `CHECK ((account_status = 'DISABLED') = (disabled_at IS NOT NULL))` PROPOSED |
| created\_at, updated\_at | timestamptz | no | now() |  |

**refresh\_sessions**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| user\_id | uuid | no |  | FK users(id) |
| token\_hash | bytea | no |  | UNIQUE; SHA-256 ของ token สุ่มแบบ opaque PROPOSED |
| expires\_at | timestamptz | no |  |  |
| revoked\_at | timestamptz | yes |  | ตั้งเมื่อหมุน token, logout หรือปิดบัญชี |
| created\_at, last\_used\_at | timestamptz | no | now() |  |

Index: `(user_id)` สำหรับ FK และ "เพิกถอนทุก session" ไม่มี token family (K-06) ไม่เก็บ user agent และ IP แถวที่หมดอายุยังอยู่ ไม่มี cleanup job (K-15)

### 3.3 ตารางแคตตาล็อกและสต็อก (event และ ticket module)

**events**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| organizer\_id | uuid | no |  | FK users(id) การตรวจ role ทำที่ระดับแอปพลิเคชัน (FK ตรวจ role ไม่ได้) |
| title | text | no |  | `1..200` ตัวอักษร PROPOSED |
| description | text | yes |  | `<= 10000` ตัวอักษร PROPOSED |
| venue | text | no |  | โมเดลสถานที่เป็น OPEN (ข้อความอิสระ หรือที่อยู่แบบมีโครงสร้าง) |
| start\_at, end\_at | timestamptz | no |  | `CHECK (end_at > start_at)` PROPOSED |
| status | text | no | ‘DRAFT’ | คอลัมน์ APPROVED; ค่า `DRAFT`, `PUBLISHED`, `CANCELLED` PROPOSED Admin ควบคุมดูแลโดยยกเลิกหรือ archive ไม่มีสถานะเพิ่ม (K-12) |
| published\_at | timestamptz | yes |  | PROPOSED |
| cancelled\_at | timestamptz | yes |  | APPROVED; `CHECK ((status = 'CANCELLED') = (cancelled_at IS NOT NULL))` |
| archived\_at | timestamptz | yes |  | APPROVED; ตั้งฉากกับ status |
| created\_at, updated\_at | timestamptz | no | now() |  |

Index: `(organizer_id, created_at DESC, id DESC)` APPROVED; `(start_at, id) WHERE status = 'PUBLISHED'` APPROVED ประเด็นเปิด: การค้นหากิจกรรมสาธารณะควรตัดกิจกรรมที่ `archived_at IS NOT NULL` และกิจกรรมที่ผ่านไปแล้วด้วยหรือไม่ predicate ที่ APPROVED ไม่ได้ตัด ดังนั้น query ต้องกรองเอง หรือ predicate ของ index ต้องเปลี่ยนโดยได้รับอนุมัติ

**ticket\_types**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK; ไม่จำเป็นต้องมี `UNIQUE (id, event_id)` (K-04) |
| event\_id | uuid | no |  | FK events(id) |
| name | text | no |  | `1..100`; `UNIQUE (event_id, name)` PROPOSED |
| price\_amount | bigint | no |  | `>` 0; ไม่มีบัตรฟรีใน MVP (APPROVED, OD-04) |
| currency | char(3) | no |  | สกุลเงินเดียวของแพลตฟอร์มตั้งใน config (APPROVED, OD-03) |
| total\_quantity | integer | no |  | `> 0` |
| reserved\_quantity | integer | no | 0 | `>= 0` invariant ที่ APPROVED |
| sold\_quantity | integer | no | 0 | `>= 0` invariant ที่ APPROVED |
| status | text | no | ‘ACTIVE’ | คอลัมน์ APPROVED; ค่า `ACTIVE`, `INACTIVE` PROPOSED |
| archived\_at | timestamptz | yes |  | APPROVED |
| created\_at, updated\_at | timestamptz | no | now() |  |

Table CHECK: `reserved_quantity + sold_quantity <= total_quantity` ทำให้ overselling และสต็อกคงเหลือติดลบเป็นไปไม่ได้ในระดับฐานข้อมูล แม้โค้ดแอปพลิเคชันผิด การที่ organizer ลด `total_quantity` ต่ำกว่า `reserved + sold` จะล้มที่ CHECK นี้ ช่วงเวลาขาย (`sales_start_at`, `sales_end_at`) ไม่อยู่ใน PRD และเป็น OPEN

**inventory\_allocations** (ledger, เป็นของ ticket module)

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| reservation\_item\_id | uuid | no |  | Composite FK `(reservation_item_id, ticket_type_id)` → `reservation_items(id, ticket_type_id)` APPROVED |
| ticket\_type\_id | uuid | no |  | FK ticket\_types(id) |
| quantity | integer | no |  | `> 0` |
| status | text | no | ‘ACTIVE’ | `IN ('ACTIVE','RELEASED','CONSUMED')` APPROVED |
| created\_at | timestamptz | no | now() |  |
| released\_at, consumed\_at | timestamptz | yes |  | CHECK: ACTIVE ไม่มีทั้งสอง; RELEASED มีเฉพาะ `released_at`; CONSUMED มีเฉพาะ `consumed_at` |

Constraint: partial `UNIQUE (reservation_item_id) WHERE status = 'ACTIVE'` บังคับกฎ APPROVED "ไม่เกินหนึ่ง ACTIVE allocation ต่อ item" สถานะปลายทางถูกป้องกันด้วย conditional update (`WHERE status = 'ACTIVE'`) Trigger ที่ปฏิเสธทุกการอัปเดตออกจาก RELEASED หรือ CONSUMED เป็นตัวป้องกันเพิ่มที่ผู้เขียนระบุเป็น OPEN เพราะเพิ่มพฤติกรรมที่ซ่อนอยู่ Index: `(reservation_item_id, ticket_type_id)` ครอบคลุม composite FK; `(ticket_type_id)` ครอบคลุม FK ของ ticket type

**tickets** (เป็นของ ticket module)

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| order\_id | uuid | no |  | FK orders(id) |
| ticket\_type\_id | uuid | no |  | FK ticket\_types(id); หากิจกรรมผ่าน ticket type (K-04) |
| ticket\_sequence | integer | no |  | `>= 1`; `UNIQUE (order_id, ticket_type_id, ticket_sequence)` APPROVED |
| qr\_token\_hash | bytea | no |  | UNIQUE รูปแบบ QR token (สุ่มแบบ opaque หรือแบบเซ็นลายเซ็น) เป็น OPEN |
| status | text | no | ‘VALID’ | `IN ('VALID','VOIDED')` PROPOSED สถานะ check-in อยู่ใน check\_ins ไม่ใช่ที่นี่ จึงมีเจ้าของเดียว |
| issued\_at | timestamptz | no | now() |  |
| voided\_at | timestamptz | yes |  | CHECK จับคู่กับ status |

Index: unique index ที่ APPROVED นำหน้าด้วย `order_id` จึงครอบคลุม FK ของ order; `(ticket_type_id)` ครอบคลุมอีกตัว การออกบัตร insert `ticket_sequence` 1..N ต่อ ticket type ด้วย `ON CONFLICT DO NOTHING` แล้วนับแถว การ retry ได้บัตรจำนวน N พอดี

### 3.4 ตาราง checkout (reservation, order, payment module)

**reservations**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK; และ `UNIQUE (id, user_id)` เป็นเป้าหมาย composite FK ของ orders |
| user\_id | uuid | no |  | FK users(id) |
| event\_id | uuid | no |  | หนึ่งกิจกรรมต่อหนึ่ง reservation (APPROVED, OD-02) |
| status | text | no | ‘PENDING’ | `PENDING` เป็น APPROVED (predicate ของ index) `CONFIRMED`, `EXPIRED`, `CANCELLED` PROPOSED |
| expires\_at | timestamptz | no |  | `created_at + RESERVATION_TTL` คำนวณในแอปพลิเคชันจาก Clock |
| confirmed\_at, expired\_at, cancelled\_at | timestamptz | yes |  | หนึ่ง CHECK ต่อการจับคู่สถานะปลายทาง |
| created\_at, updated\_at | timestamptz | no | now() |  |

Index: `(user_id, created_at DESC, id DESC)` APPROVED; `(expires_at, id) WHERE status = 'PENDING'` APPROVED; `(event_id)` สำหรับ FK index ของ user นำหน้าด้วย `user_id` จึงครอบคลุม FK ด้วย ทำให้ `UNIQUE (id, user_id)` เพิ่มเป็น index เดียวที่ดูซ้ำซ้อน ซึ่งจำเป็นสำหรับ composite FK

**reservation\_items**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK; และ `UNIQUE (id, ticket_type_id)` เป็นเป้าหมาย composite FK APPROVED |
| reservation\_id | uuid | no |  | FK reservations(id) |
| ticket\_type\_id | uuid | no |  | FK ticket\_types(id) |
| quantity | integer | no |  | `> 0` ค่าสูงสุดต่อ order (เริ่มต้น 5) ตรวจในแอปพลิเคชันรวมทุก item เพราะเป็น configuration |
| unit\_price\_amount | bigint | no |  | ราคาที่ล็อกไว้ ณ เวลาจอง (APPROVED, OD-05) |

Constraint: `UNIQUE (reservation_id, ticket_type_id)` PROPOSED หนึ่งบรรทัดต่อชนิด ซึ่งครอบคลุม FK ของ reservation ด้วย index `(ticket_type_id)` ครอบคลุม FK อีกตัว

**orders**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| user\_id | uuid | no |  | FK users(id) |
| reservation\_id | uuid | no |  | `UNIQUE` (1:0..1 APPROVED); composite FK `(reservation_id, user_id)` → `reservations(id, user_id)` APPROVED |
| status | text | no | ‘PENDING\_PAYMENT’ | `PENDING_PAYMENT`, `PAID`, `EXPIRED`, `CANCELLED`, `REFUND_PENDING`, `REFUNDED` PROPOSED; EXPIRED → PAID หรือ REFUND\_PENDING ได้เฉพาะผ่านขั้นตอน late-payment (APPROVED, OD-01); การเปลี่ยนสถานะอื่น PROPOSED |
| total\_amount | bigint | no |  | `>= 0` |
| currency | char(3) | no |  |  |
| paid\_at | timestamptz | yes |  |  |
| tickets\_issued\_at | timestamptz | yes |  | ตั้งเมื่อการออกบัตรเสร็จ ทำให้ job ออกบัตร retry ได้อย่างปลอดภัย PROPOSED |
| created\_at, updated\_at | timestamptz | no | now() |  |

Index: `(user_id, created_at DESC, id DESC)` สำหรับประวัติ order PROPOSED; ครอบคลุม FK ของ user ด้วย

**payments** (payment attempts)

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| order\_id | uuid | no |  | FK orders(id); หลาย attempt ต่อ order ได้ APPROVED |
| provider | text | no |  | การเลือก provider เป็น OPEN |
| provider\_payment\_id | text | yes |  | เป็น null จนกว่า provider จะตอบ; `UNIQUE (provider, provider_payment_id)` |
| idempotency\_key | text | no |  | UNIQUE; ส่งให้ provider ตอนสร้าง เพื่อให้การสร้างที่ retry ตัดเงินซ้ำไม่ได้ |
| amount | bigint | no |  | `> 0` |
| currency | char(3) | no |  |  |
| status | text | no | ‘CREATED’ | `CREATED`, `PENDING`, `SUCCEEDED`, `FAILED`, `CANCELLED` PROPOSED |
| failure\_code | text | yes |  | รหัสจาก provider ไม่ใช่ข้อความอิสระ |
| succeeded\_at, failed\_at | timestamptz | yes |  |  |
| created\_at, updated\_at | timestamptz | no | now() |  |

Index: `(order_id, created_at)` ครอบคลุม FK และ "attempt ล่าสุด" OPEN: หากสอง attempt ของ order เดียวกันสำเร็จทั้งคู่ ครั้งที่สองต้องคืนเงิน ผู้เขียนแนะนำกฎนี้ แต่เป็นการตัดสินใจทางธุรกิจ

**webhook\_events**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| provider | text | no |  | APPROVED |
| provider\_event\_id | text | no |  | `UNIQUE (provider, provider_event_id)` APPROVED |
| event\_type | text | no |  | ชื่อ event ของ provider |
| raw\_body | bytea | no |  | ไบต์ HTTP ที่ตรงทุกตัว APPROVED |
| parsed\_payload | jsonb | no |  | APPROVED |
| signature | text | no |  | header ลายเซ็นที่ได้รับ APPROVED; ไม่เก็บ signing secret |
| payment\_id | uuid | yes |  | FK payments(id) ตั้งระหว่างประมวลผล PROPOSED |
| processing\_status | text | no | ‘PENDING’ | คอลัมน์ APPROVED; ค่า `PENDING`, `PROCESSING`, `RETRYING`, `PROCESSED`, `IGNORED`, `DEAD` PROPOSED |
| attempts | integer | no | 0 | คอลัมน์ lease ของ worker เหมือน outbox\_events (3.5) |
| next\_retry\_at | timestamptz | no | now() |  |
| locked\_until | timestamptz | yes |  |  |
| lease\_token | uuid | yes |  |  |
| last\_error | text | yes |  | ตัดให้สั้น ไม่มีข้อมูล payload |
| received\_at | timestamptz | no | now() | APPROVED |
| processed\_at | timestamptz | yes |  | APPROVED |

Index: พร้อมประมวลผล `(next_retry_at, id) WHERE processing_status IN ('PENDING','RETRYING')`; lease หมดอายุ `(locked_until, id) WHERE processing_status = 'PROCESSING'`; `(payment_id) WHERE payment_id IS NOT NULL` เก็บเฉพาะ webhook ที่ลายเซ็นถูกต้อง (PROPOSED); อันที่ไม่ถูกต้องจะ log และตอบ 400

**refunds**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| payment\_id | uuid | no |  | `UNIQUE` FK payments(id): หนึ่ง refund เชิงตรรกะต่อ payment APPROVED |
| amount | bigint | no |  | เท่ากับยอด payment (คืนเต็มจำนวนเท่านั้น, APPROVED); บังคับในแอปพลิเคชัน |
| currency | char(3) | no |  |  |
| reason | text | no |  | `LATE_PAYMENT_NO_INVENTORY`, `DUPLICATE_PAYMENT` PROPOSED; `EVENT_CANCELLED` และ `ADMIN` เป็น OPEN |
| idempotency\_key | text | no |  | UNIQUE; ใช้ซ้ำทุกการ retry เพื่อให้ provider เห็น refund เดียว |
| provider\_refund\_id | text | yes |  | ตั้งเมื่อ provider ยืนยัน |
| status | text | no | ‘PENDING’ | `PENDING`, `PROCESSING`, `UNKNOWN`, `RETRYING`, `SUCCEEDED`, `FAILED`, `DEAD` PROPOSED `UNKNOWN` ต้องกระทบยอดกับ provider ก่อน retry ทุกครั้ง (APPROVED) |
| attempts, next\_retry\_at, locked\_until, lease\_token, last\_error |  |  |  | คอลัมน์ lease เดียวกับ outbox\_events |
| succeeded\_at | timestamptz | yes |  |  |
| created\_at, updated\_at | timestamptz | no | now() |  |

Index: พร้อมประมวลผล `(next_retry_at, id) WHERE status IN ('PENDING','RETRYING','UNKNOWN')`; กู้คืน `(locked_until, id) WHERE status = 'PROCESSING'`

### 3.5 ตารางปฏิบัติการ (check-in, outbox, idempotency)

**check\_ins**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| ticket\_id | uuid | no |  | `UNIQUE` FK tickets(id): check-in สำเร็จหนึ่งครั้งต่อบัตร APPROVED |
| checked\_in\_by | uuid | no |  | FK users(id) |
| checked\_in\_at | timestamptz | no | now() |  |

Index: `UNIQUE (ticket_id)` ครอบคลุม FK ของ ticket; `(checked_in_by)` ครอบคลุม FK ของ user จำนวน check-in ระดับกิจกรรม join ผ่าน tickets และ ticket\_types (K-04) การตัดสิน check-in ซ้ำใช้ `INSERT … ON CONFLICT (ticket_id) DO NOTHING RETURNING id`: ได้หนึ่งแถวกลับมาคือสำเร็จ ศูนย์แถวคือ check-in ไปแล้ว

**outbox\_events**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| aggregate\_type | text | no |  | เช่น `order` |
| aggregate\_id | uuid | no |  |  |
| event\_type | text | no |  | เช่น `order.paid` |
| payload | jsonb | no |  | ID และข้อเท็จจริงขั้นต่ำ ไม่มี secret |
| status | text | no | ‘PENDING’ | `PENDING`, `PROCESSING`, `RETRYING` APPROVED (predicate ของ index); `PUBLISHED`, `DEAD` PROPOSED |
| attempts | integer | no | 0 | `>= 0` |
| max\_attempts | integer | no |  | `> 0`; ค่าเริ่มต้นจาก config |
| next\_retry\_at | timestamptz | no | now() |  |
| locked\_until | timestamptz | yes |  |  |
| lease\_token | uuid | yes |  | ตัวกัน worker ที่ล้าสมัย APPROVED |
| locked\_by | text | yes |  | ID ของ worker instance สำหรับ debug |
| last\_error | text | yes |  |  |
| created\_at | timestamptz | no | now() |  |
| published\_at | timestamptz | yes |  |  |

CHECK: `(status = 'PROCESSING') = (lease_token IS NOT NULL AND locked_until IS NOT NULL)` Index: พร้อมประมวลผล `(next_retry_at, id) WHERE status IN ('PENDING','RETRYING')` APPROVED; กู้คืน `(locked_until, id) WHERE status = 'PROCESSING'` APPROVED

**idempotency\_keys**

| คอลัมน์ | ชนิด | Null | Default | Constraint และสถานะ |
| --- | --- | --- | --- | --- |
| id | uuid | no | uuidv7() | PK |
| user\_id | uuid | no |  | FK users(id) |
| scope | text | no |  | ตัวตนของ route เช่น `POST /reservations` |
| key | text | no |  | header `Idempotency-Key` จาก client ยาว `1..255` ตัวอักษร |
| request\_hash | bytea | no |  | SHA-256 ของ request body ในรูป canonical |
| status | text | no | ‘IN\_PROGRESS’ | `IN_PROGRESS`, `COMPLETED` |
| response\_status | integer | yes |  |  |
| response\_body | jsonb | yes |  |  |
| locked\_until | timestamptz | yes |  | ทำให้ key ของ request ที่ล่มถูก retry ได้ |
| created\_at | timestamptz | no | now() |  |
| expires\_at | timestamptz | no |  | ช่วงเวลา replay; 24 ชั่วโมง PROPOSED ไม่ลบแถว (K-15) |

Constraint: `UNIQUE (user_id, scope, key)` (ครอบคลุม FK ของ user) key เดิมกับ hash เดิมในช่วง replay จะ replay response ที่เก็บไว้; key เดิมกับ hash ต่างกันตอบ 422; key ที่ยัง IN\_PROGRESS ตอบ 409

**notification\_jobs: ถูกถอดออก (K-13)** ตาราง outbox fan-out และ worker loop ของมันถูกตัด Outbox event ถูกใช้โดย internal handler เท่านั้น (การออกบัตร, การขอคืนเงิน)

### 3.6 สรุป composite key และความสมบูรณ์ข้ามตาราง

| กฎ | บังคับโดย | สถานะ |
| --- | --- | --- |
| Reservation ของ order เป็นของผู้ใช้คนเดียวกัน | FK `orders(reservation_id, user_id)` → `reservations(id, user_id)` + `UNIQUE (id, user_id)` บน reservations | APPROVED |
| Ticket type ของ allocation ตรงกับ reservation item | FK `inventory_allocations(reservation_item_id, ticket_type_id)` → `reservation_items(id, ticket_type_id)` + `UNIQUE (id, ticket_type_id)` บน reservation\_items | APPROVED |
| หนึ่ง ACTIVE allocation ต่อ reservation item | Partial unique index | APPROVED |
| ไม่มีบัตรซ้ำ | `UNIQUE (order_id, ticket_type_id, ticket_sequence)` | APPROVED |
| หนึ่ง refund ต่อ payment, หนึ่ง check-in ต่อบัตร, หนึ่ง order ต่อ reservation | `UNIQUE` บนคอลัมน์ FK | APPROVED (จาก 1:0..1) |
| กัน webhook ซ้ำ | `UNIQUE (provider, provider_event_id)` | APPROVED |
| สต็อกไม่ติดลบและไม่ oversell | CHECK บนตัวนับของ ticket\_types | invariant APPROVED, รูปแบบ CHECK PROPOSED |
| Reservation item เป็นของกิจกรรมเดียวกับ reservation | ตรวจในแอปพลิเคชันตอนสร้าง reservation (K-04) | PROPOSED |
| Ticket และ check-in เป็นของกิจกรรมที่ถูกต้อง | หาโดย join ผ่าน ticket\_types (K-04) | PROPOSED |

ความสัมพันธ์ composite ที่ APPROVED ตัวที่สาม (notification\_jobs → outbox\_events) หายไปพร้อมกับตาราง (K-13)

พฤติกรรมการลบ: ทุก FK ใช้ค่าเริ่มต้น `NO ACTION` (ไม่มี cascade) ตรงกับกฎ APPROVED ที่ห้าม hard-delete ข้อมูลธุรกรรม ไม่มีอะไรถูกลบตามกำหนดเวลา (K-15)

### 3.7 ขั้นตอน transaction ที่สำคัญ

ลำดับการล็อกโดยรวม (PROPOSED ขยายจากลำดับการล็อกที่คงที่ซึ่ง APPROVED): **order → reservation → ticket\_types ตาม id จากน้อยไปมาก → allocations** ทุกขั้นตอนที่แตะมากกว่าหนึ่งอย่างเหล่านี้ล็อกตามลำดับนี้ ซึ่งป้องกัน deadlock ระหว่าง checkout, expiration และ late payment

**สร้าง reservation** (API, transaction เดียว)

- Input: ผู้ใช้, event id, รายการ `(ticket_type_id, quantity)`, `Idempotency-Key`
- เงื่อนไข: ผู้ใช้ ACTIVE ที่มี role CUSTOMER; กิจกรรม PUBLISHED และไม่ถูก archive; ทุก ticket type ACTIVE และเป็นของกิจกรรมนั้น; ไม่มี ticket type ซ้ำ; จำนวนรวมอยู่ระหว่าง 1 ถึง `MAX_TICKETS_PER_ORDER` การอนุญาตให้จองหลังกิจกรรมเริ่มเป็น OPEN
- การประมวลผล: insert idempotency key; `SELECT … FROM ticket_types WHERE id = ANY($ids) ORDER BY id FOR UPDATE`; ตรวจ `total - reserved - sold >= requested` ทุกชนิด; ถ้ามีชนิดใดไม่ผ่าน rollback ทั้งหมด (APPROVED: ไม่มี reservation บางส่วน); insert reservation, items และ ACTIVE allocations; เพิ่ม `reserved_quantity`; เก็บ response ลงใน idempotency key; commit
- Output: 201 พร้อม reservation id และ `expires_at` หรือ 409 `INSUFFICIENT_INVENTORY` ระบุ ticket type ที่ไม่พอ
- Normal: สต็อก 10 ขอ 3 → reserved เป็น 3 Boundary: ขอเท่ากับสต็อกที่เหลือพอดีสำเร็จ; เกินหนึ่งใบล้ม; `MAX + 1` ตอบ 422 Failure: CHECK ของตัวนับทำงานก็ต่อเมื่อโค้ดผิด; map เป็น 500 และแจ้งเตือน Concurrency: สองคำขอที่แย่งใบสุดท้ายถูก serialize บน row lock; ภายใต้ Read Committed คำขอที่สองอ่านแถวที่ commit แล้วใหม่หลังปล่อย lock และถูกปฏิเสธ

**หมดอายุ reservation** (worker, หนึ่ง transaction สั้นต่อ batch)

- Claim: `SELECT id FROM reservations WHERE status = 'PENDING' AND expires_at <= $now ORDER BY expires_at, id LIMIT $n FOR UPDATE SKIP LOCKED`
- ต่อแต่ละรายการ: `UPDATE reservations SET status = 'EXPIRED' … WHERE id = $id AND status = 'PENDING'`; ล็อก ticket type ของมันตามลำดับ id; `UPDATE inventory_allocations SET status = 'RELEASED' … WHERE reservation_item_id = ANY($items) AND status = 'ACTIVE' RETURNING ticket_type_id, quantity`; ลด `reserved_quantity` เท่ากับแถวที่ได้กลับมาพอดี
- ไม่ต้องใช้ lease: งานถือ row lock ตลอดและไม่เรียก external call การรันครั้งที่สองด้วย conditional update ไม่ปล่อยอะไรเพิ่ม (CT-04)

**การชำระเงินสำเร็จ** (worker ประมวลผล webhook ที่เก็บไว้; หนึ่ง transaction ไม่เรียก provider)

1. ล็อก payment ถ้า SUCCEEDED อยู่แล้ว ทำเครื่องหมาย webhook เป็น PROCESSED แล้วหยุด (CT-06)
2. ตั้ง payment เป็น SUCCEEDED; ล็อก order แล้วตามด้วย reservation
3. Reservation PENDING และ `expires_at > $now`: consume allocations (ACTIVE → CONSUMED, reserved −q, sold +q), reservation CONFIRMED, order PAID, enqueue outbox `order.paid`
4. Reservation ยัง PENDING แต่ `expires_at <= $now` (worker ยังไม่รัน): ให้หมดอายุใน transaction นี้ก่อน แล้วไปขั้นที่ 5 PROPOSED เพื่อให้ reservation ที่หมดอายุไม่ถูกยืนยัน แม้ก่อน worker รัน
5. Reservation EXPIRED (late payment, ขั้นตอน APPROVED): ล็อก ticket type ตามลำดับ id; ถ้าทุกชนิดมีสต็อกพอ insert แถว allocation **ใหม่** แล้ว consume (sold +q); order PAID; enqueue `order.paid` มิฉะนั้น order เป็น REFUND\_PENDING และ insert แถว `refunds` หนึ่งแถวด้วยเหตุผล `LATE_PAYMENT_NO_INVENTORY` ห้ามแตะ allocation RELEASED เดิม
6. Order เป็น PAID แล้วจาก attempt อื่น: สร้าง refund ด้วยเหตุผล `DUPLICATE_PAYMENT` (OPEN ต้องอนุมัติ)

รายละเอียดที่ยังเปิดของขั้นที่ 5: allocation ใหม่ถูก insert เป็น ACTIVE แล้วอัปเดตเป็น CONSUMED (สองสถานะใน ledger) หรือ insert เป็น CONSUMED โดยตรง ผู้เขียนเสนอ ACTIVE แล้ว CONSUMED ใน transaction เดียวกัน เพื่อให้ทุกการ consume ใน ledger เป็นไปตามการเปลี่ยน ACTIVE → CONSUMED ที่ APPROVED

**ออกบัตร** (outbox handler สำหรับ `order.paid`)

ล็อก order; หยุดถ้า `tickets_issued_at` ถูกตั้งแล้วหรือสถานะไม่ใช่ PAID สำหรับแต่ละ reservation item insert `ticket_sequence` 1..quantity ด้วย `ON CONFLICT (order_id, ticket_type_id, ticket_sequence) DO NOTHING`; ตั้ง `tickets_issued_at` หากล่มก่อน commit จะไม่เหลืออะไร; หากล่มหลัง commit การ retry ไม่ทำอะไร (CT-07)

**ดำเนินการคืนเงิน** (worker พร้อม lease; external call อยู่นอกทุก transaction)

1. Claim แถว refund (transaction สั้น, lease token)
2. ถ้าสถานะเดิมเป็น UNKNOWN ให้ถาม provider ก่อนว่ามี refund ของ idempotency key หรือ payment นี้หรือไม่ พบ → ใช้ผลของมัน ไม่พบ → ทำต่อ
3. เรียก refund API ของ provider ด้วย `idempotency_key` ที่เก็บไว้
4. สำเร็จ → `UPDATE … SET status = 'SUCCEEDED' WHERE id = $id AND lease_token = $token`; order เป็น REFUNDED ใน transaction เดียวกัน Timeout หรือ network error → UNKNOWN พร้อม backoff Provider ปฏิเสธอย่างเด็ดขาด → RETRYING หรือ FAILED ตามชนิดของ error หมดจำนวนครั้ง → DEAD และแจ้งเตือน
5. อัปเดตได้ศูนย์แถวหมายถึง worker ที่ใหม่กว่าเป็นเจ้าของแถวแล้ว ผลที่ล้าสมัยถูกทิ้งและ log (CT-10)

### 3.8 Query การ claim, complete และกู้คืนของ worker

ใช้ร่วมกันโดย outbox\_events, webhook\_events และ refunds (ชื่อคอลัมน์ปรับตามตาราง) Claim query ตัวเดียวหยิบทั้งแถวที่พร้อมและแถวที่ lease หมดอายุ จึงไม่ต้องมี recovery loop แยก (K-10)

```sql
-- Claim ready rows and expired leases (short transaction, then commit before any work)
WITH picked AS (
  SELECT id FROM outbox_events
  WHERE (status IN ('PENDING','RETRYING') AND next_retry_at <= $now)
     OR (status = 'PROCESSING' AND locked_until < $now)
  ORDER BY id
  LIMIT $batch
  FOR UPDATE SKIP LOCKED
)
UPDATE outbox_events o
SET status = 'PROCESSING', attempts = o.attempts + 1,
    lease_token = $newToken, locked_until = $now + $lease, locked_by = $workerId
FROM picked WHERE o.id = picked.id
RETURNING o.*;
-- A returned row with attempts > max_attempts is marked DEAD instead of processed.

-- Complete (only the current lease holder can write)
UPDATE outbox_events
SET status = 'PUBLISHED', published_at = $now, lease_token = NULL, locked_until = NULL
WHERE id = $id AND status = 'PROCESSING' AND lease_token = $token;

-- Fail with backoff, or DEAD when attempts >= max_attempts
UPDATE outbox_events
SET status = CASE WHEN attempts >= max_attempts THEN 'DEAD' ELSE 'RETRYING' END,
    next_retry_at = $nextRetryAt, last_error = $error, lease_token = NULL, locked_until = NULL
WHERE id = $id AND status = 'PROCESSING' AND lease_token = $token;
```

`$nextRetryAt` = `now + min(cap, base × 2^attempts) × random(0.5..1.0)` ค่าเริ่มต้น PROPOSED: base 5 วินาที, cap 15 นาที, lease 60 วินาที, batch 20, max attempts 10 (outbox, webhook), 12 (refund) ทุกค่าเป็น configuration

### 3.9 การจับคู่ query กับ index

| Query | Index | สถานะ |
| --- | --- | --- |
| Login ด้วย email | `UNIQUE (lower(email))` บน users | APPROVED |
| ค้น refresh token | `UNIQUE (token_hash)` บน refresh\_sessions | PROPOSED |
| กิจกรรมของ organizer ใหม่สุดก่อน, keyset paging | `(organizer_id, created_at DESC, id DESC)` | APPROVED |
| กิจกรรมสาธารณะที่กำลังจะมาถึง, keyset paging | `(start_at, id) WHERE status = 'PUBLISHED'` | APPROVED |
| ticket type ของกิจกรรม | `UNIQUE (event_id, name)` | PROPOSED |
| ล็อก ticket type สำหรับ reservation | Primary key | APPROVED |
| reservation ของลูกค้า | `(user_id, created_at DESC, id DESC)` | APPROVED |
| reservation ที่ถึงเวลาหมดอายุ | `(expires_at, id) WHERE status = 'PENDING'` | APPROVED |
| Allocation ที่ ACTIVE ของ reservation | `(reservation_item_id, ticket_type_id)`; partial unique สำหรับ ACTIVE | PROPOSED / APPROVED |
| order ของลูกค้า | `(user_id, created_at DESC, id DESC)` บน orders | PROPOSED |
| payment attempt ของ order | `(order_id, created_at)` | PROPOSED |
| กัน webhook ซ้ำตอนรับ | `UNIQUE (provider, provider_event_id)` | APPROVED |
| Worker claim: แถวที่พร้อม | `(next_retry_at, id) WHERE status IN (…ready states…)` ต่อตาราง worker | APPROVED สำหรับ outbox, PROPOSED สำหรับตารางอื่น |
| Worker claim: lease ที่หมดอายุ | `(locked_until, id) WHERE status = 'PROCESSING'` ต่อตาราง worker | APPROVED สำหรับ outbox, PROPOSED สำหรับตารางอื่น |
| บัตรของ order | `UNIQUE (order_id, ticket_type_id, ticket_sequence)` | APPROVED |
| สแกน QR ตอน check-in | `UNIQUE (qr_token_hash)` | PROPOSED |
| สรุปของ organizer (ยอดขายและ check-in ต่อกิจกรรม) | Join tickets → ticket\_types ด้วย `(ticket_type_id)`; `UNIQUE (ticket_id)` บน check\_ins | PROPOSED (K-04, K-14) |

ทุก index ข้างต้นเลือกจากรูปร่างของ query ไม่ได้วัดผล: การทบทวน `EXPLAIN (ANALYZE, BUFFERS)` (RDB-07) ถูกตัดเมื่อ 2026-12-18

### 3.10 การจัดระเบียบ Drizzle schema (PROPOSED)

- แต่ละ module นิยามตารางของตนใน `modules/<name>/persistence/schema.ts` ส่วน `src/db/schema.ts` เพียง re-export ทั้งหมด เพื่อให้ Drizzle Kit เห็น schema เดียวและ module ยังคงความเป็นเจ้าของ
- Foreign key ข้าม module import object ของตารางที่อ้างอิงจาก `persistence/schema.ts` ของ module เจ้าของ นี่เป็นการ import internals ของ module อื่นที่อนุญาตเพียงจุดเดียว และ lint rule อนุญาตเฉพาะไฟล์ `schema.ts`
- Partial index, expression index, CHECK constraint และ composite FK ประกาศใน Drizzle เมื่อรองรับ สิ่งที่ Drizzle Kit 0.31 สร้างได้ไม่ถูกต้องเขียนเป็น SQL ที่แก้ด้วยมือในไฟล์ migration ว่าฟีเจอร์ใดต้องแก้ด้วยมือเป็น PENDING การตรวจสอบ (RDB-02)
- โค้ดแอปพลิเคชันไม่ใช้ `drizzle-kit push` กับฐานข้อมูลที่ใช้ร่วมกัน อนุญาต push เฉพาะฐานข้อมูลท้องถิ่นแบบทิ้งได้

### 3.11 กลยุทธ์ SQL migration (PROPOSED, ทำตาม Expand-and-Contract ที่ APPROVED)

1. เปลี่ยน Drizzle schema รัน `drizzle-kit generate` และ review SQL ด้วยมือ ไฟล์ SQL ที่ review แล้วเป็น source of truth commit พร้อม journal
2. Migration เป็นแบบ forward-only ไม่มี down migration อัตโนมัติ (APPROVED) การกู้จาก migration ที่ผิดคือ migration ไปข้างหน้าอันใหม่หรือ restore (R-12)
3. Migration ของแต่ละ release ต้องเข้ากันได้กับแอปเวอร์ชันก่อนหน้า (expand ก่อน, deploy โค้ด, contract ใน release ถัดไป)
4. งานนาน ๆ ใช้ `CREATE INDEX CONCURRENTLY` ในไฟล์ migration ของมันเอง เพราะรันใน transaction ไม่ได้ ว่า Drizzle migrator รองรับไฟล์แบบไม่มี transaction หรือไม่เป็น PENDING การตรวจสอบ
5. รัน migrate ได้ครั้งละหนึ่งเพราะ deploy รันใน GitHub Actions `concurrency` group เดียว (K-09) ไม่มี advisory lock
6. CI ตรวจ: migration apply กับฐานข้อมูลว่างได้สะอาด และ schema ที่ generate ไม่ drift จาก TypeScript schema

ความเสี่ยง: SQL ที่ generate อาจต่างจากเจตนาโดยไม่รู้ตัว (เช่น ขาด partial predicate) การทดสอบ: integration test อ่าน `pg_indexes` และ `pg_constraint` แล้วยืนยันว่า constraint ที่สำคัญมีอยู่ตามชื่อ

### 3.12 กลยุทธ์การเริ่มต้นฐานข้อมูล (PROPOSED)

- ผู้ใช้ฐานข้อมูลคนเดียวเป็นเจ้าของ schema และใช้โดย API, Worker และ migrate (K-07) รหัสผ่านอยู่เฉพาะในไฟล์ `.env` บน VPS
- PostgreSQL container สร้างฐานข้อมูลและผู้ใช้นั้นจาก environment variable มาตรฐานตอนเริ่มครั้งแรก ไม่มี init script แบบกำหนดเอง
- Seed data (กิจกรรมและผู้ใช้สาธิต) เป็นสคริปต์พัฒนาแยกต่างหาก ไม่รันใน production และไม่เป็นส่วนของ migration
- ฐานข้อมูลทดสอบสร้างโดย Testcontainers ต่อการรัน test แต่ละครั้ง และ migrate ด้วยโค้ด migrate เส้นทางเดียวกับ production
## 4. การออกแบบ API และ Worker

image เดียวกันเริ่มเป็น API, Worker หรือ Migrate ตามคำสั่งที่ใช้ (APPROVED) แต่ละ entry point สร้าง dependency อย่างชัดเจนใน composition root และปิดตัวตามลำดับย้อนกลับ

### 4.1 สถาปัตยกรรมการเริ่มต้นของ API (PROPOSED)

1. Parse config (ล้มทันทีถ้าผิด)
2. สร้าง Pino root logger
3. สร้าง pg Pool และ Drizzle instance; รัน `SELECT 1` ถ้าเข้าฐานข้อมูลไม่ได้ให้การเริ่มล้มเหลว
4. สร้าง Express app ผ่าน `createApp(deps)` Test เรียก factory เดียวกันด้วย Supertest โดยไม่เปิด port
5. Listen

ลำดับ middleware: request id → Pino HTTP logger → security header → **webhook route ที่ใช้ `express.raw()`** → `express.json({ limit })` → cookie parsing → rate limiting → routes → 404 → error handler Webhook route ต้อง mount ก่อน JSON parser เพื่อให้การตรวจลายเซ็นกับไบต์ดิบที่ APPROVED เห็นไบต์ที่ไม่ถูกแตะต้อง

Health endpoint: `GET /health/live` (process ยังรัน) และ `GET /health/ready` (เข้าฐานข้อมูลได้) health check ตอน deploy ใช้ `ready`

Graceful shutdown เมื่อได้รับ SIGTERM: หยุดรับ connection รอ request ที่กำลังทำอยู่ภายใน timeout ปิด pool แล้วออก Express 5 ส่งต่อ promise ที่ถูก reject จาก async handler ไปยัง error middleware จึงไม่ต้องใช้ wrapper library

OpenAPI: แต่ละ route ลงทะเบียน Zod schema ของ request และ response กับ zod-to-openapi registry และเอกสารถูกเสิร์ฟที่ `/openapi.json` (ไม่มีขั้น diff ใน CI, K-12)

### 4.2 สถาปัตยกรรมการเริ่มต้นของ Worker (PROPOSED)

Worker process หนึ่งตัวรันห้า loop แต่ละ loop มี interval และขีดจำกัด concurrency ของตัวเอง

| Loop | Module เจ้าของ | รูปแบบการ claim | External call | Interval เริ่มต้น |
| --- | --- | --- | --- | --- |
| Reservation expiration | reservation | `FOR UPDATE SKIP LOCKED`, หนึ่ง transaction | ไม่มี | 5 วินาที |
| Outbox publisher | shared/worker-kit + handlers | Lease + token | ไม่มี (internal handler) | 1 วินาที |
| Webhook processing | payment | Lease + token | ไม่มี (DB เท่านั้น) | 1 วินาที |
| Refund execution | payment | Lease + token | Payment provider (fake) | 5 วินาที |

สี่ loop Notification delivery และ cleanup ถูกตัด (K-13, K-15) และ lease ที่หมดอายุถูกเรียกคืนด้วย claim query เดียวกัน (K-10)

Lease ที่หมดอายุถูกเรียกคืนด้วย claim query เดียวกัน จึงไม่มี recovery loop แยก (K-10)

Refund execution แยกจาก webhook processing เพราะเป็น job เดียวที่เรียก API ภายนอก; ในรายการที่อนุมัติ มันอยู่ใต้ Webhook Processing และ Payment นี่เป็นการชี้แจง ไม่ใช่สถาปัตยกรรมใหม่

แต่ละ loop: poll → claim batch ใน transaction สั้น → commit → ประมวลผลแต่ละรายการ (external call อยู่ตรงนี้) → complete หรือ fail ด้วย conditional update โดยใช้ lease token ถ้า batch เต็มให้ poll ซ้ำทันที; ถ้าว่างให้พักตาม interval การใช้ PostgreSQL `LISTEN/NOTIFY` ปลุก loop ให้เร็วขึ้นเป็นการปรับปรุงภายหลัง ไม่อยู่ใน MVP

Graceful shutdown เมื่อได้รับ SIGTERM: หยุด claim ปล่อยให้รายการที่กำลังทำเสร็จภายใน timeout ที่สั้นกว่า stop grace period ของ Docker แล้วออก รายการที่ไม่เสร็จยังถือ lease ไว้ และถูกกู้คืนหลัง `locked_until` Worker replica หลายตัวปลอดภัยโดยการออกแบบ แต่ MVP รันหนึ่งตัว

สุขภาพของ Worker: Docker รีสตาร์ท container หาก process ออก (`restart: unless-stopped`) และแต่ละ loop log หนึ่งบรรทัดต่อรอบพร้อมจำนวน ไม่มี heartbeat endpoint ใน MVP (K-08)

### 4.3 สถาปัตยกรรมการรัน migration (APPROVED: ขั้นตอนแยกก่อน API และ Worker)

- คำสั่ง: `node dist/entrypoints/migrate.js` ใช้ image เดียวกัน
- ใน Compose มี service `migrate` ที่ `restart: "no"`; `api` และ `worker` ประกาศ `depends_on: migrate: condition: service_completed_successfully`
- ระหว่าง deploy pipeline รัน `docker compose run --rm migrate` อย่างชัดเจน ตรวจ exit code แล้วจึง roll API และ Worker ไปยัง image ใหม่ Migration ที่ล้มเหลวหยุด deploy โดยที่ container เดิมยังรันอยู่
- ความล้มเหลวของ migration ไม่ตามด้วย down migration อัตโนมัติเด็ดขาด (APPROVED)

### 4.4 การจัดการ error (PROPOSED)

| ชั้น | Throw | กลายเป็น |
| --- | --- | --- |
| Validation (Zod) | `ValidationError` พร้อมรายการ issue | 400 `VALIDATION_FAILED` |
| Auth | `UnauthenticatedError`, `ForbiddenError` | 401, 403 |
| Domain | `NotFoundError`, ชนิดย่อยของ `ConflictError` (`INSUFFICIENT_INVENTORY`, `RESERVATION_EXPIRED`, `ALREADY_CHECKED_IN`, `IDEMPOTENCY_KEY_REUSED`) | 404, 409, 422 |
| Rate limit | `RateLimitedError` | 429 พร้อม `Retry-After` |
| ฐานข้อมูลเข้าไม่ได้ | `ServiceUnavailableError` | 503 |
| ไม่ทราบ | error อื่นใด | 500 `INTERNAL_ERROR` log พร้อม stack ไม่ส่งรายละเอียดให้ client |

รูปแบบ response: `{ "error": { "code", "message", "details"?, "requestId" } }` RFC 9457 Problem Details เป็นทางเลือกตามมาตรฐาน; ผู้เขียนเสนอรูปแบบที่ง่ายกว่า เว้นแต่คุณต้องการ RFC 9457 (OPEN, เป็นเรื่องรูปลักษณ์) Error ของ PostgreSQL map ตาม SQLSTATE: `23505` (unique violation) และ `23514` (check violation) กลายเป็น domain conflict เฉพาะเมื่อโค้ดคาดหมายไว้ ที่อื่นเป็น 500

### 4.5 Logging และ observability (PROPOSED ใช้ Pino ที่ APPROVED)

- Log แบบ JSON ไปยัง stdout; log driver ของ Docker พร้อม rotation ตามขนาดบน VPS
- ทุกบรรทัด log มี `requestId` (API) หรือ `jobType`, `jobId`, `attempt`, `leaseToken` (Worker)
- รายการ redaction: `authorization`, `cookie`, `set-cookie`, `password`, `token`, `refreshToken`, `raw_body`, secret ของ provider, อีเมลที่ระดับ info
- Business event ที่ log ที่ระดับ info: สร้าง reservation, หมดอายุ, order จ่ายแล้ว, เข้าสาขา late payment, ขอ refund, สถานะ refund เปลี่ยน, check-in สำเร็จและซ้ำ
- Metrics และ tracing (Prometheus, OpenTelemetry) ไม่อยู่ใน stack ที่อนุมัติ ระบุเป็น OPEN สำหรับความพร้อม production แทนการเพิ่มตอนนี้ สัญญาณขั้นต่ำของ MVP: จำนวน DEAD ของ worker และอายุของ job ที่พร้อมเก่าที่สุด ผ่าน admin endpoint หรือ log หนึ่งบรรทัดต่อ loop

## 5. การออกแบบ Authentication และความปลอดภัย

JWT access token อายุสั้นพร้อม refresh token แบบ opaque ที่หมุนเวียน เก็บเป็น hash ใน `refresh_sessions` ใช้เพียง argon2, jose, cookie, Node.js crypto และ express-rate-limit กับ memory store (K-01, K-03)

### 5.1 โมเดล token (PROPOSED)

| Token | รูปแบบ | อยู่ที่ไหน | อายุ |
| --- | --- | --- | --- |
| Access token | JWT เซ็นด้วย jose; claim `sub`, `role`, `iat`, `exp`, `jti` | header `Authorization: Bearer`; เก็บในหน่วยความจำของ client | OPEN; PROPOSED 15 นาที |
| Refresh token | 32 ไบต์สุ่มจาก `crypto.randomBytes`, base64url | cookie `HttpOnly; Secure; SameSite=Strict; Path=/auth` | OPEN; 7 ถึง 30 วัน |

อัลกอริทึมการเซ็น: HS256 กับ secret 256 บิตเพียงพอ เพราะมีเพียง API นี้ที่ออกและตรวจ token EdDSA (Ed25519) เป็นทางเลือกหากอนาคตมีผู้ตรวจที่สองที่ต้องการแค่ public key เสนอ HS256 เพื่อความเรียบง่ายของ MVP (OPEN รอการอนุมัติ)

**ขั้นตอนการหมุน refresh token**

- Input: refresh cookie
- การประมวลผล (หนึ่ง transaction): hash token; `SELECT … FROM refresh_sessions WHERE token_hash = $h FOR UPDATE`; หมดอายุ → ปฏิเสธ; ถูกเพิกถอนแล้วแต่ยังไม่หมดอายุ → ถือว่าถูกขโมย เพิกถอน **ทุก** session ของผู้ใช้นั้นและปฏิเสธ (K-06); มิฉะนั้นตั้ง `revoked_at` ให้ตัวนั้น insert session ใหม่ ส่ง token ใหม่คืน
- Concurrency: สอง refresh ขนานด้วย token เดียวกัน serialize บน row lock; ตัวที่สองเห็น `revoked_at` และผู้ใช้ถูก logout ทุกที่ ปลอดภัย แต่ client ที่ยิง refresh สองครั้งพร้อมกันจะถูก logout ดังนั้น client ต้อง refresh ทีละครั้ง

ผู้ใช้ที่ถูกปิด: `account_status = 'DISABLED'` เพิกถอนทุก session ทันที Access token ที่ยังใช้ได้จนหมดอายุเป็นช่วงที่ยอมรับ (จำกัดด้วย access TTL) เว้นแต่ทุก request ตรวจสถานะในฐานข้อมูล ผู้เขียนเสนอให้ตรวจสถานะทุก request ที่ยืนยันตัวตน เพราะเป็นการอ่าน primary key ที่มี index หนึ่งครั้ง; OPEN รอการอนุมัติ

CSRF: endpoint refresh เป็น endpoint เดียวที่ยืนยันตัวตนด้วย cookie `SameSite=Strict` บวกการบังคับให้มี header กำหนดเอง (เช่น `X-Requested-With`) บน `/auth/refresh` และ `/auth/logout` กันการ post แบบ form ข้ามเว็บ endpoint อื่นทั้งหมดใช้ bearer header จึงไม่เสี่ยง CSRF

### 5.2 รหัสผ่าน

- argon2id ผ่าน package `argon2` ที่ APPROVED พารามิเตอร์ (memory, iterations, parallelism) เป็น PENDING การ benchmark R-07 บน VPS ที่เลือก เป้าหมายประมาณ 100 ถึง 300 ms ต่อ hash โดยไม่ใช้ RAM หมดเมื่อมี login พร้อมกัน
- Login ตอบ error เหมือนกันและใช้เวลาใกล้เคียงกันทั้งกรณีไม่รู้จักอีเมลและรหัสผ่านผิด
- นโยบายรหัสผ่าน (ความยาวขั้นต่ำ, การตรวจรหัสที่รั่ว) เป็น OPEN; PROPOSED ขั้นต่ำ 12 ตัวอักษร

### 5.3 Authorization

| กฎ | การตรวจ |
| --- | --- |
| Role gate | middleware `requireRole('ORGANIZER')` |
| Organizer เป็นเจ้าของกิจกรรม | query ใน event module `WHERE id = $id AND organizer_id = $user` (ไม่พบกับไม่ใช่เจ้าของตอบ 404 เหมือนกัน เพื่อไม่เปิดเผยว่ามีอยู่) |
| ลูกค้าเป็นเจ้าของ reservation, order, tickets | รูปแบบเดียวกันด้วย `user_id` |
| Check-in | Organizer ของกิจกรรมที่บัตรนั้นสังกัดเท่านั้น การให้ organizer มอบหมายเจ้าหน้าที่เช็คอินหรือไม่เป็น OPEN (ไม่มี role STAFF ใน MVP) |
| Admin | endpoint จัดการผู้ใช้และควบคุมดูแลกิจกรรมเท่านั้น |

### 5.4 Rate limiting (PROPOSED, K-03)

| กลุ่ม route | Key | ตัวอย่างขีดจำกัด |
| --- | --- | --- |
| `POST /auth/login`, `/auth/register`, `/auth/refresh` | IP | 10 ต่อนาที |
| `POST /reservations` | user | 10 ต่อนาที |
| อื่น ๆ ทั้งหมด | ไม่มี | ไม่มี limiter |

Limiter ใช้ memory store ในตัวของ express-rate-limit ไม่ต้องใช้ service อื่นและล้มเหลวแยกต่างหากไม่ได้ ตัวนับรีเซ็ตเมื่อ API รีสตาร์ทและไม่แชร์ข้าม process ยอมรับได้ขณะที่ API รันเป็น container เดียว สต็อกอ่านจาก PostgreSQL ภายใน transaction ของ reservation เสมอ (APPROVED)

### 5.5 ความปลอดภัยของ webhook

1. `express.raw({ type: 'application/json', limit })` บน webhook route เท่านั้น
2. ตรวจลายเซ็นกับไบต์ที่ตรงทุกตัวด้วยรูปแบบของ provider และการเปรียบเทียบแบบ timing-safe รวมถึง tolerance ของ timestamp หาก provider เซ็น timestamp
3. จากนั้นจึง parse JSON ตรวจด้วย Zod และ insert ลง `webhook_events` ด้วย `ON CONFLICT (provider, provider_event_id) DO NOTHING`
4. ตอบ 2xx อย่างรวดเร็ว การประมวลผลทางธุรกิจเกิดใน Worker

รูปแบบที่แน่นอนขึ้นกับ payment provider ซึ่งเป็น OPEN

### 5.6 การควบคุมอื่น ๆ

- Security header (HSTS, `X-Content-Type-Options`, `Referrer-Policy`) ตั้งโดย reverse proxy จึงไม่มี dependency `helmet` (K-11)
- จำกัดขนาด request body ทั้ง JSON และ raw parser
- QR token: สุ่มอย่างน้อย 128 บิต เก็บเฉพาะ hash เพื่อให้ฐานข้อมูลรั่วแล้วสร้างบัตรที่ใช้ได้ไม่ได้ Token ที่เซ็นลายเซ็นซึ่งตรวจแบบออฟไลน์ได้เป็นทางเลือก (OPEN)
- PostgreSQL อยู่ใน Docker network ภายในเท่านั้น ไม่เปิด port (APPROVED)
- Admin MFA (R-13) ถูกตัดเมื่อ 2026-12-18 ระบบจึงไม่ควรเปิดสู่สาธารณะ
- Dependency audit (`pnpm audit`) และ SonarQube security hotspot ตรวจ 100% (gate ที่ APPROVED)

## 6. กลยุทธ์การทดสอบ

ทุก critical scenario CT-01 ถึง CT-10 มี test อย่างน้อยหนึ่งตัวกับ PostgreSQL จริง และ scenario ด้าน concurrency ใช้ pg client แยกกันที่ประสานงานด้วยการตรวจจับ lock-wait ไม่ใช่ sleep ไม่มีสิ่งใดในหัวข้อนี้เคยถูกรัน

### 6.1 โครงสร้างไดเรกทอรี test (PROPOSED)

```text
test/
  unit/                      # pure functions, state machines, backoff, Zod schemas; no I/O
    <module>/...
  integration/               # repositories and use cases on real PostgreSQL
    <module>/...
  api/                       # Supertest against createApp(), real DB, fake payment provider
  concurrency/               # CT-03, CT-04, CT-06, CT-09, CT-10 races
  support/
    db.ts                    # Testcontainers lifecycle, migrate, reset
    clients.ts               # open N separate pg clients
    barrier.ts               # waitUntilBlocked(pid), awaitAll
    clock.ts                 # FixedClock with advance()
    fixtures/                # deterministic builders: user(), event(), ticketType(stock)
    fakes/                   # FakePaymentProvider, FakeEmailSender with scripted outcomes
```

Vitest config กำหนดสอง project: `unit` (ขนาน ไม่มี container) และ `db` (integration, API, concurrency; `fileParallelism: false`, container ร่วมหนึ่งตัว, รันตามลำดับตาม APPROVED)

### 6.2 การตัดสินใจเรื่องโครงสร้างพื้นฐานของ test (PROPOSED)

| ความต้องการ | แนวทาง | เหตุผล |
| --- | --- | --- |
| PostgreSQL จริง | หนึ่ง container ของ `@testcontainers/postgresql` ต่อการรัน test หนึ่งครั้ง ปักเป็น image digest ของ PostgreSQL 18.7 เดียวกับ production (R-05) | APPROVED; engine และเวอร์ชันเดียวกัน |
| Schema | รันโค้ด migrate ของ production หนึ่งครั้งลงฐานข้อมูล template | Test พิสูจน์ migration ด้วย |
| การแยก test ออกจากกัน | `TRUNCATE … RESTART IDENTITY CASCADE` ทุกตารางก่อนแต่ละ test หรือ clone จากฐานข้อมูล template | Truncate ง่ายกว่า; การ clone template เร็วกว่าเมื่อขนาดใหญ่ เริ่มด้วย truncate |
| เวลา | Inject `FixedClock`; SQL รับ `$now` จากมัน | นาฬิกาที่ควบคุมได้ที่ APPROVED |
| Connection แยกกัน | `new pg.Client()` ต่อ actor ไม่ใช้ Pool ร่วมใน concurrency test | APPROVED; Pool อาจคืน connection เดิมให้ |
| การซิงโครไนซ์ | Actor A ถือ lock; เริ่ม Actor B; poll `pg_stat_activity` จน `wait_event_type = 'Lock'` ของ B; แล้วจึงปล่อย A | Barrier แทน sleep ที่ APPROVED; พิสูจน์ว่า B รอจริง |
| Provider | `FakePaymentProvider` ที่ scripted ให้สำเร็จ ล้มเหลว timeout หรือสำเร็จแต่ response หาย | Failure injection ที่แน่นอนสำหรับ CT-05 และ CT-08 |
| ตรวจ invariant | Helper ยืนยันต่อ ticket type: `reserved = SUM(ACTIVE allocations)` และ `sold = SUM(CONSUMED allocations)` | ผูกตัวนับกับ ledger หลังทุก critical test (RDB-08) |

### 6.3 การจับคู่ critical scenario

| ID | Unit | Integration | API | Concurrency (connection แยก) | สถานะฐานข้อมูลที่คาดหวังและผลข้างเคียง |
| --- | --- | --- | --- | --- | --- |
| CT-01 จองภายในสต็อก | ตรวจ quantity และจำนวนสูงสุดต่อ order | `createReservation` สต็อก 10 ขอ 3 | `POST /reservations` ตอบ 201 พร้อม `expires_at = now + TTL` | ไม่ | 1 reservation PENDING; items ตรงตามคำขอ; 1 ACTIVE allocation ต่อ item; `reserved_quantity = 3`, `sold = 0`; idempotency key COMPLETED; invariant ผ่าน |
| CT-02 สต็อกไม่พอ ปฏิเสธทั้งหมด | การ map error | สองชนิด: A มี 5, B มี 1; ขอ A=2, B=2 | 409 `INSUFFICIENT_INVENTORY` ระบุ B | ไม่ | ไม่มี reservation, ไม่มี items, ไม่มี allocations; ตัวนับทั้งสองไม่เปลี่ยน; replay ด้วย key เดิมได้ 409 เดิมหากเก็บ failure (OPEN) |
| CT-03 ไม่ oversell ภายใต้ concurrency | ไม่มี | Test ลำดับ lock: สองคำขอบนชนิด {A,B} และ {B,A} เสร็จโดยไม่ deadlock | smoke test ตามต้องการ | **ใช่** (a) Barrier test: A ถือ row lock ของ ticket type ที่ใบสุดท้าย, B ถูกบล็อก, A commit, B ถูกปฏิเสธ (b) Stress: 50 client ขอคนละ 1 ใบจากสต็อก 10 | (a) มี reservation เพียงหนึ่ง (b) สำเร็จ 10 พอดี ปฏิเสธ 40; `reserved_quantity = 10`; ไม่มี CHECK violation; invariant ผ่าน |
| CT-04 การหมดอายุปล่อยพอดีหนึ่งครั้ง | predicate การหมดอายุ | เลื่อนนาฬิกาเลย `expires_at`; รัน expiration สองครั้ง | `GET` reservation แสดง EXPIRED | **ใช่** Expiration worker สองตัวบน client แยกกัน claim ชุดที่ถึงกำหนดเดียวกัน: SKIP LOCKED ให้แต่ละแถวกับตัวเดียว; และ expiration แข่งกับ payment-success บน reservation เดียว | Reservation EXPIRED หนึ่งครั้ง; แต่ละ allocation RELEASED หนึ่งครั้งพร้อม `released_at`; `reserved_quantity` ลดเท่าจำนวนที่จองพอดี ไม่เคยสองครั้ง; race: ได้ CONFIRMED พร้อม CONSUMED allocations หรือ EXPIRED พร้อม RELEASED ไม่เคยทั้งคู่ |
| CT-05 Late payment | ฟังก์ชันเลือกสาขา | (a) Reservation หมดอายุ สต็อกยังว่าง ชำระสำเร็จ (b) หมดอายุ สต็อกหมด | Webhook endpoint เก็บ event; worker รันประมวลผล | **ใช่** Late payment reacquire แข่งกับลูกค้าใหม่ที่จองใบสุดท้าย | (a) แถว allocation ใหม่ (แถวเก่ายัง RELEASED); `sold` +q; order PAID; reservation ยัง EXPIRED; มีแถว outbox `order.paid` (b) ไม่มี allocation ใหม่; order REFUND\_PENDING; หนึ่งแถว refunds PENDING เหตุผล LATE\_PAYMENT\_NO\_INVENTORY; ไม่มีบัตร Race: มีเพียงหนึ่งฝ่ายที่ได้บัตร |
| CT-06 Webhook ซ้ำ | ตรวจลายเซ็นบนไบต์ดิบ | ประมวลผล event เดียวกันสองครั้ง | Webhook เดียวกันที่ post สองครั้งตอบ 2xx ทั้งสองครั้ง | **ใช่** Worker สองตัวประมวลผลการส่งสองครั้งของ provider event เดียวกัน และสอง event ต่างกันของ payment เดียวกัน | หนึ่งแถว `webhook_events` ต่อ provider event id; payment SUCCEEDED หนึ่งครั้ง; ชุด CONSUMED หนึ่งชุด; หนึ่งแถว outbox `order.paid`; ชุดบัตรหนึ่งชุด |
| CT-07 Retry การออกบัตร | การสร้าง sequence | รันการออกบัตรสองครั้ง; inject การล่มหลัง insert ก่อน commit แล้ว retry | `GET /orders/:id/tickets` ได้ N ใบ | **ใช่** Outbox handler สองตัวออกบัตรของ order เดียวกันพร้อมกัน | บัตร N ใบพอดี sequence 1..N ต่อชนิด; `tickets_issued_at` ตั้งหนึ่งครั้ง; หนึ่งแถว outbox `tickets.issued` |
| CT-08 Retry การคืนเงิน | การจัดประเภท error (retry ได้, unknown, สุดท้าย) | Fake provider: timeout ครั้งที่ 1 (refund ถูกสร้างจริง), สำเร็จตอน reconcile | มุมมองของ admin หรือระบบแสดงสถานะ refund | การแย่ง lease ครอบคลุมโดย CT-10 | หนึ่งแถว refunds; `idempotency_key` เดียวกันทุกการเรียก provider; fake provider บันทึก refund เชิงตรรกะเดียว; สถานะ UNKNOWN → SUCCEEDED ผ่าน reconcile ไม่ใช่การสร้างครั้งที่สอง; order REFUNDED |
| CT-09 Check-in ซ้ำ | ไม่มี | Check-in สองครั้งตามลำดับ | ครั้งแรก 200 ครั้งที่สอง 409 `ALREADY_CHECKED_IN` พร้อมเวลาเดิม | **ใช่** สองเครื่องสแกนบัตรใบเดียวกันพร้อมกัน | หนึ่งแถว `check_ins`; หนึ่ง response สำเร็จ หนึ่ง conflict; บัตรยัง VALID |
| CT-10 เรียกคืน lease ไม่มีการเขียนจาก worker ที่ล้าสมัย | การหมดอายุของ lease และคณิตศาสตร์ backoff | Worker A claim; นาฬิกาเลย `locked_until`; recovery; Worker B claim; A complete ด้วย token เก่า | n/a | **ใช่** A และ B เป็น client และ worker instance แยกกัน | การ complete ของ A อัปเดต 0 แถวและ log ว่า stale; แถวสะท้อนผลของ B; `attempts` นับถูกต้อง; DEAD หลัง `max_attempts` |

### 6.4 Test อื่นที่จำเป็น

- Auth: register, login, รหัสผ่านผิด, ผู้ใช้ถูกปิด, การหมุน refresh, การใช้ refresh ซ้ำเพิกถอน family, role gate, ownership 404
- Idempotency key: replay, key เดิมแต่ body ต่าง → 422, in-progress → 409, การกู้ in-progress ที่ล่ม
- Rate limiter: request เกินขีดจำกัดบน login และการสร้าง reservation ตอบ 429 พร้อม `Retry-After`
- Migration: apply กับฐานข้อมูลว่าง; constraint และ index ที่สำคัญมีอยู่ตามชื่อ (3.11)
- Config: ขาดตัวแปรที่จำเป็นทำให้การเริ่มต้นล้ม

### 6.5 Coverage และการรายงาน

- Unit project เขียน `coverage/unit/lcov.info`; DB project เขียน `coverage/db/lcov.info`
- SonarQube รับหลายเส้นทาง LCOV ใน `sonar.javascript.lcov.reportPaths` และรวมให้ ซึ่งตอบข้อกำหนด "รวมรายงาน coverage ให้ถูกต้อง" โดยไม่ต้องใช้เครื่องมือ merge PENDING การตรวจสอบกับ SonarQube เวอร์ชันที่ใช้
- Module ที่สำคัญ (reservation, สต็อกและการออกบัตรของ ticket, payment, checkin, worker-kit) มี threshold ต่อไดเรกทอรี 90% ใน Vitest config; threshold รวม 80% (เป้าหมาย APPROVED)
## 7. การออกแบบ Docker และ CI/CD

Dockerfile แบบ multi-stage ไฟล์เดียวสร้าง image เดียว; Compose รัน image นี้สามแบบข้าง PostgreSQL บนเครือข่ายส่วนตัว; GitHub Actions คัดกรองทุก push ผ่านสามขั้นตอนและ deploy ด้วย image digest ไม่มี Redis (K-01)

### 7.1 Dockerfile (PROPOSED)

| Stage | Base | สิ่งที่ทำ |
| --- | --- | --- |
| `deps` | Node.js 26 Debian Slim ปักด้วย digest (R-02 PENDING) | ติดตั้ง pnpm 12, `pnpm install --frozen-lockfile` โดยมี build tool สำหรับ native module |
| `build` | จาก `deps` | build ด้วย `tsc` ไปที่ `dist/` |
| `prod-deps` | จาก `deps` | `pnpm install --frozen-lockfile --prod` |
| `runtime` | base slim เดียวกันด้วย digest | คัดลอก `dist/`, `node_modules` สำหรับ prod, migration ใน `drizzle/`; รันเป็นผู้ใช้ `node` ที่ไม่ใช่ root; ไม่ต้องมี shell script; `CMD` เริ่มต้นเป็น API |

ความเสี่ยงที่ต้องตรวจก่อนทำ Dockerfile:

- **Corepack:** เท่าที่ผู้เขียนทราบ Node.js เลิกรวม Corepack ตั้งแต่เวอร์ชัน 25 หากเป็นจริงกับ Node 26 ต้องติดตั้ง pnpm ด้วยวิธีอื่น (เช่น `npm install -g pnpm@<exact>`) PENDING การตรวจสอบ (R-01, R-02)
- **argon2 native binary:** prebuilt binary สำหรับ Node 26 บน glibc อาจมีหรือไม่มีสำหรับ 0.45.3; หากไม่มี stage `deps` ต้องมี `python3`, `make`, `g++` PENDING (ขยาย R-04)
- การจัดการสัญญาณของ PID 1: ใช้ Compose `init: true` เพื่อให้ SIGTERM ถึง Node และ graceful shutdown ทำงาน

### 7.2 โครงสร้าง Docker Compose (container APPROVED, รายละเอียด PROPOSED)

| Service | Image | Command | การเปิดเครือข่าย | Volume | Health check |
| --- | --- | --- | --- | --- | --- |
| postgres | PostgreSQL 18.7 ด้วย digest (R-05) | ค่าเริ่มต้น | เครือข่ายภายในเท่านั้น ไม่มี `ports` | `pgdata` | `pg_isready` |
| migrate | app image ด้วย digest | `node dist/entrypoints/migrate.js` | ภายในเท่านั้น | ไม่มี | ออกด้วย 0 |
| api | app image ด้วย digest | `node dist/entrypoints/api.js` | ผ่าน reverse proxy เท่านั้น | ไม่มี | `GET /health/ready` |
| worker | app image ด้วย digest | `node dist/entrypoints/worker.js` | ภายในเท่านั้น | ไม่มี | restart เมื่อออก (K-08) |

การถอด Redis (K-01) ตัด container, การตั้งค่า persistence, งบหน่วยความจำ และ backup ของมันออก Stack คือ PostgreSQL, API และ Worker บวก migrate แบบรันครั้งเดียวและ reverse proxy ด้านล่าง

**ความขัดแย้งที่ต้องแก้:** รายการ container ที่อนุมัติไม่มีตัวจบ TLS แต่ API สาธารณะต้องใช้ HTTPS ทางเลือก: (a) เพิ่ม reverse proxy container เช่น Caddy หรือ Nginx, (b) load balancer ที่ผู้ให้บริการจัดการหรือ tunnel จากผู้ให้บริการ VPS นี่เป็นโครงสร้างพื้นฐานใหม่ จึงเป็น OPEN และต้องได้รับอนุมัติจากคุณ

Backup: `pg_dump` รายวันจาก cron ของโฮสต์ไปยังที่เก็บภายนอก (backup ภายนอก APPROVED, กลไก PROPOSED) การซ้อม restore (R-12) ถูกตัดเมื่อ 2026-12-18

### 7.3 CI workflow (ขั้นตอน APPROVED, job PROPOSED)

`ci.yml` รันทุก pull request และทุก push ไป `main`

1. **Job `fast`**: checkout → ตั้ง Node 26 และ pnpm 12 → `pnpm install --frozen-lockfile` พร้อม cache ของ pnpm store → ESLint (รวม module boundary rule) → `tsc --noEmit` → Vitest project `unit` พร้อม coverage → อัปโหลด artifact `coverage/unit`
2. **Job `integration`** (ต้องการ `fast`): ตั้งค่าเหมือนกัน → Vitest project `db` Testcontainers เริ่ม PostgreSQL บน Docker ของ runner, global setup รัน migration, test รันตามลำดับ, ลบ container ตอนท้าย (Testcontainers Ryuk จัดการล้างเมื่อล่ม) → อัปโหลด artifact `coverage/db`
3. **Job `quality`** (ต้องการทั้งสอง): ดาวน์โหลด coverage artifact ทั้งสอง → สแกน SonarQube ด้วยทั้งสองเส้นทาง LCOV → รอ Quality Gate และให้ job ล้มถ้า gate ล้ม → `docker build` (ไม่ push บน pull request) เพื่อพิสูจน์ว่า image build ได้

ใน CI ยังมี: การตรวจ migration drift และ `pnpm audit --prod` เป็นรายงาน

OPEN: การโฮสต์ SonarQube การโฮสต์เองต้องใช้ RAM หลาย GB และฐานข้อมูลของตัวเอง ซึ่งมากสำหรับ VPS เล็กเครื่องเดียว SonarQube Cloud (ฟรีสำหรับ repository สาธารณะ) เป็นทางเลือกที่เบากว่า stack ที่อนุมัติระบุ SonarQube โดยไม่ระบุแบบ ผู้เขียนจึงถามแทนการสมมติ

### 7.4 Deploy workflow (ลำดับ APPROVED, กลไก PROPOSED)

`deploy.yml` รันหลัง `ci.yml` สำเร็จบน `main` ภายใน GitHub Actions `concurrency` group เดียว เพื่อไม่ให้สอง deploy และสอง migration ทับกัน (K-09)

1. Build image, ติดแท็ก `ghcr.io/<owner>/eventpass:<commit-sha>`, push ไป GHCR, เก็บ digest
2. เซ็นหรือ attest image ได้ตามต้องการ (OPEN, มีก็ดี)
3. ผ่าน SSH ไปยัง VPS (deploy key ใน GitHub Secrets, ผู้ใช้ที่ถูกจำกัดสิทธิ์): บันทึก digest ที่กำลังรันเป็น `PREVIOUS_DIGEST`; เขียน digest ใหม่ลงไฟล์ env ของ Compose
4. `docker compose pull` → `docker compose run --rm migrate`; หยุดตรงนี้หากล้ม
5. `docker compose up -d api worker` → poll `/health/ready` จนสุขภาพดีหรือหมดเวลา
6. ไม่สุขภาพดี → ตั้ง digest กลับเป็น `PREVIOUS_DIGEST` แล้ว `up -d api worker` ใหม่ (rollback แอปพลิเคชัน) ฐานข้อมูล **ไม่ถูก** rollback; Expand-and-Contract รับประกันว่าเวอร์ชันก่อนหน้ายังใช้งานกับ schema ที่ขยายแล้วได้
7. บันทึก SHA และ digest ที่ deploy เป็น GitHub deployment

OPEN: การ deploy production ต้องมีการอนุมัติด้วยมือผ่านกฎป้องกัน GitHub Environment หรือไม่ แนะนำให้ใช่สำหรับการ deploy สาธารณะ

## 8. ลำดับการ implement

ผู้เขียนแนะนำ 14 phase (0 ถึง 13; Phase 14 ถูกตัดเมื่อ 2026-12-18) ซึ่งต่างจากลำดับตัวอย่างสามจุด: CI เริ่มใน Phase 1 แทนที่จะอยู่ใกล้ท้าย, worker framework มาก่อน payment เพราะความสำเร็จของ payment ขึ้นกับ outbox, และ critical test แต่ละตัวถูกเขียนใน phase ที่สร้างฟีเจอร์นั้น ไม่ใช่ใน phase ทดสอบแยก

| Phase | ส่งมอบ | ขึ้นกับ | Critical test ที่เขียนที่นี่ | ทำไมอยู่ตรงนี้ |
| --- | --- | --- | --- | --- |
| 0. การตัดสินใจและการปักเวอร์ชัน | คำตอบของรายการ OPEN ที่บล็อก; เวอร์ชันที่แน่นอนของ R-01, R-04; อนุมัติ RDB-01, RDB-03 | blueprint นี้ | ไม่มี | Schema และ state machine เขียนโค้ดไม่ได้หากไม่มีสิ่งเหล่านี้ |
| 1. Repository และ tooling | pnpm, TypeScript NodeNext ESM, ESLint พร้อม boundary rule, Vitest projects, `env.ts`, logger, Clock, AppError; CI job `fast` | 0 | Unit test ของ config | ทุก phase ถัดไปถูก CI ตรวจตั้งแต่ commit แรก |
| 2. ฐานข้อมูลพื้นฐาน | ทั้ง 15 ตารางใน Drizzle, SQL migration ที่ review แล้ว, migrate entrypoint, Testcontainers harness, invariant helper; CI job `integration` | 1 | Test ว่า constraint มีอยู่ | Schema อนุมัติแล้วและ FK ข้าม module จึงใช้ initial migration ที่สอดคล้องชุดเดียวเพื่อเลี่ยง churn ก่อน release แรกสามารถ generate initial migration ใหม่ได้อิสระ |
| 3. Shared runtime | `withTransaction`, `DbExecutor`, `createApp`, error middleware, idempotency-key middleware, rate limiter ในหน่วยความจำ, health endpoint | 2 | Idempotency test | ทุก feature module ต้องใช้ |
| 4. Worker framework | worker-kit claim, lease token, backoff พร้อม jitter, DEAD, recovery, graceful shutdown; outbox publisher พร้อม test handler | 2, 3 | **CT-10** | พิสูจน์ความปลอดภัยของ lease ครั้งเดียวก่อนมี job จริงพึ่งพา |
| 5. Authentication | Register, login, refresh rotation, logout, role และ ownership guard, rate limit ที่ป้องกัน | 3 | ชุด test ของ auth | ทุก business endpoint ต้องมีตัวตน |
| 6. แคตตาล็อกกิจกรรมและบัตร | CRUD กิจกรรมของ organizer, publish, cancel, archive; ticket type; การค้นหาสาธารณะด้วย keyset paging และ cache | 5 | ชุด test ของแคตตาล็อก | Reservation ต้องมีกิจกรรมที่ publish แล้วและสต็อก |
| 7. Reservation และสต็อก | Ticket module allocate, release, consume; สร้าง reservation; loop หมดอายุ | 4, 6 | **CT-01, CT-02, CT-03, CT-04** | ความเสี่ยงด้านความถูกต้องหลัก สร้างและพิสูจน์ก่อนมีเงินเกี่ยวข้อง |
| 8. Order, payment attempt, webhook | สร้าง order, เริ่มชำระผ่าน provider adapter (fake ก่อน), รับ webhook พร้อมตรวจลายเซ็นบนไบต์ดิบ, ประมวลผล webhook, สาขา late-payment | 7, การตัดสินใจเรื่อง provider | **CT-05, CT-06** | ขึ้นกับสถานะของ reservation และ worker framework |
| 9. การออกบัตร | handler `order.paid`, การออกบัตรแบบ idempotent, สร้าง QR token, endpoint บัตรของลูกค้า | 8 | **CT-07** | ต้องมี order ที่ PAID |
| 10. Refund | สร้าง refund จาก late payment และ duplicate payment, loop ดำเนินการ refund, reconcile UNKNOWN | 4, 8 | **CT-08** | ต้องมี payment และ worker framework |
| 11. Check-in | Endpoint สแกนของ organizer, จัดการรายการซ้ำ | 9 | **CT-09** | ต้องมีบัตรที่ออกแล้ว |
| 12. Admin | Admin ปิดผู้ใช้และยกเลิกหรือ archive กิจกรรม; query สรุปยอดขายและ check-in ของ organizer (ตัด notification, reporting และ cleanup, K-13 ถึง K-15) | 4, 9 | ชุด test ของ admin | ความเสี่ยงต่ำกว่า สร้างบนแกนที่เสถียร |
| 13. Container และการส่งมอบ | Dockerfile production, Compose stack, บังคับใช้ SonarQube gate, เผยแพร่ GHCR, deploy พร้อม health check และ rollback, backup | 1 ถึง 12 (Dockerfile เริ่มได้จาก 2) | Smoke test ใน stack ที่ deploy | Stage ของ pipeline มีมาตั้งแต่ Phase 1; phase นี้ทำ image, deploy และ ops ให้ครบ |
| 14. ความพร้อม production (ตัดเมื่อ 2026-12-18) | k6 load test, การทบทวน `EXPLAIN (ANALYZE, BUFFERS)`, R-07 ถึง R-13 | 13 | ไม่มี | pp ถอดออกจากโครงการ |

สามารถต่อ SonarQube ใน Phase 1 ได้เช่นกันหากตัดสินใจเรื่องโฮสต์เร็ว เมื่อนั้น quality gate ใช้ตั้งแต่โค้ดบรรทัดแรก ซึ่งถูกกว่าการแก้ finding ที่สะสมใน Phase 13

## 9. ความเสี่ยงและการตัดสินใจที่ยังเปิด

OD-01 ถึง OD-05 อนุมัติเมื่อ 2026-12-17 จึงไม่มีการตัดสินใจเปิดข้อใดที่บล็อกงานฐานข้อมูลแล้ว ที่เหลือตอบได้ก่อน phase ที่ต้องใช้ แต่ละข้อมีข้อเสนอแนะของผู้เขียนเพื่อให้อนุมัติได้ในรอบเดียว

### 9.1 การตัดสินใจที่ยังเปิด

| ID | ต้องตัดสินใจ | ข้อเสนอแนะของผู้เขียน | บล็อก phase |
| --- | --- | --- | --- |
| OD-01 | State machine ของ order และ reservation รวมถึงว่า order ที่ EXPIRED เป็น PAID ได้เมื่อมี late payment หรือไม่ (RDB-03) | APPROVED 2026-12-17: order ที่ EXPIRED เป็น PAID ได้เฉพาะผ่านขั้นตอน late-payment (REFUND\_PENDING เมื่อจัดสรรสต็อกคืนไม่ได้); ตัว reservation เองไม่ออกจาก EXPIRED | 2 |
| OD-02 | หนึ่งกิจกรรมต่อ reservation | APPROVED 2026-12-17: หนึ่งกิจกรรมต่อ reservation | 2 |
| OD-03 | โมเดลสกุลเงิน | APPROVED 2026-12-17: สกุลเงินเดียวของแพลตฟอร์มตั้งใน config; คงคอลัมน์ `currency` | 2 |
| OD-04 | บัตรฟรี (ราคา 0) | APPROVED 2026-12-17: ไม่รองรับใน MVP; `price_amount > 0` | 2 |
| OD-05 | ตรึงราคา ณ เวลาจอง | APPROVED 2026-12-17: ล็อกราคาใน `unit_price_amount` | 2 |
| OD-06 | Payment provider | สร้างบน `FakePaymentProvider` ถาวร ไม่มี provider จริง (CUT 2026-12-18) | 8 |
| OD-07 | การชำระสำเร็จครั้งที่สองบน order ที่ PAID แล้ว | คืนเงินเต็มจำนวนอัตโนมัติ เหตุผล DUPLICATE\_PAYMENT | 8 |
| OD-08 | จองหลังกิจกรรมเริ่ม; ช่วงเวลาขาย | ปฏิเสธเมื่อ `start_at <= now`; ไม่มีช่วงเวลาขายใน MVP | 7 |
| OD-09 | ยกเลิกกิจกรรมที่มี order จ่ายแล้ว | ตัดสินว่าการยกเลิกจะสั่ง refund (เหตุผล EVENT\_CANCELLED) หรือบล็อกเมื่อขายบัตรไปแล้ว | 6 |
| OD-10 | สถานะการควบคุมดูแลของ admin สำหรับกิจกรรม | ไม่มีสถานะใหม่; admin ยกเลิกหรือ archive (K-12) | 6 |
| OD-11 | ผู้ใช้กลายเป็น ORGANIZER ได้อย่างไร | Admin เลื่อนระดับผู้ใช้ที่มีอยู่; การสมัครเองสร้าง CUSTOMER | 5 |
| OD-12 | อายุ token, HS256, การตรวจสถานะทุก request, ช่วงผ่อนผันของการใช้ refresh ซ้ำ | access 15 นาที, refresh 14 วัน, HS256, เปิดการตรวจสถานะ, ไม่มี token family (K-06) | 5 |
| OD-13 | Route ที่ป้องกันด้วย rate limit และขีดจำกัด | ตารางใน 5.4 | 5 |
| OD-14 | นโยบายรหัสผ่าน; ต้องมี display name; เก็บ user agent และ IP | ขั้นต่ำ 12 ตัวอักษร; ต้องมีชื่อ; ไม่เก็บ IP ใน MVP | 5 |
| OD-15 | รูปแบบ QR token | Token แบบ opaque สุ่ม เก็บ hash | 9 |
| OD-16 | ช่องทางแจ้งเตือน (module ถูกตัด, K-13) | log adapter เท่านั้น; ไม่มี email provider (CUT 2026-12-18) | 12 |
| OD-17 | ช่วง replay ของ idempotency; เก็บ response ที่ล้มเหลวหรือไม่ | 24 ชั่วโมง; เก็บผลทางธุรกิจ 4xx ไม่เก็บ 5xx | 3 |
| OD-18 | ความเป็นเจ้าของ outbox\_events และ idempotency\_keys | Shared infrastructure | 2 |
| OD-19 | ตัวจบ TLS (container ใหม่หรือบริการของ provider) | Caddy container พร้อมใบรับรองอัตโนมัติ; ต้องอนุมัติเพราะเป็นโครงสร้างพื้นฐานใหม่ | 13 |
| OD-20 | การโฮสต์ SonarQube | SonarQube Cloud หาก repository เป็นสาธารณะ; มิฉะนั้นโฮสต์เองนอก VPS production | 1 หรือ 13 |
| OD-21 | การ deploy production ต้องอนุมัติด้วยมือ | ใช่ ผ่านกฎ GitHub Environment | 13 |
| OD-22 | Metrics และ tracing นอกเหนือจาก log | CUT 2026-12-18; ใช้ Pino log เท่านั้น | 14 |
| OD-23 | Dependency เพิ่มเติม: `helmet`, ESLint boundaries plugin | ไม่จำเป็น: rule ในตัว ESLint และ header ที่ตั้งโดย proxy (K-11) | 1, 3 |
| OD-24 | รูปแบบ error response | แบบง่าย `{ error: { code, message } }` | 3 |
| OD-25 | Trigger ที่บล็อกการอัปเดต allocation ที่ RELEASED หรือ CONSUMED | ไม่มี trigger; ใช้ conditional update และ test | 2 |
| OD-26 | การมอบหมายเจ้าหน้าที่ check-in | ไม่อยู่ใน MVP (ไม่มี role STAFF) | 11 |

### 9.2 ความเสี่ยงทางเทคนิค

| ความเสี่ยง | ผลกระทบ | การลดความเสี่ยง |
| --- | --- | --- |
| ชุดเวอร์ชันที่อนุมัติ (Node 26, pnpm 12, Express 5.3, Zod 4.6, Vitest 5.1, Testcontainers 12, Drizzle 0.45 พร้อม Kit 0.31) ยังไม่ถูกตรวจร่วมกันใน session นี้ | ติดตั้งหรือรันล้ม, peer dependency ขัดแย้ง | R-01 และ R-04 ใน Phase 0: ติดตั้งใน scratch project รัน smoke test ปักเวอร์ชันที่แน่นอน |
| Node 26 อาจไม่มี Corepack มาด้วย | การตั้ง pnpm ใน Docker และ CI ต่างจากเครื่อง local | ติดตั้ง pnpm ด้วยเวอร์ชันที่แน่นอนอย่างชัดเจน |
| Drizzle Kit อาจ generate constraint แบบ partial, expression หรือ composite ไม่ตรงทั้งหมด | ขาด constraint ความปลอดภัยใน production | Review ทุก migration ด้วยมือ; test ว่า constraint มีอยู่ |
| แถว ticket type ที่ร้อนแรงแถวเดียว serialize ทุก reservation ของชนิดนั้น | latency สูงเมื่อโหลด flash-sale | ยอมรับได้ที่ขนาด portfolio; ไม่ได้ load test (ตัด k6) |
| Rate limit ในหน่วยความจำรีเซ็ตเมื่อรีสตาร์ทและแยกตาม process (K-03) | ป้องกัน brute-force อ่อนลงหลัง deploy; ผิดหาก API ขยายหลายตัว | ยอมรับสำหรับ API container เดียว; ย้าย store ไป PostgreSQL หาก API ขยาย |
| Webhook ประมวลผลช้าดันการชำระที่ตรงเวลาเข้าสาขา late-payment | Refund มากเกินจำเป็น | เฝ้าดูอายุคิว webhook; รักษา interval ของ webhook loop ให้สั้น |
| VPS เครื่องเดียวเป็น single point of failure | หยุดให้บริการเมื่อโฮสต์เสีย | ยอมรับสำหรับขอบเขต portfolio; backup รายวัน restore ไม่เคยซ้อม (ตัด R-12) |
| แหล่งเวลาปนกัน (Clock ของแอปกับ `now()` ของฐานข้อมูล) | บั๊กการหมดอายุคลาดเคลื่อนเป็นวินาที, test ไม่เสถียร | เวลาทางธุรกิจทั้งหมดมาจาก Clock ของแอป; `now()` เฉพาะค่า default ของ audit |
| โฮสต์ SonarQube เองบน VPS เดียวกัน | หน่วยความจำของ API และ PostgreSQL ตึง | OD-20 |
| ขอบเขตใหญ่สำหรับนักพัฒนาคนเดียว | เส้นทางวิกฤตไม่เสร็จ | Gate ของแต่ละ phase; KISS cuts K-01 ถึง K-12; Phase 0 ถึง 11 เป็นแกนหลักของ portfolio |

## 10. เกณฑ์การยอมรับ (Acceptance Criteria)

Phase ถือว่าเสร็จก็ต่อเมื่อทุกเกณฑ์ของมันเป็นจริงใน CI บน `main` เกณฑ์เหล่านี้เป็นข้อเสนอเพื่อให้คุณอนุมัติก่อนเริ่ม implement

**Phase 0. การตัดสินใจและการปักเวอร์ชัน**

- ตอบ OD-01 ถึง OD-05 และบันทึกเป็น ADR
- บันทึกเวอร์ชันที่แน่นอนของทุก runtime และ dev dependency (R-01) พร้อมการติดตั้งใน scratch project และ smoke run บน Node 26 ที่รันจริง (R-04)
- คุณทบทวนและอนุมัติ RDB-01 และ RDB-03

**Phase 1. Repository และ tooling**

- `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test:unit` ผ่านทั้งในเครื่องและใน CI job `fast`
- การ import internals ของ module อื่นทำให้ lint ล้ม (พิสูจน์ด้วย fixture ที่ตั้งใจให้ล้ม)
- แอปไม่ยอมเริ่มเมื่อขาดตัวแปร env ที่จำเป็นตัวใดก็ตาม

**Phase 2. ฐานข้อมูลพื้นฐาน**

- Migration apply กับ PostgreSQL 18.7 container ว่างใน CI ได้
- Test ยืนยันตามชื่อว่า unique, composite FK, partial index และ CHECK ที่ APPROVED ทุกตัวมีอยู่
- การ insert แถวที่ละเมิด `reserved + sold <= total` ล้มเหลว
- ไม่มี drift ระหว่าง Drizzle schema และ SQL ของ migration
- รัน migrate ครั้งที่สองไม่ apply อะไรและออกด้วย 0

**Phase 3. Shared runtime**

- สัญญา error ตอบ code ตามที่ระบุสำหรับ validation, auth, conflict, rate limit และ error ที่ไม่ทราบ; error ที่ไม่ทราบไม่รั่ว stack
- Idempotency: test ของ replay, mismatch (422) และ in-progress (409) ผ่าน
- Request ที่เกิน rate limit ตอบ 429 พร้อม `Retry-After`

**Phase 4. Worker framework**

- CT-10 ผ่านด้วย client แยกกันสองตัว
- Backoff อยู่ใน `[0.5, 1.0] × min(cap, base × 2^n)`; แถวเป็น DEAD พอดีที่ `max_attempts`
- SIGTERM หยุด claim และออกภายใน grace period โดยไม่มีแถวใดค้าง PROCESSING โดยไม่มี lease

**Phase 5. Authentication**

- รหัสผ่านเก็บเป็น argon2id hash เท่านั้น; refresh token เก็บเป็น SHA-256 hash เท่านั้น
- การใช้ refresh ซ้ำเพิกถอนทั้ง family
- ผู้ใช้ที่ถูกปิดถูกปฏิเสธใน request ถัดไป
- ตรวจ role และ ownership ครอบคลุมทุก route ที่ป้องกัน

**Phase 6. แคตตาล็อกกิจกรรมและบัตร**

- เฉพาะกิจกรรมที่ PUBLISHED ปรากฏในการค้นหา; keyset paging เสถียรแม้มี insert
- Organizer ไม่เห็นหรือแก้กิจกรรมของ organizer อื่นได้ (404)
- การลด `total_quantity` ต่ำกว่า `reserved + sold` ถูกปฏิเสธ

**Phase 7. Reservation และสต็อก**

- CT-01 ถึง CT-04 ผ่าน; CT-03 stress run แสดงจำนวนที่สำเร็จเท่าสต็อกพอดีอย่างน้อย 3 ครั้งที่รันซ้ำ
- Invariant ระหว่างตัวนับและ ledger เป็นจริงหลังทุก reservation test
- ไม่มี external call ภายใน transaction ใด (รายการใน code review checklist บวก test ด้วย provider fake ที่ล้มหากถูกเรียกขณะ transaction เปิดอยู่, PROPOSED)

**Phase 8. Order, payment, webhook**

- ลายเซ็นไม่ถูกต้องตอบ 400 และไม่เก็บอะไร; ซ้ำที่ถูกต้องตอบ 2xx และเก็บหนึ่งแถว
- CT-05 และ CT-06 ผ่าน รวมถึงแบบ race
- Reservation ที่หมดอายุไม่เคยถูกย้ายเป็น CONFIRMED

**Phase 9. การออกบัตร**

- CT-07 ผ่าน; จำนวนบัตรเท่ากับจำนวนที่สั่งสำหรับทุกชนิด
- QR token ไม่ซ้ำและเก็บเฉพาะ hash

**Phase 10. Refund**

- CT-08 ผ่าน; fake provider บันทึก refund เชิงตรรกะหนึ่งรายการต่อ payment ตลอด timeout และ retry
- Refund ที่ UNKNOWN ไม่เคย retry โดยไม่เรียก reconcile ก่อน

**Phase 11. Check-in**

- CT-09 ผ่าน; organizer ของกิจกรรมอื่นได้ 404 สำหรับบัตรนั้น

**Phase 12. Admin**

- ผู้ใช้ที่ถูกปิดถูกปฏิเสธใน request ถัดไปและ session ของเขาถูกเพิกถอน
- สร้าง ADMIN ผ่านการสมัครสาธารณะไม่ได้
- สรุปของ organizer ตรงกับจำนวนที่นับตรงจาก tickets และ check\_ins

**Phase 13. Container และการส่งมอบ**

- PostgreSQL ไม่มี port ที่เปิดเผย; ตรวจด้วย `docker compose ps` และการสแกน port จากภายนอก
- Quality Gate ผ่านทั้งแปดเงื่อนไขที่ APPROVED
- Deploy ที่ health check ล้มเหลว rollback API และ Worker ไปยัง digest ก่อนหน้าโดยอัตโนมัติ โดยไม่แตะฐานข้อมูล
- Production Compose อ้างอิง image ด้วย digest

**Phase 14. ความพร้อม production (ถูกตัด)**

- pp ตัดเมื่อ 2026-12-18 ไม่มีเกณฑ์การยอมรับ

## 11. รายการตรวจสอบความพร้อม (Readiness Checklist)

รายการความพร้อม 14 รายการยังเป็น PENDING และไม่มีรายการใดถูกรันหรือตรวจสอบใน session นี้ R-06, R-09, R-10 และ R-11 ไม่ใช้อีกเพราะถอด Redis (K-01) R-12, R-13, RDB-05, RDB-07 และ benchmark R-07 รอบสุดท้ายถูก pp ตัดเมื่อ 2026-12-18 ตารางแสดง phase ล่าสุดที่แต่ละรายการต้องปิด

| ID | รายการ | ต้องปิดก่อน | จะตรวจสอบอย่างไร | สถานะ |
| --- | --- | --- | --- | --- |
| R-01 | เวอร์ชัน patch ที่แน่นอนของทุก package | Phase 1 | ติดตั้งใน scratch พร้อม lockfile; บันทึกเวอร์ชันใน ADR | PENDING |
| R-04 | เวอร์ชัน pg ที่แน่นอนและความเข้ากันได้กับ Node.js 26 (ขยายไปถึง argon2 native build) | Phase 1 | Smoke test เชื่อมต่อ query และ hash บน Node 26 | PENDING |
| RDB-01 | ชนิดคอลัมน์ ความยาว ค่าเริ่มต้น nullability | Phase 2 | คุณทบทวนหัวข้อ 3 | PENDING |
| RDB-02 | SQL DDL สุดท้ายและสเปก migration | Phase 2 | SQL ของ initial migration ที่ review แล้ว | PENDING |
| RDB-03 | การเปลี่ยนสถานะของ webhook และ worker | Phase 2 | อนุมัติ state diagram (OD-01 อนุมัติแล้ว) | PENDING |
| RDB-04 | ความครอบคลุมของ index บน foreign key | Phase 2 | Catalog query ที่แสดง FK ที่ไม่มี index นำหน้าด้วยคอลัมน์นั้นคืนศูนย์แถว | PENDING |
| RDB-06 | Composite FK และ unique constraint | Phase 2 | Test ว่า constraint มีอยู่และ test การละเมิด | PENDING |
| R-05 | PostgreSQL image digest | Phase 2 (Testcontainers ควรตรงกับ production) | ปัก digest ใน test และ Compose | PENDING |
| RDB-10 | การกู้ lease ของ worker และการป้องกัน worker ที่ล้าสมัย | Phase 4 | CT-10 | PENDING |
| R-07 | พารามิเตอร์ Argon2 | Phase 5 | วัดบนเครื่องพัฒนาเท่านั้น; benchmark บน VPS ถูกตัด | PENDING |
| RDB-08 | ทดสอบ inventory concurrency และ invariant ของตัวนับ | Phase 7 | CT-01 ถึง CT-04 และ invariant helper | PENDING |
| RDB-09 | ทดสอบ idempotency ของ payment, refund, webhook | Phase 10 | CT-05 ถึง CT-08 | PENDING |
| RDB-05 | นโยบายการเก็บรักษาและล้างข้อมูล | n/a | pp ตัด cleanup job (K-15) | CUT |
| R-02 | Node.js Docker image digest | Phase 13 | ปัก digest ใน Dockerfile | PENDING |
| R-03 | เวอร์ชัน Docker Compose | Phase 13 | บันทึกบน VPS และ CI | PENDING |
| R-08 | CPU, RAM, ดิสก์ของ VPS | Phase 13 | บันทึกการกำหนดขนาดสำหรับ PostgreSQL, API, Worker, reverse proxy | PENDING |
| R-12 | ทดสอบ backup และ restore ของ PostgreSQL | n/a | pp ตัด; backup รายวันยังรันอยู่ | CUT |
| RDB-07 | ตรวจ query ด้วย EXPLAIN ANALYZE | n/a | pp ตัด | CUT |
| R-13 | ทบทวน Admin MFA | n/a | pp ตัด; ห้ามเปิดสู่สาธารณะ | CUT |
| R-06 | Redis image digest | n/a | ถอด Redis (K-01) | NOT APPLICABLE |
| R-09 | งบหน่วยความจำของ Redis | n/a | ถอด Redis (K-01) | NOT APPLICABLE |
| R-10 | Benchmark ของ Redis appendfsync always | n/a | ถอด Redis (K-01) | NOT APPLICABLE |
| R-11 | ทดสอบการกู้ persistence ของ Redis | n/a | ถอด Redis (K-01) | NOT APPLICABLE |

## 12. สรุปการตัดสินใจและงานถัดไป

### อนุมัติแล้ว (ระบุซ้ำ ไม่เปลี่ยน)

- Modular monolith เจ็ด module (pp ตัด Reporting และ Notification, K-13 และ K-14) บวก Background Worker; ไม่มี microservices; ไม่เข้าถึง repository ข้าม module โดยตรง; FK ข้าม module ได้
- VPS เครื่องเดียวรัน Docker Compose ที่มี API, Worker และ PostgreSQL; API และ Worker ใช้ image เดียวกัน; PostgreSQL ไม่เปิดสาธารณะ pp ถอด Redis เมื่อ 2026-12-17 (K-01)
- PostgreSQL เป็น source of truth; Read Committed พร้อม row lock ที่ชัดเจน; ลำดับการล็อกคงที่; ไม่มี external call ใน transaction; การเปลี่ยนสถานะแบบมีเงื่อนไข
- สูตรสต็อก, ไม่มี reservation บางส่วน, หมดอายุเริ่มต้น 10 นาที, สูงสุด 5 ใบต่อ order (ทั้งสองขึ้นกับการทบทวน), ขั้นตอน late-payment แบบ reacquire-หรือ-refund, คืนเงินเต็มจำนวนเท่านั้น, หนึ่ง refund เชิงตรรกะต่อ payment
- Allocation ledger ที่มี ACTIVE, RELEASED, CONSUMED และกฎการเปลี่ยนสถานะ; ตัวนับบน ticket\_types เป็นความจริงในการปฏิบัติงาน
- 16 ตาราง (15 หลัง K-13), ความสัมพันธ์, คอลัมน์วงจรชีวิต, คอลัมน์ webhook, index ที่ระบุ, ความสัมพันธ์แบบ composite และ key ความไม่ซ้ำของบัตร
- Worker แบบ native บน PostgreSQL พร้อม SKIP LOCKED, lease, lease token, backoff พร้อม jitter, ขีดจำกัด retry, DEAD, graceful shutdown, การส่งแบบ at-least-once
- Technology stack จาก TS-01 ถึง TS-10.10 ลบ Redis และสอง client package ของมัน (K-01)
- เกณฑ์ quality gate, เป้าหมาย coverage, CT-01 ถึง CT-10, CI สามขั้นตอน, GHCR พร้อมแท็ก SHA และ digest, ขั้นตอน migration แยก, rollback แอปพลิเคชันที่มี health check, ไม่มี DB rollback อัตโนมัติ, Expand-and-Contract

### ยังต้องได้รับการอนุมัติจากคุณ

- ทุกอย่างที่ระบุ PROPOSED ในหัวข้อ 2 ถึง 8 ที่สำคัญที่สุดคือ: โครงสร้าง repository (2.1), ความเป็นเจ้าของตาราง (2.2), การส่ง transaction ข้าม module (2.3), schema ระดับคอลัมน์ (3.2 ถึง 3.5), ลำดับการล็อกโดยรวม (3.7), ค่าเริ่มต้นของ worker (3.8), กลยุทธ์ migration และ role (3.11, 3.12), โมเดล token (5.1), โครงสร้างพื้นฐานของ test (6.2), ลำดับ phase (8)
- OD-06 ถึง OD-26 ในหัวข้อ 9.1 OD-01 ถึง OD-05 อนุมัติเมื่อ 2026-12-17
- สองรายการที่เพิ่มโครงสร้างพื้นฐานเกินรายการที่อนุมัติ: ตัวจบ TLS (OD-19) และที่โฮสต์ SonarQube (OD-20)

### งานตรวจสอบทางเทคนิค (ยังไม่ได้ทำ)

1. ยืนยันว่าทุกเวอร์ชันที่ปักมีอยู่จริงและติดตั้งร่วมกันได้บน Node 26 (R-01, R-04)
2. ยืนยันวิธีติดตั้ง pnpm 12 โดยไม่มี Corepack หาก Node 26 ไม่มี Corepack
3. ยืนยันว่า argon2 0.45.3 มี binary ที่ใช้ได้หรือ build ได้ใน slim image
4. ยืนยันว่า Drizzle Kit 0.31 generate constraint ใดได้ถูกต้อง (partial unique, unique บน `lower(email)`, CHECK, composite FK)
5. ยืนยันว่า Drizzle migrator ถือ lock หรือไม่ และรองรับ migration แบบไม่มี transaction หรือไม่
6. ยืนยันว่า SonarQube รวมหลายเส้นทางรายงาน LCOV ได้ใน edition ที่เลือก
7. ยืนยันว่า memory store ของ express-rate-limit 8.7.6 ทำงานตามคาดหลัง reverse proxy (IP ของ client ถูกต้องผ่าน `trust proxy`)
8. ปัก digest ของ image PostgreSQL และ Node (R-02, R-05)

### งานถัดไปที่แนะนำ

**Phase 0: การตัดสินใจและการปักเวอร์ชัน** โดยเฉพาะ: OD-01 ถึง OD-05 อนุมัติแล้ว สิ่งที่เหลือคือคุณอนุญาตให้ตรวจสอบ R-01 และ R-04 ใน scratch directory แบบทิ้งได้นอก repository EventPass ใด ๆ ผลลัพธ์คือ ADR ที่มีเวอร์ชันที่แน่นอนและ state machine ที่ลงนามแล้ว หลังจากนั้น Phase 1 (repository และ tooling) เริ่มได้เมื่อคุณอนุญาตการสร้าง repository อย่างชัดเจน

ผู้เขียนจะไม่สร้าง repository แก้ไขไฟล์ หรือเริ่ม implement จนกว่าคุณจะอนุมัติ

## 13. บันทึกการ implement (อัปเดต 2026-12-19)

Phase 1 ถึง 3 merge เข้า `main` แล้ว และ Phase 4 (worker framework) อนุมัติแล้วแต่ยังไม่เริ่ม การตัดสินใจด้านล่างใช้แทนแถวที่ตรงกันในหัวข้อ 9.1

### 13.1 สถานะแต่ละ Phase

| Phase | สถานะ | หลักฐาน |
| --- | --- | --- |
| 1. Repository และ tooling | เสร็จ | Merge บน `main`; CI job `fast`, `integration`, `quality` |
| 2. ฐานข้อมูลพื้นฐาน | เสร็จ | 15 ตาราง, initial migration, ไม่มี drift (`pnpm db:generate` ไม่เขียนอะไร) |
| 3. Shared runtime | เสร็จ (merge PR #2 เมื่อ 2026-12-18) | รันในเครื่อง 2026-12-19 บน Node 22: lint, typecheck, unit test 64 ตัว, database test 53 ตัว ผ่าน ยังไม่เคยรันบน Node 26 |
| 4. Worker framework | อนุมัติแล้ว ยังไม่เริ่ม | แผนใน 13.3 |

### 13.2 การตัดสินใจ (เจ้าของโครงการ, 2026-12-19)

| รายการ | การตัดสินใจ | บันทึกใน |
| --- | --- | --- |
| ADR 0004 (idempotency hardening, coverage exclusions) | อนุมัติ | `docs/adr/0004-idempotency-hardening.md` |
| การ purge idempotency key ที่หมดอายุ | เป็นข้อยกเว้นของ K-15 และหมายเหตุ "ไม่ลบแถว" ใน 3.5; ย้ายจาก API ไปที่ worker ใน Phase 4 | ADR 0004 |
| OD-24 รูปแบบ error response | ปิด: `{ error: { code, message, details?, requestId } }` ตาม 4.4 | ADR 0004 |
| `IDEMPOTENCY_KEY_IN_PROGRESS` | เพิ่มเข้า conflict code; map เป็น 409 ตามที่ 3.5 กำหนด | ADR 0004 |
| รายการค้างจากการ review PR #2 | ย้ายมา Phase 4: API graceful shutdown, `SELECT 1` ตอน API เริ่ม, ขีดจำกัดขนาด JSON body พร้อม 413 สำหรับ `entity.too.large` | ADR 0004 |
| แก้หลัง PR #2 | Connection ฐานข้อมูลที่ว่างและถูกตัดทำให้ API ล่ม; `createDb` ตอนนี้ log error ของ pool ครอบคลุมด้วย unit test และ database test | commit `aa7b3ec` |

ยังเปิดอยู่จากการ review PR #2 และยังไม่ได้จัดตาราง: scope ของ idempotency ไม่รวมค่า path และ query, `trust proxy` สำหรับ rate limiting หลัง Caddy (Phase 13), request id บน error ที่ replay, timeout ของ readiness check, ความลึกของ recursion ในการ hash request

### 13.3 แผน Phase 4 (อนุมัติ 2026-12-19)

ขอบเขต: claim, lease token, backoff พร้อม jitter, DEAD, recovery, graceful shutdown, outbox publisher พร้อม test handler, worker entrypoint Loop ของ webhook และ refund รอ Phase 8 และ 10 Schema ไม่เปลี่ยน: ตาราง worker ทั้งสามตั้งชื่อคอลัมน์สถานะต่างกัน (`status`, `processing_status`) และ `webhook_events` ไม่มี `max_attempts` ดังนั้น worker-kit รับ descriptor ต่อตาราง

| Task | ส่งมอบ | หลักฐาน |
| --- | --- | --- |
| T1 | ฟังก์ชัน backoff และตัวแปร environment ของ worker | Unit test |
| T2 | Query claim, complete และ fail จาก 3.8 พร้อม descriptor ของตาราง | Integration test |
| T3 | CT-10 ด้วย client แยกสองตัว, DEAD ที่ `max_attempts`, worker สองตัวไม่แชร์แถวเดียวกัน | Concurrency test |
| T4 | Loop: poll, claim batch, ประมวลผล, complete หรือ fail; log หนึ่งบรรทัดต่อรอบ | Integration test |
| T5 | Outbox publisher และ handler registry พร้อม test handler | Integration test |
| T6 | Entrypoint `worker.ts`, graceful shutdown, purge idempotency ใน worker | Shutdown test: ไม่มีแถวค้าง PROCESSING โดยไม่มี lease |
| T7 | API: SIGTERM drain, `SELECT 1` ตอนเริ่ม, ขีดจำกัด body และ 413, ลบ timer ของ purge | API test |
| T8 | ADR 0005 และ threshold 90% สำหรับ worker-kit | CI |

เกณฑ์การยอมรับ (จากหัวข้อ 10): CT-10 ผ่าน; backoff อยู่ใน `[0.5, 1.0] × min(cap, base × 2^n)` และแถวเป็น DEAD พอดีที่ `max_attempts`; SIGTERM หยุด claim และออกภายใน grace period โดยไม่มีแถวใดค้าง PROCESSING โดยไม่มี lease
