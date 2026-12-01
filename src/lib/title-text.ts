/** ฉายายาวเกินนี้ (นับเป็นตัวอักษรที่ตาเห็น) จะถูกย่อเป็น … บนการ์ด/ป๊อปอัป */
export const TITLE_SHORT_LIMIT = 15;

/**
 * แยกข้อความเป็นตัวอักษรที่ตาเห็น — ภาษาไทยนับพยัญชนะพร้อมสระบน/ล่างและวรรณยุกต์เป็น 1 ตัว
 * (นับด้วย .length หรือ code point จะนับ "นี้" เป็น 3 ตัว ฉายาไทยจะถูกตัดสั้นเกินจริง)
 */
function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter('th', { granularity: 'grapheme' });
    return Array.from(seg.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

/** ย่อฉายาที่ยาวเกิน limit ตัว คืน { text, truncated } */
export function shortenTitle(label: string, limit = TITLE_SHORT_LIMIT): { text: string; truncated: boolean } {
  const chars = graphemes(label);
  if (chars.length <= limit) return { text: label, truncated: false };
  return { text: `${chars.slice(0, limit).join('').trimEnd()}…`, truncated: true };
}
