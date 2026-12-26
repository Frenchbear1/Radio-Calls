"""Kokoro wrapper: pronunciation dictionary, synthesis, trimming, MP3 encoding, radio-band simulation."""
import hashlib, os, re, subprocess, threading
import numpy as np

MODEL = os.environ.get('KOKORO_DIR', '/home/claude/models/kokoro-radio')
WORK = os.environ.get('VOICE_WORK', '/home/claude/voicework')
SR_OUT = 16000
BITRATE = '24k'

# Hand-written pronunciations (Kokoro/misaki phoneme set). Everything else unknown goes through espeak-ng.
SAY = {
    'atis': 'ˈAtˌɪs', 'awos': 'ˈAwˌɑs', 'asos': 'ˈAsˌɑs', 'niner': 'nˈInəɹ', 'unicom': 'jˈunəkˌɑm',
    'multicom': 'mˈʌltikˌɑm', 'ctaf': 'sˈitˌæf', 'skyhawk': 'skˈIhˌɔk', 'skylane': 'skˈIlˌAn',
    'juliett': 'ʤˌuliˈɛt', 'juliet': 'ʤˌuliˈɛt', 'quebec': 'kəbˈɛk', 'papa': 'pəpˈɑ', 'alpha': 'ˈælfə', 'alfa': 'ˈælfə',
    'oscar': 'ˈɔskəɹ', 'x-ray': 'ˈɛksɹˌA', 'xray': 'ˈɛksɹˌA', 'tracon': 'tɹˈAkˌɑn', 'socal': 'sˈOkˌæl', 'norcal': 'nˈɔɹkˌæl',
    'localizer': 'lˈOkəlˌIzəɹ', 'glideslope': 'ɡlˈIdslˌOp', 'midfield': 'mˈɪdfˌild', 'rnav': 'ˈɑɹnˌæv', 'tcas': 'tˈikˌæs',
    'raim': 'ɹˈAm', 'waas': 'wˈɑs', 'pirep': 'pˈIɹˌɛp', 'pireps': 'pˈIɹˌɛps', 'sigmet': 'sˈɪɡmˌɛt', 'airmet': 'ˈɛɹmˌɛt',
    'notam': 'nˈOtəm', 'notams': 'nˈOtəmz', 'metar': 'mˈitˌɑɹ', 'selcal': 'sˈɛlkˌæl', 'medevac': 'mˈɛdəvˌæk',
    'bonanza': 'bənˈænzə', 'archer': 'ˈɑɹʧəɹ', 'piper': 'pˈIpəɹ', 'cessna': 'sˈɛsnə', 'cirrus': 'sˈɪɹəs',
    'embraer': 'ˈɛmbɹˌɛɹ', 'learjet': 'lˈɪɹʤˌɛt', 'gulfstream': 'ɡˈʌlfstɹˌim', 'cherokee': 'ʧˈɛɹəkˌi', 'mooney': 'mˈuni',
    'seneca': 'sˈɛnəkə', 'helicopter': 'hˈɛləkˌɑptəɹ', 'downwind': 'dˈWnwˌɪnd', 'upwind': 'ˈʌpwˌɪnd', 'crosswind': 'kɹˈɔswˌɪnd',
    'tailwind': 'tˈAlwˌɪnd', 'headwind': 'hˈɛdwˌɪnd', 'ident': 'ˈIdˌɛnt', 'mayday': 'mˈAdˌA', 'pan-pan': 'pˈɑnpˌɑn',
    'readback': 'ɹˈidbˌæk', 'hangar': 'hˈæŋəɹ', 'taxiway': 'tˈæksiwˌA', 'runup': 'ɹˈʌnˌʌp', 'run-up': 'ɹˈʌnˌʌp', 'deice': 'diˈIs',
    'worcester': 'wˈʊstəɹ', 'gloucester': 'ɡlˈɔstəɹ', 'boise': 'bˈYsi', 'des': 'də', 'moines': 'mˈYn', 'teterboro': 'tˈitəɹbˌɜɹO',
    'spokane': 'spOkˈæn', 'yakima': 'jˈækəmˌɑ', 'albuquerque': 'ˈælbəkˌɜɹki', 'wichita': 'wˈɪʧətˌɔ', 'tucson': 'tˈusˌɑn',
    'tulsa': 'tˈʌlsə', 'potomac': 'pətˈOmək', 'gander': 'ɡˈændəɹ', 'shanwick': 'ʃˈænwɪk', 'shemya': 'ʃˈɛmjə',
    'baton': 'bˈætᵊn', 'rouge': 'ɹˈuʒ', 'addison': 'ˈædəsən', 'provo': 'pɹˈOvO', 'kahului': 'kˌɑhulˈui', 'lihue': 'lihˈui',
    'kissimmee': 'kəsˈɪmi', 'schaumburg': 'ʃˈɔmbɜɹɡ', 'waukegan': 'wɔkˈiɡən', 'waukesha': 'wˈɔkəʃˌɔ', 'poughkeepsie': 'pəkˈɪpsi',
    'schenectady': 'skənˈɛktədi', 'hyannis': 'hIˈænəs', 'islip': 'ˈIslˌɪp', 'wilkes-barre': 'wˈɪlksbˌɛɹ', 'scranton': 'skɹˈæntᵊn',
    'peoria': 'piˈɔɹiə', 'moline': 'mOlˈin', 'dubuque': 'dəbjˈuk', 'eau': 'ˈO', 'claire': 'klˈɛɹ', 'la': 'lə', 'san': 'sˈæn',
    'sault': 'sˈu', 'ste': 'sˈAnt', 'marie': 'məɹˈi', 'coeur': 'kˈɔɹ', "d'alene": 'dəlˈAn', 'pueblo': 'pwˈɛblO', 'mccarran': 'məkˈɛɹən',
    'read': 'ɹˈid', 'live': 'lˈIv', 'wind': 'wˈɪnd', 'winds': 'wˈɪndz', 'lead': 'lˈid', 'close': 'klˈOz', 'conflict': 'kˈɑnflˌɪkt',
    'altimeter': 'æltˈɪmətəɹ', 'zulu': 'zˈulu', 'squawk': 'skwˈɔk',
    # places and fixes espeak-ng gets wrong
    "snufy": 'snˈʌfi', 'putnam': 'pˈʌtnəm', 'allegheny': 'ˌæləɡˈAni', 'minden': 'mˈɪndən', 'girardeau': 'ʤəɹˈɑɹdO', 'laguna': 'ləɡˈunə',
    'zebed': 'zˈibˌɛd', 'houma': 'hˈOmə', 'manassas': 'mənˈæsəs', 'beaufort': 'bjˈufəɹt', 'oneill': 'Onˈil', 'dupage': 'dupˈAʤ', 'gila': 'hˈilə',
    'eielson': 'ˈIlsən', 'mugu': 'məɡˈu', 'kewanee': 'kəwˈɑni', 'menomonie': 'mənˈɑməni', 'sevier': 'səvˈɪɹ', 'obispo': 'əbˈɪspO', 'dekalb': 'dəkˈælb',
    'raton': 'ɹətˈOn', 'callsign': 'kˈɔlsˌIn', 'pilatus': 'pəlˈɑtəs', 'st': 'sˈAnt', 'kwajalein': 'kwˈɑʤəlˌAn', 'cheyenne': 'ʃIˈæn', 'gaviota': 'ɡˌæviˈOtə',
    'socorro': 'səkˈɔɹO', 'mackinac': 'mˈækənˌɔ', 'yuma': 'jˈumə', 'orlando': 'ɔɹlˈændO', 'myrtle': 'mˈɜɹtᵊl', 'schweitzer': 'ʃwˈItsəɹ',
    # towers, checked by reading the list
    'canaveral': 'kənˈævəɹəl',
    'birmingham': 'bˈɜɹmɪŋhˌæm',
    'cunningham': 'kˈʌnɪŋhˌæm',
    'laguardia': 'ləɡwˈɑɹdiə',
    'los': 'lˌɔs',
    'aguadilla': 'ˌɑɡwədˈijə',
    'alamitos': 'ˌæləmˈitOs',
    'anoka': 'ənˈOkə',
    'antonio': 'æntˈOniˌO',
    'diego': 'diˈAɡO',
    'jose': 'hOzˈA',
    'kalaeloa': 'kəlˌAəlˈOə',
    'keahole': 'kˌAəhˈOlA',
    'clemente': 'kləmˈɛnti',
    'croix': 'kɹˈY',
    'lehigh': 'lˈihˌI',
    'lindbergh': 'lˈɪndbɜɹɡ',
    'mineta': 'mɪnˈɛtə',
    'monthan': 'mˈʌntˌæn',
    'oceana': 'ˌOʃiˈænə',
    'palomar': 'pˈæləmˌɑɹ',
    'patuxent': 'pətˈʌksənt',
    'picacho': 'pikˈɑʧO',
    'offutt': 'ˈɑfət',
    'toledo': 'təlˈidO',
    'tonopah': 'tˈOnəpˌɑ',
    'terre': 'tˈɛɹə',
    'wallops': 'wˈɑləps',
    'westheimer': 'wˈɛsthˌIməɹ',
    'purdue': 'pəɹdˈu',
    'onizuka': 'ˌOnizˈukə',
    'agana': 'əɡˈɑnjə',
    'mahlon': 'mˈAlən',
    'mcclellan': 'məklˈɛlən',
    'mccollum': 'məkˈɑləm',
    'mcentire': 'mˈækəntˌIəɹ',
    'lemoore': 'ləmˈɔɹ',
    'donaldson': 'dˈɑnəldsən',
    'inouye': 'ˈinOˌA',
    'holloman': 'hˈɑləmən',
    'vero': 'vˈiɹO',
    'wicomico': 'wˌIkˈɑmɪkO',
    'braunfels': 'bɹˈWnfəlz',
    'yeager': 'jˈAɡəɹ',
    'perot': 'pəɹˈO',
    'artcc': 'sˈɛntəɹ',
    'af': 'ˈɛɹ fˈɔɹs',
    'nolf': 'lˈændɪŋ fˈild',
    'nalf': 'lˈændɪŋ fˈild',
    'mcalf': 'lˈændɪŋ fˈild',
    'mcolf': 'lˈændɪŋ fˈild',
    'haute': 'hˈOt',
    # abbreviations left in FAA airport names
    'twr': 'tˈWəɹ', 'ntl': 'nˈæʃənəl', 'trml': 'tˈɜɹmənəl', 'intcntl': 'ˌɪntəɹkˌɑntənˈɛntəl', 'angb': 'ˈɛɹ nˈæʃənəl ɡˈɑɹd bˈAs', 'arb': 'ˈɛɹ ɹəzˈɜɹv bˈAs',
    'jrb': 'ʤˈYnt ɹəzˈɜɹv bˈAs', 'ns': 'nˈAvəl stˈAʃən', 'aux': 'ɔɡzˈɪljəɹi', 'cg': 'kˈOst ɡˈɑɹd', 'sfb': 'spˈAs fˈɔɹs bˈAs', 'naf': 'nˈAvəl ˈɛɹ fəsˈɪləti',
    # letters, for spelled-out initialisms
    'ils': 'ˌIˌɛlˈɛs', 'vor': 'vˌiˌOˈɑɹ', 'dme': 'dˌiˌɛmˈi', 'ndb': 'ˌɛndˌibˈi', 'gps': 'ʤˌipˌiˈɛs', 'vfr': 'vˌiˌɛfˈɑɹ',
    'ifr': 'ˌIˌɛfˈɑɹ', 'rvr': 'ˌɑɹvˌiˈɑɹ', 'cpdlc': 'sˌipˌidˌiˌɛlsˈi', 'fbo': 'ˌɛfbˌiˈO', 'atc': 'ˌAtˌisˈi', 'rnp': 'ˌɑɹˌɛnpˈi',
    'fss': 'ˌɛfˌɛsˈɛs', 'eta': 'ˌitˌiˈA', 'svfr': 'ˌɛsvˌiˌɛfˈɑɹ', 'lpv': 'ˌɛlpˌivˈi', 'pdc': 'pˌidˌisˈi', 'loc': 'lˈOkəlˌIzəɹ',
}

E2M = [('ʔˌn\u0329', 'ʔn'), ('aɪ', 'I'), ('aʊ', 'W'), ('eɪ', 'A'), ('oʊ', 'O'), ('əʊ', 'O'), ('ɔɪ', 'Y'), ('dʒ', 'ʤ'), ('tʃ', 'ʧ'),
       ('ɜːɹ', 'ɜɹ'), ('ɜː', 'ɜɹ'), ('ɚ', 'əɹ'), ('ɝ', 'ɜɹ'), ('ɐ', 'ə'), ('r', 'ɹ'), ('g', 'ɡ'), ('əl\u0329', 'ᵊl'), ('n\u0329', 'ᵊn'), ('ː', ''), ('\u0329', ''), ('\u0303', ''), ('x', 'k'),
       ('e', 'A'), ('o', 'ɔ'), ('ɬ', 'l'), ('ʔ', 't')]
_lock = threading.Lock()
_esp = None


def espeak(word):
    global _esp
    if _esp is None:
        import espeakng_loader
        from phonemizer.backend import EspeakBackend
        from phonemizer.backend.espeak.wrapper import EspeakWrapper
        EspeakWrapper.set_library(espeakng_loader.get_library_path())
        os.environ['ESPEAK_DATA_PATH'] = espeakng_loader.get_data_path()
        _esp = EspeakBackend('en-us', with_stress=True, preserve_punctuation=False, language_switch='remove-flags')
    p = _esp.phonemize([word])[0].strip().replace(' ', '')
    for a, b in E2M:
        p = p.replace(a, b)
    return re.sub('ɹɹ+', 'ɹ', p)


def _tokens():
    with open(f'{MODEL}/tokens.txt', encoding='utf-8') as f:
        return {ln.split()[0] for ln in f if ln.strip()}


def words_of(text):
    return re.findall(r"[a-z][a-z'\-]*", text.lower())


def build_lexicon(texts):
    """Base lexicon + our overrides + espeak for words nobody knows. Returns a path; rewritten only when it changes."""
    base, order = {}, []
    with open(f'{MODEL}/lexicon-us-en.txt', encoding='utf-8') as f:
        for ln in f:
            w, _, p = ln.rstrip('\n').partition(' ')
            if w not in base:
                base[w] = p
                order.append(w)
    ok = _tokens()
    oov = {}
    for t in texts:
        for w in words_of(t):
            if w in SAY or w in base or w in oov:
                continue
            oov[w] = ' '.join(c for c in espeak(w) if c in ok)
    extra = {**oov, **{w: ' '.join(c for c in p if c in ok) for w, p in SAY.items()}}
    body = '\n'.join([f'{w} {p}' for w, p in extra.items()] + [f'{w} {base[w]}' for w in order if w not in extra]) + '\n'
    path = f'{WORK}/lex-{hashlib.sha1(body.encode()).hexdigest()[:10]}.txt'
    if not os.path.exists(path):
        with open(path + '.tmp', 'w', encoding='utf-8') as f:
            f.write(body)
        os.replace(path + '.tmp', path)
    return path, oov


class Voice:
    def __init__(self, lexicon, threads=1):
        import sherpa_onnx as so
        k = so.OfflineTtsKokoroModelConfig(model=f'{MODEL}/model.onnx', voices=f'{MODEL}/voices.bin', tokens=f'{MODEL}/tokens.txt',
                                           data_dir=f'{MODEL}/espeak-ng-data', dict_dir=f'{MODEL}/dict', lexicon=lexicon)
        self.tts = so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(kokoro=k, num_threads=threads), max_num_sentences=1))

    def say(self, text, sid, speed):
        # Asked to hurry, these voices swallow opening consonants ("Tampa" -> "ampa"), so they speak normally and are sped up after.
        a = self.tts.generate(text, sid=sid, speed=min(1.0, speed))
        return tempo(np.asarray(a.samples, dtype=np.float32), a.sample_rate, speed), a.sample_rate


def tempo(x, sr, speed):
    """Faster at the same pitch."""
    if speed <= 1.02:
        return x
    p = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', f'atempo={speed:.3f}', '-f', 'f32le', '-'],
                       input=x.tobytes(), capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32)


def resample(x, a, b):
    from scipy.signal import resample_poly
    g = np.gcd(a, b)
    return resample_poly(x, b // g, a // g).astype(np.float32)


def trim(x, sr, head=.012, tail=.05, db=-42):
    n = int(sr * .008)
    if len(x) < n * 4:
        return x
    e = np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same'))
    idx = np.where(e > e.max() * 10 ** (db / 20))[0]
    a, b = max(0, idx[0] - int(head * sr)), min(len(x), idx[-1] + int(tail * sr))
    y = x[a:b].copy()
    f = int(.004 * sr)
    y[:f] *= np.linspace(0, 1, f); y[-f * 3:] *= np.linspace(1, 0, f * 3)
    return y


def shorten_pauses(x, sr, most=.26, db=-40):
    """Controllers don't leave half-second commas. Cap internal silences."""
    n = int(sr * .01); k = len(x) // n
    e = np.sqrt((x[:k * n].reshape(k, n) ** 2).mean(1))
    quiet = e < e.max() * 10 ** (db / 20)
    out, i, cap = [], 0, int(most / .01)
    while i < k:
        j = i
        while j < k and quiet[j] == quiet[i]:
            j += 1
        if quiet[i] and j - i > cap:
            h = cap // 2
            out += [x[i * n:(i + h) * n], x[(j - (cap - h)) * n:j * n]]
        else:
            out.append(x[i * n:j * n])
        i = j
    out.append(x[k * n:])
    return np.concatenate(out)


def level(x, target=-19):
    act = np.abs(x) > .02 * (np.abs(x).max() + 1e-9)
    rms = np.sqrt((x[act] ** 2).mean()) + 1e-9
    y = x * 10 ** (target / 20) / rms
    return np.tanh(y * 1.05) / 1.05


def finish(x, sr, pause=.26):
    return level(trim(shorten_pauses(resample(x, sr, SR_OUT), SR_OUT, pause), SR_OUT))


def mp3(x, bitrate=BITRATE):
    """-write_xing keeps the gapless header so browsers that honour it drop the encoder delay."""
    p = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR_OUT), '-ac', '1', '-i', '-', '-map_metadata', '-1',
                        '-c:a', 'libmp3lame', '-b:a', bitrate, '-id3v2_version', '0', '-f', 'mp3', '-'],
                       input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return p.stdout


def radio(x, sr=SR_OUT, noise=.02, seed=0):
    """Same character as src/audio/radio.ts, for intelligibility checks."""
    from scipy.signal import butter, sosfilt
    y = sosfilt(butter(4, [300, 3400], 'band', fs=sr, output='sos'), x)
    y = np.tanh(y * 5) / 2.2
    n = np.random.default_rng(seed).normal(0, noise, len(y))
    return (y + sosfilt(butter(2, [300, 3400], 'band', fs=sr, output='sos'), n)).astype(np.float32)


class Ear:
    """Small speech recogniser used only to check clips are intelligible."""
    def __init__(self):
        import sherpa_onnx as so
        d = '/home/claude/models/asr/sherpa-onnx-whisper-base.en/base.en-'
        self.r = so.OfflineRecognizer.from_whisper(encoder=d + 'encoder.int8.onnx', decoder=d + 'decoder.int8.onnx', tokens=d + 'tokens.txt', num_threads=1)

    def hear(self, x, sr=SR_OUT):
        s = self.r.create_stream(); s.accept_waveform(sr, np.concatenate([np.zeros(sr // 3, np.float32), x, np.zeros(sr // 2, np.float32)]))
        self.r.decode_stream(s)
        return s.result.text.strip()


M2E = [('əɹ', 'ɚ'), ('ɜɹ', 'ɜː'), ('ʤ', 'dʒ'), ('ʧ', 'tʃ'), ('A', 'eɪ'), ('I', 'aɪ'), ('O', 'oʊ'), ('W', 'aʊ'), ('Y', 'ɔɪ'), ('ᵊ', 'ə'), ('i', 'iː'), ('u', 'uː'), ('ɑ', 'ɑː'), ('ɔ', 'ɔː')]


class Piper:
    """A Piper voice. Same pronunciation dictionary, given to it as espeak-style phonemes."""
    def __init__(self, folder, threads=1):
        import sherpa_onnx as so
        self.so = so
        m = os.path.basename(folder).removeprefix('vits-piper-')
        with open(f'{folder}/tokens.txt', encoding='utf-8') as f:
            self.ok = {ln[0] for ln in f if ln}
        self.tts = so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(
            vits=so.OfflineTtsVitsModelConfig(model=f'{folder}/{m}.onnx', tokens=f'{folder}/tokens.txt', data_dir=f'{folder}/espeak-ng-data'), num_threads=threads), max_num_sentences=1))

    # A tapped "t" turns "four eighty two" into "four A two", so the tens get a full one.
    CLEAR = {'eighty': 'ˈeɪt iː', 'ninety': 'nˈaɪnt iː', 'forty': 'fˈɔːɹt iː', 'thirty': 'θˈɜːt iː', 'twenty': 'twˈɛnt iː'}

    def phonemes(self, text):
        espeak('a')  # start the backend
        out = []
        for chunk in re.findall(r"[^\s]+", text):
            w = re.sub(r"^[^A-Za-z]+|[^A-Za-z]+$", '', chunk)
            tail = ''.join(c for c in chunk[-2:] if c in ',.?!')
            lo = w.lower()
            if lo in self.CLEAR:
                p = self.CLEAR[lo]
            elif lo in SAY:
                p = SAY[lo]
                for a, b in M2E:
                    p = p.replace(a, b)
            else:
                p = _esp.phonemize([w])[0].strip() if w else ''
            out.append(p + tail)
        return ''.join(c for c in ' '.join(out) if c in self.ok)

    def say(self, text, sid, speed):
        got = []
        for s in re.split(r'(?<=[.?!])\s+', text):
            g = self.so.GenerationConfig(); g.sid = 0; g.speed = min(1.0, speed)
            g.phoneme_codepoints = [[ord(c) for c in self.phonemes(s)]]
            a = self.tts.generate(s, g)
            got += [np.asarray(a.samples, dtype=np.float32), np.zeros(int(a.sample_rate * .2), np.float32)]
        return tempo(np.concatenate(got), a.sample_rate, speed), a.sample_rate
