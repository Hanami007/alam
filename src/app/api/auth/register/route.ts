import { pool } from '@/lib/db';
import { CACHE_KEYS, invalidateCache } from '@/lib/server-cache';
import { notificationDbService } from '@/modules/notifications/services/notification.service';
import { hashPassword } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { checkLength } from '@/lib/field-limits';
import { canSelfGraduate, checkStudentId } from '@/lib/student-id';
import { normalizePhone } from '@/lib/phone';
import { normalizeFacebook, normalizeLineId } from '@/lib/contact-fields';
import { bannedWordsResponse, findBannedWords } from '@/lib/content-filter';
import { saveOwnAvatar } from '@/lib/upload-storage';
import { avatarUploadError } from '@/lib/avatar-policy';
import { rosterService } from '@/modules/admin/services/roster.service';
import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      studentId,
      name,
      email,
      password,
      // generationOptionId / admissionYear จาก client ไม่ใช้แล้ว — คำนวณจากรหัสนักศึกษาฝั่ง server เสมอ
      provinceOptionId,
      // ใช้แค่กรณีปี 5 ขึ้นไปที่ติ๊ก "ยังเรียนอยู่" — นอกนั้นตัดสินจากรหัสนักศึกษา (ดู actualStatus)
      studentStatus,
      showHometownOnMap = true,
      company,
      position,
      careerOptionId,
      workProvinceId,
      showWorkplaceOnMap = true,
      bio,
      consentPdpa,
      consentTerms,
      consentVerification,
      consentYearbook = true,
      consentCommunications = true,
      birthDate,
    } = body;

    // ตรวจสอบความยินยอมที่จำเป็น
    if (!consentPdpa || !consentTerms || !consentVerification) {
      return NextResponse.json(
        { error: 'กรุณายอมรับข้อกำหนด นโยบายความเป็นส่วนตัว (PDPA) และการยินยอมตรวจสอบตัวตนก่อนลงทะเบียน' },
        { status: 400 }
      );
    }

    // ตรวจสอบฟิลด์ที่จำเป็น
    if (!studentId || !name || !email || !password || !provinceOptionId) {
      return NextResponse.json(
        { error: 'กรุณากรอกข้อมูลที่จำเป็นให้ครบถ้วน' },
        { status: 400 }
      );
    }

    // รูปโปรไฟล์บังคับ (อัปโหลดเองเท่านั้น) — ตรวจเร็วตรงนี้ก่อนขั้นที่เขียน DB (สร้างรุ่นใหม่ด้านล่าง)
    // ส่วนการบันทึกไฟล์จริงทำทีหลังตรวจซ้ำ ไม่ให้เหลือไฟล์ค้างเมื่อสมัครไม่ผ่าน
    const avatarError = avatarUploadError(body.avatarUrl || body.avatar_url);
    if (avatarError) {
      return NextResponse.json({ error: avatarError }, { status: 400 });
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร' },
        { status: 400 }
      );
    }

    const trimmedStudentId = String(studentId).trim();
    const trimmedEmail = String(email).trim().toLowerCase();

    // รับรหัสนักศึกษาได้ทั้ง 8 หลัก (ระบบเดิม ปีเข้า 2537–2548) และ 10 หลัก (YY04101xxx) — กติกาดู src/lib/student-id.ts
    const idCheck = checkStudentId(trimmedStudentId);
    if (!idCheck.ok) {
      return NextResponse.json({ error: idCheck.reason }, { status: 400 });
    }
    const parsedId = idCheck.parsed;

    const lengthError =
      checkLength(name, 'name', 'ชื่อ-นามสกุล') ||
      checkLength(email, 'email', 'อีเมล') ||
      checkLength(company, 'company', 'ชื่อบริษัท/องค์กร') ||
      checkLength(position, 'position', 'ตำแหน่งงาน') ||
      checkLength(bio, 'bio', 'คำแนะนำตัว');
    if (lengthError) {
      return NextResponse.json({ error: lengthError }, { status: 400 });
    }

    // ช่องทางติดต่อ: ตรวจทั้งความยาวและรูปแบบ (กันข้อความยาว/ขยะยัดลง DB ผ่านช่องเหล่านี้)
    const facebook = normalizeFacebook(body.facebookUrl);
    const line = normalizeLineId(body.lineId);
    // เบอร์โทร: สำหรับแอดมินติดต่อเท่านั้น ไม่เปิดเผยต่อสมาชิกคนอื่น
    // ต้องตรวจก่อนขั้นที่เขียน DB (สร้างรุ่นใหม่ด้านล่าง) — เดิมตรวจทีหลัง คำขอที่เบอร์ผิดจึงสร้างรุ่นค้างไว้ได้
    const phone = normalizePhone(body.phone);
    // บังคับกรอกเบอร์โทรตอนสมัครทุกคน (หน้าสมัครบังคับด้วย แต่ต้องตรวจซ้ำที่นี่ กันส่งตรงมาที่ API)
    if (!phone.error && !phone.value) {
      return NextResponse.json({ error: 'กรุณากรอกเบอร์โทรศัพท์' }, { status: 400 });
    }
    const contactError = facebook.error || line.error || phone.error;
    if (contactError) {
      return NextResponse.json({ error: contactError }, { status: 400 });
    }

    // คำไม่เหมาะสมในข้อมูลที่สมาชิกคนอื่นมองเห็น — หน้าสมัครแสดง pop-up พร้อมรายการคำ
    const bannedInProfile = await findBannedWords([name, body.nickname, company, position, bio].filter(Boolean));
    if (bannedInProfile.length > 0) {
      return bannedWordsResponse(bannedInProfile, 'ข้อมูลโปรไฟล์');
    }
    // ตรวจสอบความซ้ำซ้อนของ student_id และ email
    const { rows: existing } = await pool.query(
      `SELECT id, student_id, email FROM ms_users WHERE student_id = $1 OR email = $2`,
      [trimmedStudentId, trimmedEmail]
    );

    if (existing.length > 0) {
      const match = existing[0];
      if (match.student_id === trimmedStudentId) {
        return NextResponse.json(
          { error: 'รหัสนักศึกษานี้ได้ลงทะเบียนในระบบแล้ว' },
          { status: 409 }
        );
      }
      if (match.email === trimmedEmail) {
        return NextResponse.json(
          { error: 'อีเมลนี้ได้ลงทะเบียนในระบบแล้ว' },
          { status: 409 }
        );
      }
    }

    // เข้ารหัสรหัสผ่าน
    const passwordHash = await hashPassword(password);

    // คำนวณรุ่นอัตโนมัติจากรหัสนักศึกษา — เซิร์ฟเวอร์คำนวณเองเสมอ ไม่เชื่อ generationOptionId จาก client
    // (10 หลัก: 66xxxxxxxx → รุ่น 29, 8 หลัก: 47xxxxxx → รุ่น 30)
    const genNumber = parsedId.generationNumber;
    const genCode = `gen-${genNumber}`;
    let resolvedGenerationId: number;
    const { rows: autoGenRows } = await pool.query(
      `SELECT id FROM ms_generations WHERE code = $1 LIMIT 1`,
      [genCode]
    );
    if (autoGenRows.length > 0) {
      resolvedGenerationId = autoGenRows[0].id;
    } else {
      // ยังไม่มีตัวเลือกรุ่นนี้ในระบบ (เช่นรุ่นใหม่ที่ยังไม่เคยมีใครสมัครมาก่อน) — สร้างให้เองทันที
      // แทนที่จะปล่อยให้สมัครไม่ได้แล้วต้องรอโปรแกรมเมอร์มา insert เพิ่มด้วยมือทุกปีไปตลอดกาล
      // ON CONFLICT กันแถวซ้ำกรณีมีคนรุ่นเดียวกันสมัครพร้อมกันหลายคน (race condition)
      const { rows: createdGenRows } = await pool.query(
        `INSERT INTO ms_generations (code, label, gen_number, entry_year_be, student_id_prefix, year_start, year_end)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code
         RETURNING id`,
        [
          genCode,
          `รุ่น ${genNumber}`,
          genNumber,
          parsedId.entryYearBE,
          String(genNumber + 37),
          parsedId.entryYearBE - 543,
          parsedId.entryYearBE - 543 + 4,
        ]
      );
      resolvedGenerationId = createdGenRows[0].id;
      invalidateCache(CACHE_KEYS.generations); // รุ่นใหม่ต้องขึ้นในตัวเลือกทันที
    }

    // ปีเข้าศึกษา/ปีจบ คำนวณจากรุ่น (ไม่ใช่ 2500 + 2 หลักแรก ซึ่งผิดกับรหัส 8 หลัก) — ใช้แสดงผลเท่านั้น
    const parsedAdmissionYear = parsedId.entryYearBE;
    const expectedGradYear = parsedId.expectedGraduationYearBE;
    // สถานะตัดสินจากรหัสนักศึกษา ไม่เชื่อค่าที่หน้าเว็บส่งมา (ผู้ใช้ไม่ต้องเลือกเอง — ตัดสินใจ 15 ธ.ค. 2569)
    //   - รหัส 8 หลัก (ระบบเดิม) = ศิษย์เก่าเสมอ
    //   - 10 หลัก ปี 1–4 = ศิษย์ปัจจุบัน (เป็นศิษย์เก่าไม่ได้)
    //   - 10 หลัก ปี 5 ขึ้นไป = ศิษย์เก่า เว้นแต่ติ๊ก "ยังเรียนอยู่" (เรียนเกิน 4 ปี) — กติกาเดียวกับปุ่ม "ฉันจบการศึกษาแล้ว"
    //   - มีรายชื่อทางการ (แอดมินนำเข้าจาก PDF edu.mju.ac.th) → ใช้สถานะตามรายชื่อแทนการเดาจากปี (ดู roster.service.ts)
    const guessedStatus =
      parsedId.length === 8
        ? 'alumni'
        : !canSelfGraduate(parsedId.entryYearBE)
          ? 'studying'
          : studentStatus === 'studying'
            ? 'studying'
            : 'alumni';
    const roster = await rosterService.lookup(parsedId.studentId, parsedId.entryYearBE);
    const actualStatus = roster.status ?? guessedStatus;

    // ที่ทำงาน — ศิษย์เก่าต้องกรอก ศิษย์ปัจจุบันกรอกได้ถ้ามี (ฝึกงาน/พาร์ทไทม์)
    // ไม่ได้กรอกที่ทำงาน = ไม่มีจังหวัดที่ทำงาน (เดิมใส่จังหวัดภูมิลำเนาแทน ทำให้ไปโผล่บนแผนที่ที่ทำงาน)
    const cleanCompany = company ? String(company).trim() || null : null;
    const cleanPosition = position ? String(position).trim() || null : null;
    const hasWork = Boolean(cleanCompany || cleanPosition);
    const parsedCareerId = hasWork && careerOptionId ? parseInt(String(careerOptionId), 10) : null;
    const parsedWorkProvinceId = !hasWork
      ? null
      : workProvinceId
        ? parseInt(String(workProvinceId), 10)
        : parseInt(provinceOptionId, 10);
    const cleanBio = bio ? String(bio).trim() : null;
    // รูปโปรไฟล์บังคับ และต้องอัปโหลดจากเครื่องเท่านั้น (data URL) → บันทึกเป็นไฟล์ แล้วเก็บแค่ path ลง DB
    // ไม่รับรูปตัวเลือก/ลิงก์ภายนอกอีกแล้ว — ดู src/lib/avatar-policy.ts
    let cleanAvatarUrl: string;
    try {
      cleanAvatarUrl = await saveOwnAvatar(body.avatarUrl || body.avatar_url);
    } catch (e: any) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    const cleanBirthDate = birthDate ? String(birthDate).trim() : null;
    const cleanFacebookUrl = facebook.value;
    const cleanLineId = line.value;
    const isMentorship = Boolean(body.isAvailableForMentorship || body.is_available_for_mentorship);
    const showHometown = body.showHometownOnMap !== undefined ? Boolean(body.showHometownOnMap) : true;
    const showWorkplace = hasWork && (body.showWorkplaceOnMap !== undefined ? Boolean(body.showWorkplaceOnMap) : true);
    // การแสดงข้อมูลส่วนตัวรายฟิลด์ (ไอคอนเขียว/แดงในหน้าสมัคร) — ไม่ส่งมา = ปิด
    const showEmail = Boolean(body.showEmail);
    const showBirthDate = Boolean(body.showBirthDate);
    const showStudentIdFlag = Boolean(body.showStudentId);
    const showFacebook = Boolean(body.showFacebook);
    const showLineId = Boolean(body.showLineId);
    const showContactOnMap = showFacebook || showLineId;

    // บันทึกลงฐานข้อมูล users ด้วยสถานะ pending — ต้องให้เพื่อนร่วมรุ่นหรือแอดมินยืนยันตัวตนก่อน
    // (เดิมให้ approved ทันที ใครก็กรอกรหัสนักศึกษาของคนอื่นแล้วเข้าระบบได้เลย)
    const { rows: newUserRows } = await pool.query(
      `INSERT INTO ms_users (
        student_id,
        name,
        email,
        password_hash,
        avatar_url,
        generation_id,
        hometown_location_id,
        show_hometown_on_map,
        student_status,
        admission_year,
        expected_graduation_year,
        company,
        position,
        career_type_id,
        work_location_id,
        show_workplace_on_map,
        bio,
        is_available_for_mentorship,
        birth_date,
        facebook_url,
        line_id,
        show_email,
        show_birth_date,
        show_student_id,
        show_facebook,
        show_line_id,
        show_contact_on_map,
        yearbook_published,
        phone,
        role,
        status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21,
                $22, $23, $24, $25, $26, $27, $28, $29, 'alumni', 'pending')
      RETURNING id, student_id, name, email, student_status, generation_id, hometown_location_id, status`,
      [
        trimmedStudentId,
        name.trim(),
        trimmedEmail,
        passwordHash,
        cleanAvatarUrl,
        resolvedGenerationId,
        parseInt(provinceOptionId, 10),
        showHometown,
        actualStatus,
        parsedAdmissionYear,
        expectedGradYear,
        cleanCompany,
        cleanPosition,
        parsedCareerId,
        parsedWorkProvinceId,
        showWorkplace,
        cleanBio,
        isMentorship,
        cleanBirthDate,
        cleanFacebookUrl,
        cleanLineId,
        showEmail,
        showBirthDate,
        showStudentIdFlag,
        showFacebook,
        showLineId,
        showContactOnMap,
        // กรอก Bio มาตอนสมัคร = ตั้งใจให้แสดงในหนังสือรุ่น (หนังสือรุ่นแสดงเฉพาะบัญชีที่อนุมัติแล้ว)
        Boolean(cleanBio),
        phone.value,
      ]
    );

    const newUser = newUserRows[0];

    // ดึงชื่อรุ่นสำหรับข้อความแจ้งเตือน
    const { rows: genRows } = await pool.query(
      `SELECT label FROM ms_generations WHERE id = $1`,
      [newUser.generation_id]
    );
    const genLabel = genRows[0]?.label;

    // 1. ส่ง Notification แจ้งเตือนไปยัง Admin
    try {
      await notificationDbService.notifyAdminNewRegistration(newUser.id, newUser.name, genLabel);
    } catch (e) {
      console.error('[Register] Error notifying admin:', e);
    }

    // 2. ส่ง Notification แจ้งเตือนไปยังเพื่อนร่วมรุ่นที่อนุมัติแล้ว
    try {
      await notificationDbService.notifyBatchmatesNewRegistration(
        newUser.generation_id,
        newUser.id,
        newUser.name,
        newUser.student_id
      );
    } catch (e) {
      console.error('[Register] Error notifying batchmates:', e);
    }

    // 3. บันทึกประวัติความยินยอม (Consent Audit Trail)
    try {
      await pool.query(
        `INSERT INTO tr_audit_logs (actor_id, action, target_type, target_id, metadata)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          newUser.id,
          'register_consent',
          'user',
          newUser.id,
          JSON.stringify({
            consentPdpa: Boolean(consentPdpa),
            consentTerms: Boolean(consentTerms),
            consentVerification: Boolean(consentVerification),
            consentYearbook: Boolean(consentYearbook),
            consentCommunications: Boolean(consentCommunications),
            showHometownOnMap: Boolean(showHometownOnMap),
            showWorkplaceOnMap: Boolean(showWorkplaceOnMap),
            agreedAt: new Date().toISOString(),
          }),
        ]
      );
    } catch (e) {
      console.error('[Register] Error recording consent audit log:', e);
    }

    // ไม่สร้าง session ให้อัตโนมัติ — บัญชียัง pending อยู่ ต้องรอเพื่อนร่วมรุ่น/แอดมินยืนยันก่อน
    // แล้วค่อยล็อกอินเองที่หน้า /login (login route ปฏิเสธบัญชี pending อยู่แล้ว)
    return NextResponse.json({
      success: true,
      message: 'สมัครสมาชิกสำเร็จ! กรุณารอเพื่อนร่วมรุ่นหรือผู้ดูแลระบบยืนยันตัวตน แล้วจึงเข้าสู่ระบบ',
      user: {
        id: newUser.id,
        name: newUser.name,
        studentId: newUser.student_id,
        email: newUser.email,
        status: newUser.status,
        studentStatus: newUser.student_status,
      },
    });
  } catch (err: any) {
    console.error('[API /api/auth/register] Error:', err);
    return NextResponse.json(
      { error: publicErrorMessage(err, 'เกิดข้อผิดพลาดในการลงทะเบียน') },
      { status: 500 }
    );
  }
}
