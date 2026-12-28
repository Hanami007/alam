const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

/**
 * แปลงวันที่ (เช่น birth_date) เป็นวันที่แบบไทย "12 มีนาคม 2545"
 *
 * อ่านแค่ส่วน YYYY-MM-DD ตรง ๆ ไม่ผ่าน Date/timezone — คอลัมน์ DATE ไม่มีเวลา ถ้าแปลงผ่าน Date
 * วันอาจเลื่อนไป 1 วันตาม timezone ของเครื่อง. รับ Date ได้ด้วย (ใช้วันตามเวลาท้องถิ่นแบบที่ pg สร้าง)
 * คืน null ถ้าค่าว่างหรืออ่านไม่ออก
 */
export function formatThaiDate(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  let y: number, m: number, d: number;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    y = value.getFullYear();
    m = value.getMonth() + 1;
    d = value.getDate();
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value).trim());
    if (!match) return null;
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${d} ${THAI_MONTHS[m - 1]} ${y + 543}`;
}
