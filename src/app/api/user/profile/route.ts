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

    const profile = await userDbService.getUserProfile(targetUserId);
    const isOwnerOrAdmin = user ? user.id === targetUserId || user.role === 'admin' : false;
    // บัญชีที่ยังไม่อนุมัติ/ถูกปฏิเสธ — คนอื่นเปิดดูไม่ได้ (เดิมเห็นชื่อ รุ่น จังหวัด สถานะได้)
    if (!profile || (profile.status !== 'approved' && !isOwnerOrAdmin)) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลผู้ใช้' }, { status: 404 });
    }
    let unified = null;
    try {
      unified = await alumniAggregator.getUnifiedProfileById(targetUserId, user);
    } catch (err) {
      // ข้อมูลจากระบบมหาวิทยาลัยเป็นข้อมูลเสริม ไม่ควรทำให้โปรไฟล์ local ล่มทั้งชุด
      console.error('[API /api/user/profile] Alumni aggregator unavailable:', err);
    }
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

    // ชื่อ/ชื่อเล่น/คำแนะนำตัว แสดงในหนังสือรุ่นและแผนที่ให้ทุกคนเห็น — ตรวจคำต้องห้ามแบบเดียวกับโพสต์
    const publicTexts = [body?.name, body?.nickname, body?.bio, body?.position, body?.company].filter(
      (t): t is string => typeof t === 'string' && t.trim().length > 0
    );
    const banned = publicTexts.length ? await findBannedWords(publicTexts) : [];
    if (banned.length > 0) return bannedWordsResponse(banned, 'ข้อมูลโปรไฟล์');

    await userDbService.updateProfile(userId, body);

    return NextResponse.json({ success: true, userId });
  } catch (err: any) {
    console.error('[API PUT /api/user/profile] Error:', err);
    // ข้อมูลผิดรูปแบบจาก updateProfile (เช่น สถานะ/ปีจบ) = 400 พร้อมข้อความ ที่เหลือซ่อนรายละเอียด
    const isValidationError = /ไม่ถูกต้อง|ต้องเป็น|ต้องไม่|กรุณากรอก/.test(err?.message || '');
    return NextResponse.json(
      { error: isValidationError ? err.message : publicErrorMessage(err) },
      { status: isValidationError ? 400 : 500 }
    );
  }
}
