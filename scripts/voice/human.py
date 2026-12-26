"""
Adds a voice booth export (real people reading lines) to the app for everybody. These always win over rendered clips.
  python3 scripts/voice/human.py voices.json            add
  python3 scripts/voice/human.py --remove <key>...      take out
Only add recordings whose speaker has agreed to be published. Commits nothing. Needs numpy, scipy, ffmpeg.
"""
import base64, fcntl, json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import tts

OUT = os.path.abspath(f'{os.path.dirname(os.path.abspath(__file__))}/../../public/voice')
KEY = re.compile(r'[0-9a-z]{10,16}')


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    add, drop, done = [], [], {}
    if sys.argv[1] == '--remove':
        drop = [k for k in sys.argv[2:] if KEY.fullmatch(k)]
    else:
        with open(sys.argv[1], encoding='utf-8') as f:
            d = json.load(f)
        if d.get('format') != 'radio-calls-voices':
            sys.exit('Not a voice booth export.')
        add = [c for c in d['clips'] if KEY.fullmatch(str(c.get('key', '')))]
    os.makedirs(f'{OUT}/human', exist_ok=True)
    for c in add:
        p = subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-f', 'f32le', '-ac', '1', '-ar', str(tts.SR_OUT), '-t', '60', '-'],
                           input=base64.b64decode(c['audio']), capture_output=True)
        x = np.frombuffer(p.stdout, dtype=np.float32)
        if p.returncode or len(x) < tts.SR_OUT // 5:
            print('skipped, unreadable:', c.get('spoken')); continue
        with open(f"{OUT}/human/{c['key']}.mp3", 'wb') as f:
            f.write(tts.mp3(tts.level(tts.trim(x, tts.SR_OUT, db=-34)), '32k'))
        done[c['key']] = c['key']
        print('added', c.get('station'), '|', c.get('spoken'), '|', c.get('who', 'name not given'))
    os.makedirs(tts.WORK, exist_ok=True)
    with open(f'{tts.WORK}/manifest.lock', 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        with open(f'{OUT}/manifest.json', encoding='utf-8') as f:
            m = json.load(f)
        m['human'] = {k: v for k, v in {**m.get('human', {}), **done}.items() if k not in drop}
        with open(f'{OUT}/manifest.json.tmp', 'w', encoding='utf-8') as f:
            json.dump(m, f, ensure_ascii=False, separators=(',', ':'))
        os.replace(f'{OUT}/manifest.json.tmp', f'{OUT}/manifest.json')
    for k in drop:
        if os.path.exists(f'{OUT}/human/{k}.mp3'):
            os.remove(f'{OUT}/human/{k}.mp3')


main()
