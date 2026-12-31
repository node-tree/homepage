#!/usr/bin/env python3
"""포트폴리오 PDF 갈아 끼우기. 주소는 그대로 두고 파일만 바꾼다.
python3 scripts/swap-portfolio.py nodetree <새 PDF>   → www.nodetree.kr/portfolio
python3 scripts/swap-portfolio.py kimbongsu <새 PDF>  → www.nodetree.kr/portfolio/kimbongsu
커밋 · 배포하면 바뀐다. 중간에 실패하면 원래 파일로 되돌린다.
주소 뒤 ?v= 는 파일 지문이다. 전에 받아 본 사람의 브라우저가 옛 파일을 다시 꺼내 쓰지 않게 한다.
"""
import hashlib, re, shutil, subprocess, sys, tempfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
who = sys.argv[1]
assert who in ('nodetree', 'kimbongsu'), 'nodetree 또는 kimbongsu'
NAME = f'{who}-portfolio'
source = Path(sys.argv[2]).expanduser().resolve()
assert source.read_bytes()[:5] == b'%PDF-', 'PDF가 아닙니다'
subprocess.run(['pdfinfo', str(source)], check=True, stdout=subprocess.DEVNULL)  # 깨진 PDF는 손대기 전에 멈춘다

target = ROOT / f'public/pdf/{NAME}.pdf'
touched = [target, ROOT / 'vercel.json', ROOT / 'src/redesign/pdfAttachments.json', ROOT / f'public/pdf-pages/{NAME}']


def swap():
    if source != target:
        shutil.copyfile(source, target)
    version = hashlib.sha256(target.read_bytes()).hexdigest()[:8]
    for path in ('vercel.json', 'src/redesign/pdfAttachments.json'):
        file = ROOT / path
        text, count = re.subn(rf'/pdf/{NAME}\.pdf(\?v=[0-9a-f]+)?', f'/pdf/{NAME}.pdf?v={version}', file.read_text())
        assert count == 1, f'{path}: 자리 {count}곳'
        file.write_text(text)
    # 카드에 적히는 만든 달도 오늘로 바꾼다.
    file = ROOT / 'src/redesign/pdfAttachments.json'
    text, count = re.subn(rf'("id": "{NAME}".*?"kind": ")[^"]*', rf'\g<1>{date.today():%Y년 %-m월}', file.read_text(), count=1, flags=re.S)
    assert count == 1, '카드 자리가 없습니다'
    file.write_text(text)
    pages = ROOT / f'public/pdf-pages/{NAME}'
    for old in pages.glob('p*.webp'):
        old.unlink()
    subprocess.run([sys.executable, str(ROOT / 'scripts/render-pdf-pages.py'), NAME], check=True)
    return version


with tempfile.TemporaryDirectory() as tmp:
    kept = {path: Path(tmp) / str(n) for n, path in enumerate(touched) if path.exists()}
    for path, copy in kept.items():
        shutil.copytree(path, copy) if path.is_dir() else shutil.copyfile(path, copy)
    try:
        version = swap()
    except BaseException:
        for path in touched:
            if path.is_dir():
                shutil.rmtree(path)
            if path in kept:
                shutil.copytree(kept[path], path) if kept[path].is_dir() else shutil.copyfile(kept[path], path)
        print('실패해서 원래 파일로 되돌렸습니다', file=sys.stderr)
        raise
print(f'{source.name} → /pdf/{NAME}.pdf?v={version} ({target.stat().st_size / 1e6:.1f} MB)')
