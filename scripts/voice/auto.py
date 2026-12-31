"""
The automated weather voice (AWOS, ASOS), and weather words for the two ATIS readers. Safe to stop and restart.
  python3 scripts/voice/auto.py [--shard 0/2]     then once more without --shard to write the packs
The machine voice is a synthetic one with most of the melody taken out, said word by word. Of six tried, this
one was heard correctly most often through the radio filter.
"""
import hashlib, json, os, re, sys, time
argv, sys.argv = sys.argv[1:], sys.argv[:1]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import pyworld
import render, tts

SID, KEEP, SPEED = 16, .3, 1.2      # how much of the voice's own melody stays
WORDS_ONLY = '--words' in argv   # packs now, field names later
shard = tuple(map(int, argv[argv.index('--shard') + 1].split('/'))) if '--shard' in argv else (0, 1)
OUT, CACHE = f'{render.OUT}/auto', f'{tts.WORK}/auto-cache'
plan = render.node('auto.ts')


def flat(x, sr):
    d = x.astype(np.float64)
    f0, t = pyworld.dio(d, sr, f0_floor=60, f0_ceil=260); f0 = pyworld.stonemask(d, f0, t, sr)
    sp, ap = pyworld.cheaptrick(d, f0, t, sr), pyworld.d4c(d, f0, t, sr)
    g = np.where(f0 > 0, np.exp(np.log(104) + KEEP * (np.log(np.maximum(f0, 1)) - np.log(np.median(f0[f0 > 0]) if (f0 > 0).any() else 104))), 0)
    return pyworld.synthesize(g, sp, ap, sr).astype(np.float32)


def machine(v, text):
    x, sr = v.say(render.respell(text) + ',', SID, 1.0)
    return tts.finish(tts.tempo(flat(x, sr), sr, SPEED), sr, pause=.09)


def slug(w):
    return re.sub(r'[^a-z0-9]+', '_', w.lower())


def pack(name, entries):
    """entries: (phrase, mid mp3, end mp3)"""
    blob, index = bytearray(), {}
    for w, mid, end in entries:
        k = ' '.join(re.sub(r"[^a-z0-9' ]+", ' ', w.lower()).split()); slot = [0, 0, 0, 0]
        for i, p in ((0, mid), (2, end)):
            if i and end == mid:
                slot[2:4] = slot[:2]
                continue
            with open(p, 'rb') as f:
                b = f.read()
            slot[i:i + 2] = [len(blob), len(b)]; blob += b
        index[k] = slot
    idx = json.dumps(index, separators=(',', ':')).encode(); tag = hashlib.sha1(bytes(blob) + idx).hexdigest()[:8]
    render.write(f'{render.OUT}/bank/{name}-{tag}.bin', bytes(blob)); render.write(f'{render.OUT}/bank/{name}-{tag}.json', idx)
    for f in os.listdir(f'{render.OUT}/bank'):
        if f.startswith(name + '-') and tag not in f:
            os.remove(f'{render.OUT}/bank/{f}')
    print(name, len(index), len(blob))


if __name__ == '__main__':
    lex, _ = tts.build_lexicon([render.respell(w) for w in plan['words'] + plan['extra'] + [n['text'] for n in plan['names']]])
    v = tts.Voice(lex)
    t0, todo = time.time(), []
    if shard[0] == 0:
        todo += [(f'{CACHE}/w-{slug(w)}.mp3', lambda w=w: machine(v, w)) for w in plan['words']]
        from_ids = {'mason': 16, 'hollis': 3}
        todo += [(f'{CACHE}/{vn}-{t}-{slug(w)}.mp3', lambda w=w, t=t, s=s: tts.finish(*v.say(render.respell(w) + (',' if t == 'mid' else '.'), s, render.BANK_RATE), pause=.1))
                 for vn, s in from_ids.items() for w in plan['extra'] for t in ('mid', 'end')]
    todo += [(f"{OUT}/{n['id']}.mp3", lambda n=n: machine(v, n['text'])) for i, n in enumerate(plan['names']) if i % shard[1] == shard[0] and not WORDS_ONLY]
    todo = [x for x in todo if not os.path.exists(x[0])]
    print(len(todo), 'to make', flush=True)
    for i, (p, make) in enumerate(todo):
        render.write(p, tts.mp3(make()))
        if i % 100 == 99:
            print(i + 1, f'{time.time() - t0:.0f}s', flush=True)
    if shard == (0, 1):
        pack('auto-wx', [(w, f'{CACHE}/w-{slug(w)}.mp3', f'{CACHE}/w-{slug(w)}.mp3') for w in plan['words']])
        for vn in ('mason', 'hollis'):
            pack(f'{vn}-wx', [(w, f'{CACHE}/{vn}-mid-{slug(w)}.mp3', f'{CACHE}/{vn}-end-{slug(w)}.mp3') for w in plan['extra']])
        keep = {n['id'] for n in plan['names']}
        for f in os.listdir(OUT):
            if f.removesuffix('.mp3') not in keep:
                os.remove(f'{OUT}/{f}')
        render.manifest({'rev': 1, 'cast': {}}, {})
