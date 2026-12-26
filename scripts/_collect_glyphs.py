#!/usr/bin/env python3
"""build-fonts-redesign.sh 보조 — src/redesign 에서 실사용 글자를 모아 text-file 로 쓴다.

인자: 1) 원본 가변 TTF(유효성 확인용)  2) 출력 텍스트 파일
글 내용은 DB 에 있으므로 공개 API(work · filed · about · cv)의 글자도 함께 모은다.
EXTRA_TEXT=<파일:파일> 을 주면 그 파일의 글자도 더한다(아직 올리지 않은 글).
"""
import os
import pathlib
import string
import sys
import urllib.request

from fontTools.ttLib import TTFont

TTFont(sys.argv[1])  # HTML 오류 페이지를 받았으면 여기서 죽는다

root = pathlib.Path('src/redesign')
txt = ''.join(
    p.read_text(encoding='utf-8', errors='ignore')
    for p in root.rglob('*')
    if p.suffix in {'.ts', '.tsx', '.css'}
)
for name in ('work', 'filed', 'about', 'cv'):
    with urllib.request.urlopen(f'https://www.nodetree.kr/api/{name}', timeout=30) as res:
        txt += res.read().decode('utf-8')
for extra in filter(None, os.environ.get('EXTRA_TEXT', '').split(':')):
    txt += pathlib.Path(extra).read_text(encoding='utf-8')
BASE = string.printable + '·—–‖〈〉《》「」『』…‘’“”→←↑↓±×÷°∙•▪■□※'
chars = sorted(set(txt + BASE) - set('\r'))
pathlib.Path(sys.argv[2]).write_text(''.join(chars), encoding='utf-8')
print(f'  수집 글자 {len(chars)}자')
