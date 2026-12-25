"""Moves CSS onto DESIGN.md's scales: text sizes, corners, weights, times and the app's gold. Safe to run again.
python tools/design_snap.py            all of src/*.css
Sizes over 26px and icon-font sizes are left alone; so are colours other than the old hand-written golds."""
import glob, re
FS = {12: 'xs', 13: 'sm', 14: 'md', 16: 'lg', 20: 'xl', 25: 'page'}
def size(px):
    if px <= 12.25: return 12
    if px <= 13.25: return 13
    if px <= 15: return 14
    if px <= 17.5: return 16
    if px <= 22: return 20
    if px <= 26: return 25
    return None
def fs(px):
    s = size(px); return f'var(--fs-{FS[s]})' if s else f'{px:g}px'
def radius(m):
    def one(t):
        v = float(t.group(1))
        if v == 0: return t.group(0)
        if v >= 16: return 'var(--r-pill)'
        return 'var(--r-sm)' if v <= 5 else 'var(--r-md)' if v <= 8 else 'var(--r-lg)'
    return m.group(1) + re.sub(r'(?<![\w.-])(\d*\.?\d+)px', one, m.group(2))
def weight(n): n = int(n); return n if n < 100 else (400 if n < 600 else 600)
GOLD = r'#(?:e6c36a|c39a5b|e8b44c|e8b654|e8b45a|c9a264|dcb25a|e7c272|ebbf79)'
def gold(m):
    a = m.group(1)
    return 'var(--gold)' if not a else f'color-mix(in srgb, var(--gold) {round(int(a, 16) / 2.55)}%, transparent)'
for f in glob.glob('src/*.css'):
    raw = open(f, 'rb').read(); crlf = b'\r\n' in raw; s = raw.decode().replace('\r\n', '\n')
    out = []
    # Comments stay as written.
    for part in re.split(r'(/\*.*?\*/)', s, flags=re.S):
        if part.startswith('/*'): out.append(part); continue
        part = re.sub(r'(font-size:\s*)(\d*\.?\d+)px', lambda m: m.group(1) + fs(float(m.group(2))), part)
        part = re.sub(r'(font:[^;{}]*?)(?<![\w.])(\d*\.?\d+)px', lambda m: m.group(1) + fs(float(m.group(2))), part)
        part = re.sub(r'(font:\s*(?:italic\s+)?)(\d{3})\b', lambda m: m.group(1) + str(weight(m.group(2))), part)
        part = re.sub(r'(font-weight:\s*)(\d{3})\b', lambda m: m.group(1) + str(weight(m.group(2))), part)
        part = re.sub(r'(border(?:-(?:top|bottom)-(?:left|right))?-radius:)([^;{}]+)', radius, part)
        # The colour definitions themselves stay (--gold: ...).
        lines = []
        for l in part.split('\n'):
            if not re.search(r'--gold\w*(-bg)?:|@font-face|\.r-|\.k-', l):
                l = re.sub(r'var\(--gold,\s*#[0-9a-f]{6}\)', 'var(--gold)', l)
                l = re.sub(GOLD + r'([0-9a-f]{2})?(?![0-9a-fA-F])', gold, l)
                l = re.sub(r'rgba\((?:220, ?178, ?90|230, ?195, ?106|195, ?154, ?91), ?(\d*\.?\d+)\)', lambda m: f'color-mix(in srgb, var(--gold) {float(m.group(1)) * 100:g}%, transparent)', l)
            lines.append(l)
        out.append('\n'.join(lines))
    t = ''.join(out)
    if t != s:
        print(f, sum(a != b for a, b in zip(s.split('\n'), t.split('\n'))), 'lines')
        open(f, 'wb').write((t.replace('\n', '\r\n') if crlf else t).encode())
