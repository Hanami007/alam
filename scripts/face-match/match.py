"""
จับคู่ใบหน้ารูปเดี่ยวใน NAS ที่ยังไม่มีชื่อ กับรูปอ้างอิงที่ตั้งชื่อเป็นรหัสนักศึกษาแล้ว (อ่านอย่างเดียว ไม่แก้ไฟล์บน NAS)

  python match.py --folder "รุ่น 28/ธรรมเนียบ"

ผลลัพธ์: out/<โฟลเดอร์>.csv (path, student_id, score, second, margin, decision) — ข้อมูลส่วนบุคคล
เก็บเฉพาะในเครื่องแอดมิน ห้าม commit/เผยแพร่ · แล้วใช้ import-suggestions.ts สร้าง "แท็กรอยืนยัน" ให้เจ้าตัวกดยอมรับเอง

ความเป็นส่วนตัว (PDPA ม.26 ข้อมูลชีวภาพ): ลายเซ็นใบหน้า (embedding) อยู่ในหน่วยความจำระหว่างรันเท่านั้น
ไม่เขียนลงดิสก์หรือฐานข้อมูล · รูปที่ดาวน์โหลดเป็นภาพย่อ (thumbnail) เก็บแคชใน cache/ ลบได้ทุกเมื่อ

โมเดล: OpenCV Zoo YuNet (ตรวจจับใบหน้า) + SFace (จดจำใบหน้า) — Apache License 2.0
"""
import argparse
import csv
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
NAS_ROOT = '/studio/ธรรมเนียบรุ่น 20 - ปัจจุบัน'
ID_NAME = re.compile(r'^(\d{8,10})\.(jpe?g|png)$', re.I)
IMAGE = re.compile(r'\.(jpe?g|png)$', re.I)

# SFace: cosine ≥ 0.363 = คนเดียวกัน (ค่าแนะนำของ OpenCV) — ตั้งเข้มกว่าและต้องห่างอันดับสองพอ
SUGGEST_SCORE = 0.45
SUGGEST_MARGIN = 0.06
MIN_SCORE = 0.363


def env():
    values = {}
    for line in (ROOT / '.env.local').read_text(encoding='utf-8').splitlines():
        m = re.match(r'^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$', line)
        if m:
            values[m.group(1)] = m.group(2)
    return values


class Nas:
    def __init__(self, host, user, password):
        self.host = host.rstrip('/')
        q = urllib.parse.urlencode({'api': 'SYNO.API.Auth', 'version': 7, 'method': 'login', 'account': user,
                                    'passwd': password, 'session': 'FileStation', 'format': 'sid'})
        data = self._json(f'{self.host}/webapi/entry.cgi?{q}')
        if not data.get('success'):
            sys.exit('เข้าสู่ระบบ NAS ไม่สำเร็จ')  # ไม่พิมพ์ URL — มีรหัสผ่าน
        self.sid = data['data']['sid']

    def _json(self, url):
        with urllib.request.urlopen(url, timeout=30) as res:
            return json.loads(res.read().decode('utf-8'))

    def list(self, rel):
        q = urllib.parse.urlencode({'api': 'SYNO.FileStation.List', 'version': 2, 'method': 'list',
                                    'folder_path': f'{NAS_ROOT}/{rel}', '_sid': self.sid})
        data = self._json(f'{self.host}/webapi/entry.cgi?{q}')
        return data.get('data', {}).get('files', []) if data.get('success') else []

    def thumb(self, rel):
        q = urllib.parse.urlencode({'api': 'SYNO.FileStation.Thumb', 'version': 2, 'method': 'get', 'size': 'large',
                                    'path': f'{NAS_ROOT}/{rel}', '_sid': self.sid})
        for attempt in range(4):  # NAS ภายนอกมหาวิทยาลัยหลุดบ่อย ต้อง retry
            try:
                with urllib.request.urlopen(f'{self.host}/webapi/entry.cgi?{q}', timeout=60) as res:
                    if res.headers.get('content-type', '').startswith('image/'):
                        return res.read()
            except Exception:
                pass
            time.sleep(1.5 * (attempt + 1))
        return None


def cached_image(nas, rel):
    path = HERE / 'cache' / rel
    if not path.exists():
        data = nas.thumb(rel)
        if not data:
            return None
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)  # cv2.imwrite เขียน path ภาษาไทยบน Windows ไม่ได้ — เขียนเป็น bytes แทน
    return cv2.imdecode(np.frombuffer(path.read_bytes(), np.uint8), cv2.IMREAD_COLOR)


def face_feature(detector, recognizer, img):
    if img is None:
        return None
    h, w = img.shape[:2]
    detector.setInputSize((w, h))
    _, faces = detector.detect(img)
    if faces is None or len(faces) == 0:
        return None
    face = max(faces, key=lambda f: f[2] * f[3])  # รูปเดี่ยว: ใช้ใบหน้าที่ใหญ่ที่สุด
    aligned = recognizer.alignCrop(img, face)
    return recognizer.feature(aligned)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--folder', required=True, help='เช่น "รุ่น 28/ธรรมเนียบ"')
    ap.add_argument('--workers', type=int, default=4)
    args = ap.parse_args()

    e = env()
    nas = Nas(e.get('NAS_BASE_URL') or 'https://nas.csmju.com', e['NAS_USERNAME'], e['NAS_PASSWORD'])
    files = [f['name'] for f in nas.list(args.folder) if not f.get('isdir') and IMAGE.search(f['name'])]
    refs = [n for n in files if ID_NAME.match(n)]
    unnamed = [n for n in files if not ID_NAME.match(n)]
    print(f'{args.folder}: รูปอ้างอิง {len(refs)} · ยังไม่มีชื่อ {len(unnamed)}', flush=True)

    done = 0
    def fetch(name):
        nonlocal done
        img = cached_image(nas, f'{args.folder}/{name}')
        done += 1
        if done % 20 == 0:
            print(f'  ดึงภาพแล้ว {done}/{len(files)}', flush=True)
        return name, img

    with ThreadPoolExecutor(args.workers) as pool:
        images = dict(pool.map(fetch, files))

    detector = cv2.FaceDetectorYN.create(str(HERE / 'models/face_detection_yunet_2023mar.onnx'), '', (320, 320), 0.8)
    recognizer = cv2.FaceRecognizerSF.create(str(HERE / 'models/face_recognition_sface_2021dec.onnx'), '')

    ref_features = {}
    for name in refs:
        feat = face_feature(detector, recognizer, images.get(name))
        if feat is not None:
            ref_features[ID_NAME.match(name).group(1)] = feat
    print(f'รูปอ้างอิงที่เจอใบหน้า {len(ref_features)}/{len(refs)}', flush=True)

    out_dir = HERE / 'out'
    out_dir.mkdir(exist_ok=True)
    out_path = out_dir / (args.folder.replace('/', '_') + '.csv')
    counts = {'suggest': 0, 'low': 0, 'no_match': 0, 'no_face': 0, 'no_image': 0}
    with out_path.open('w', newline='', encoding='utf-8-sig') as fh:
        writer = csv.writer(fh)
        writer.writerow(['nas_path', 'student_id', 'score', 'second', 'margin', 'decision'])
        for name in unnamed:
            img = images.get(name)
            if img is None:
                decision, row = 'no_image', ['', '', '', '']
            else:
                feat = face_feature(detector, recognizer, img)
                if feat is None:
                    decision, row = 'no_face', ['', '', '', '']
                else:
                    scores = sorted(((float(recognizer.match(feat, rf, cv2.FaceRecognizerSF_FR_COSINE)), sid)
                                     for sid, rf in ref_features.items()), reverse=True)
                    best, sid = scores[0] if scores else (0.0, '')
                    second = scores[1][0] if len(scores) > 1 else 0.0
                    margin = best - second
                    if best >= SUGGEST_SCORE and margin >= SUGGEST_MARGIN:
                        decision = 'suggest'
                    elif best >= MIN_SCORE:
                        decision = 'low'
                    else:
                        decision = 'no_match'
                    row = [sid, f'{best:.3f}', f'{second:.3f}', f'{margin:.3f}']
            counts[decision] += 1
            writer.writerow([f'{args.folder}/{name}', *row, decision])
    print('ผล:', ', '.join(f'{k} {v}' for k, v in counts.items()), flush=True)
    print(f'บันทึก {out_path.relative_to(ROOT)} (ข้อมูลส่วนบุคคล — อยู่ในเครื่องเท่านั้น)', flush=True)


if __name__ == '__main__':
    main()
