"""Word start times from the voice track (ElevenLabs, original speed) paired with Roman captions -> src/captions.json"""
import json
ROMAN = """Nal khola, | aur ye kya? | Itna ganda | paani! | Par ye | patthar ghumao, | aur mitti | khud neeche | baith jaayegi! | Kaise? |
Paani ke | andar chalo. | Mitti ke | har kan par | hai minus | charge. | Sab ek-doosre ko | dhakka dete hain, | isliye | tairte rehte hain. |
Ab aayi | fitkari! | Iska aluminium | hai plus. | Ye sabko | chipka deta hai, | guchha | bhaari hua, | aur... | seedha neeche! |
Toh karna | kya hai? | Step ek. | Fitkari ko | paani mein | chaar-paanch baar | ghumao, | aur nikaal lo. |
Step do. | Paani ko | bina hilaye | chhod do, | jab tak mitti | baith na jaaye. |
Step teen. | Upar ka paani | chhaano, | aur ubaalo! |
Kyonki paani | saaf dikhta hai, | par keetanu | abhi zinda hain! |
Ab piyo | maze se! | Aise aur | experiment, | Lab Craft | app par!"""
START = [.24,.48, 1.28,1.52,1.76, 2.4,2.88, 3.28, 4.067,4.2, 4.48,4.8, 5.44,5.6, 6.08,6.28, 6.56,6.8, 7.56,
 8.387,8.64, 8.76,9.04, 9.76,10.08, 10.4,10.64,10.88, 11.04,11.36, 11.76, 12.56,12.8,13.28, 13.52,13.84,14.133, 14.56, 15.04,15.4,15.68,
 16.24,16.48, 16.8, 17.68,18.08, 18.68,18.92, 19.573,19.84, 20.213,20.48,20.8, 21.28, 21.68,22.0, 22.64, 23.2,23.6,
 24.389,24.56, 24.88,25.08, 25.68,26.08, 26.72,27.12, 27.32,27.6, 27.92,28.44, 28.64, 29.28,29.4,29.76,
 30.32,30.72, 31.253,31.52, 31.8,32.08, 32.48,32.72, 33.12,33.36,33.52, 33.96,34.24,34.4,
 34.96,35.36, 36.0,36.24,36.4, 36.72, 37.36,37.64,
 38.373,38.72, 39.16,39.467,39.8, 40.32,40.52, 41.16,41.46,41.84,
 42.4,42.72, 43.04,43.28, 43.76,44.16, 44.32, 45.2,45.467, 45.84,46.0]
g = [x.split() for x in ROMAN.split('|')]; assert sum(map(len, g)) == len(START), (sum(map(len, g)), len(START))
out, i = [], 0
for w in g: out.append({'s': START[i], 'w': [[a, START[i + k]] for k, a in enumerate(w)]}); i += len(w)
for a, b in zip(out, out[1:]): a['e'] = b['s']
out[-1]['e'] = 46.9
json.dump(out, open('src/captions.json', 'w'), indent=0)
