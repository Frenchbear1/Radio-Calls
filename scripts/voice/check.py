"""
Listens to rendered clips through the radio filter with a small recogniser and lists the ones it misheard.
  python3 scripts/voice/check.py [count]
A listing is a prompt to go and listen, not proof of a fault: the recogniser is weak on aviation words.
"""
import json, os, random, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import tts
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
D = {w: str(i) for i, w in enumerate('zero one two three four five six seven eight nine'.split())}
D['niner'] = '9'
T = dict(zip('ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(), range(10, 20)))
T.update(zip('twenty thirty forty fifty sixty seventy eighty ninety'.split(), range(20, 100, 10)))


def digits(t):
    """Only the digits, in order: the part a pilot can't afford to mishear. "4,500", "four thousand five hundred" -> 4500."""
    ws = re.findall(r"\d+|[a-z']+", re.sub(r'(\d),(?=\d{3})', r'\1', t.lower()))
    out, i = '', 0
    while i < len(ws):
        w, nxt = ws[i], ws[i + 1:i + 4]
        if w == 'thousand':
            if len(nxt) > 1 and nxt[1] == 'hundred' and (nxt[0] in D or nxt[0].isdigit()):
                out += D.get(nxt[0], nxt[0]) + '00'; i += 2
            else:
                out += '000'
        elif w == 'hundred': out += '00'
        elif w.isdigit(): out += w
        elif w in D: out += D[w]
        elif w in T:
            n = T[w]
            if n >= 20 and nxt and D.get(nxt[0], '0') != '0':
                n += int(D[nxt[0]]); i += 1
            out += str(n)
        i += 1
    return out


def load(p):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(b, dtype=np.float32)


if __name__ == '__main__':
    ear = tts.Ear()
    plan = json.loads(subprocess.run(['npx', 'tsx', f'{ROOT}/scripts/voice/lines.ts'], cwd=ROOT, capture_output=True, check=True, text=True).stdout)
    js = [j for j in plan['jobs'] if os.path.exists(f"{ROOT}/public/voice/l/{j['id']}.mp3")]
    random.seed(7); random.shuffle(js); js = js[:int(sys.argv[1]) if len(sys.argv) > 1 else 60]
    ok = n = 0
    for j in js:
        h = ear.hear(tts.radio(load(f"{ROOT}/public/voice/l/{j['id']}.mp3")))
        a, b = digits(j['text']), digits(h)
        if a:
            n += 1; ok += a == b
        if a != b:
            print(f"{j['voice']:7} {j['id']}\n   said  {j['text']}\n   heard {h}")
    print(f'{ok}/{n} clips with every digit heard right')
