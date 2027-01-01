"""Word start times from the voice track (ElevenLabs, original speed) paired with Roman captions -> src/captions.json"""
import json
ROMAN = """Ruko! | Toilet cleaner | mein bleach | mat milana! | Warna | ban jaayegi | zehreeli gas! |
Log sochte hain, | do cleaner | matlab | double safai. | Par asal mein | hota hai, | double khatra! |
Chalo andar | dekhte hain. | Bleach mein | chlorine | band rehti hai, | jaise | taale mein. |
Toilet cleaner | ka acid aaya, | taala toota, | aur chlorine | gas baahar! |
Ye gas | aankhein | jalaati hai, | aur phephdon | mein jaakar | acid | banaati hai. | Saans lena | mushkil! |
Toh karna | kya hai? | Ek. | Ek baar mein, | ek hi cleaner. | Do. | Pehle wala | paani se | poora bahao. |
Teen. | Khidki aur | exhaust | chaalu rakho. |
Aur galti se | mil gaye? | Saaf mat karo, | turant baahar | khuli hawa | mein bhaago! | Saans mein | dikkat ho, |
toh | ek sau baarah | par call karo. | Ye experiment | ghar par nahi, | sirf | Lab Craft | app par! | Aur ye video, | Mummy ko | zaroor bhejna!"""
START = [.08, 1.04,1.44, 1.8,2.08, 2.48,2.68, 3.52, 3.88,4.08, 4.64,5.2,
 6.16,6.44,6.88, 7.4,7.6, 8.0, 8.56,8.8, 9.507,9.76,10.04, 10.213,10.48, 11.04,11.44,
 12.304,12.48, 12.72,13.093, 13.76,14.16, 14.4, 14.92,15.12,15.48, 15.96, 16.32,16.64,
 17.189,17.52, 17.88,18.08,18.4, 18.92,19.28, 19.92,20.08, 20.56,20.92,
 21.76,22.0, 22.4, 22.72,23.2, 23.64,23.88, 24.28,24.44, 24.96, 25.24,25.64, 26.2,26.56, 26.907,
 27.749,27.92, 28.24,28.48, 29.12, 29.92,30.16,30.4, 30.88,31.067,31.2, 32.04, 32.68,33.0, 33.44,33.76, 34.12,34.4,
 35.16, 35.88,36.36, 36.52, 37.2,37.52,
 38.24,38.72,39.04, 39.16,39.28, 39.92,40.24,40.48, 41.0,41.44, 41.84,42.12, 42.32,42.52, 43.32,43.68, 43.8,44.2,
 44.64, 44.84,45.04,45.2, 45.52,45.72,45.92, 46.56,46.76, 47.48,47.68,47.88, 48.52, 48.88,49.2, 49.6,49.84, 50.48,50.72,50.88, 51.6,51.96, 52.24,52.56]
g = [x.split() for x in ROMAN.split('|')]; assert sum(map(len, g)) == len(START), (sum(map(len, g)), len(START))
out, i = [], 0
for w in g: out.append({'s': START[i], 'w': [[a, START[i + k]] for k, a in enumerate(w)]}); i += len(w)
for a, b in zip(out, out[1:]): a['e'] = b['s']
out[-1]['e'] = 54.0
json.dump(out, open('src/captions.json', 'w'), indent=0)
