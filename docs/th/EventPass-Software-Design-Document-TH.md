# EventPass — เอกสารการออกแบบซอฟต์แวร์และบริบทโครงการ (ฉบับภาษาไทย)

18 ธ.ค. 2026 · pp

> หมายเหตุผู้แปล: เอกสารนี้แปลจาก `EventPass-Software-Design-Document.pdf` (ฉบับ 18 ธ.ค. 2026) ตรงตามต้นฉบับ ศัพท์เทคนิค ชื่อตาราง ชื่อสถานะ และรหัสอ้างอิง (เช่น APPROVED, CT-01, RDB-01) คงเป็นภาษาอังกฤษ การตัดสินใจที่เปลี่ยนภายหลัง (เช่น การตัด Redis และ Notification ออก, เหลือ 15 ตาราง) อยู่ใน Implementation Blueprint และ ADR ไม่ได้ปรับในเอกสารนี้

## ข้อมูลควบคุมเอกสาร

EventPass ผ่านขั้นตอนวางแผนและออกแบบแล้ว ยังไม่ได้รับอนุญาตให้เริ่ม implement เอกสารนี้เป็นเอกสารอ้างอิงเดียวสำหรับทุกการตัดสินใจที่อนุมัติแล้ว และขอบเขตของ phase ถัดไป คือ Implementation Blueprint

| ฟิลด์ | ค่า |
| --- | --- |
| โครงการ | EventPass — แพลตฟอร์มจำหน่ายบัตรกิจกรรมระดับใกล้เคียง production |
| ประเภทเอกสาร | Software Design & Project Context (เอกสารส่งต่อจากการออกแบบสู่การเตรียม implement) |
| Phase | การเตรียม implement — ยังไม่เริ่ม |
| Repository | ยังไม่ได้สร้าง |
| อนุญาตให้ implement | ไม่ |

### คำอธิบายสถานะ

| สถานะ | ความหมาย |
| --- | --- |
| APPROVED | ตัดสินใจและลงนามอนุมัติแล้ว เปลี่ยนได้เฉพาะเมื่อมีเหตุผลทางเทคนิคและได้รับอนุมัติอย่างชัดเจน |
| PROPOSED | ค่าหรือแนวทางที่เสนอ รอการทบทวน |
| OPEN DECISION | ยังไม่ตัดสินใจ ห้ามสมมติหรือแก้ไขเงียบ ๆ |
| PENDING | ทิศทางอนุมัติแล้ว แต่ยังเหลืองานตรวจสอบหรือความพร้อม |

ทุกอย่างในหัวข้อ 1–10 เป็น APPROVED เว้นแต่ระบุไว้เป็นอย่างอื่น

## 1. ภาพรวมโครงการ

EventPass เป็น backend ระดับ portfolio สำหรับแพลตฟอร์มจำหน่ายบัตรกิจกรรม มีเป้าหมายเพื่อสมัครฝึกงานตำแหน่ง Software Engineer (Backend และ Fullstack) และต้องแสดงการตัดสินใจทางวิศวกรรมที่มีเหตุผล ไม่ใช่ความซับซ้อนของสถาปัตยกรรมเพื่อความซับซ้อน

**ทักษะวิศวกรรมที่แสดง**

System design · database design · transaction management · inventory management · concurrency control · payment processing · idempotency · background workers · security · automated testing · CI/CD · deployment · reliability และ observability

**ขอบเขตผลิตภัณฑ์ (MVP)**

| Actor | ความสามารถ |
| --- | --- |
| CUSTOMER | เรียกดูกิจกรรมที่เผยแพร่แล้ว จองบัตร ชำระเงินสำหรับการจอง รับบัตร QR |
| ORGANIZER | จัดการกิจกรรม ประเภทบัตร และสต็อก; เช็คอินบัตร |
| ADMIN | จัดการผู้ใช้ ควบคุมดูแลกิจกรรม |

- ประเภทบัตร: General Admission เท่านั้น ไม่มีที่นั่งกำหนดใน MVP
- ผู้ใช้หนึ่งคนมีหนึ่ง role ใน MVP

## 2. ความต้องการผลิตภัณฑ์และกฎธุรกิจ

PRD (Task 1.1) อนุมัติแล้ว PostgreSQL เป็นแหล่งข้อมูลจริง (source of truth) ของสต็อก Redis ไม่ใช่แหล่งข้อมูลจริงเลย

### 2.1 สต็อก (Inventory)

```latex
Available = Total Quantity - Reserved Quantity - Sold Quantity
```

- คำขอที่เกินจำนวนที่เหลือ ปฏิเสธการจองทั้งหมด ไม่มีการจองบางส่วน

### 2.2 การจอง (Reservation)

- การสร้าง reservation และการจัดสรรสต็อก (allocation) เป็น atomic
- Reservation หมดอายุตามช่วงเวลาที่กำหนดค่าไว้ การหมดอายุคืนสต็อก
- Reservation ที่หมดอายุแล้วจะกลับมา active หรือถูกยืนยันอีกไม่ได้

| การตั้งค่า | ค่าเริ่มต้น | สถานะ |
| --- | --- | --- |
| เวลาหมดอายุของ reservation | 10 นาที | PENDING — การตรวจสอบความพร้อมของ implementation |
| จำนวนบัตรสูงสุดต่อ order | 5 | PROPOSED — รอทบทวนค่า configuration |

### 2.3 การชำระเงินล่าช้า (Late payment)

การชำระเงินอาจสำเร็จหลังจาก reservation หมดอายุ ระบบจะ:

1. กระทบยอด (reconcile) การชำระเงิน
2. ตรวจว่าสต็อกยังเหลือหรือไม่
3. ถ้าเหลือ จัดสรรสต็อกคืนด้วย allocation ใหม่
4. ออกบัตรก็ต่อเมื่อเงื่อนไขทางธุรกิจที่จำเป็นครบทั้งหมด
5. มิฉะนั้น เริ่มการคืนเงิน (refund)

Reservation ที่หมดอายุจะไม่ถูกทำให้ active ใหม่ และ allocation ที่ถูกปล่อยแล้วจะไม่ถูกนำกลับมาใช้

### 2.4 การชำระเงิน (Payment)

- Order หนึ่งรายการมี Payment Attempt ได้หลายครั้ง
- การชำระเงินสำเร็จไม่ได้รับประกันการออกบัตรโดยตัวมันเอง
- การประมวลผล payment และ webhook เป็น idempotent
- การเรียก payment API ภายนอกไม่รันภายใน database transaction

### 2.5 การออกบัตร (Ticket issuance)

- ออกบัตรเฉพาะ Order ที่มีสถานะ PAID และมีสิทธิ์
- การออกบัตรเป็น idempotent ป้องกันบัตรซ้ำ

### 2.6 การคืนเงิน (Refund)

- คืนเงินเต็มจำนวนเท่านั้นใน MVP
- Payment หนึ่งรายการมี Refund operation เชิงตรรกะได้อย่างมากหนึ่งรายการ
- การ retry ไม่สร้าง refund เชิงตรรกะรายการที่สอง
- ผลการคืนเงินที่ไม่ทราบ (unknown) ต้องกระทบยอดกับ provider ก่อน retry ทุกครั้ง

## 3. สถาปัตยกรรมระบบ

EventPass เป็น Modular Monolith: codebase เดียว แยก module ชัดเจน deploy เป็น container API และ Worker บน VPS เครื่องเดียว Microservices อยู่นอกขอบเขต

*แผนภาพ: runtime architecture — 4 container บน VPS เครื่องเดียว* ผู้ใช้และ payment provider เข้าถึงได้เฉพาะ API; Worker หยิบงานจาก PostgreSQL และไม่มี data store ใดเปิดออกภายนอก

### 3.1 Modules

| Module | ชนิด | หน้าที่ |
| --- | --- | --- |
| Authentication | Core | Login, session, role |
| Event | Core | วงจรชีวิตของกิจกรรมและการควบคุมดูแล |
| Ticket | Core | ประเภทบัตร ตัวนับสต็อก การออกบัตร |
| Reservation | Core | Reservation, reservation items, allocation |
| Order | Core | Order ที่สร้างจาก reservation |
| Payment | Core | Payment attempts, webhooks, refunds |
| Check-in | Core | การเช็คอินบัตร |
| Reporting | Core | รายงานแบบอ่านอย่างเดียว |
| Notification | Supporting | งานแจ้งเตือน |
| Background Worker | Supporting | การประมวลผลตามกำหนดเวลาและแบบคิว |
| Shared infrastructure | Supporting | โค้ดที่ใช้ร่วมกันทุก module เท่าที่เหมาะสม |

### 3.2 กฎขอบเขต (Boundary rules)

- Ticket module เป็นเจ้าของสต็อกบัตรและการออกบัตร
- Reporting เป็นแบบอ่านอย่างเดียว
- Module ไม่เข้าถึง repository ของ module อื่นโดยตรง การเรียกข้าม module ผ่านขอบเขตที่กำหนด
- Foreign key ข้ามขอบเขต module ได้เพื่อความสมบูรณ์เชิงอ้างอิง

### 3.3 โครงสร้างพื้นฐาน

| Container | Image | การเปิดเผย |
| --- | --- | --- |
| API | app image ที่ใช้ร่วมกัน, คำสั่งเริ่ม API | สาธารณะ (HTTP) |
| Worker | app image ที่ใช้ร่วมกัน, คำสั่งเริ่ม Worker | ภายใน |
| PostgreSQL | PostgreSQL 18.7 | ภายในเท่านั้น — ห้ามเปิดสาธารณะ |
| Redis | Redis 8.12.2 Trixie | ภายในเท่านั้น — ห้ามเปิดสาธารณะ |

ทั้งสี่ตัวรันภายใต้ Docker Compose บน VPS เครื่องเดียว

## 4. การออกแบบ transaction และ concurrency

PostgreSQL รันที่ระดับ Read Committed พร้อม row lock แบบชัดเจนเมื่อจำเป็น ตัวนับสต็อกใน `ticket_types` เป็นแหล่งข้อมูลจริงในการปฏิบัติงาน และ allocation ledger เป็นบันทึกสำหรับตรวจสอบ (audit)

### 4.1 กฎ transaction

1. การสร้าง reservation และ allocation เกิดใน transaction เดียว
2. การเปลี่ยนสถานะ allocation และการอัปเดตตัวนับสต็อกเกิดใน transaction เดียว
3. สต็อกต้องไม่ติดลบ
4. ล็อกหลาย ticket type ตามลำดับที่คงที่
5. ไม่มีการเรียก API ภายนอกภายใน database transaction
6. การเปลี่ยนสถานะแบบมีเงื่อนไข (conditional) ป้องกันการประมวลผลซ้ำ

### 4.2 Allocation ledger (`inventory_allocations`)

| การเปลี่ยนสถานะ | ผลต่อตัวนับใน `ticket_types` |
| --- | --- |
| (ใหม่) → ACTIVE | reserved + n |
| ACTIVE → RELEASED | reserved − n |
| ACTIVE → CONSUMED | reserved − n, sold + n |

- Reservation Item มี allocation ที่ ACTIVE ได้อย่างมากหนึ่งรายการ
- RELEASED และ CONSUMED เป็นสถานะปลายทาง ไม่ถูกทำให้ active ใหม่
- การจัดสรรสต็อกคืนต้องสร้าง allocation record ใหม่เสมอ

### 4.3 Worker concurrency

- หยิบงานด้วย `FOR UPDATE SKIP LOCKED` ใน transaction สั้น ๆ
- กู้งานที่ถูกทิ้งผ่าน lease
- Lease Token หรือ Claim Version ป้องกัน worker ที่ล้าสมัยเขียนทับผลที่ใหม่กว่า
- การเปลี่ยนสถานะใช้ conditional update

`SKIP LOCKED` อย่างเดียวไม่รับประกัน idempotency; handler ยังต้องเป็น idempotent

## 5. แบบจำลองข้อมูล (Data model)

ฐานข้อมูลหลักมี 16 ตาราง (Tasks 1.3.1–1.3.5, อนุมัติแล้ว) Reporting ใช้ view หรือ materialized view ไม่ใช่ตารางธุรกรรมเพิ่ม ชนิดข้อมูลระดับคอลัมน์ ความยาว และค่าเริ่มต้นยังเป็น PENDING (RDB-01)

### 5.1 ตารางแยกตาม module เจ้าของ

| # | ตาราง | Module เจ้าของ |
| --- | --- | --- |
| 1 | users | Authentication |
| 2 | refresh_sessions | Authentication |
| 3 | events | Event |
| 4 | ticket_types | Ticket |
| 5 | inventory_allocations | Ticket / Reservation — OPEN DECISION |
| 6 | tickets | Ticket |
| 7 | reservations | Reservation |
| 8 | reservation_items | Reservation |
| 9 | orders | Order |
| 10 | payments | Payment |
| 11 | webhook_events | Payment |
| 12 | refunds | Payment |
| 13 | check_ins | Check-in |
| 14 | outbox_events | Shared infrastructure — OPEN DECISION |
| 15 | idempotency_keys | Shared infrastructure — OPEN DECISION |
| 16 | notification_jobs | Notification |

รายการตารางเป็น APPROVED; คอลัมน์เจ้าของเป็น PROPOSED จากหน้าที่ของ module และเจ้าของที่ระบุ OPEN DECISION ต้องตัดสินใน blueprint

### 5.2 ความสัมพันธ์

| Parent | Child | Cardinality |
| --- | --- | --- |
| User | Refresh Sessions | 1:N |
| User | Events | 1:N |
| Event | Ticket Types | 1:0..N |
| User | Reservations | 1:N |
| Reservation | Reservation Items | 1:N |
| Reservation | Order | 1:0..1 |
| Reservation Item | Inventory Allocations | 1:N |
| Ticket Type | Inventory Allocations | 1:N |
| Order | Payment Attempts | 1:0..N |
| Payment | Refund | 1:0..1 |
| Order | Tickets | 1:0..N |
| Ticket | Check-in | 1:0..1 |
| Outbox Event | Notification Jobs | 1:N |

### 5.3 วงจรชีวิตและ soft delete

| ตาราง | คอลัมน์วงจรชีวิต |
| --- | --- |
| users | account_status, disabled_at |
| events | status, cancelled_at, archived_at |
| ticket_types | status, archived_at |

- ไม่ใช้ `deleted_at` แบบครอบคลุมทุก entity
- ข้อมูลที่เกี่ยวกับธุรกรรมไม่ถูกลบจริง (hard delete) เด็ดขาด

### 5.4 Webhook payload (`webhook_events`)

| คอลัมน์ | ชนิด | จุดประสงค์ |
| --- | --- | --- |
| raw_body | BYTEA | ไบต์ HTTP ต้นฉบับที่ตรงทุกตัวอักษร |
| parsed_payload | JSONB | ข้อมูลที่ parse แล้ว |
| signature | — | หลักฐานลายเซ็นที่ได้รับ |
| received_at, processed_at | — | เวลา |
| processing_status | — | สถานะการประมวลผล |

- `UNIQUE(provider, provider_event_id)`
- ตรวจลายเซ็นกับไบต์ดิบที่ตรงทุกตัวก่อน parse JSON
- ไม่เก็บ signing secret ของ provider

### 5.5 Integrity constraints

Schema บังคับ primary key, foreign key, unique, check, NOT NULL ที่เหมาะสม และ composite foreign key เมื่อจำเป็น

| กฎ composite | รับประกัน |
| --- | --- |
| orders → reservations | Order อ้างอิง reservation ของผู้ใช้คนเดียวกัน |
| inventory_allocations → reservation_items / ticket_types | ticket type ของ allocation ตรงกับของ reservation item |
| notification_jobs → outbox_events | ทุก job อ้างอิง outbox event ของมัน |
| tickets: UNIQUE(order_id, ticket_type_id, ticket_sequence) | การออกบัตรแบบ idempotent ครบจำนวนที่ต้องการพอดี |

## 6. กลยุทธ์ Index

Index ตอบสนอง query ทางธุรกิจและ worker จริง และแต่ละตัวถูกตรวจด้วย `EXPLAIN (ANALYZE, BUFFERS)` หลัง implement แทนการสมมติว่ามีประโยชน์

| จุดประสงค์ | Index |
| --- | --- |
| Login ไม่สนตัวพิมพ์ | `UNIQUE (lower(email))` บน users |
| รายการกิจกรรมของ organizer | `(organizer_id, created_at DESC, id DESC)` บน events |
| ค้นหากิจกรรมสาธารณะ | `(start_at, id) WHERE status = 'PUBLISHED'` บน events |
| ประวัติการจอง | `(user_id, created_at DESC, id DESC)` บน reservations |
| การหมดอายุของ reservation | `(expires_at, id) WHERE status = 'PENDING'` บน reservations |
| Outbox พร้อมประมวลผล | `(next_retry_at, id) WHERE status IN ('PENDING','RETRYING')` บน outbox_events |
| Outbox กู้คืน | `(locked_until, id) WHERE status = 'PROCESSING'` บน outbox_events |

**กฎ**

- ทุก foreign key มี index ครอบคลุม (RDB-04)
- ไม่มี index ซ้ำซ้อน
- ลำดับคอลัมน์ composite เป็นไปตาม query จริง
- การออกแบบ query ของ worker ครอบคลุมงานที่พร้อม งานที่กำลังประมวลผล การกู้ lease การจัดตารางเวลา retry และการล้าง/เก็บรักษาข้อมูล

## 7. Background worker

Worker เป็นตัวรันงานแบบ native บน PostgreSQL (Node.js, TypeScript, pg, Drizzle ORM, Pino) ที่ส่งแบบ at-least-once ไม่ใช้ BullMQ ใน MVP

### 7.1 หน้าที่

1. Reservation expiration (หมดอายุการจอง)
2. Outbox publisher
3. Webhook processing
4. Notification processing
5. Cleanup

### 7.2 ข้อกำหนด

| ข้อกำหนด | จุดประสงค์ |
| --- | --- |
| `FOR UPDATE SKIP LOCKED` | Worker หลายตัวหยิบงานคนละชิ้น |
| Lease recovery | เรียกงานคืนจาก worker ที่ล่มหรือค้าง |
| Lease Token / Claim Version | ปฏิเสธการอัปเดตจาก worker ที่ล้าสมัย |
| Exponential backoff + jitter | กระจายการ retry |
| Retry limits + สถานะ DEAD | หยุด retry ไม่สิ้นสุด และแสดงความล้มเหลว |
| Graceful shutdown | ทำให้เสร็จหรือปล่อยงานที่กำลังทำเมื่อหยุด |
| Idempotent processing | ส่งซ้ำได้อย่างปลอดภัย |
| API ภายนอกอยู่นอก DB transaction | ไม่ถือ lock ระหว่างเรียกเครือข่าย |

การส่งเป็น at-least-once ไม่ใช่ exactly-once

## 8. Technology stack

Stack อนุมัติใน TS-01 ถึง TS-10.10 ไม่มีเทคโนโลยีใดถูกแทนที่หรืออัปเกรดโดยไม่มีเหตุผลทางเทคนิคและการอนุมัติอย่างชัดเจน เวอร์ชัน patch ที่แน่นอนยังเป็น PENDING (R-01)

| พื้นที่ | เทคโนโลยี | เวอร์ชัน |
| --- | --- | --- |
| Runtime | Node.js (ESM, TypeScript NodeNext) | 26 LTS |
| Runtime | pnpm | 12 |
| Backend | Express | 5.3.x |
| Backend | Zod | 4.6.x |
| Backend | Pino | 10.4.x |
| Backend | @asteasolutions/zod-to-openapi (OpenAPI) | 9.2.x |
| Database | PostgreSQL | 18.7 |
| Database | Drizzle ORM | 0.45.x |
| Database | Drizzle Kit | 0.31.x |
| Database | pg | PENDING (R-04) |
| Auth | argon2 | 0.45.3 |
| Auth | jose | 6.3.1 |
| Auth | redis (client) | 6.4.0 |
| Auth | express-rate-limit | 8.7.6 |
| Auth | rate-limit-redis | 6.0.2 |
| Auth | cookie | 2.0.2 |
| Auth | Node.js crypto | built-in |
| Testing | Vitest + @vitest/coverage-v8 | 5.1.x |
| Testing | Supertest | 7.3.x |
| Testing | Testcontainers + @testcontainers/postgresql | 12.x |
| Infra | Docker, official Node.js 26 Debian Slim | image digest PENDING (R-02) |
| Infra | Docker Compose | PENDING (R-03) |
| Infra | GitHub Actions, GHCR, SonarQube | — |
| Infra | k6 (ทดสอบประสิทธิภาพภายหลัง) | — |
| Cache | Redis | 8.12.2 Trixie |

### การตั้งค่า Redis

Redis ใช้เป็น cache และ rate limiting เท่านั้น ไม่เป็นแหล่งข้อมูลจริงทางธุรกิจ

| การตั้งค่า | ค่า |
| --- | --- |
| จำนวน instance | 1 |
| maxmemory-policy | noeviction |
| เมื่อเขียน cache ล้มเหลว | Fail-open |
| เมื่อ rate limit ที่ป้องกันล้มเหลว | Fail-closed |
| Redis OOM | HTTP 503 |
| Persistence | RDB + AOF, appendfsync always, persistent volume |
| Backup | ภายนอก |

## 9. การทดสอบและคุณภาพ

โค้ดใหม่ต้องผ่าน SonarQube quality gate โดยไม่มี bug และช่องโหว่ใหม่ coverage อย่างน้อย 80% และอย่างน้อย 90% สำหรับ business logic ที่สำคัญ

### 9.1 SonarQube quality gate

| Metric | เกณฑ์ |
| --- | --- |
| Bug ใหม่ | 0 |
| ช่องโหว่ใหม่ | 0 |
| เรตติ้ง reliability / security / maintainability ของโค้ดใหม่ | A/A/A |
| Coverage ของโค้ดใหม่ | 80% |
| Duplication ของโค้ดใหม่ | 3% |
| Security hotspot ที่ตรวจแล้ว | 100% |

### 9.2 เป้าหมาย coverage

| ขอบเขต | เป้าหมาย |
| --- | --- |
| Unit coverage | 80% |
| Critical business logic | 90% |

Critical business logic: การจองและการจัดสรรสต็อก, concurrency ของสต็อก, การป้องกัน overselling, การหมดอายุ, late payment, webhook idempotency, การออกบัตร, refund retry, check-in ซ้ำ, การกู้คืนของ outbox และ worker

### 9.3 กลยุทธ์

- Unit, integration, API และ concurrency tests
- PostgreSQL จริงผ่าน Testcontainers; ทดสอบฐานข้อมูลแบบหลาย connection
- Fixture ที่กำหนดแน่นอน (deterministic) และนาฬิกาที่ควบคุมได้สำหรับกรณีที่ขึ้นกับเวลา
- ใช้ synchronization barrier แทนการ sleep ตามอำเภอใจ
- Integration test ที่ใช้ฐานข้อมูลร่วมกันรันตามลำดับ
- Concurrency test ใช้ database connection ที่แยกกันจริง

### 9.4 Critical scenarios

แต่ละ scenario จะกลายเป็น test ที่รันได้ในภายหลัง การจับคู่กับระดับของ test เป็นส่วนหนึ่งของ blueprint

| ID | Scenario |
| --- | --- |
| CT-01 | การจองภายในสต็อกสำเร็จ |
| CT-02 | สต็อกไม่พอ ปฏิเสธทั้งคำขอ |
| CT-03 | การจองพร้อมกันต้อง oversell ไม่ได้ |
| CT-04 | การหมดอายุปล่อย allocation เพียงครั้งเดียว |
| CT-05 | Late payment จัดสรรสต็อกคืนหรือเริ่ม refund |
| CT-06 | Webhook ซ้ำไม่ก่อผลข้างเคียงซ้ำ |
| CT-07 | การ retry ออกบัตรไม่สร้างบัตรซ้ำ |
| CT-08 | Refund timeout และ retry ไม่สร้าง refund เชิงตรรกะซ้ำ |
| CT-09 | Check-in ซ้ำสำเร็จได้เพียงครั้งเดียว |
| CT-10 | Worker lease ที่หมดอายุถูกเรียกคืนได้โดยไม่มีการอัปเดตจาก worker ที่ล้าสมัย |

## 10. CI/CD และการ deploy

GitHub Actions รันสามขั้นตอนที่มี gate เฉพาะ build ที่ผ่านทุกการตรวจคุณภาพเท่านั้นที่ถูกเผยแพร่ไป GHCR และ deploy ไปยัง VPS

*แผนภาพ: CI/CD pipeline — 3 ขั้นตอนทดสอบ แล้ว deploy* ความล้มเหลวในขั้นใดก็ตามหยุดการรันก่อนเผยแพร่ image; health check ที่ล้มเหลว rollback แอปพลิเคชัน ไม่ใช่ฐานข้อมูล

### 10.1 กฎการ deploy

- Image ติดแท็กด้วย commit SHA; ใช้ image digest เพื่อความสมบูรณ์และการ rollback
- Migration รันเป็นขั้นตอนแยกก่อน API และ Worker เริ่ม
- Health check เป็น gate ของการปล่อย; health check ล้มเหลวให้ rollback แอปพลิเคชัน
- ไม่ rollback database migration อัตโนมัติ หากไม่มีกลยุทธ์กู้คืนที่เข้ากันได้อย่างชัดเจน
- การเปลี่ยน schema ทำตาม Expand-and-Contract

## 11. รายการตรวจสอบความพร้อม (Readiness checklist)

23 รายการนี้เป็น PENDING ไม่ได้เปิดสถาปัตยกรรมที่อนุมัติแล้วขึ้นมาใหม่ แต่แต่ละรายการต้องปิดก่อนงานที่ขึ้นกับมัน และไม่มีรายการใดถูกทำเครื่องหมายว่าเสร็จโดยไม่มีหลักฐาน

### 11.1 Platform และการปฏิบัติการ

| รหัส | รายการ |
| --- | --- |
| R-01 | เวอร์ชัน patch ที่แน่นอนของทุก package |
| R-02 | Node.js Docker image digest |
| R-03 | เวอร์ชัน Docker Compose |
| R-04 | เวอร์ชัน pg ที่แน่นอนและความเข้ากันได้กับ Node.js 26 |
| R-05 | PostgreSQL image digest |
| R-06 | Redis image digest |
| R-07 | พารามิเตอร์ Argon2 และการ benchmark |
| R-08 | การเลือก CPU, RAM และดิสก์ของ VPS |
| R-09 | งบหน่วยความจำของ Redis |
| R-10 | Benchmark ของ Redis AOF appendfsync always |
| R-11 | การทดสอบการกู้คืน persistence ของ Redis |
| R-12 | การทดสอบ backup และ restore ของ PostgreSQL |
| R-13 | ทบทวน Admin MFA ก่อนเปิด production สู่สาธารณะ |

### 11.2 ฐานข้อมูล

| รหัส | รายการ |
| --- | --- |
| RDB-01 | ชนิดคอลัมน์ ความยาว ค่าเริ่มต้น และ nullability ที่สมบูรณ์ |
| RDB-02 | SQL DDL สุดท้ายและสเปก migration |
| RDB-03 | การเปลี่ยนสถานะของ webhook และ worker ที่สมบูรณ์ |
| RDB-04 | ตรวจ index ของ foreign key ทั้งหมด |
| RDB-05 | นโยบายการเก็บรักษาและการล้างข้อมูล |
| RDB-06 | ตรวจ composite FK และ unique constraint |
| RDB-07 | ตรวจ query ด้วย EXPLAIN ANALYZE |
| RDB-08 | ทดสอบ inventory concurrency และ invariant ของตัวนับ |
| RDB-09 | ทดสอบ idempotency ของ payment, refund และ webhook |
| RDB-10 | ทดสอบการกู้ lease ของ worker และการป้องกัน worker ที่ล้าสมัย |

## 12. สถานะโครงการและ phase ถัดไป

ผลงานถัดไปคือ "EventPass — Implementation Blueprint v1.0" จะไม่มีโค้ด repository การติดตั้ง package หรือ migration จนกว่าจะได้รับอนุมัติอย่างชัดเจน

### 12.1 สถานะ

| รายการงาน | สถานะ |
| --- | --- |
| Product Requirements (Task 1.1) | APPROVED |
| System Architecture และ ADR (Task 1.2) | APPROVED |
| Database Design (Tasks 1.3.1–1.3.5) | APPROVED |
| Technology Stack (TS-01 – TS-10.10) | APPROVED |
| Implementation Blueprint | ยังไม่เริ่ม — ถัดไป |
| การสร้าง Repository | ยังไม่เริ่ม — พักไว้ |
| SQL DDL, Drizzle schema, migrations | ยังไม่เริ่ม |
| การ implement API และ Worker | ยังไม่เริ่ม |
| Automated tests | ยังไม่เริ่ม |
| Docker, CI/CD, deployment | ยังไม่เริ่ม |

### 12.2 ขั้นตอนงาน Blueprint

1. ประเมิน repository (อ่านอย่างเดียว): โครงสร้าง, source, package.json และ lockfile, config ของ TypeScript, Docker, workflow, config ของ DB, tests, เอกสาร รายงานสิ่งที่มี ขาด ขัดแย้ง นำกลับมาใช้ได้ หรือมาภายหลัง ระบุว่า repository ว่างเมื่อเป็นเช่นนั้น
2. Implementation blueprint: โครงสร้าง repository; ขอบเขต module และทิศทางการพึ่งพา; shared infrastructure; configuration และ env var; การจัดระเบียบ Drizzle schema; SQL migration, การเริ่มต้นฐานข้อมูลและการรัน migration; การเริ่มต้น API และ Worker; การจัดการ error และ logging; authentication; โครงสร้าง test; Docker Compose; CI/CD workflow; ลำดับการ implement การตัดสินใจสำคัญแต่ละข้อระบุว่าทำไม รองรับการตัดสินใจที่อนุมัติข้อใด ทางเลือก ความเสี่ยง และทดสอบอย่างไร
3. สเปกการ implement ฐานข้อมูล: ทั้ง 16 ตาราง พร้อมคอลัมน์ ชนิด PK, FK, composite FK, unique, check, NOT NULL, default, index, partial index, query ของ worker และการจับคู่ query กับ index รายละเอียดที่ยังไม่กำหนดให้ระบุ PROPOSED หรือ OPEN DECISION
4. Testing blueprint: จับคู่ CT-01 – CT-10 กับ unit, integration, API และ concurrency test พร้อมสถานะฐานข้อมูลที่คาดหวัง ผลข้างเคียง และ test ใดต้องใช้ connection แยกกัน
5. ลำดับการ implement: ลำดับที่มีเหตุผลด้านการพึ่งพาเพื่อลดงานซ้ำ พร้อมเกณฑ์การยอมรับ (acceptance criteria) ต่อขั้น

### 12.3 โครงสร้างผลงานที่ต้องส่งมอบ

1. Repository Assessment
2. Architecture and Module Structure
3. Database Implementation Specification
4. API and Worker Design
5. Authentication and Security Design
6. Testing Strategy
7. Docker and CI/CD Design
8. Implementation Sequence
9. Risks and Open Decisions
10. Acceptance Criteria
11. Readiness Checklist

ปิดท้ายด้วย: การตัดสินใจที่อนุมัติแล้ว การตัดสินใจที่ยังต้องการการอนุมัติ งานตรวจสอบทางเทคนิค และงานถัดไปที่แนะนำ

### 12.4 กฎการทำงาน

1. ไม่เขียนโค้ด; ไม่สร้าง แก้ไข ลบ หรือเปลี่ยนชื่อไฟล์โครงการ
2. ไม่ติดตั้ง package และไม่รัน database migration
3. Business logic, สถาปัตยกรรม และเทคโนโลยีที่อนุมัติแล้วคงเดิม เว้นแต่การเปลี่ยนที่มีเหตุผลได้รับอนุมัติ
4. ไม่สมมติความต้องการ; ติดป้ายทุกอย่างเป็น APPROVED, PROPOSED, OPEN DECISION หรือ PENDING
5. แสดงความขัดแย้งกับการตัดสินใจก่อนหน้า แทนการแก้ไขเงียบ ๆ
6. ระบุความเสี่ยงทางเทคนิคอย่างตรงไปตรงมา; เลือกวิธีที่เรียบง่ายและบำรุงรักษาง่าย
7. คง Modular Monolith, PostgreSQL เป็น source of truth และขอบเขต module ที่ชัดเจน
8. ห้ามอ้างว่า test หรือการตรวจความเข้ากันได้ผ่าน เว้นแต่รันจริง

การตัดสินใจสำคัญวิเคราะห์ผ่าน: input, เงื่อนไข, การประมวลผล, output, กรณีปกติ, กรณีขอบเขต, กรณีล้มเหลว และกรณี concurrency
