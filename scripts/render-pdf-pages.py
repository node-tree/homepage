#!/usr/bin/env python3
"""Read PDFs only; generate reproducible WebP previews inside this worktree.
Requires Poppler (pdftoppm) and Pillow. Run: python3 scripts/render-pdf-pages.py [id ...]
"""
import hashlib
import json
import sys
from pathlib import Path
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
LONG_EDGE = 1600
QUALITY = 88

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def render(item):
    source = ROOT / 'public' / item['pdfUrl'].split('?')[0].lstrip('/')
    original = digest(source)
    target = ROOT / 'public/pdf-pages' / item['id']
    target.mkdir(parents=True, exist_ok=True)
    scratch = ROOT / '_comp/pdf-render-tmp'
    scratch.mkdir(parents=True, exist_ok=True)
    pages = []
    with tempfile.TemporaryDirectory(dir=scratch) as tmp:
        # 쪽이 많은 책은 네 토막으로 나눠 함께 그린다. 자리 수는 pdftoppm 이 전체 쪽수에 맞춰 붙이므로 이름 순서가 그대로다.
        info = subprocess.run(['pdfinfo', str(source)], check=True, capture_output=True, text=True).stdout
        count = int(info.split('Pages:')[1].split()[0])
        step = -(-count // 4)
        jobs = [subprocess.Popen(['pdftoppm', '-f', str(first), '-l', str(min(first + step - 1, count)), '-scale-to', str(LONG_EDGE), '-png', str(source), str(Path(tmp) / 'page')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) for first in range(1, count + 1, step)]
        assert not any([job.wait() for job in jobs]), 'pdftoppm failed'
        for i, png in enumerate(sorted(Path(tmp).glob('page-*.png')), 1):
            name = f'p{i:03}.webp'
            with Image.open(png) as image:
                image = image.convert('RGB')
                image.save(target / name, 'WEBP', quality=QUALITY, method=6)
                pages.append({'src': f'/pdf-pages/{item["id"]}/{name}', 'width': image.width, 'height': image.height, 'bytes': (target / name).stat().st_size})
                if i == 1:
                    image.thumbnail((360, 360))
                    image.save(target / 'cover.webp', 'WEBP', quality=QUALITY, method=6)
    assert len(pages) == count, f'{len(pages)} of {count} pages rendered'
    assert digest(source) == original, 'Source PDF changed during rendering'
    manifest = {'version': 1, 'sourceSha256': original, 'sourceBytes': source.stat().st_size, 'pageCount': len(pages), 'longEdge': LONG_EDGE, 'quality': QUALITY, 'previewBytes': sum(p['bytes'] for p in pages), 'cover': f'/pdf-pages/{item["id"]}/cover.webp', 'pages': pages}
    (target / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print(f'{item["id"]}: {len(pages)} pages, {manifest["previewBytes"]:,} bytes; original hash verified', flush=True)

if __name__ == '__main__':
    items = json.loads((ROOT / 'src/redesign/pdfAttachments.json').read_text())
    items = [item for item in items if not sys.argv[1:] or item['id'] in sys.argv[1:]]
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(render, items))
    (ROOT / '_comp/pdf-render-tmp').rmdir()
