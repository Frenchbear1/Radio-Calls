"""
Renders every controller and pilot line to public/voice. Safe to stop and restart: only missing clips are made.

  nice -n 15 python3 scripts/voice/render.py            lines, then the word bank
  python3 scripts/voice/render.py --only lines|bank     one half
  python3 scripts/voice/render.py --prune               also delete clips no scenario uses any more
  python3 scripts/voice/render.py --status              count what's missing, render nothing

Needs: sherpa_onnx, numpy, scipy, phonemizer-fork, espeakng-loader, ffmpeg, and Kokoro in $KOKORO_DIR.
One thread. Output: l/<id>.mp3 (whole lines and line parts), bank/<voice>-<pack>.{bin,json}, fx/, manifest.json.
"""
import argparse, fcntl, hashlib, json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import tts
from check import digits

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = f'{ROOT}/public/voice'
CACHE = f'{tts.WORK}/bank-cache'
BANK_RATE = 1.2
ap = argparse.ArgumentParser()
ap.add_argument('--only', choices=['lines', 'bank'])
ap.add_argument('--prune', action='store_true')
ap.add_argument('--status', action='store_true')
ap.add_argument('--packs', default='cs,core,names')
ap.add_argument('--rank', type=int, default=99, help='lines up to this level: 0 ppl and lessons, 1 ifr, 2 com, 3 emergency, 4 abnormal, 5 atp')
ap.add_argument('--shard', default='0/1', help='i/n: this run takes every nth line, so n runs can share the work')
ap.add_argument('--duty', type=float, default=1, help='share of one core to use, e.g. 0.5 beside another run')
ap.add_argument('--redo', help='comma-separated words: re-render every clip that says one of them')
ap.add_argument('--voice', help='only this voice, for the word bank')
ap.add_argument('--limit', type=int, default=10 ** 9)
A = ap.parse_args()


def node(script):
    return json.loads(subprocess.run(['npx', 'tsx', f'{ROOT}/scripts/voice/{script}'], cwd=ROOT, capture_output=True, check=True, text=True).stdout)


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + '.tmp', 'wb') as f:
        f.write(data)
    os.replace(path + '.tmp', path)


LETTER = dict(a='A', b='bi', c='si', d='di', e='i', f='ɛf', g='ʤi', h='Aʧ', i='I', j='ʤA', k='kA', l='ɛl', m='ɛm', n='ɛn', o='O', p='pi',
              q='kju', r='ɑɹ', s='ɛs', t='ti', u='ju', v='vi', w='dˈʌbəlju', x='ɛks', y='wI', z='zi')
SPELL = set('MOA EDCT TFR ELT GPU APU GWB AGL SFRA MSL QNH QFE VMC IMC NWS ACARS'.split()) - {'ACARS'}
tts.SAY.update({'adiz': 'ˈAdˌɪz', 'etops': 'ˈitˌɑps', 'vortac': 'vˈɔɹtˌæk', 'acars': 'ˈAkˌɑɹz', 'sid': 'sˈɪd', 'star': 'stˈɑɹ', 'cap': 'kˈæp', 'vasi': 'vˈæzi',
                'papi': 'pˈæpi', 'oclock': 'əklˈɑk', 'ohare': 'Ohˈɛɹ', 'vnnom': 'vˈɛnəm', 'eagul': 'ˈiɡəl', 'lahso': 'lˈɑsO', 'rvsm': 'ˌɑɹvˌiˌɛsˈɛm',
                'jetblue': 'ʤˈɛtblˌu', 'fedex': 'fˈɛdˌɛks', 'ups': 'jˌupˌiˈɛs', 'afb': 'ˌAˌɛfbˈi', 'aaf': 'ˈɑɹmi ˈɛɹfˌild', 'nas': 'nˈAvəl ˈɛɹ stˈAʃən', 'mcas': 'məɹˈin kˈɔɹ ˈɛɹ stˈAʃən',
                'skywest': 'skˈIwˌɛst', 'brickyard': 'bɹˈɪkjˌɑɹd', 'speedbird': 'spˈidbˌɜɹd', 'dewpoint': 'dˈupˌYnt', 'trsa': 'tˈɜɹsə'})
DIG = 'zero one two three four five six seven eight nine'.split()
BASE = set()
with open(f'{tts.MODEL}/lexicon-us-en.txt', encoding='utf-8') as f:
    BASE = {ln.split(' ', 1)[0] for ln in f}


def letters(w):
    k = 'zq' + w.lower()
    ph = [LETTER[c] for c in w.lower()]
    tts.SAY.setdefault(k, ''.join(('ˈ' if i == len(ph) - 1 else 'ˌ') + p for i, p in enumerate(ph)))
    return k


def respell(t):
    """Text as shown -> text the voice reads correctly."""
    t = t.replace('Miles City one', 'Miles City, one')  # otherwise it's heard as "one one six one four"
    t = re.sub(r'\.\.\.+', ',', t).replace(':', ',').replace(';', ',').replace('"', '').replace('&', ' and ')
    t = re.sub(r'[()\[\]/]', ' ', t)
    t = re.sub(r"\b[Oo]'?clock\b", 'oclock', t); t = re.sub(r"O'Hare", 'Ohare', t); t = re.sub(r'\b[Xx]-ray\b', 'xray', t); t = re.sub(r'\bR nav\b', 'rnav', t)
    t = re.sub(r'\b([Pp])an[- ]([Pp])an\b', 'pan-pan', t).replace('pan-pan', 'panpan')
    t = re.sub(r'\b([A-Z](?: [A-Z])+)\b', lambda m: letters(m[1].replace(' ', '')), t)
    t = re.sub(r'\b([A-Z])(\d{3})\b', lambda m: f'{letters(m[1])} {m[2]}', t)
    t = re.sub(r'\b([B-HJ-Z])\b(?!\')', lambda m: letters(m[1]), t)

    def caps(m):
        w, lo = m[0], m[0].lower()
        if w in SPELL or (lo not in tts.SAY and lo not in BASE and (not re.search('[AEIOUY]', w) or len(w) < 4)):
            return letters(w)
        return lo
    t = re.sub(r'\b[A-Z][A-Z]+\b', caps, t)
    t = re.sub(r'\d', lambda m: f' {DIG[int(m[0])]} ', t)
    t = re.sub(r"[A-Za-z]+(?:-[A-Za-z]+)+", lambda m: m[0] if m[0].lower() in tts.SAY else m[0].replace('-', ' '), t)
    t = re.sub(r"[A-Za-z]+'[A-Za-z]*", lambda m: m[0] if m[0].lower() in BASE or m[0].lower() in tts.SAY else m[0].replace("'", ''), t)
    return re.sub(r'\s+([,.?])', r'\1', re.sub(r'\s+', ' ', t)).strip()


tts.SAY['panpan'] = 'pˈɑnpˌɑn'


PIPER = os.environ.get('PIPER_DIR', '/home/claude/models/piper')
unsure = []


def manifest(plan, clips):
    """Merged with what's on disk, under a lock, so a lines run and a bank run can work side by side."""
    p = f'{OUT}/manifest.json'
    os.makedirs(OUT, exist_ok=True)
    with open(f'{tts.WORK}/manifest.lock', 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        old = {}
        if os.path.exists(p):
            with open(p) as f:
                old = json.load(f)
        every = {**old.get('clips', {}), **clips}
        every = {k: every[k] for k in sorted(every) if os.path.exists(f'{OUT}/l/{k}.mp3')}
        # Names come from the files themselves: another run may have replaced a pack since this one started.
        tags = {}
        for f in sorted(os.listdir(f'{OUT}/bank'), key=lambda f: os.path.getmtime(f'{OUT}/bank/{f}')) if os.path.isdir(f'{OUT}/bank') else []:
            if f.endswith('.bin') and os.path.exists(f'{OUT}/bank/{f[:-4]}.json'):
                tags.__setitem__(*f[:-4].rsplit('-', 1))
        tags = {k: tags[k] for k in sorted(tags) if os.path.exists(f'{OUT}/bank/{k}-{tags[k]}.bin')}
        d = {'rev': plan['rev'], 'cast': dict(sorted({**old.get('cast', {}), **plan['cast']}.items())), 'packs': tags, 'human': old.get('human', {}), 'clips': every}
        write(p, json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode())


def rest(since):
    if A.duty < 1:
        time.sleep((time.time() - since) * (1 / A.duty - 1))


class Voices:
    def __init__(self, lex, cast):
        self.lex, self.cast, self.made = lex, cast, {}
        self.ear = None

    def say(self, name, text, speed, take=0):
        c = self.cast[name]
        k = 'kokoro' if c['engine'] == 'kokoro' else c['sid']
        if k not in self.made:
            self.made[k] = tts.Voice(self.lex) if k == 'kokoro' else tts.Piper(f'{PIPER}/vits-piper-{k}')
        return self.made[k].say(text, c['sid'], speed)

    def line(self, name, text, said, speed, pause):
        """Piper varies from take to take, so its numbers are checked by ear and the take repeated if one is unclear."""
        tries = 4 if self.cast[name]['engine'] == 'piper' and digits(said) else 1
        best = None
        for _ in range(tries):
            x = tts.finish(*self.say(name, text, speed), pause=pause)
            if tries == 1:
                return x
            self.ear = self.ear or tts.Ear()
            if digits(self.ear.hear(tts.radio(x))) == digits(said):
                return x
            best = x if best is None else best
        unsure.append(f'{name}: {said}')
        return best


def blocked(v):
    """Two transmitters at once: both voices unreadable under the beat note."""
    a = tts.finish(*v.say('lee', 'Cherokee five two bravo is turning left base runway two three.', 1.2))
    b = tts.finish(*v.say('nora', 'Archer four one romeo, ready to go at runway two three.', 1.15))
    n = min(len(a), len(b), int(2.6 * tts.SR_OUT)); t = np.arange(n) / tts.SR_OUT
    beat = np.sin(2 * np.pi * np.cumsum(980 + 35 * np.sin(2 * np.pi * 1.3 * t) + 60 * t) / tts.SR_OUT)
    mix = np.tanh((a[:n] * (1 + .9 * beat) + b[:n] * (1 - .9 * beat)) * 4) * .22 + beat * .3 + .5 * beat * a[:n] * 2
    e = np.minimum(1, np.minimum(np.arange(n), np.arange(n)[::-1]) / 160)
    write(f'{OUT}/fx/blocked.mp3', tts.mp3((mix * e / np.abs(mix).max() * .6).astype(np.float32)))


def main():
    plan = node('lines.ts')
    if plan['bad']:
        print('unreadable scenario files (skipped):', plan['bad'], file=sys.stderr)
    clips = {}
    mp = f'{OUT}/manifest.json'
    if os.path.exists(mp):
        with open(mp) as f:
            old = json.load(f)
        clips = old['clips']
    # Trust what's on disk: a run that was stopped between manifest writes loses nothing.
    for j in plan['jobs']:
        p = f"{OUT}/l/{j['id']}.mp3"
        if os.path.exists(p):
            clips.setdefault(j['id'], round(os.path.getsize(p) * 8 / 24000, 2))
    clips = {k: d for k, d in clips.items() if os.path.exists(f'{OUT}/l/{k}.mp3')}
    redo = re.compile(r'\b(' + '|'.join(map(re.escape, A.redo.lower().split(','))) + r')\b') if A.redo else None
    if redo and A.only != 'bank':
        for j in plan['jobs']:
            p = f"{OUT}/l/{j['id']}.mp3"
            if j['rank'] <= A.rank and redo.search(j['text'].lower()) and os.path.exists(p):
                os.remove(p); clips.pop(j['id'], None)
    todo = [j for j in plan['jobs'] if j['id'] not in clips]

    packs = node('bank.ts')
    voices = plan['voices']
    wanted = []  # (voice, pack, entries)
    for name in A.packs.split(','):
        for vn, v in voices.items():
            if A.voice in (None, vn) and ((name == 'cs' and (v.get('bank') or vn in plan['csVoices'])) or (name != 'cs' and v.get('bank'))):
                wanted.append((vn, name, packs[name]))
    key = lambda vn, e: f"{CACHE}/{vn}/{e[1]}-{re.sub(r'[^a-z0-9]+', '_', e[0].lower())}.mp3"
    if redo and A.only != 'lines':
        for vn, _, es in wanted:
            for e in es:
                if redo.search(e[0].lower()) and os.path.exists(key(vn, e)):
                    os.remove(key(vn, e))
    miss = [(vn, e) for vn, _, es in wanted for e in es if not os.path.exists(key(vn, e))]
    print(f"{plan['scenarios']} scenarios, {len(plan['jobs'])} clips, {len(todo)} missing; bank {len(miss)} missing", flush=True)
    if A.status:
        return
    texts = [respell(j['text']) for j in todo] + [respell(e[0]) for _, _, es in wanted for e in es]
    lex, oov = tts.build_lexicon(texts)
    with open(f'{tts.WORK}/oov.json', 'w') as f:
        json.dump(oov, f, ensure_ascii=False, indent=0)
    v = Voices(lex, voices)
    if not os.path.exists(f'{OUT}/fx/blocked.mp3'):
        blocked(v)
    t0 = time.time()
    shard = tuple(map(int, A.shard.split('/')))

    def do_lines(kinds, rank, limit=10 ** 9):
        n, batch = 0, [j for j in todo if j['kind'] in kinds and j['id'] not in clips and j['rank'] <= rank and int(j['id'], 36) % shard[1] == shard[0]][:limit]
        for j in batch:
            if os.path.exists(f"{OUT}/l/{j['id']}.mp3"):  # another run got there first
                continue
            s0 = time.time()
            x = v.line(j['voice'], respell(j['text']), j['text'], j['rate'], .42 if j['kind'] == 'atis' else .24)
            write(f"{OUT}/l/{j['id']}.mp3", tts.mp3(x))
            clips[j['id']] = round(len(x) / tts.SR_OUT, 2); n += 1; rest(s0)
            if n % 25 == 0:
                manifest(plan, clips)
                print(f'{kinds} to level {rank} {n}/{len(batch)} {time.time() - t0:.0f}s', flush=True)
        manifest(plan, clips)

    def do_bank(vn, name, es):
        n = 0
        for e in es:
            p = key(vn, e)
            if not os.path.exists(p):
                s0 = time.time()
                x = tts.finish(*v.say(vn, respell(e[0]) + (',' if e[1] == 'mid' else '.'), BANK_RATE), pause=.1)
                write(p, tts.mp3(x)); n += 1; rest(s0)
                if n % 100 == 0:
                    print(f'bank {vn}-{name} {n} {time.time() - t0:.0f}s', flush=True)
        blob, index = bytearray(), {}
        for e in es:
            with open(key(vn, e), 'rb') as f:
                b = f.read()
            w = ' '.join(re.sub(r"[^a-z0-9' ]+", ' ', e[0].lower()).split())
            slot = index.setdefault(w, [0, 0, 0, 0]); k = 0 if e[1] == 'mid' else 2
            slot[k:k + 2] = [len(blob), len(b)]; blob += b
        idx = json.dumps(index, separators=(',', ':')).encode()
        tag = hashlib.sha1(bytes(blob) + idx).hexdigest()[:8]
        write(f'{OUT}/bank/{vn}-{name}-{tag}.bin', bytes(blob)); write(f'{OUT}/bank/{vn}-{name}-{tag}.json', idx)
        manifest(plan, clips)
        for f in os.listdir(f'{OUT}/bank'):
            if f.startswith(f'{vn}-{name}') and tag not in f:
                os.remove(f'{OUT}/bank/{f}')

    # Most useful first, so stopping early still leaves something complete.
    if A.only != 'lines':
        order = {'cs': 0, 'core': 1, 'names': 2}
        for w in sorted(wanted, key=lambda w: (order[w[1]], not voices[w[0]].get('bank'))):
            do_bank(*w)
    if A.only != 'bank':
        for r in range(min(A.rank, 5) + 1):
            do_lines(('line', 'atis'), r, A.limit)
            do_lines(('part',), r, A.limit)
        for r in range(min(A.rank, 5) + 1):
            do_lines(('ideal',), r, A.limit)
        if A.prune and not plan['bad']:
            live = {j['id'] for j in plan['jobs']}
            for k in [k for k in clips if k not in live]:
                del clips[k]
            for f in os.listdir(f'{OUT}/l'):
                if f[:-4] not in clips and not f.endswith('.tmp'):
                    os.remove(f'{OUT}/l/{f}')
        manifest(plan, clips)
    with open(f'{tts.WORK}/unsure-{os.getpid()}.txt', 'w') as f:
        f.write('\n'.join(unsure))
    size = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(OUT) for f in fs)
    print(f'done: {len(clips)} clips, {sum(clips.values()) / 60:.0f} min, {size / 1e6:.1f} MB', flush=True)


if __name__ == "__main__":
    main()
