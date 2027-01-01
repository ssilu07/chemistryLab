"""Pair the Roman-script captions with the word timings of the voice track -> src/captions.json"""
import json, sys
words = [w for w in json.load(open(sys.argv[1]))['words'] if not w['text'].startswith('[')]
# '|' = new caption on screen
ROMAN = """Shaadi mein jaana hai, | safed shirt | ekdum taiyaar... | aur tabhi, | daal gir gayi! |
Tumne jhat se | sabun ragda. | Aur ye kya? | Peela daag... | laal ho gaya! |
Ghabrao mat! | Chaar step mein | ye daag jaayega. | Par pehle samjho, | ye laal | hua kyon? |
Chalo, | daag ke andar | chalte hain. | Ye hain | kapde ke reshe, | aur inse | chipka hai | haldi ka rang, | curcumin. |
Sabun hota hai | base. | Aur base | milte hi, | curcumin | peele se laal | ho jaata hai! |
Ab daalo | nimbu ki | ek boond. | Nimbu hai | acid. | Aur laal... | wapas peela! | Yaani haldi | ek natural | pH tester hai. |
Par ruko! | Nimbu ne sirf | rang badla hai, | daag toh | abhi bhi | wahin hai. | Toh ab | asli ilaaj. |
Step ek. | Ragdo mat! | Chammach se | daal uthao, | aur ulti | taraf se | thanda paani | daalo. | Ragadne se | haldi reshon mein | aur andar | ghus jaati hai. |
Step do. | Liquid sabun | lagao, | aur pandrah | minute | chhod do. | Sabun ka | ek sira | tel ko | pakadta hai, | doosra | paani ko, | aur daag | reshon se | baahar | khinchne | lagta hai. |
Step teen. | Achhe se | dho lo. | Laal rang | gaya, | bas halka sa | peela bacha. |
Step chaar, | asli hathiyaar! | Geeli shirt ko | tez dhoop | mein sukhao. | Dhoop | curcumin ko | tod deti hai, | aur rang... | gaayab! |
Nishaan bache, | toh step do | se phir karo. | Aur daag | jaane se pehle | press mat karna, | warna wo | pakka ho | sakta hai. |
Aur haan, | bleach mein | nimbu ya sirka | kabhi mat | milana. | Zehreeli gas | banti hai! |
Lo, | shirt ekdum | saaf! | Ab chalo | shaadi mein... | Arre! | Chutney! |
Aise aur | experiment | khud karne hain? | Toh | Lab Craft | app kholo!"""
groups = [g.split() for g in ROMAN.split('|')]
n = sum(map(len, groups))
assert n == len(words), (n, len(words))
out, i = [], 0
for g in groups:
    ws = words[i:i + len(g)]; i += len(g)
    out.append({'s': ws[0]['start'], 'w': [[t, w['start']] for t, w in zip(g, ws)], 'src': ' '.join(w['text'] for w in ws)})
for a, b in zip(out, out[1:]): a['e'] = b['s']
out[-1]['e'] = words[-1]['end'] + .3
json.dump(out, open('src/captions.json', 'w'), ensure_ascii=False, indent=0)
for g in out: print(f"{g['s']:6.2f} {' '.join(x[0] for x in g['w'])}  <- {g['src']}")
