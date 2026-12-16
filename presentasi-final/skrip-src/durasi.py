import re, sys
# Estimate spoken duration of an Indonesian script: strip stage directions, expand numbers, count syllables.
SAT = ['nol','satu','dua','tiga','empat','lima','enam','tujuh','delapan','sembilan']
def bilang(n):
    n = int(n)
    if n < 10: return SAT[n]
    if n == 10: return 'sepuluh'
    if n == 11: return 'sebelas'
    if n < 20: return SAT[n-10] + ' belas'
    if n < 100:
        p, s = divmod(n, 10)
        return SAT[p] + ' puluh' + ('' if s == 0 else ' ' + SAT[s])
    if n < 1000:
        r, s = divmod(n, 100)
        head = 'seratus' if r == 1 else SAT[r] + ' ratus'
        return head + ('' if s == 0 else ' ' + bilang(s))
    if n < 1000000:
        r, s = divmod(n, 1000)
        head = 'seribu' if r == 1 else bilang(r) + ' ribu'
        return head + ('' if s == 0 else ' ' + bilang(s))
    return str(n)
SPECIAL = {
    'ESP32':'e es pe tiga dua','BH1750':'be ha seribu tujuh ratus lima puluh','HX711':'ha eks tujuh sebelas',
    'MPU6050':'em pe u enam ribu lima puluh','IoT':'ai o ti','ATM':'a te em','CCTV':'se se te ve','PPTI':'pe pe te i',
    'I2C':'ai tu si','GPIO':'ge pe i o','LDR':'el de er','QoS':'kyu o es','MQTT':'em kyu te te','WPA2':'we pe a dua',
    'Wi-Fi':'wai fai','UX':'yu eks','Rp':'rupiah','I/O':'ai o','C1':'se satu','C2':'se dua','C4':'se empat','C5':'se lima',
    'C7':'se tujuh','C9':'se sembilan','P2':'','P3':'','P4':'',
}
def expand(t):
    t = re.sub(r'\*\([^)]*\)\*', ' ', t)          # stage directions
    t = re.sub(r'(\d),(\d)', r'\1 koma \2', t)
    for k, v in sorted(SPECIAL.items(), key=lambda kv: -len(kv[0])):
        t = re.sub(r'(?<![A-Za-z0-9])' + re.escape(k) + r'(?![A-Za-z0-9])', ' ' + v + ' ', t)
    t = re.sub(r'GPIO(\d+)', lambda m: 'ge pe i o ' + bilang(m.group(1)), t)
    t = re.sub(r'\d+', lambda m: ' ' + bilang(m.group(0)) + ' ', t)
    return t
def syl(word):
    w = word.lower()
    groups = re.findall(r'[aiueoy]+', w)
    n = 0
    for g in groups:
        n += 1 if g in ('ai','au','oi','ei','ea','ou','ee','oo') else len(g) if len(g) > 2 else 1 if len(g)==1 else 2
    return max(n, 1) if re.search(r'[a-z]', w) else 0
src = open(sys.argv[1], encoding='utf-8').read()
parts = re.split(r'^@@', src, flags=re.M)[1:]
tot_w = tot_s = tot_b = 0
rows = []
for p in parts:
    head, body = p.split('\n', 1)
    no, judul, budget = head.split('|')
    spoken = expand(body)
    words = re.findall(r"[A-Za-z\-']+", spoken)
    raw_words = len(re.findall(r"\S+", re.sub(r'\*\([^)]*\)\*', ' ', body)))
    s = sum(syl(w) for w in words)
    tot_w += raw_words; tot_s += s; tot_b += int(budget)
    rows.append((no, judul, int(budget), raw_words, s, s/4.5, s/5.0, s/5.5))
print(f"{'no':>3} {'judul':22} {'budget':>6} {'kata':>5} {'suku':>5} {'@4.5':>6} {'@5.0':>6} {'@5.5':>6}")
for r in rows:
    print(f"{r[0]:>3} {r[1]:22} {r[2]:>6} {r[3]:>5} {r[4]:>5} {r[5]:>6.1f} {r[6]:>6.1f} {r[7]:>6.1f}")
def mmss(x): return f"{int(x//60)}:{int(round(x%60)):02d}"
print('TOTAL budget', mmss(tot_b), '| kata', tot_w, '| suku kata', tot_s, '| @4.5', mmss(tot_s/4.5), '@5.0', mmss(tot_s/5.0), '@5.5', mmss(tot_s/5.5), '| @110wpm', mmss(tot_w/110*60))
