'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { LocationPicker } from '@/components/ui/location-picker';
import { PrivacyToggle } from '@/components/ui/privacy-toggle';
import { DatePicker } from '@/components/ui/date-picker';
import { SelectMenu } from '@/components/ui/select-menu';
import { Badge, Button, IconTile, buttonClass, cx, inputClass, type TileTone } from '@/components/ui/primitives';
import { FacebookIcon, LineIcon } from '@/components/ui/brand-icons';
import { FIELD_LIMITS } from '@/lib/field-limits';
import { formatPhoneInput, normalizePhone, PHONE_INPUT_MAX_LENGTH } from '@/lib/phone';
import { normalizeFacebook, normalizeLineId } from '@/lib/contact-fields';
import { ContentWarningModal, toContentWarning, type ContentWarning } from '@/components/ui/content-warning-modal';
import { resizeImageToDataUrl } from '@/lib/image-resize';
import { canSelfGraduate, checkStudentId, parseStudentId, studyYearOf } from '@/lib/student-id';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Briefcase,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Info,
  Landmark,
  MessageCircle,
  ShieldCheck,
  Smile,
  Sparkles,
  Upload,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { ModalPortal } from '@/components/ui/modal-portal';
import { DEFAULT_AVATAR } from '@/lib/default-avatar';
import { AVATAR_REQUIRED_MESSAGE } from '@/lib/avatar-policy';
import { RESEARCH_NOTICE_TEXT } from '@/modules/research/research-notice';

// การ์ดหลักของหน้าสมัคร: ขอบไล่สี + เงาลอย (แบบเดียวกับหน้าเข้าสู่ระบบ)
const entryCardClass = 'rounded-2xl border-brand shadow-pop';

export default function RegisterPage() {
  // Options from API
  const [generations, setGenerations] = useState<any[]>([]);
  const [provinces, setProvinces] = useState<any[]>([]);
  const [careerTypes, setCareerTypes] = useState<any[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);

  // Form Fields
  const [name, setName] = useState('');
  // รหัสนักศึกษา: ระบบดูจากจำนวนหลักเอง (ไม่มีปุ่มเลือกรูปแบบ — ตามที่อาจารย์แนะนำ)
  //   8 หลัก  = รหัสระบบเดิม → ศิษย์เก่าเสมอ
  //   10 หลัก = รหัสปัจจุบัน → คำนวณรุ่น/สถานะตามกฎ 4 ปี
  //   จำนวนอื่น → แจ้งให้ใส่ 8 หรือ 10 หลัก
  const [studentId, setStudentId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [studentStatus, setStudentStatus] = useState<'studying' | 'alumni'>('studying');
  const [generationOptionId, setGenerationOptionId] = useState<string>('');
  const [provinceOptionId, setProvinceOptionId] = useState<string>('');
  const [admissionYear, setAdmissionYear] = useState<string>('2566');
  const [autoMatchedGen, setAutoMatchedGen] = useState<any | null>(null);
  const [birthDate, setBirthDate] = useState<string>('');

  // Alumni Specific Fields
  const [company, setCompany] = useState('');
  const [position, setPosition] = useState('');
  const [careerOptionId, setCareerOptionId] = useState<string>('');
  const [workProvinceId, setWorkProvinceId] = useState<string>('');
  const [bio, setBio] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [lineId, setLineId] = useState('');
  const [phone, setPhone] = useState('');

  // Profile & Mentorship (ข้อมูลจำเป็นสำหรับแสดงในหน้าเว็บ)
  // รูปโปรไฟล์บังคับ และต้องอัปโหลดรูปตัวเองจากเครื่องเท่านั้น (เลิกรูปตัวเลือก/วางลิงก์ — src/lib/avatar-policy.ts)
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [avatarError, setAvatarError] = useState<string | null>(null);
  // ให้คำแนะนำรุ่นน้อง: ปิดเป็นค่าเริ่มต้น ให้ผู้สมัครเลือกเปิดเอง (เปิดแล้วรุ่นน้องติดต่อได้ จึงไม่ควรเปิดให้ล่วงหน้า)
  // มีผลกับคนสมัครใหม่เท่านั้น — สมาชิกเดิมไม่ถูกแตะ (ตัดสินใจตอนปรับดีไซน์ 24 ธ.ค. 2569)
  const [isAvailableForMentorship, setIsAvailableForMentorship] = useState<boolean>(false);

  // การแสดงข้อมูลส่วนตัวรายฟิลด์ (สวิตช์ "แสดง" = สมาชิกคนอื่นเห็น, "ซ่อน" = เห็นเฉพาะตัวเองและผู้ดูแลระบบ)
  // อีเมล รหัสนักศึกษา วันเกิด ซ่อนเป็นค่าเริ่มต้น (PDPA: ไม่เปิดข้อมูลส่วนตัวให้ล่วงหน้า — วันเกิดซ่อนตั้งแต่ปรับดีไซน์ 24 ธ.ค. 2569,
  // ผู้ใช้ยืนยันอีกครั้ง 28 ธ.ค. 2569 · วิดเจ็ตอวยพรหน้าฟีดยังแสดงวัน/เดือนเกิดโดยไม่ขึ้นกับตัวเลือกนี้)
  // Facebook/LINE เปิดเป็นค่าเริ่มต้น (กรอกไว้ให้เพื่อนติดต่อ — เดิมซ่อนเป็นค่าเริ่มต้น กรอกแล้วไม่มีใครเห็น ผู้ใช้เลือกให้เปิด 15 ธ.ค. 2569)
  // ไม่ยินยอมเผยแพร่ในเครือข่าย (consentPublicNetwork) = ไม่ส่งช่องทางติดต่อไปแสดง ดูตอนส่งฟอร์ม
  const [fieldVisibility, setFieldVisibility] = useState({
    showEmail: false,
    showStudentId: false,
    showBirthDate: false,
    showFacebook: true,
    showLineId: true,
  });
  const setVisibility = (key: keyof typeof fieldVisibility) => (next: boolean) =>
    setFieldVisibility((prev) => ({ ...prev, [key]: next }));

  // Consents & Agreements (ข้อกำหนดและความยินยอม)
  const [consentPdpa, setConsentPdpa] = useState(false); // Required
  const [consentTerms, setConsentTerms] = useState(false); // Required
  const [consentVerification, setConsentVerification] = useState(false); // Required
  // รวม 4 ตัวเลือกเดิม (Yearbook, Hometown Map, Workplace Map, Communications) เป็น 1 ตัวเลือก
  // ไม่ติ๊กไว้ล่วงหน้า (PDPA: ความยินยอมต้องมาจากการกระทำของเจ้าของข้อมูล) — มีผลกับคนสมัครใหม่เท่านั้น
  const [consentPublicNetwork, setConsentPublicNetwork] = useState(false);

  // Policy Details Modal State
  const [activeModal, setActiveModal] = useState<'pdpa' | 'terms' | 'verification' | null>(null);
  // หน้าสรุปข้อมูลก่อนส่ง (ตรวจฟอร์มผ่านแล้วจึงเปิด ปุ่มยืนยันในหน้านี้เป็นตัวส่งจริง)
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const [contentWarning, setContentWarning] = useState<ContentWarning | null>(null);
  const [successData, setSuccessData] = useState<any | null>(null);

  useEffect(() => {
    async function loadOptions() {
      try {
        setLoadingOptions(true);
        const res = await fetch('/api/lookup/register-data');
        const data = await res.json().catch(() => null);
        if (res.ok && data) {
          setGenerations(data.generations || []);
          setProvinces(data.provinces || []);
          setCareerTypes(data.careerTypes || []);

          if (data.generations?.length > 0) {
            const gen29 = data.generations.find((g: any) => g.code === 'gen-29' || g.label === 'รุ่น 29');
            setGenerationOptionId(String(gen29 ? gen29.id : data.generations[0].id));
          }
          if (data.provinces?.length > 0) {
            const cnx = data.provinces.find((p: any) => p.label === 'เชียงใหม่');
            const defaultProvId = String(cnx ? cnx.id : data.provinces[0].id);
            setProvinceOptionId(defaultProvId);
            setWorkProvinceId(defaultProvId);
          }
          if (data.careerTypes?.length > 0) {
            setCareerOptionId(String(data.careerTypes[0].id));
          }
        }
      } catch (err) {
        console.error('Error fetching register options:', err);
      } finally {
        setLoadingOptions(false);
      }
    }
    loadOptions();
  }, []);

  // เมื่อผู้ใช้พิมพ์รหัสนักศึกษาครบ 8 หลัก (ระบบเดิม) หรือ 10 หลัก: ตรวจรูปแบบและคำนวณรุ่นอัตโนมัติ
  // กติกาตรวจกับรายชื่อจริงของ มจ. แล้ว ดู src/lib/student-id.ts (รุ่น = 2 หลักแรก − 37 ทั้ง 2 แบบ)
  // ระหว่างพิมพ์รหัส 10 หลักได้ 8 หลัก ปีเข้าจะใหม่เกินรหัส 8 หลัก ระบบจึงบอกให้พิมพ์ต่อ ไม่ตีความเป็นรหัสเดิม
  function handleStudentIdChange(val: string) {
    const cleaned = val.replace(/[^0-9]/g, '').slice(0, 10);
    setStudentId(cleaned);

    const parsed = parseStudentId(cleaned);
    if (parsed) {
      const prefix = parsed.prefix;
      const calculatedGenNumber = parsed.generationNumber;
      const yearBE = parsed.entryYearBE;

      setAdmissionYear(String(yearBE));

      // ตรวจสถานะจากรหัสเอง ผู้ใช้ไม่ต้องเลือก: รหัส 8 หลัก (ระบบเดิม) = ศิษย์เก่าเสมอ
      // 10 หลัก: รุ่นขึ้นปี 5 แล้ว = ศิษย์เก่า (กติกาเดียวกับปุ่ม "ฉันจบการศึกษาแล้ว") ปี 1–4 = ศิษย์ปัจจุบัน
      setStudentStatus(parsed.length === 8 || canSelfGraduate(yearBE) ? 'alumni' : 'studying');

      // แสดงรหัสรูปแบบไหนให้ผู้ใช้เห็น (8 หลักกับ 10 หลักให้รุ่นต่างกันแม้ 2 หลักแรกเหมือนกัน)
      const idFormat = `${parsed.length} หลัก`;
      {
        if (generations.length > 0) {
          const matched = generations.find(
            (g: any) =>
              g.extra?.gen_number === calculatedGenNumber ||
              g.code === `gen-${calculatedGenNumber}` ||
              g.label === `รุ่น ${calculatedGenNumber}`
          );
          if (matched) {
            setGenerationOptionId(String(matched.id));
            setAutoMatchedGen({
              genNumber: calculatedGenNumber,
              label: matched.label,
              yearBE,
              prefix,
              idFormat,
              isNew: false,
            });
            return;
          }

          // ยังไม่มีตัวเลือกรุ่นนี้ในระบบ (รุ่นใหม่ที่ยังไม่เคยมีใครสมัครมาก่อน) — เซิร์ฟเวอร์จะสร้าง
          // ตัวเลือกรุ่นนี้ให้อัตโนมัติตอนบันทึกอยู่แล้ว (ดู /api/auth/register) ไม่ต้องรอแอดมิน/โปรแกรมเมอร์
          // มาเพิ่มให้ก่อน แค่ตั้งค่า generationOptionId เป็นค่าจำลองไว้ให้ผ่านการตรวจสอบฟอร์ม เพราะ
          // เซิร์ฟเวอร์จะคำนวณรุ่นจากรหัสนักศึกษาทับค่านี้อยู่แล้วเสมอเมื่อรูปแบบรหัสถูกต้อง
          setGenerationOptionId(`new-${calculatedGenNumber}`);
          setAutoMatchedGen({
            genNumber: calculatedGenNumber,
            label: `รุ่น ${calculatedGenNumber}`,
            yearBE,
            prefix,
            idFormat,
            isNew: true,
          });
          return;
        }
        // รายการรุ่นยังโหลดไม่เสร็จ — เดี๋ยว useEffect ด้านล่างจะคำนวณซ้ำให้เองทันทีที่โหลดเสร็จ
      }
    }
    setGenerationOptionId('');
    setAutoMatchedGen(null);
  }

  // ข้อความใต้ช่องรหัสนักศึกษา (คำนวณจากสิ่งที่พิมพ์ ไม่ต้องเก็บ state)
  const idCheck = studentId.length > 0 ? checkStudentId(studentId) : null;
  const studentIdHint: { tone: 'warn' | 'info'; text: string } | null = !idCheck
    ? null
    : !idCheck.ok
      ? // กำลังพิมพ์ไม่ครบ = คำแนะนำ (ไม่ใช่ข้อความผิดพลาดสีแดง)
        { tone: idCheck.typing ? 'info' : 'warn', text: idCheck.reason }
      : idCheck.parsed.length === 8
        ? { tone: 'info', text: 'รหัส 8 หลัก = รหัสระบบเดิม (ปีเข้า 2537–2548) ระบบจัดเป็นศิษย์เก่า' }
        : null;

  // คำนวณรุ่นซ้ำอีกครั้งเมื่อรายชื่อรุ่นโหลดเสร็จ เผื่อผู้ใช้พิมพ์รหัสนักศึกษาเสร็จก่อนที่ข้อมูลรุ่นจะโหลดมาทัน
  useEffect(() => {
    if (generations.length > 0 && parseStudentId(studentId)) {
      handleStudentIdChange(studentId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generations]);

  // Toggle All Consents
  const areAllConsentsSelected =
    consentPdpa &&
    consentTerms &&
    consentVerification &&
    consentPublicNetwork;

  function handleToggleAllConsents() {
    const nextState = !areAllConsentsSelected;
    setConsentPdpa(nextState);
    setConsentTerms(nextState);
    setConsentVerification(nextState);
    setConsentPublicNetwork(nextState);
  }

  function handleAvatarFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setAvatarError('ขนาดรูปภาพต้องไม่เกิน 15MB');
      return;
    }
    // ย่อรูปเหลือ ≤512px ก่อนส่ง — เซิร์ฟเวอร์จะบันทึกเป็นไฟล์แยก แล้วเก็บแค่ path ลงฐานข้อมูล
    resizeImageToDataUrl(file)
      .then((url) => {
        setAvatarUrl(url);
        setAvatarError(null);
      })
      .catch((err) => setAvatarError(err?.message || 'ไม่สามารถอ่านไฟล์รูปภาพได้'));
  }

  // Check required consents
  const requiredCount = [consentPdpa, consentTerms, consentVerification].filter(Boolean).length;
  const isRequiredConsentsComplete = requiredCount === 3;

  // แสดงข้อความผิดพลาดเหนือปุ่มส่ง แล้วเลื่อนจอไปให้เห็น (ฟอร์มยาว ผู้ใช้อยู่ล่างสุดตอนกดส่ง)
  function showError(message: string) {
    setError(message);
    requestAnimationFrame(() => {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      errorRef.current?.focus({ preventScroll: true });
    });
  }

  // ตรวจฟอร์มก่อนเปิดหน้าสรุป — ลำดับและข้อความเหมือนเดิมทุกข้อ (ฝั่ง API ตรวจซ้ำด้วยกติกาเดียวกัน)
  function validateForm(): string | null {
    if (!name.trim() || !studentId.trim() || !email.trim() || !password) {
      return 'กรุณากรอกข้อมูลที่จำเป็นให้ครบถ้วน';
    }

    if (!avatarUrl) {
      return AVATAR_REQUIRED_MESSAGE;
    }

    if (!/^(\d{8}|\d{10})$/.test(studentId)) {
      return 'รหัสนักศึกษาต้องเป็นตัวเลข 8 หลัก (รหัสระบบเดิม) หรือ 10 หลัก';
    }
    {
      const check = checkStudentId(studentId);
      if (!check.ok) {
        return check.reason;
      }
    }

    // ตรวจช่องทางติดต่อ/เบอร์โทรก่อนส่ง (ฝั่ง API ตรวจซ้ำด้วยกติกาเดียวกัน) — เบอร์โทรบังคับกรอก
    if (!phone.trim()) {
      return 'กรุณากรอกเบอร์โทรศัพท์';
    }
    const contactError =
      normalizePhone(phone).error || normalizeFacebook(facebookUrl).error || normalizeLineId(lineId).error;
    if (contactError) {
      return contactError;
    }

    if (password.length < 6) {
      return 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
    }

    if (password !== confirmPassword) {
      return 'รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน';
    }

    if (!generationOptionId) {
      return 'กรุณาเลือกรุ่น';
    }

    if (!provinceOptionId) {
      return 'กรุณาเลือกจังหวัด';
    }

    if (studentStatus === 'alumni') {
      if (!company.trim()) {
        return 'กรุณากรอกชื่อบริษัทหรือองค์กรที่ทำงานปัจจุบันสำหรับศิษย์เก่า';
      }
      if (!position.trim()) {
        return 'กรุณากรอกตำแหน่งงานปัจจุบันสำหรับศิษย์เก่า';
      }
    }

    // ตรวจสอบความยินยอมที่จำเป็น
    if (!isRequiredConsentsComplete) {
      return 'กรุณายอมรับข้อกำหนด นโยบายคุ้มครองข้อมูลส่วนบุคคล (PDPA) และการยินยอมตรวจสอบตัวตน (3 ข้อแรก) ให้ครบถ้วน';
    }

    return null;
  }

  // กดปุ่มส่งฟอร์ม = ตรวจข้อมูล แล้วเปิดหน้าสรุปให้ทวนก่อน (ยังไม่ส่งอะไรไปเซิร์ฟเวอร์)
  function handleReview(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const problem = validateForm();
    if (problem) {
      showError(problem);
      return;
    }
    setConfirmOpen(true);
  }

  // ปุ่ม "ยืนยันสมัครสมาชิก" ในหน้าสรุป = ส่งข้อมูลจริง (ข้อมูลที่ส่งเหมือนเดิมทุกช่อง)
  async function submitRegistration() {
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          studentId: studentId.trim(),
          email: email.trim().toLowerCase(),
          password,
          generationOptionId: Number(generationOptionId),
          provinceOptionId: Number(provinceOptionId),
          studentStatus,
          admissionYear: parseInt(admissionYear, 10) || 2566,
          company: company.trim(),
          position: position.trim(),
          careerOptionId: careerOptionId ? Number(careerOptionId) : null,
          workProvinceId: workProvinceId ? Number(workProvinceId) : Number(provinceOptionId),
          bio: bio.trim(),
          avatarUrl: avatarUrl.trim(),
          isAvailableForMentorship,
          birthDate: birthDate || undefined,
          facebookUrl: facebookUrl.trim() || undefined,
          lineId: lineId.trim() || undefined,
          phone: phone.trim() || undefined,
          ...fieldVisibility,
          showFacebook: consentPublicNetwork && fieldVisibility.showFacebook,
          showLineId: consentPublicNetwork && fieldVisibility.showLineId,
          // Consents (4 ตัวเลือกเดิมรวมเป็น 1 ตัวเลือก ส่งครบถ้วนเข้าสู่ระบบ)
          consentPdpa,
          consentTerms,
          consentVerification,
          consentYearbook: consentPublicNetwork,
          showHometownOnMap: consentPublicNetwork,
          showWorkplaceOnMap: consentPublicNetwork,
          consentCommunications: consentPublicNetwork,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setConfirmOpen(false);
        const warning = toContentWarning(data);
        if (warning) {
          // คำไม่เหมาะสม: pop-up กลางจอบอกคำที่ต้องแก้ ฟอร์มยังอยู่ให้แก้ต่อได้
          setContentWarning(warning);
          return;
        }
        showError(data?.error || 'เกิดข้อผิดพลาดในการลงทะเบียน');
        return;
      }

      setConfirmOpen(false);
      setSuccessData(data);
      window.scrollTo({ top: 0 });
    } catch {
      setConfirmOpen(false);
      showError('ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  }

  const isAlumni = studentStatus === 'alumni';
  const optionLabel = (list: { id: number | string; label: string }[], id: string) =>
    list.find((o) => String(o.id) === id)?.label;
  const hasPublicContact =
    (facebookUrl.trim() !== '' && fieldVisibility.showFacebook) || (lineId.trim() !== '' && fieldVisibility.showLineId);
  const studentIdDescribedBy =
    [studentIdHint && 'register-student-id-hint', autoMatchedGen && 'register-status-detected'].filter(Boolean).join(' ') ||
    undefined;

  return (
    // ไม่ใส่พื้นทึบ (bg-canvas) ที่กล่องครอบทั้งหน้า — ให้แสงออโรร่าของ body (globals.css) ส่องผ่านได้
    <div className="relative isolate min-h-screen w-full px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-2xl">
        <header className="relative mb-8 flex flex-col items-center gap-4 text-center">
          {/* แสงเรืองจางๆ หลังโลโก้ (แบบหน้าเข้าสู่ระบบ) — ตกแต่งล้วน */}
          <span
            aria-hidden
            className="pointer-events-none absolute -top-10 left-1/2 -z-10 h-44 w-72 -translate-x-1/2 rounded-full bg-vivid opacity-20 blur-3xl"
          />
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-on-primary shadow-glow-sm">
            <GraduationCap className="h-7 w-7" aria-hidden />
          </span>
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-fg">
              สมัครสมาชิก{' '}
              <span className="tracking-tight">
                CSMJU<span className="text-gradient">Connect</span>
              </span>
            </h1>
            <p className="mx-auto max-w-lg text-sm text-fg-muted">
              เครือข่ายศิษย์เก่าและนักศึกษา วิทยาการคอมพิวเตอร์ มหาวิทยาลัยแม่โจ้
            </p>
          </div>
        </header>

        {successData ? (
          <div className={cx(entryCardClass, 'space-y-6 p-6 text-center animate-slide-up sm:p-8')}>
            <div className="mx-auto w-fit">
              <IconTile icon={CheckCircle2} tone="emerald" size="lg" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl font-bold text-fg">ลงทะเบียนสำเร็จ รอการยืนยันตัวตน</h2>
              <p className="mx-auto max-w-md text-sm text-fg-muted">
                บัญชีของคุณอยู่ในสถานะ <span className="font-medium text-fg">รอยืนยันตัวตน</span>{' '}
                เมื่อเพื่อนร่วมรุ่นหรือผู้ดูแลระบบยืนยันแล้ว คุณจะเข้าสู่ระบบได้ทันที
              </p>
            </div>

            <ul className="mx-auto max-w-md space-y-3 text-left text-sm text-fg">
              <li className="flex items-center gap-3">
                <IconTile icon={CheckCircle2} tone="emerald" size="sm" />
                <span>บันทึกข้อมูลโปรไฟล์ รูปประจำตัว และการตั้งค่าความเป็นส่วนตัวเรียบร้อยแล้ว</span>
              </li>
              <li className="flex items-center gap-3">
                <IconTile icon={Users} tone="blue" size="sm" />
                <span>ระบบแจ้งเพื่อนร่วมรุ่นและผู้ดูแลระบบให้ช่วยยืนยันตัวตนของคุณแล้ว</span>
              </li>
              <li className="flex items-center gap-3">
                <IconTile icon={ShieldCheck} tone="brand" size="sm" />
                <span>หลังได้รับการยืนยัน เข้าสู่ระบบด้วยรหัสนักศึกษาหรืออีเมล และรหัสผ่านที่ตั้งไว้</span>
              </li>
            </ul>

            <Link href="/login" className={buttonClass('primary', 'lg', 'w-full')}>
              ไปหน้าเข้าสู่ระบบ
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        ) : (
          <div className={cx(entryCardClass, 'p-5 sm:p-8')}>
            <p className="mb-6 text-sm text-fg-muted">
              ช่องที่มีเครื่องหมาย <span className="text-danger-fg">*</span> ต้องกรอก
            </p>

            <form onSubmit={handleReview} className="space-y-8">
              {/* 1. รูปโปรไฟล์ — ขึ้นก่อนเพราะบังคับ และเป็นสิ่งที่เพื่อนใช้จำหน้าตอนยืนยันตัวตน (ดู src/lib/avatar-policy.ts) */}
              <FormSection
                id="register-sec-avatar"
                icon={Camera}
                tone="cyan"
                first
                title={
                  <>
                    รูปโปรไฟล์
                    <RequiredMark />
                  </>
                }
                description="ใช้รูปตัวเองที่เห็นหน้าชัด เพื่อนในรุ่นจะได้จำได้และช่วยยืนยันตัวตนได้ง่าย รูปนี้แสดงบนทำเนียบรุ่น ฟีด และหน้าโปรไฟล์"
              >
                <div className="flex items-center gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={avatarUrl || DEFAULT_AVATAR}
                    width={80}
                    height={80}
                    alt={avatarUrl ? 'รูปโปรไฟล์ที่เลือก' : 'ยังไม่ได้เลือกรูปโปรไฟล์'}
                    className="h-20 w-20 shrink-0 rounded-full border border-line bg-surface-2 object-cover"
                  />
                  <div className="min-w-0 space-y-1.5">
                    {/* input เป็น sr-only (ไม่ใช่ hidden) เพื่อให้กด Tab มาโฟกัสแล้วเลือกไฟล์ได้ด้วยคีย์บอร์ด */}
                    <label
                      className={buttonClass(
                        'secondary',
                        'md',
                        'cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                      )}
                    >
                      <Upload className="h-4 w-4" aria-hidden />
                      {avatarUrl ? 'เปลี่ยนรูป' : 'อัปโหลดรูป'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarFileUpload}
                        aria-describedby="register-avatar-hint"
                        className="sr-only"
                      />
                    </label>
                    <p id="register-avatar-hint" className="text-xs text-fg-muted">
                      ไฟล์รูปภาพ ขนาดไม่เกิน 15MB
                    </p>
                    {avatarError && (
                      <p role="alert" className="flex items-start gap-1.5 text-sm text-danger-fg">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        {avatarError}
                      </p>
                    )}
                  </div>
                </div>
              </FormSection>

              {/* 2. ข้อมูลบัญชี — สถานะศิษย์ปัจจุบัน/ศิษย์เก่า ไม่ต้องเลือกเอง ตรวจจากรหัสนักศึกษาให้ (ใต้ช่องรหัส) */}
              <FormSection id="register-sec-account" icon={UserRound} title="ข้อมูลบัญชี">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldHead>
                      <FieldLabel htmlFor="register-name" required>
                        ชื่อ-นามสกุล
                      </FieldLabel>
                    </FieldHead>
                    <input
                      id="register-name"
                      type="text"
                      required
                      autoComplete="name"
                      maxLength={FIELD_LIMITS.name}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="เช่น สมชาย ใจดี"
                      className={inputClass}
                    />
                  </Field>

                  <Field>
                    <FieldHead>
                      <FieldLabel htmlFor="register-student-id" required>
                        รหัสนักศึกษา
                      </FieldLabel>
                      <PrivacyToggle
                        fieldLabel="รหัสนักศึกษา"
                        visible={fieldVisibility.showStudentId}
                        onChange={setVisibility('showStudentId')}
                      />
                    </FieldHead>
                    <input
                      id="register-student-id"
                      type="text"
                      inputMode="numeric"
                      autoComplete="username"
                      required
                      minLength={8}
                      maxLength={10}
                      value={studentId}
                      onChange={(e) => handleStudentIdChange(e.target.value)}
                      placeholder="10 หลัก หรือรหัสเดิม 8 หลัก"
                      aria-describedby={studentIdDescribedBy}
                      aria-invalid={studentIdHint?.tone === 'warn' || undefined}
                      className={`${inputClass} tabular-nums`}
                    />
                    {studentIdHint && (
                      <p
                        id="register-student-id-hint"
                        className={`flex items-start gap-1.5 text-sm ${
                          studentIdHint.tone === 'warn' ? 'text-danger-fg' : 'text-fg-muted'
                        }`}
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        <span>{studentIdHint.text}</span>
                      </p>
                    )}
                    {autoMatchedGen && (
                      // ผลตรวจรหัส: สถานะ (ศิษย์ปัจจุบัน/ศิษย์เก่า) + รุ่น — ใช้กติกาเดียวกับปุ่ม "ฉันจบการศึกษาแล้ว" (ปี 5 ขึ้นไป)
                      <div id="register-status-detected" aria-live="polite" className="space-y-1.5 text-sm text-fg-muted">
                        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          {isAlumni ? (
                            <Landmark className="h-4 w-4 shrink-0" aria-hidden />
                          ) : (
                            <GraduationCap className="h-4 w-4 shrink-0" aria-hidden />
                          )}
                          <span className="font-medium text-fg">{isAlumni ? 'ศิษย์เก่า' : 'ศิษย์ปัจจุบัน'}</span>
                          <span>
                            · {autoMatchedGen.label} · เข้าปี {autoMatchedGen.yearBE}
                            {autoMatchedGen.idFormat === '8 หลัก'
                              ? ' · รหัสระบบเดิม'
                              : studentStatus === 'studying' && studyYearOf(autoMatchedGen.yearBE) >= 1
                                ? ` · ปี ${studyYearOf(autoMatchedGen.yearBE)}`
                                : ''}
                          </span>
                        </p>
                        {/* ปี 5 ขึ้นไป (รหัส 10 หลัก) ส่วนใหญ่จบแล้ว แต่บางคนเรียนเกิน 4 ปี — ติ๊กได้ ไม่ต้องกรอกที่ทำงานแบบศิษย์เก่า */}
                        {autoMatchedGen.idFormat === '10 หลัก' && canSelfGraduate(autoMatchedGen.yearBE) && (
                          <label className="flex cursor-pointer items-center gap-2 text-fg">
                            <input
                              type="checkbox"
                              checked={studentStatus === 'studying'}
                              onChange={(e) => setStudentStatus(e.target.checked ? 'studying' : 'alumni')}
                              className="h-4 w-4 cursor-pointer accent-primary"
                            />
                            ยังเรียนอยู่ ยังไม่จบการศึกษา
                          </label>
                        )}
                        {autoMatchedGen.isNew && (
                          <p className="flex items-start gap-1.5">
                            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                            {autoMatchedGen.label} เป็นรุ่นใหม่ล่าสุดในระบบ ระบบจะสร้างตัวเลือกรุ่นนี้ให้อัตโนมัติ
                          </p>
                        )}
                      </div>
                    )}
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldHead>
                      <FieldLabel htmlFor="register-email" required>
                        อีเมลติดต่อ
                      </FieldLabel>
                      <PrivacyToggle
                        fieldLabel="อีเมล"
                        visible={fieldVisibility.showEmail}
                        onChange={setVisibility('showEmail')}
                      />
                    </FieldHead>
                    <input
                      id="register-email"
                      type="email"
                      required
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={FIELD_LIMITS.email}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="somchai@example.com"
                      className={inputClass}
                    />
                  </Field>

                  <Field>
                    <FieldHead>
                      <FieldLabel required>จังหวัด / ประเทศภูมิลำเนา</FieldLabel>
                    </FieldHead>
                    <LocationPicker
                      value={provinceOptionId}
                      onChange={(val) => setProvinceOptionId(val)}
                      options={provinces}
                      disabled={loadingOptions}
                      placeholder="เลือกจังหวัด หรือประเทศ"
                    />
                  </Field>
                </div>

                <Field>
                  <FieldHead>
                    <FieldLabel>วันเกิด</FieldLabel>
                    <PrivacyToggle
                      fieldLabel="วันเกิด"
                      visible={fieldVisibility.showBirthDate}
                      onChange={setVisibility('showBirthDate')}
                    />
                  </FieldHead>
                  <DatePicker value={birthDate} onChange={setBirthDate} placeholder="เลือกวันเกิด" disableFuture />
                  <p className="text-xs text-fg-muted">
                    ไม่บังคับ · วัน/เดือนเกิดจะขึ้นในวิดเจ็ต &ldquo;สุขสันต์วันเกิด&rdquo; หน้าฟีดเมื่อถึงวันจริง (ไม่แสดงปี) · สวิตช์นี้คุมการแสดงวันเกิดในหน้าโปรไฟล์
                  </p>
                </Field>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldHead>
                      <FieldLabel htmlFor="register-password" required>
                        รหัสผ่าน
                      </FieldLabel>
                    </FieldHead>
                    <div className="relative">
                      <input
                        id="register-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="อย่างน้อย 6 ตัวอักษร"
                        className={`${inputClass} pr-11`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                        aria-pressed={showPassword}
                        className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                      </button>
                    </div>
                  </Field>

                  <Field>
                    <FieldHead>
                      <FieldLabel htmlFor="register-confirm-password" required>
                        ยืนยันรหัสผ่าน
                      </FieldLabel>
                    </FieldHead>
                    <input
                      id="register-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="กรอกรหัสผ่านอีกครั้ง"
                      className={inputClass}
                    />
                  </Field>
                </div>
              </FormSection>

              {/* 3. ช่องทางติดต่อ — แก้ไขได้ทีหลังในหน้าโปรไฟล์ */}
              <FormSection
                id="register-sec-contact"
                icon={MessageCircle}
                tone="blue"
                title="ช่องทางติดต่อ"
                description="Facebook และ LINE ไม่บังคับ แก้ไขได้ทีหลังในหน้าโปรไฟล์"
              >
                {/* เบอร์โทร — ไม่มีสวิตช์เปิดเผย แอดมินเห็นเท่านั้น (ดู src/lib/phone.ts) */}
                <Field>
                  <FieldHead>
                    <FieldLabel htmlFor="register-phone" required>
                      เบอร์โทรศัพท์
                    </FieldLabel>
                  </FieldHead>
                  <input
                    id="register-phone"
                    type="tel"
                    required
                    aria-required="true"
                    inputMode="tel"
                    autoComplete="tel-national"
                    maxLength={PHONE_INPUT_MAX_LENGTH}
                    value={phone}
                    onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
                    placeholder="เช่น 064-779-8792"
                    aria-describedby="register-phone-hint"
                    className={inputClass}
                  />
                  <p id="register-phone-hint" className="text-xs text-fg-muted">
                    เห็นเฉพาะผู้ดูแลระบบ ไม่เปิดเผยต่อสมาชิกคนอื่น
                  </p>
                </Field>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldHead>
                      <FieldLabel htmlFor="register-facebook" icon={<FacebookIcon className="h-4 w-4" />}>
                        Facebook
                      </FieldLabel>
                      <PrivacyToggle
                        fieldLabel="Facebook"
                        visible={fieldVisibility.showFacebook}
                        onChange={setVisibility('showFacebook')}
                      />
                    </FieldHead>
                    <input
                      id="register-facebook"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      type="text"
                      maxLength={FIELD_LIMITS.facebookUrl}
                      value={facebookUrl}
                      onChange={(e) => setFacebookUrl(e.target.value)}
                      placeholder="ลิงก์โปรไฟล์ หรือชื่อผู้ใช้"
                      className={inputClass}
                    />
                  </Field>
                  <Field>
                    <FieldHead>
                      <FieldLabel htmlFor="register-line" icon={<LineIcon className="h-4 w-4" />}>
                        LINE ID
                      </FieldLabel>
                      <PrivacyToggle
                        fieldLabel="LINE ID"
                        visible={fieldVisibility.showLineId}
                        onChange={setVisibility('showLineId')}
                      />
                    </FieldHead>
                    <input
                      id="register-line"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      type="text"
                      maxLength={FIELD_LIMITS.lineId + 1}
                      value={lineId}
                      onChange={(e) => setLineId(e.target.value)}
                      placeholder="LINE ID ของคุณ"
                      className={inputClass}
                    />
                  </Field>
                </div>

                {/* ตอนส่ง Facebook/LINE จะถูกซ่อนถ้าไม่ยินยอมเผยแพร่ในเครือข่าย — บอกให้รู้ก่อน สวิตช์จะได้ไม่หลอกตา */}
                {!consentPublicNetwork && hasPublicContact && (
                  <p className="flex items-start gap-1.5 text-sm text-fg-muted">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>
                      Facebook/LINE จะแสดงให้สมาชิกเห็นเมื่อติ๊ก &ldquo;แสดงข้อมูลของฉันในเครือข่ายศิษย์เก่า&rdquo; ในส่วนความยินยอมด้านล่างด้วย
                    </span>
                  </p>
                )}
              </FormSection>

              {/* 4. ที่ทำงาน — ศิษย์เก่าต้องกรอก, ศิษย์ปัจจุบันกรอกได้ถ้ามี (ฝึกงาน/พาร์ทไทม์) ไม่บังคับ */}
              <FormSection
                id="register-sec-work"
                icon={Briefcase}
                tone="amber"
                title={isAlumni ? 'การทำงานปัจจุบัน' : 'การทำงาน (ไม่บังคับ)'}
                description={
                  isAlumni
                    ? 'แสดงในทำเนียบรุ่น แผนที่สถานที่ทำงาน และหน้าโปรไฟล์'
                    : 'กำลังฝึกงาน ทำพาร์ทไทม์ หรือทำงานควบคู่กับการเรียนอยู่ไหม? ถ้ามีกรอกได้เลย ไม่มีก็ข้ามได้ (ไม่กรอก = ไม่แสดงบนแผนที่สถานที่ทำงาน)'
                }
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldHead>
                      <FieldLabel htmlFor="register-company" required={isAlumni}>
                        บริษัท / องค์กร
                      </FieldLabel>
                    </FieldHead>
                    <input
                      id="register-company"
                      type="text"
                      required={isAlumni}
                      autoComplete="organization"
                      maxLength={FIELD_LIMITS.company}
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder={isAlumni ? 'เช่น Agoda, SCB TechX, ม.แม่โจ้' : 'เช่น บริษัทที่ฝึกงาน, ร้านที่ทำพาร์ทไทม์'}
                      aria-describedby="register-work-hint"
                      className={inputClass}
                    />
                  </Field>

                  <Field>
                    <FieldHead>
                      <FieldLabel htmlFor="register-position" required={isAlumni}>
                        ตำแหน่งงาน
                      </FieldLabel>
                    </FieldHead>
                    <input
                      id="register-position"
                      type="text"
                      required={isAlumni}
                      autoComplete="organization-title"
                      maxLength={FIELD_LIMITS.position}
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                      placeholder={isAlumni ? 'เช่น Software Engineer, ครู' : 'เช่น นักศึกษาฝึกงาน, พาร์ทไทม์'}
                      aria-describedby="register-work-hint"
                      className={inputClass}
                    />
                  </Field>
                  {/* คำชวนจางๆ ให้กรอกตามจริง (เจ้าของเว็บขอ 28 ธ.ค. 2569) — ข้อความเดียวกับหน้าแก้ไขโปรไฟล์ */}
                  <p id="register-work-hint" className="text-xs leading-relaxed text-fg-subtle sm:col-span-2">
                    กรอกตามจริงนะ ข้อมูลการทำงานช่วยให้เพื่อนและรุ่นน้องหาคนสายงานเดียวกันเจอ ขอคำแนะนำเรื่องงานหรือที่ฝึกงานได้
                    และทำให้เครือข่ายศิษย์เก่าของเราเป็นประโยชน์กับทุกคน
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldHead>
                      <FieldLabel>ประเภทสายงาน</FieldLabel>
                    </FieldHead>
                    <SelectMenu
                      aria-label="ประเภทสายงาน"
                      value={careerOptionId}
                      onChange={setCareerOptionId}
                      options={careerTypes.map((ct) => ({ value: String(ct.id), label: ct.label }))}
                      placeholder="เลือกประเภทสายงาน"
                      title="ประเภทสายงาน"
                    />
                  </Field>

                  <Field>
                    <FieldHead>
                      <FieldLabel required={isAlumni}>สถานที่ทำงาน (จังหวัด / ประเทศ)</FieldLabel>
                    </FieldHead>
                    <LocationPicker
                      value={workProvinceId}
                      onChange={(val) => setWorkProvinceId(val)}
                      options={provinces}
                      disabled={loadingOptions}
                      placeholder="เลือกจังหวัด หรือประเทศ"
                    />
                    <p className="text-xs text-fg-muted">ใช้ปักหมุดบนแผนที่ศิษย์เก่า</p>
                  </Field>
                </div>
              </FormSection>

              {/* 5. แนะนำตัว + ให้คำแนะนำรุ่นน้อง (bio ช่องเดียวกันทั้งศิษย์ปัจจุบันและศิษย์เก่า เปลี่ยนแค่คำกำกับ) */}
              <FormSection id="register-sec-about" icon={Smile} tone="pink" title="แนะนำตัว">
                <Field>
                  <FieldHead>
                    <FieldLabel htmlFor="register-bio">
                      {isAlumni ? 'แนะนำตัวสั้น ๆ / ประสบการณ์ / คติประจำใจ' : 'แนะนำตัวสั้น ๆ / สิ่งที่สนใจ'}
                    </FieldLabel>
                  </FieldHead>
                  <textarea
                    id="register-bio"
                    rows={3}
                    maxLength={FIELD_LIMITS.bio}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={
                      isAlumni
                        ? 'เช่น ศิษย์เก่า CS แม่โจ้ ทำงานด้าน Web & Cloud ยินดีให้คำปรึกษาน้อง ๆ'
                        : 'เช่น สนใจ Web Development, Cloud & AI ยินดีทำความรู้จักเพื่อน ๆ พี่ ๆ ครับ'
                    }
                    aria-describedby="register-bio-count"
                    className={cx(inputClass, 'resize-y py-2.5')}
                  />
                  <p id="register-bio-count" className="text-right text-xs tabular-nums text-fg-muted">
                    {bio.length}/{FIELD_LIMITS.bio}
                  </p>
                </Field>

                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-0.5">
                    <p id="register-mentorship-label" className="text-sm font-medium text-fg">
                      ยินดีให้คำแนะนำรุ่นน้อง
                    </p>
                    <p id="register-mentorship-desc" className="text-sm text-fg-muted">
                      รุ่นน้องในสาขาติดต่อขอคำปรึกษาเรื่องเรียนหรือการทำงานได้ และโปรไฟล์จะแสดงป้าย Mentor · เปิดหรือปิดทีหลังได้ในเมนูผู้ใช้
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAvailableForMentorship}
                    aria-labelledby="register-mentorship-label"
                    aria-describedby="register-mentorship-desc"
                    onClick={() => setIsAvailableForMentorship(!isAvailableForMentorship)}
                    className={`relative mt-0.5 inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors before:absolute before:-inset-2.5 before:content-[''] ${
                      isAvailableForMentorship ? 'border-primary bg-primary' : 'border-control bg-surface-2'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full shadow-card transition-transform ${
                        isAvailableForMentorship ? 'translate-x-5 bg-on-primary' : 'translate-x-1 bg-fg-muted'
                      }`}
                    />
                  </button>
                </div>
              </FormSection>

              {/* 6. ความยินยอม (PDPA) — 3 ข้อแรกจำเป็น ข้อ 4 ไม่บังคับ ไม่มีข้อไหนติ๊กไว้ล่วงหน้า ฉบับเต็มอยู่ในหน้าต่างอ่านเพิ่ม */}
              <FormSection
                id="register-sec-consent"
                icon={ShieldCheck}
                tone="emerald"
                title="ความยินยอมและความเป็นส่วนตัว"
                description="ตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562"
                action={
                  <Button variant="secondary" size="sm" onClick={handleToggleAllConsents} aria-pressed={areAllConsentsSelected}>
                    {areAllConsentsSelected ? 'ยกเลิกทั้งหมด' : 'ยินยอมทั้งหมด'}
                  </Button>
                }
              >
                <div className="divide-y divide-line">
                  <ConsentItem
                    id="consent-pdpa"
                    checked={consentPdpa}
                    onChange={setConsentPdpa}
                    required
                    title="ยินยอมให้เก็บและใช้ข้อมูลส่วนบุคคล (PDPA)"
                    readMore={{ icon: FileText, label: 'อ่านนโยบายฉบับเต็ม', onClick: () => setActiveModal('pdpa') }}
                  >
                    <p>เพื่อยืนยันสิทธิ์ ให้บริการสมาชิก และดูแลเครือข่ายศิษย์เก่า</p>
                  </ConsentItem>

                  <ConsentItem
                    id="consent-terms"
                    checked={consentTerms}
                    onChange={setConsentTerms}
                    required
                    title="ยอมรับข้อกำหนดการใช้งาน"
                    readMore={{ icon: BookOpen, label: 'อ่านข้อกำหนดฉบับเต็ม', onClick: () => setActiveModal('terms') }}
                  >
                    <p>และรับรองว่าข้อมูลที่กรอกเป็นความจริง</p>
                  </ConsentItem>

                  <ConsentItem
                    id="consent-verification"
                    checked={consentVerification}
                    onChange={setConsentVerification}
                    required
                    title="ยินยอมให้ตรวจสอบตัวตน และรับทราบการเก็บข้อมูลเพื่อการวิจัย"
                    readMore={{ icon: Users, label: 'ดูขั้นตอนการยืนยันตัวตน', onClick: () => setActiveModal('verification') }}
                  >
                    <p>ระบบจะส่งชื่อ รหัสนักศึกษา และรุ่นของคุณ ให้ผู้ดูแลระบบและเพื่อนร่วมรุ่นช่วยยืนยันว่าเป็นนักศึกษาหรือศิษย์เก่าจริง</p>
                    <p>และรับทราบว่า{RESEARCH_NOTICE_TEXT}</p>
                  </ConsentItem>

                  <ConsentItem
                    id="consent-public-network"
                    checked={consentPublicNetwork}
                    onChange={setConsentPublicNetwork}
                    title="แสดงข้อมูลของฉันในเครือข่ายศิษย์เก่า"
                  >
                    <p>
                      ชื่อ รุ่น รูป ข้อมูลการทำงาน และ Facebook/LINE ที่เลือกให้แสดง จะขึ้นในทำเนียบรุ่นและหมุดแผนที่ (ภูมิลำเนาและที่ทำงาน)
                      พร้อมรับข่าวสารกิจกรรมของสาขา
                    </p>
                    <p>ถ้าไม่ติ๊ก เพื่อน ๆ จะไม่เห็นคุณในทำเนียบรุ่นและแผนที่ · เปลี่ยนได้ทุกเมื่อในหน้าโปรไฟล์</p>
                  </ConsentItem>
                </div>

                {isRequiredConsentsComplete ? (
                  <p className="flex items-center gap-2 text-sm text-success-fg">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                    ยินยอมข้อที่จำเป็นครบแล้ว
                  </p>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-fg-muted">
                    <Info className="h-4 w-4 shrink-0" aria-hidden />
                    ต้องติ๊กข้อที่มีป้าย &ldquo;จำเป็น&rdquo; อีก {3 - requiredCount} ข้อ
                  </p>
                )}
              </FormSection>

              <div className="space-y-4 border-t border-line pt-6">
                {error && (
                  <div
                    ref={errorRef}
                    tabIndex={-1}
                    role="alert"
                    className="flex items-start gap-3 rounded-control bg-danger-soft p-3 text-sm text-danger-fg outline-none"
                  >
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                    <div className="space-y-0.5">
                      <p className="font-medium">ยังสมัครไม่ได้</p>
                      <p>{error}</p>
                    </div>
                  </div>
                )}

                <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                  ตรวจสอบข้อมูลก่อนสมัคร
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </form>

            <p className="mt-6 border-t border-line pt-6 text-center text-sm text-fg-muted">
              มีบัญชีอยู่แล้ว?{' '}
              <Link href="/login" className="inline-flex min-h-10 items-center px-1 font-semibold text-link underline underline-offset-4">
                เข้าสู่ระบบ
              </Link>
            </p>
          </div>
        )}

        <footer className="mt-6 space-y-1 text-center text-xs text-fg-muted">
          <p>หลักสูตรวิทยาการคอมพิวเตอร์ คณะวิทยาศาสตร์ มหาวิทยาลัยแม่โจ้ © 2026</p>
          <p>ระบบคุ้มครองข้อมูลส่วนบุคคลตามมาตรฐาน PDPA แห่งราชอาณาจักรไทย</p>
        </footer>
      </div>

      {/* หน้าสรุปก่อนส่ง — ทวนข้อมูลสำคัญและสิ่งที่สมาชิกคนอื่นจะเห็น ปุ่มยืนยันเป็นตัวส่งจริง */}
      {confirmOpen && (
        <DialogShell labelledBy="register-confirm-title" onClose={() => setConfirmOpen(false)} closeDisabled={submitting}>
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="space-y-0.5">
              <h2 id="register-confirm-title" className="text-lg font-bold text-fg">
                ตรวจสอบข้อมูลก่อนสมัคร
              </h2>
              <p className="text-sm text-fg-muted">ดูให้ถูกต้อง แล้วกดยืนยันเพื่อส่งข้อมูล</p>
            </div>
            <DialogClose onClick={() => setConfirmOpen(false)} disabled={submitting} />
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={avatarUrl || DEFAULT_AVATAR}
                alt=""
                className="h-14 w-14 shrink-0 rounded-full border border-line bg-surface-2 object-cover"
              />
              <div className="min-w-0">
                <p className="break-words text-base font-semibold text-fg">{name.trim()}</p>
                <p className="text-sm text-fg-muted">
                  {isAlumni ? 'ศิษย์เก่า' : 'ศิษย์ปัจจุบัน'}
                  {autoMatchedGen ? ` · ${autoMatchedGen.label}` : ''}
                </p>
              </div>
            </div>

            <dl className="mt-4 divide-y divide-line text-sm">
              <SummaryRow label="รหัสนักศึกษา" note={<VisibilityNote visible={fieldVisibility.showStudentId} />}>
                <span className="tabular-nums">{studentId}</span>
              </SummaryRow>
              <SummaryRow label="อีเมล" note={<VisibilityNote visible={fieldVisibility.showEmail} />}>
                {email.trim().toLowerCase()}
              </SummaryRow>
              <SummaryRow label="เบอร์โทรศัพท์" note="เห็นเฉพาะผู้ดูแลระบบ">
                <span className="tabular-nums">{phone.trim()}</span>
              </SummaryRow>
              <SummaryRow label="ภูมิลำเนา">{optionLabel(provinces, provinceOptionId) ?? '-'}</SummaryRow>
              <SummaryRow
                label="วันเกิด"
                note={birthDate ? <VisibilityNote visible={fieldVisibility.showBirthDate} /> : undefined}
              >
                {birthDate ? formatThaiDate(birthDate) : 'ไม่ได้ระบุ'}
              </SummaryRow>
              {facebookUrl.trim() && (
                <SummaryRow
                  label={
                    <span className="inline-flex items-center gap-1.5">
                      <FacebookIcon className="h-4 w-4" />
                      Facebook
                    </span>
                  }
                  note={<VisibilityNote visible={consentPublicNetwork && fieldVisibility.showFacebook} />}
                >
                  {facebookUrl.trim()}
                </SummaryRow>
              )}
              {lineId.trim() && (
                <SummaryRow
                  label={
                    <span className="inline-flex items-center gap-1.5">
                      <LineIcon className="h-4 w-4" />
                      LINE ID
                    </span>
                  }
                  note={<VisibilityNote visible={consentPublicNetwork && fieldVisibility.showLineId} />}
                >
                  {lineId.trim()}
                </SummaryRow>
              )}
              {(company.trim() || position.trim()) && (
                <SummaryRow label="การทำงาน" note={optionLabel(provinces, workProvinceId)}>
                  {[position.trim(), company.trim()].filter(Boolean).join(' · ')}
                </SummaryRow>
              )}
              <SummaryRow
                label="ทำเนียบรุ่นและแผนที่"
                note={consentPublicNetwork ? 'รวมถึงรับข่าวสารกิจกรรมของสาขา' : 'เพื่อน ๆ จะไม่เห็นคุณในทำเนียบรุ่นและแผนที่'}
              >
                {consentPublicNetwork ? 'แสดง' : 'ไม่แสดง'}
              </SummaryRow>
              <SummaryRow label="ให้คำแนะนำรุ่นน้อง">{isAvailableForMentorship ? 'เปิด' : 'ปิด'}</SummaryRow>
            </dl>

            <p className="mt-4 flex items-start gap-1.5 text-xs text-fg-muted">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              เปลี่ยนการแสดงข้อมูลได้ทุกเมื่อในหน้าโปรไฟล์
            </p>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-4 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={submitting}>
              กลับไปแก้ไข
            </Button>
            <Button onClick={submitRegistration} disabled={submitting} className="sm:min-w-40">
              {submitting ? (
                <>
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-on-primary border-t-transparent"
                    aria-hidden
                  />
                  กำลังส่งข้อมูล...
                </>
              ) : (
                'ยืนยันสมัครสมาชิก'
              )}
            </Button>
          </div>
        </DialogShell>
      )}

      {/* Policy & Terms Modal — เนื้อหาฉบับเต็มของความยินยอมแต่ละข้อ */}
      {activeModal && (
        <DialogShell labelledBy="register-policy-title" onClose={() => setActiveModal(null)} size="lg">
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="flex items-center gap-3">
              <IconTile
                icon={activeModal === 'pdpa' ? ShieldCheck : activeModal === 'terms' ? BookOpen : Users}
                tone={activeModal === 'pdpa' ? 'emerald' : activeModal === 'terms' ? 'brand' : 'blue'}
              />
              <div>
                <h2 id="register-policy-title" className="text-lg font-bold text-fg">
                  {activeModal === 'pdpa' && 'นโยบายคุ้มครองข้อมูลส่วนบุคคล (PDPA)'}
                  {activeModal === 'terms' && 'ข้อกำหนดและเงื่อนไขการใช้งาน'}
                  {activeModal === 'verification' && 'ขั้นตอนและกลไกการยืนยันตัวตน'}
                </h2>
                <p className="text-sm text-fg-muted">ระบบเครือข่าย CSMJUConnect</p>
              </div>
            </div>
            <DialogClose onClick={() => setActiveModal(null)} />
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-sm text-fg">
            {activeModal === 'pdpa' && (
              <>
                <p className="rounded-control bg-primary-soft p-3 text-primary-soft-fg">
                  ประกาศตาม พระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) เพื่อแจ้งวัตถุประสงค์และสิทธิของท่านในฐานะเจ้าของข้อมูลส่วนบุคคล
                </p>

                <h3 className="pt-1 text-base font-semibold">1. วัตถุประสงค์ในการเก็บรวบรวมข้อมูล</h3>
                <p>
                  ระบบจะทำการจัดเก็บข้อมูล เช่น ชื่อ-นามสกุล, รหัสนักศึกษา, อีเมล, ประวัติการศึกษา, ที่ทำงาน และตำแหน่งงาน เพื่อวัตถุประสงค์ในการสร้างเครือข่ายศิษย์เก่า การตรวจสอบสิทธิ์การเข้าใช้งาน การให้บริการทำเนียบรุ่น (Yearbook) แผนที่ศิษย์เก่า และการติดต่อประสานงานทางวิชาการเท่านั้น
                </p>

                <h3 className="pt-1 text-base font-semibold">2. การรักษาความปลอดภัยของข้อมูล</h3>
                <p>
                  ข้อมูลรหัสผ่านจะถูกเข้ารหัสทางเดียว (Bcrypt Hash) อย่างปลอดภัย ข้อมูลการยืนยันตัวตนและหนังสือยินยอมจะถูกจัดเก็บบันทึกประวัติ (Audit Trail) ในระบบฐานข้อมูลที่มีการจำกัดสิทธิ์เข้าถึงเฉพาะผู้ดูแลระบบที่ได้รับมอบหมาย
                </p>

                <h3 className="pt-1 text-base font-semibold">3. สิทธิของเจ้าของข้อมูลส่วนบุคคล</h3>
                <p>
                  ท่านมีสิทธิ์ในการเข้าถึง ขอสำเนา แก้ไขข้อมูลส่วนบุคคลให้ถูกต้อง ขอระงับการใช้งาน หรือถอนความยินยอมในการแสดงข้อมูลบนแผนที่หรือทำเนียบรุ่นได้ตลอดเวลาผ่านทางหน้าตั้งค่าโปรไฟล์ส่วนตัว
                </p>
              </>
            )}

            {activeModal === 'terms' && (
              <>
                <p className="rounded-control bg-primary-soft p-3 text-primary-soft-fg">
                  ข้อตกลงและกติกาการใช้งานร่วมกันสำหรับนักศึกษาและศิษย์เก่า วิทยาการคอมพิวเตอร์ มหาวิทยาลัยแม่โจ้
                </p>

                <h3 className="pt-1 text-base font-semibold">1. ความถูกต้องของข้อมูล</h3>
                <p>
                  ผู้สมัครต้องกรอกข้อมูลที่เป็นความจริงและตรงกับประวัติการศึกษาในมหาวิทยาลัยแม่โจ้ การแอบอ้างตัวตนหรือนำข้อมูลของผู้อื่นมาลงทะเบียนถือเป็นความผิดและจะถูกระงับสิทธิ์ทันที
                </p>

                <h3 className="pt-1 text-base font-semibold">2. มารยาทและการใช้งานในระบบ</h3>
                <p>
                  ห้ามนำข้อมูลติดต่อ รูปภาพ หรือข้อมูลส่วนบุคคลของเพื่อนสมาชิกในระบบไปเผยแพร่ในเชิงพาณิชย์ ส่งสแปม หรือใช้งานในลักษณะที่ก่อให้เกิดความเดือดร้อนรำคาญแก่ผู้อื่นโดยไม่ได้รับอนุญาต
                </p>

                <h3 className="pt-1 text-base font-semibold">3. สิทธิ์ของผู้ดูแลระบบ</h3>
                <p>
                  ผู้ดูแลระบบขอสงวนสิทธิ์ในการตรวจสอบ อนุมัติ หรือระงับบัญชีผู้ใช้ที่ไม่ปฏิบัติตามข้อกำหนด เพื่อรักษาความปลอดภัยและความสงบเรียบร้อยของเครือข่าย
                </p>
              </>
            )}

            {activeModal === 'verification' && (
              <>
                <p className="rounded-control bg-primary-soft p-3 text-primary-soft-fg">
                  กลไกการยืนยันตัวตนแบบตรวจสอบร่วมกัน (Peer & Admin Verification Mechanism)
                </p>

                <h3 className="pt-1 text-base font-semibold">1. เหตุใดจึงต้องมีการยืนยันตัวตน?</h3>
                <p>
                  เนื่องจากแพลตฟอร์มนี้เป็นเครือข่ายเฉพาะของนักศึกษาและศิษย์เก่า วิทยาการคอมพิวเตอร์ มหาวิทยาลัยแม่โจ้ จึงจำเป็นต้องมีกระบวนการตรวจสอบเพื่อป้องกันบุคคลภายนอกหรือผู้ไม่ประสงค์ดีเข้ามาแอบอ้าง
                </p>

                <h3 className="pt-1 text-base font-semibold">2. ใครเป็นผู้มีสิทธิ์ยืนยันตัวตนให้คุณ?</h3>
                <ul className="list-inside list-disc space-y-1">
                  <li>
                    <strong className="font-medium">ผู้ดูแลระบบ (Admin):</strong> สามารถตรวจสอบประวัติกับระบบและกดอนุมัติได้ทันทีผ่านหน้า Admin Dashboard
                  </li>
                  <li>
                    <strong className="font-medium">เพื่อนร่วมรุ่น (Batchmates):</strong> สมาชิกในรุ่นเดียวกันที่ได้รับอนุมัติแล้ว จะได้รับการแจ้งเตือนและสามารถกดยืนยันว่าคุณเป็นเพื่อนร่วมรุ่นจริงได้
                  </li>
                </ul>

                <h3 className="pt-1 text-base font-semibold">3. หลังจากได้รับการอนุมัติ</h3>
                <p>
                  สถานะของคุณจะเปลี่ยนจาก &quot;รอการตรวจสอบ (Pending)&quot; เป็น &quot;อนุมัติแล้ว (Approved)&quot; ทันที และสามารถเข้าสู่ระบบเพื่อใช้งานทุกฟังก์ชันได้อย่างเต็มรูปแบบ
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-4 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setActiveModal(null)}>
              ปิด
            </Button>
            <Button
              onClick={() => {
                if (activeModal === 'pdpa') setConsentPdpa(true);
                if (activeModal === 'terms') setConsentTerms(true);
                if (activeModal === 'verification') setConsentVerification(true);
                setActiveModal(null);
              }}
            >
              เข้าใจและยอมรับข้อนี้
            </Button>
          </div>
        </DialogShell>
      )}

      <ContentWarningModal warning={contentWarning} onClose={() => setContentWarning(null)} />
    </div>
  );
}

/* ---------- ชิ้นส่วนย่อยของฟอร์ม (ใช้เฉพาะหน้านี้) ---------- */

function RequiredMark() {
  return (
    <span className="ml-0.5 text-danger-fg" aria-hidden>
      *
    </span>
  );
}

/** หัวข้อแต่ละส่วนของฟอร์ม — กล่องไอคอนสีตามความหมาย + ชื่อส่วน · แบ่งส่วนด้วยเส้นคั่น ไม่ซ้อนกล่องในการ์ด */
function FormSection({
  id,
  icon,
  tone = 'brand',
  title,
  description,
  action,
  first,
  children,
}: {
  id: string;
  icon: LucideIcon;
  tone?: TileTone;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cx('space-y-4', !first && 'border-t border-line pt-8')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* basis 14rem: จอแคบให้ปุ่มด้านขวา (เช่น "ยินยอมทั้งหมด") ตกบรรทัดใหม่ — เดิม flex-1 ล้วน หัวข้อถูกบีบเหลือบรรทัดละคำ */}
        <div className="flex min-w-0 flex-[1_1_14rem] items-start gap-2.5">
          <IconTile icon={icon} tone={tone} size="sm" />
          <div className="min-w-0 space-y-1 pt-1">
            <h2 id={id} className="text-base font-semibold text-fg">
              {title}
            </h2>
            {description && <p className="text-sm text-fg-muted">{description}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ children }: { children: ReactNode }) {
  return <div className="min-w-0 space-y-1.5">{children}</div>;
}

/** แถวหัวช่อง: ชื่อช่องซ้าย สวิตช์แสดง/ซ่อนขวา — สูงเท่ากันทุกช่อง ช่องคู่กันจะเริ่มระดับเดียวกัน */
function FieldHead({ children }: { children: ReactNode }) {
  return <div className="flex min-h-6 items-center justify-between gap-2">{children}</div>;
}

/** ช่องเลือกแบบกำหนดเอง (จังหวัด/วันที่/เมนู) ไม่มี id ให้ผูก label จึงใช้ span แทน */
function FieldLabel({
  htmlFor,
  required,
  icon,
  children,
}: {
  htmlFor?: string;
  required?: boolean;
  /** ไอคอนแบรนด์หน้าชื่อช่อง (เช่น Facebook / LINE) — ตกแต่ง ชื่อช่องยังเป็นตัวอักษรเสมอ */
  icon?: ReactNode;
  children: ReactNode;
}) {
  const content = (
    <>
      {icon ? (
        <span className="inline-flex items-center gap-1.5">
          {icon}
          {children}
        </span>
      ) : (
        children
      )}
      {required && <RequiredMark />}
    </>
  );
  return htmlFor ? (
    <label htmlFor={htmlFor} className="text-sm font-medium text-fg">
      {content}
    </label>
  ) : (
    <span className="text-sm font-medium text-fg">{content}</span>
  );
}

/** ความยินยอม 1 ข้อ: กล่องติ๊กจริง (ใช้คีย์บอร์ดได้) + ป้ายจำเป็น/ไม่บังคับ + ลิงก์อ่านฉบับเต็มนอก label */
function ConsentItem({
  id,
  checked,
  onChange,
  required,
  title,
  readMore,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  required?: boolean;
  title: string;
  readMore?: { icon: typeof FileText; label: string; onClick: () => void };
  children: ReactNode;
}) {
  const ReadMoreIcon = readMore?.icon;
  return (
    <div className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
      {/* กรอบแตะรอบช่องติ๊กใหญ่ขึ้น (กล่อง 20px เล็กไปสำหรับนิ้ว) — หน้าตาเท่าเดิม */}
      <label className="-m-2.5 flex shrink-0 cursor-pointer p-2.5">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={`${id}-desc`}
          className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-primary"
        />
      </label>
      <div className="min-w-0 flex-1 space-y-1">
        <label htmlFor={id} className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-fg">
          {title}
          <Badge tone={required ? 'primary' : 'neutral'}>{required ? 'จำเป็น' : 'ไม่บังคับ'}</Badge>
        </label>
        <div id={`${id}-desc`} className="space-y-1 text-sm text-fg-muted">
          {children}
        </div>
        {readMore && ReadMoreIcon && (
          <button
            type="button"
            onClick={readMore.onClick}
            className="-my-2 inline-flex min-h-10 items-center gap-1 text-sm font-medium text-link hover:underline"
          >
            <ReadMoreIcon className="h-4 w-4" aria-hidden />
            {readMore.label}
          </button>
        )}
      </div>
    </div>
  );
}

function SummaryRow({ label, note, children }: { label: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-right text-fg">
        <span className="break-words">{children}</span>
        {note && <span className="mt-0.5 block text-xs text-fg-muted">{note}</span>}
      </dd>
    </div>
  );
}

function VisibilityNote({ visible }: { visible: boolean }) {
  const Icon = visible ? Eye : EyeOff;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {visible ? 'สมาชิกคนอื่นเห็น' : 'ซ่อนจากสมาชิกคนอื่น'}
    </span>
  );
}

function DialogClose({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label="ปิด"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
    >
      <X className="h-5 w-5" aria-hidden />
    </button>
  );
}

/**
 * กรอบหน้าต่าง: มือถือเป็นแผ่นเลื่อนขึ้นจากล่าง จอใหญ่อยู่กลางจอ
 * กด Esc / คลิกพื้นหลังเพื่อปิด (ยกเว้นระหว่างส่งข้อมูล) · โฟกัสย้ายเข้าหน้าต่างตอนเปิด แล้วคืนที่เดิมตอนปิด
 */
function DialogShell({
  labelledBy,
  onClose,
  closeDisabled,
  size = 'md',
  children,
}: {
  labelledBy: string;
  onClose: () => void;
  closeDisabled?: boolean;
  size?: 'md' | 'lg';
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose, closeDisabled });
  useEffect(() => {
    latest.current = { onClose, closeDisabled };
  });

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !latest.current.closeDisabled) latest.current.onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, []);

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-overlay animate-fade-in sm:items-center sm:p-6"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !closeDisabled) onClose();
        }}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy}
          tabIndex={-1}
          className={`flex max-h-[90dvh] w-full flex-col rounded-t-2xl bg-surface shadow-pop outline-none sm:max-h-[85dvh] sm:rounded-2xl ${
            size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg'
          }`}
        >
          {children}
        </div>
      </div>
    </ModalPortal>
  );
}

/** วันเกิดในหน้าสรุปเป็นวันที่แบบไทย (ค่าในฟอร์มเป็น YYYY-MM-DD จาก DatePicker) */
function formatThaiDate(value: string) {
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
}
