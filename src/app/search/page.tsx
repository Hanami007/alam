import { Suspense } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { YearbookGrid } from '@/modules/yearbook/components/yearbook-grid';

export default function SearchPage() {
  return (
    <AppShell>
      {/* YearbookGrid อ่าน ?user= ด้วย useSearchParams → ต้องอยู่ใน Suspense (ดูเอกสาร useSearchParams: Prerendering) */}
      <Suspense>
        <YearbookGrid />
      </Suspense>
    </AppShell>
  );
}
