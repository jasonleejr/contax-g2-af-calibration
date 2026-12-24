#!/usr/bin/env python3
"""把 lang/strings.txt 轉成 lang/en.js、ja.js、de.js、fr.js。
改過任何文字之後執行：python3 lang.py（加 --check 只檢查，不寫入）

strings.txt 一則五行：中文、英文、日文、德文、法文，中間空一行。行尾的空格寫成 ␠。
「寫入@欄」的 @欄 只用來分辨同一個詞的不同用法，不會顯示。
{0} 是數字或零件名，{0:單數|複數} 依數量選一個。
檢查三件事：頁面和程式裡的每一句中文都有對照、沒有多餘的、佔位符和標籤在各語言都一樣。"""
import collections, html.parser, json, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent
CJK = re.compile(r'[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]')
LANGS = ['en', 'ja', 'de', 'fr']
VOID = {'br', 'img', 'input', 'meta', 'link', 'source', 'use', 'path', 'col'}

# ---------- JS：引號裡的中文 ----------
def literals(s):
    i, prev = 0, ''
    while i < len(s):
        c = s[i]
        if s.startswith('/*', i): i = s.index('*/', i) + 2; continue
        if s.startswith('//', i) and (i == 0 or s[i - 1] in ' \n'): i = s.index('\n', i); continue
        if c == '/' and prev in '(,=:[!&|?{};+':
            i += 1; cls = False
            while s[i] != '/' or cls:
                if s[i] == '\\': i += 1
                elif s[i] in '[]': cls = s[i] == '['
                i += 1
            i += 1; prev = '/'; continue
        if c in '\'"':
            j = i + 1
            while s[j] != c: j += 2 if s[j] == '\\' else 1
            yield i, s[i + 1:j]
            i = j + 1; prev = c; continue
        if not c.isspace(): prev = c
        i += 1

# ---------- HTML：和 i18n.js 的 units() 用同樣的規則切段 ----------
class Page(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False); self.top = {'tag': 'root', 'attrs': {}, 'kids': []}; self.at = [self.top]; self.attrs = []
    def handle_starttag(self, tag, attrs):
        node = {'tag': tag, 'attrs': dict(attrs), 'kids': [], 'open': self.get_starttag_text()}
        self.at[-1]['kids'].append(node)
        for k, v in attrs:
            if (k in ('aria-label', 'alt', 'placeholder', 'data-nav') or (tag == 'meta' and k == 'content' and dict(attrs).get('name') == 'description')) and v and CJK.search(v): self.attrs.append(v)
        if tag not in VOID and not node['open'].endswith('/>'): self.at.append(node)
    def handle_startendtag(self, tag, attrs): self.handle_starttag(tag, attrs)
    def handle_endtag(self, tag):
        if tag == 'html': return
        while self.at[-1]['tag'] != tag: self.at.pop()
        self.at.pop()
    def handle_data(self, d): self.at[-1]['kids'].append(d)
    def handle_entityref(self, n): self.handle_data('&' + n + ';')
def inner(n): return ''.join(k if isinstance(k, str) else k['open'] + ('' if k['tag'] in VOID else inner(k) + '</' + k['tag'] + '>') for k in n['kids'])
def units(n):
    if n['tag'] in ('script', 'style', 'noscript', 'svg', 'picture', 'img') or n['attrs'].get('translate') == 'no': return
    if n['tag'] in ('p', 'h1', 'h2', 'h3', 'dt', 'dd') or any(isinstance(k, str) and k.strip() for k in n['kids']):
        t = re.sub(r'\s+', ' ', inner(n)).strip()
        if CJK.search(re.sub(r'<[^>]*>', '', t)): yield from [n['attrs']['data-t']] if 'data-t' in n['attrs'] else [x.strip() for x in t.split('<br>')]
        return
    for k in n['kids']:
        if not isinstance(k, str): yield from units(k)

def used():
    keys, wrong = collections.OrderedDict(), []
    text = (root / 'index.html').read_text(); page = Page(); page.feed(text[text.index('<head>'):])
    for k in [u for n in page.top['kids'] if not isinstance(n, str) and n['tag'] == 'body' for u in units(n)] + page.attrs: keys[k] = 'index.html'
    for f in ('core.js', 'ui.js', 'app.js', 'pages.js', 'settings.js'):
        s = (root / f).read_text()
        for i, t in literals(s):
            if not CJK.search(t): continue
            if f != 'core.js' and not re.search(r'\bT(\.id)?\($', s[:i]): wrong.append('%s:%d 沒有用 T() 包起來：%s' % (f, s.count('\n', 0, i) + 1, t))
            keys.setdefault(t, f)
    return keys, wrong
def table():
    out = collections.OrderedDict()
    for block in re.split(r'\n\s*\n', (root / 'lang/strings.txt').read_text().strip()):
        lines = [l for l in block.split('\n') if not l.startswith('# ')]
        if lines: out[lines[0].replace('␠', ' ')] = [l.replace('␠', ' ') for l in lines[1:]]
    return out
def marks(s): return sorted(set(re.findall(r'\{(\d)', s))), sorted(t for t in re.findall(r'</?[a-z]\w*', re.sub(r'<span class="nb">(.*?)</span>', r'\1', s)))

def main():
    keys, bad = used(); t = table()
    if '--missing' in sys.argv: print('\n'.join(k for k in keys if k not in t)); return
    bad += ['沒有翻譯：' + k for k in keys if k not in t] + ['沒有用到：' + k for k in t if k not in keys]
    for k, row in t.items():
        if len(row) != 4 or not all(row): bad.append('不是四種語言：' + k); continue
        for l, v in zip(LANGS, row):
            if marks(v) != marks(k): bad.append('%s 的佔位符或標籤不同：%s → %s' % (l, k, v))
            if l != 'ja' and CJK.search(v): bad.append('%s 還有中文：%s' % (l, v))
    if bad: sys.exit('\n'.join(bad) + '\n共 %d 個問題' % len(bad))
    for n, l in enumerate(LANGS):
        js = '/* 由 lang.py 產生，不要直接改。文字在 strings.txt */\nwindow.L10N = {\n' + ',\n'.join('  %s: %s' % (json.dumps(k, ensure_ascii=False), json.dumps(v[n], ensure_ascii=False)) for k, v in t.items()) + '\n};\n'
        f = root / 'lang' / (l + '.js'); old = f.read_text() if f.exists() else ''
        fonts = re.search(r'window\.L10N_FONTS = .*\n', old)
        if fonts: js += fonts.group(0)
        if js != old:
            if '--check' in sys.argv: sys.exit(l + '.js 和 strings.txt 不同步，請執行 python3 lang.py')
            f.write_text(js)
    print(len(t), '則 × 4 種語言')
if __name__ == '__main__': main()
