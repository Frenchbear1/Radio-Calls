"""Decodes every clip and checks the manifest matches the files.  python3 scripts/voice/verify.py [--fix]   (--fix deletes damaged clips so render.py makes them again)"""
import json, os, subprocess, sys
OUT = os.path.abspath(f'{os.path.dirname(os.path.abspath(__file__))}/../../public/voice')
with open(f'{OUT}/manifest.json', encoding='utf-8') as f:
    m = json.load(f)


def seconds(p):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], capture_output=True)
    return None if r.returncode or r.stderr else len(r.stdout) / 32000


bad = []
files = {f[:-4] for f in os.listdir(f'{OUT}/l') if f.endswith('.mp3')}
for k in sorted(files):
    s = seconds(f'{OUT}/l/{k}.mp3')
    if s is None or s < .15 or (k in m['clips'] and s < m['clips'][k] - .3):
        bad.append(k)
for k, t in m['packs'].items():
    with open(f'{OUT}/bank/{k}-{t}.json') as f:
        ix = json.load(f)
    end = max(max(a + b, c + d) for a, b, c, d in ix.values())
    if end != os.path.getsize(f'{OUT}/bank/{k}-{t}.bin'):
        print('damaged pack', k)
extra = [f for f in os.listdir(f'{OUT}/bank') if f.rsplit('.', 1)[0] not in {f'{k}-{t}' for k, t in m['packs'].items()}]
print(len(files), 'clips,', len(bad), 'damaged', bad, '| not in manifest:', sorted(files - set(m['clips'])), '| no file:', sorted(set(m['clips']) - files), '| stray bank files:', extra)
if '--fix' in sys.argv:
    for k in bad:
        os.remove(f'{OUT}/l/{k}.mp3')
