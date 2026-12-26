#!/usr/bin/env python3
"""build-fonts-ext.py — 화면 서브셋(NotoSansKR-*.woff2)에 없는 글자를 조각 글꼴로 만든다.

글 · 이력은 DB에서 오므로 src/redesign 에 없는 글자가 섞인다. 그 글자만 시스템 글꼴로 얇게 보이던 것을 막는다.
  첫 조각   = 지금 공개된 글에 쓰인 글자 가운데 빠진 것(없으면 만들지 않는다)
  나머지 셋 = 그 밖의 완성형 한글(KS X 1001 2,350자)
fonts.css 의 unicode-range 덕분에 그 글자가 화면에 있을 때만 받는다.

쓰는 법: python3 scripts/build-fonts-ext.py <NotoSansKR 300·400·500 ttf 가 든 폴더>
  폴더 안 이름은 N300.ttf · N400.ttf · N500.ttf (build-fonts-redesign.sh 의 instancer 결과와 같다).
  @font-face 묶음을 표준 출력으로 내보낸다 → fonts.css 의 「화면 서브셋에 없는 글자 조각」 아래를 바꾼다.
필요: pip install "fonttools[woff]" brotli
"""
import json, re, subprocess, sys, tempfile, urllib.request
from pathlib import Path
from fontTools.ttLib import TTFont

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'src/assets/fonts/redesign'
API = 'https://www.nodetree.kr/api/'
PAGES = ('cv', 'work', 'filed', 'about', 'home', 'contact')
WEIGHTS = (300, 400, 500)


def ranges(codes):
    out, a, b = [], codes[0], codes[0]
    for c in codes[1:]:
        if c == b + 1:
            b = c
        else:
            out.append((a, b))
            a = b = c
    out.append((a, b))
    return ', '.join(f'U+{x:04X}' if x == y else f'U+{x:04X}-{y:04X}' for x, y in out)


def ks_hangul():
    return {ord(bytes([a, b]).decode('euc-kr')) for a in range(0xB0, 0xC9) for b in range(0xA1, 0xFF)}


base = set(TTFont(OUT / 'NotoSansKR-400.woff2').getBestCmap())
full = set(TTFont(SRC / 'N400.ttf').getBestCmap())
text = ''
for page in PAGES:
    with urllib.request.urlopen(API + page, timeout=20) as r:
        text += json.dumps(json.loads(r.read()), ensure_ascii=False)
used = {ord(c) for c in re.sub(r'https?://\S+', '', text) if ord(c) > 0x7F}

first = sorted((used - base) & full)
rest = sorted((ks_hangul() - base - set(first)) & full)
step = -(-len(rest) // 3)
slices = [s for s in [first, *(rest[i:i + step] for i in range(0, len(rest), step))] if s]

for i, codes in enumerate(slices, 1):
    with tempfile.NamedTemporaryFile('w', suffix='.txt') as f:
        f.write('\n'.join(f'{c:04X}' for c in codes))
        f.flush()
        for w in WEIGHTS:
            name = f'NotoSansKR-{w}-ext{i}.woff2'
            subprocess.run([sys.executable, '-m', 'fontTools.subset', str(SRC / f'N{w}.ttf'), '--flavor=woff2',
                            '--layout-features=*', f'--unicodes-file={f.name}', f'--output-file={OUT / name}'], check=True)
            print("@font-face {\n  font-family: 'Noto Sans KR';\n  font-style: normal;\n"
                  f"  font-weight: {w};\n  font-display: swap;\n"
                  f"  src: url('../assets/fonts/redesign/{name}') format('woff2');\n"
                  f"  unicode-range: {ranges(codes)};\n}}")
            print(f'{name} {len(codes)}자 {(OUT / name).stat().st_size}B', file=sys.stderr)
