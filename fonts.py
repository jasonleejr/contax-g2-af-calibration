#!/usr/bin/env python3
"""把頁面用到的字寫進 index.html 的 Google Fonts 連結，瀏覽器只下載這些字。
改過任何文字之後執行：python3 fonts.py（加 --check 只檢查，不寫入）。先跑 lang.py 再跑這個
空格也要在清單裡，否則會改用系統字型的空格，中英文之間會太寬。"""
import json, pathlib, re, sys, urllib.parse
root = pathlib.Path(__file__).resolve().parent
page = (root / 'index.html').read_text()
src = re.sub(r'<!--.*?-->', '', page, flags=re.S)
for f in ('app.js', 'core.js', 'ui.js', 'pages.js', 'settings.js'):
    s = (root / f).read_text()
    src += re.sub(r'(^|\s)//.*', '', re.sub(r'/\*.*?\*/', '', s, flags=re.S))
cjk = ''.join(sorted({c for c in src if ord(c) > 0x7f}))
ascii_ = ''.join(map(chr, range(0x20, 0x7f)))
rows = [b.split('\n')[1:] for b in (root / 'lang/strings.txt').read_text().strip().split('\n\n')]   # 每則的英、日、德、法
other = ''.join(sorted({c for r in rows for i in (0, 2, 3) for c in r[i] if ord(c) > 0x7f} - {'␠'} | {'\u00a0'}))
kana = ''.join(sorted({c for r in rows for c in r[1] if ord(c) > 0x7f}))
def link(family, text): return 'https://fonts.googleapis.com/css2?family=' + family + '&display=swap&text=' + urllib.parse.quote(text, safe='')
urls = {
    'latin': link('STIX+Two+Text:wght@400..600', ascii_ + '±×÷–−→' + ''.join(c for c in other if c not in '±×÷–−→')),
    'kai': link('Iansui', cjk),   # 沒有標楷體時用
    'ming': link('Noto+Serif+TC:wght@400', cjk),   # 沒有新細明體時用
}
out = page
for k, u in urls.items(): out = re.sub(r'(<link id="font-%s"[^>]*href=")[^"]*' % k, lambda m: m.group(1) + u.replace('&', '&amp;'), out)
ja = root / 'lang/ja.js'; js = ja.read_text()   # 日文字型只在選日文時載入
new = re.sub(r'window\.L10N_FONTS = .*\n', '', js) + 'window.L10N_FONTS = ' + json.dumps([link('Noto+Serif+JP:wght@400', kana), link('Klee+One', kana)]) + ';\n'
if '--check' in sys.argv: sys.exit(0 if out == page and new == js else '字型連結和頁面文字不同步，請執行 python3 fonts.py')
(root / 'index.html').write_text(out); ja.write_text(new); print(len(cjk), '個中文與符號')
if '--print' in sys.argv: print('\n'.join(urls.values()))
