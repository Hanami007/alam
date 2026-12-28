'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import { MapPin, Globe, Search, ChevronDown, Check, X } from 'lucide-react';
import { inputClass } from '@/components/ui/primitives';

export interface LocationOption {
  id: number;
  code?: string;
  label: string;
  region?: string;
  metro?: boolean;
  is_international?: boolean;
  country_code?: string;
  flag?: string;
}

interface LocationPickerProps {
  value: string;
  onChange: (val: string) => void;
  options: LocationOption[];
  disabled?: boolean;
  /** คงไว้ให้ผู้เรียกเดิมใช้ได้ — ระบบดีไซน์ใช้สี primary สีเดียวทุกช่อง จึงไม่มีผลกับหน้าตาแล้ว */
  accentColor?: 'indigo' | 'amber';
  placeholder?: string;
  /** คงไว้ให้ผู้เรียกเดิมใช้ได้ — สีมาจาก token ที่สลับโหมดสว่าง/มืดเอง dark กับ light จึงหน้าตาเหมือนกัน */
  theme?: 'dark' | 'light';
  /** คงไว้ให้ผู้เรียกเดิมใช้ได้ — ช่องสูงเท่า inputClass (40px) ทุกขนาด วางคู่ช่องพิมพ์ที่ใช้ inputClass แล้วสูงเท่ากัน */
  size?: 'md' | 'lg';
}

/** ชิปกรองภาค (เฉพาะแท็บประเทศไทย) */
const REGIONS = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'เหนือ', label: 'เหนือ' },
  { id: 'กลาง', label: 'กลาง' },
  { id: 'อีสาน', label: 'อีสาน' },
  { id: 'ใต้', label: 'ใต้' },
  { id: 'ตะวันออก', label: 'ต.อ.' },
  { id: 'ตะวันตก', label: 'ต.ต.' },
];

/** ปุ่มแท็บแบบ segmented control — แคปซูล อันที่เลือก = ไล่สีแบรนด์ (กติกาแท็บของระบบดีไซน์ v2) */
function tabClass(active: boolean) {
  return `flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium transition-[background-color,color,box-shadow] ${
    active ? 'bg-brand text-on-primary shadow-glow-sm' : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
  }`;
}

export function LocationPicker({
  value,
  onChange,
  options = [],
  disabled = false,
  placeholder = 'เลือกจังหวัด หรือ ประเทศที่ทำงาน/ภูมิลำเนา',
}: LocationPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'thailand' | 'international'>('thailand');
  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const containerRef = useRef<HTMLDivElement>(null);

  // Selected Option Object
  const selectedOption = useMemo(() => {
    return options.find((opt) => String(opt.id) === String(value));
  }, [options, value]);

  // Adjust default active tab based on selected value
  useEffect(() => {
    if (selectedOption?.is_international || selectedOption?.region === 'ต่างประเทศ') {
      setActiveTab('international');
    }
  }, [selectedOption]);

  // Handle clicking outside to close
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    // Esc ปิดรายการ — preventDefault ให้ป๊อปอัปที่ครอบอยู่ (ModalPortal) ไม่ปิดตามไปด้วย
    function handleEscape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setIsOpen(false);
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  // Separate Thai vs International options
  const { thaiOptions, intlOptions } = useMemo(() => {
    const thai: LocationOption[] = [];
    const intl: LocationOption[] = [];

    for (const opt of options) {
      const isIntl =
        opt.is_international ||
        opt.region === 'ต่างประเทศ' ||
        (opt.country_code && opt.country_code !== 'TH') ||
        opt.label.includes('Japan') ||
        opt.label.includes('USA') ||
        opt.label.includes('Singapore') ||
        opt.label.includes('Australia') ||
        opt.label.includes('UK');

      if (isIntl) {
        intl.push(opt);
      } else {
        thai.push(opt);
      }
    }
    return { thaiOptions: thai, intlOptions: intl };
  }, [options]);

  // Filter items according to search and active tab
  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const source = activeTab === 'thailand' ? thaiOptions : intlOptions;

    return source.filter((opt) => {
      // Region filter for Thailand
      if (activeTab === 'thailand' && regionFilter !== 'all') {
        if (regionFilter === 'metro' && !opt.metro) return false;
        if (regionFilter !== 'metro' && opt.region !== regionFilter) return false;
      }

      if (!q) return true;
      const matchLabel = opt.label.toLowerCase().includes(q);
      const matchRegion = (opt.region || '').toLowerCase().includes(q);
      const matchCode = (opt.code || '').toLowerCase().includes(q);
      return matchLabel || matchRegion || matchCode;
    });
  }, [activeTab, thaiOptions, intlOptions, searchQuery, regionFilter]);

  return (
    <div className="relative w-full" ref={containerRef}>
      {/* Trigger Button — หน้าตาเดียวกับช่องกรอก (inputClass) · เปิดอยู่ = ขอบ primary */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={`${inputClass} flex cursor-pointer select-none items-center justify-between gap-2 py-2 text-left aria-expanded:border-primary aria-expanded:ring-4 aria-expanded:ring-primary/15`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {selectedOption ? (
            <>
              <span className="flex shrink-0 items-center text-base leading-5 text-fg-muted">
                {selectedOption.flag ||
                  (selectedOption.is_international ? (
                    <Globe className="h-4 w-4" aria-hidden />
                  ) : (
                    <MapPin className="h-4 w-4" aria-hidden />
                  ))}
              </span>
              <div className="truncate">
                <span className="text-base text-fg">{selectedOption.label}</span>
                <span className="ml-2 text-sm text-fg-muted">
                  {selectedOption.is_international
                    ? '(ต่างประเทศ / International)'
                    : `(ภาค${selectedOption.region || 'ไทย'})`}
                </span>
              </div>
            </>
          ) : (
            <span className="truncate text-fg-subtle">{placeholder}</span>
          )}
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-fg-muted transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>

      {/* Popover Dropdown (Strictly constrained within bounds, max-h-56, scrolling smoothly) */}
      {isOpen && (
        <div className="absolute inset-x-0 top-full z-50 mt-1.5 flex animate-slide-up flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
          {/* Header Tabs: Thailand vs International */}
          <div className="border-b border-line p-2">
            <div className="grid grid-cols-2 gap-1 rounded-full border border-line p-1">
              <button
                type="button"
                aria-pressed={activeTab === 'thailand'}
                onClick={() => {
                  setActiveTab('thailand');
                  setRegionFilter('all');
                }}
                className={tabClass(activeTab === 'thailand')}
              >
                <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                <span>ประเทศไทย ({thaiOptions.length})</span>
              </button>

              <button
                type="button"
                aria-pressed={activeTab === 'international'}
                onClick={() => {
                  setActiveTab('international');
                  setRegionFilter('all');
                }}
                className={tabClass(activeTab === 'international')}
              >
                <Globe className="h-4 w-4 shrink-0" aria-hidden />
                <span>ต่างประเทศ ({intlOptions.length})</span>
              </button>
            </div>

            {/* Region Sub-Filter for Thailand */}
            {activeTab === 'thailand' && (
              <div className="scrollbar-none flex items-center gap-1 overflow-x-auto pt-2">
                {REGIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={regionFilter === r.id}
                    onClick={() => setRegionFilter(r.id)}
                    className={`min-h-8 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3 text-sm transition-colors ${
                      regionFilter === r.id
                        ? 'bg-primary-soft font-medium text-primary-soft-fg'
                        : 'text-fg-muted hover:bg-surface-2 hover:text-fg'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Search Input */}
          <div className="relative border-b border-line p-2">
            <Search className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'thailand'
                  ? 'พิมพ์ชื่อจังหวัด เช่น เชียงใหม่, กทม...'
                  : 'พิมพ์ชื่อประเทศ เช่น ญี่ปุ่น, สหรัฐอเมริกา, Japan...'
              }
              className={`${inputClass} pl-9 pr-10`}
              autoFocus
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:bg-surface-2 hover:text-fg"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>

          {/* List of Options (Scrollable, confined to max-h-56) */}
          <div className="max-h-56 space-y-0.5 overflow-y-auto p-1">
            {filteredList.length === 0 ? (
              <div className="p-4 text-center text-sm text-fg-muted">
                ไม่พบผลการค้นหาสำหรับ &quot;{searchQuery}&quot;
              </div>
            ) : (
              filteredList.map((opt) => {
                const isSelected = String(opt.id) === String(value);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChange(String(opt.id));
                      setIsOpen(false);
                      setSearchQuery('');
                    }}
                    className={`flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-control px-2.5 py-2 text-left text-sm transition-colors ${
                      isSelected ? 'bg-primary-soft font-medium text-primary-soft-fg' : 'text-fg hover:bg-surface-2'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={`flex shrink-0 items-center text-base ${isSelected ? '' : 'text-fg-muted'}`}>
                        {opt.flag ||
                          (opt.is_international ? (
                            <Globe className="h-4 w-4" aria-hidden />
                          ) : (
                            <MapPin className="h-4 w-4" aria-hidden />
                          ))}
                      </span>
                      <span className="min-w-0 break-words">{opt.label}</span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {opt.region && <span className={`text-xs ${isSelected ? '' : 'text-fg-muted'}`}>{opt.region}</span>}
                      {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Bottom Hint */}
          <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-fg-muted">
            <span className="inline-flex items-center gap-1">
              {activeTab === 'international' ? (
                <><Globe className="h-3.5 w-3.5 shrink-0" aria-hidden /> หมุดจะไปปรากฏบนแผนที่โลก 3D (CSMJU Global)</>
              ) : (
                <><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /> หมุดจะปรากฏบนแผนที่ประเทศไทยและแผนที่โลก</>
              )}
            </span>
            <span className="shrink-0 tabular-nums">
              {filteredList.length} รายการ
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
