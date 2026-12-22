import { getCurrentUser } from '@/lib/auth';
import { publicErrorMessage } from '@/lib/api-error';
import { bannedWordsResponse, findBannedWords } from '@/lib/content-filter';
import { redactPrivateFields, userDbService } from '@/modules/profile/services/user.service';
import { alumniAggregator } from '@/services/aggregator/alumni.aggregator';
import { NextResponse } from 'next/server';

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    const { searchParams } = new URL(req.url);
    const requestedId = searchParams.get('id');

    const targetUserId = requestedId ? parseInt(requestedId, 10) : user?.id;
    if (!targetUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // ข้อมูลเสริมจากระบบมหาวิทยาลัยไม่ขึ้นกับผลด้านล่าง → เริ่มพร้อมกัน (เดิมรอโปรไฟล์เสร็จก่อนค่อยเริ่ม)
    // .catch ไว้เลย: ถ้าตอบ 404 ไปก่อน promise นี้จะไม่ถูกใช้และต้องไม่กลายเป็น unhandled rejection
    const unifiedPromise = alumniAggregator.getUnifiedProfileById(targetUserId, user).catch((err) => {
      // ข้อมูลจากระบบมหาวิทยาลัยเป็นข้อมูลเสริม ไม่ควรทำให้โปรไฟล์ local ล่มทั้งชุด
      console.error('[API /api/user/profile] Alumni aggregator unavailable:', err);
      return null;
    });
    const profile = await userDbService.getUserProfile(targetUserId);
    const isOwnerOrAdmin = user ? user.id === targetUserId || user.role === 'admin' : false;
    // บัญชีที่ยังไม่อนุมัติ/ถูกปฏิเสธ — คนอื่นเปิดดูไม่ได้ (เดิมเห็นชื่อ รุ่น จังหวัด สถานะได้)
    if (!profile || (profile.status !== 'approved' && !isOwnerOrAdmin)) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลผู้ใช้' }, { status: 404 });
    }
    const unified = await unifiedPromise;
    const isOwner = user ? user.id === targetUserId : false;

    const merged = {
      ...unified,
      ...profile,
      id: targetUserId,
      role: profile?.role || (isOwner ? user?.role : 'alumni'),
      isOwner,
    };

    // คนอื่นเห็นเฉพาะฟิลด์ที่เจ้าของเปิดไว้ (เจ้าของและแอดมินเห็นครบ)
    // ไม่พบในระบบ local = ไม่มีการตั้งค่า → ปิดทั้งหมด
    const canSeeAll = isOwner || user?.role === 'admin';
    const body = canSeeAll
      ? merged
      : redactPrivateFields(merged, {
          showEmail: Boolean(profile?.showEmail),
          showBirthDate: Boolean(profile?.showBirthDate),
          showStudentId: Boolean(profile?.showStudentId),
          showFacebook: Boolean(profile?.showFacebook),
          showLineId: Boolean(profile?.showLineId),
        });

    return NextResponse.json(body);
  } catch (err: any) {
    console.error('[API /api/user/profile] Error:', err);
    return NextResponse.json({ error: publicErrorMessage(err, 'ไม่สามารถโหลดข้อมูลผู้ใช้ได้') }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const body = await req.json();
    const userId = user.id;

    // คำไม่เหมาะสมในข้อมูลที่สมาชิกคนอื่นมองเห็น — ฟอร์มแก้โปรไฟล์แสดง pop-up พร้อมรายการคำ
    const textFields = [body.name, body.nickname, body.company, body.position, body.bio].filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    );
    if (textFields.length > 0) {
      const banned = await findBannedWords(textFields);
      if (banned.length > 0) return bannedWordsResponse(banned, 'ข้อมูลโปรไฟล์');
    }

    await userDbService.updateProfile(userId, body);

    return NextResponse.json({ success: true, userId });
  } catch (err: any) {
    console.error('[API PUT /api/user/profile] Error:', err);
    // ข้อความภาษาไทยที่ updateProfile ตั้งใจ throw (ความยาวเกิน, เบอร์โทร/LINE ผิดรูปแบบ ฯลฯ) = 400
    // ที่เหลือ (error ของ DB/บั๊ก) publicErrorMessage ซ่อนรายละเอียดให้แล้ว = 500
    // เดิมเช็กด้วย regex /ไม่ถูกต้อง|ต้องเป็น/ ทำให้ "...ต้องไม่เกิน N ตัวอักษร" กลายเป็น 500
    const message = publicErrorMessage(err);
    const isValidationError = message === err?.message;
    return NextResponse.json({ error: message }, { status: isValidationError ? 400 : 500 });
  }
}
