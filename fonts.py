#!/usr/bin/env python3
"""把頁面用到的字寫進 index.html 的 Google Fonts 連結，瀏覽器只下載這些字。
改過任何文字之後執行：python3 fonts.py（加 --check 只檢查，不寫入）"""
import pathlib, re, sys, urllib.parse
root = pathlib.Path(__file__).resolve().parent
page = (root / 'index.html').read_text()
src = re.sub(r'<!--.*?-->', '', page, flags=re.S)
for f in ('app.js', 'core.js'):
    s = (root / f).read_text()
    src += re.sub(r'(^|\s)//.*', '', re.sub(r'/\*.*?\*/', '', s, flags=re.S))
cjk = ''.join(sorted({c for c in src if ord(c) > 0x7f}))
ascii_ = ''.join(map(chr, range(0x21, 0x7f)))
def link(family, text): return 'https://fonts.googleapis.com/css2?family=' + family + '&display=swap&text=' + urllib.parse.quote(text, safe='')
urls = {'round': link('Chiron+GoRound+TC:wght@500', cjk + ascii_), 'hei': link('Chiron+Hei+HK:wght@400..600', cjk + ascii_), 'num': link('National+Park:wght@300..500', ascii_ + '−→')}
out = page
for k, u in urls.items(): out = re.sub(r'(<link id="font-%s"[^>]*href=")[^"]*' % k, lambda m: m.group(1) + u.replace('&', '&amp;'), out)
if '--check' in sys.argv: sys.exit(0 if out == page else '字型連結和頁面文字不同步，請執行 python3 fonts.py')
(root / 'index.html').write_text(out); print(len(cjk), '個中文與符號')
if '--print' in sys.argv: print('\n'.join(urls.values()))
