import type { LangPack } from "../../lang/types";
import { foldSpelling } from "../../parser/fuzzy";
import { normalize } from "../../parser/normalize";

// The words that tell a price from a stock entry. Compared by sound, in any
// script: "नोट" = "note" is not assumed, but "रेट" = "ret" = "rate" spelt so.
//
// VERIFY: Hindi and Kannada with native speakers.

const PLAIN = { digitMap: {} } as LangPack;
export const sound = (w: string) => foldSpelling(normalize(w, PLAIN)).replace(/a+/g, "a");

export interface Words { has(word: string): boolean }
/** Space-separated words; one ending in * matches any ending (ಬಂದಿ* = ಬಂದಿದೆ, ಬಂದಿದ್ದು). */
function list(text: string): Words {
  const exact = new Set<string>(), starts: string[] = [];
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (w.endsWith("*")) starts.push(sound(w.slice(0, -1)));
    else exact.add(sound(w));
  }
  return { has: (w) => { const s = sound(w); return exact.has(s) || starts.some((p) => s.startsWith(p)); } };
}

export const CURRENCY = list(`rupee rupees rupaye rupaya rupaiye rupaiya rupya rupay rupayi rupai rs inr
  रुपये रुपए रुपया रुपयों रूपये रूपए रु ರೂಪಾಯಿ* ರುಪಾಯಿ* ರೂಪಾಯ* ರೂ ರೂಪಾಯ್`);
/** "for 40 rupees": what something cost. */
export const CURRENCY_FOR = list("ರೂಪಾಯಿಗೆ ರುಪಾಯಿಗೆ ರೂಪಾಯಿಯಂತೆ rupayige");

export const PER = list("per each a an every prati प्रति हर ಪ್ರತಿ ತಲಾ");
export const JOIN = list("and also then plus aur और एवं तथा ಮತ್ತು ಹಾಗೂ mattu hagu");
export const OF = list("ka ke ki का के की");

/** Says this is about a price. */
export const PRICE = list(`price prices priced rate rates cost costs selling sell sells sold
  daam dam bhav bhaav keemat kimat दाम भाव रेट कीमत क़ीमत प्राइस
  bele dara reetu ಬೆಲೆ* ದರ* ರೇಟ್* ರೇಟು* ಪ್ರೈಸ್* ಮಾರ* maaro*`);
export const NOW = list("now new latest ab अब नया नई नए eega iga hosa ಈಗ ಇನ್ಮೇಲೆ ಹೊಸ*");

/** Stock has come in. */
export const STOCK = list(`restock restocked restocking restocks stock stocked bought purchased got received came arrived brought refilled delivered
  stok stak रीस्टॉक रिस्टॉक रिस्टाक स्टॉक स्टाक माल maal
  aaya aya aayi ayi aaye aaya आया आयी आई आए आये आ aagaya मंगाया मंगाई मंगवाया मंगवाई मँगाया मँगाई मँगवाई mangaya mangayi mangwaya mangwayi
  kharida kharidi kharide ख़रीदा ख़रीदी खरीदा खरीदी खरीदे खरीदकर laya laaya laye layi लाया लाई लाये लाए लिया ली भरा भरी भरे भरवाया bhara डाला डाली उतरा
  ಸ್ಟಾಕ್* ರೀಸ್ಟಾಕ್* ರಿಸ್ಟಾಕ್* ರೀ-ಸ್ಟಾಕ್ ಬಂತು ಬಂದಿ* ಬಂದ* ಬಂತ* ತಂದ* ತಂದಿ* ತಗೊಂಡ* ತಗೊಂಡಿ* ತೊಗೊಂಡ* ತಕೊಂಡ* ತೆಗೆದುಕೊಂಡ* ತೆಗೊಂಡ* ಖರೀದಿ* ತರಿಸಿ* ತುಂಬಿ* ಹಾಕಿಸಿ* ಮಾಲು ಸರಕು ಲೋಡ್*
  bantu bandide bandidde tande tandidini tandiddini tagonde tagondidini kharidi maadidini tarisidini`);
/** Of those, the ones that mean paying for it: a price said with them is what it cost. */
export const BOUGHT = list(`bought purchased kharida kharidi kharide ख़रीदा ख़रीदी खरीदा खरीदी खरीदे खरीदकर लिया ली मंगाया मंगाई मंगवाया मंगवाई लाया लाई
  ತಗೊಂಡ* ತೊಗೊಂಡ* ತಕೊಂಡ* ತೆಗೆದುಕೊಂಡ* ತೆಗೊಂಡ* ಖರೀದಿ* ತಂದ* ತಂದಿ* tagonde kharidi tande`);
export const ADD = list("add added adding जोड़ो जोड़ दो jodo ಸೇರಿಸಿ ಸೇರಿಸು ಸೇರಿಸಿದೆ serisi");
export const NEW_ITEM = list("new नया नई ಹೊಸ hosa naya");
/** "at 40 rupees", "40 रुपये में". */
export const AT = list("at for में mein me मे");

export const NOTE = list(`note noted notedown write written record save mark remember enter
  नोट लिख लिखो लिखना लिखिए लिखलो दर्ज याद सेव likh likho likhna not darj yaad
  ನೋಟ್* ಬರೆ* ಬರ್ಕೊ* ಬರಕೊ* ಬರ್ಕೋ* ಬರೆದು* ಗುರುತು* ಸೇವ್* ನೆನಪಿ* ದಾಖಲ* bareduko* barko* baredu*`);
export const SET = list(`set update updated change changed make put keep fix raise lower became become becomes gone went
  kar karo kardo karna karke rakho rakh badal badlo lagao laga ho hogaya hua hui कर करो करदो करना करके रखो रख रखना बदल बदलो बदलकर लगाओ लगा हो हुआ हुई गया गई
  ಮಾಡಿ ಮಾಡು ಮಾಡ್* ಬದಲ* ಬದ್ಲ* ಇಡಿ ಇಡು ಹಾಕಿ ಹಾಕು ಆಗಿದೆ ಆಯ್ತು ಆಯಿತು ಆಗಲಿ ಹೊಂದಿಸಿ madi maadi madu badalayisi haki aytu agide idi`);
export const UP = list(`increase increased raise raised more up hike hiked higher badha badhao badhakar badhaakar बढ़ा बढ़ाओ बढ़ाकर बढ़ाके बढ़ बढ़ी ज़्यादा ज्यादा
  ಜಾಸ್ತಿ ಹೆಚ್ಚು ಹೆಚ್ಚಿ* ಏರಿ* jasti hecchu hechchu`);
export const DOWN = list(`reduce reduced decrease decreased lower lowered less down drop dropped cut ghata ghatao ghatakar kam घटा घटाओ घटाकर घटाके कम
  ಕಡಿಮೆ ಕಮ್ಮಿ ಇಳಿ* kadime kammi`);
/** The number that follows (or carries) one of these is where the price ends up. */
export const TO = list("to as तक tak ಕ್ಕೆ ಗೆ");
export const BY = list("by से");
export const FROM = list("from se से ರಿಂದ ಇಂದ rinda inda");

/** Nothing is written down when one of these is said. */
export const ASKS = list(`what whats which when where why how who should shall can could would will have has show list tell compare
  kya kitna kitne kitni kab kahan kaun क्या कितना कितने कितनी कब कहाँ कहां कौन कौनसा कौनसी दिखाओ दिखा बताओ बताइए बता
  ಎಷ್ಟು* ಎಷ್ಟಾ* ಯಾವ* ಏನು* ಎಲ್ಲಿ ಯಾರು ಯಾಕೆ ಹೇಗೆ ತೋರಿಸ* ಹೇಳಿ ಹೇಳು ಹೇಳ್* eshtu yeshtu yavaga yaava enu torisi heli`);
/** Other jobs: left to the rest of the assistant. */
export const OTHER_JOBS = list(`delete remove rename alias alert alerts nudge mandi apmc market trend history cheapest dismiss clear state district
  हटाओ हटा मिटाओ नाम अलर्ट मंडी इतिहास तुलना ಅಳಿಸ* ತೆಗೆದುಹಾಕ* ಹೆಸರು_ಬದಲ ಎಚ್ಚರಿಕೆ* ಮಂಡಿ* ಎಪಿಎಂಸಿ* ಇತಿಹಾಸ* ಮಾರುಕಟ್ಟೆ*`);
/** "कर दो", "लिख दो": after these, "दो" is "please", not the number two. */
export const POLITE_DO = list("kar kr de bata likh rakh badha ghata badal laga jod bana हटा कर दे बता लिख रख बढ़ा घटा बदल लगा जोड़ बना");

export const NOT_WORDS = list("dont don't not no never cancel नहीं मत ना ಬೇಡ ಇಲ್ಲ beda illa nahi mat");

const FILLER_TEXT = `the is are was it its it's this that i we he she my our me us you your have has had been in on into down up please ok okay hello hi hey s with
  today of come coming in all total around about just only bag bags sack sacks stock item kg
  hai hain tha thi the ko ne maine humne hamne mera hamara isko usko iska aaj wala wali liya lo loo de do dena dijiye zara bhi yeh ye vo woh par pe se
  है हैं था थी थे को ने मैंने हमने मेरा हमारा इसको इसका वाला वाली लो दो दे देना दीजिए ज़रा भी यह ये वो वह पर पे से बोरी बोरे कट्टा कट्टे कुल चाहिए लेना लीजिए कीजिए करिए रहा रही जी भैया भाई
  ಇದು ಅದು ನಾನು ನಾವು ನನ್ನ ನಮ್ಮ ನನಗೆ ಅಂತ ಎಂದು ಅಂದ್ರೆ ಇದೆ ಇತ್ತು ಕೊಳ್ಳಿ ಕೊಳ್ಳು ಕೋ ಬಿಡಿ ಬಿಡು ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಚೀಲ ಮೂಟೆ ಒಟ್ಟು ಅಣ್ಣ ರೀ ಸರಿ ಕೂಡ ಸಹ ಮಾಡಿದೆ ಮಾಡಿದ್ದೇನೆ ಮಾಡಿದ್ದೀನಿ ಆ ಈ ಇನ್ನು`;
export const FILLER = list(FILLER_TEXT);

/** [word or words, days ago]. Longest first. By exact spelling: "ninne" sounds like "nine". */
export const DAYS: [string[], number][] = ([
  ["day before yesterday", 2], ["yesterday", 1], ["today", 0], ["this morning", 0], ["just now", 0], ["from today", 0],
  ["आज से", 0], ["आज सुबह", 0], ["आज", 0], ["aaj se", 0], ["aaj", 0], ["परसों", 2], ["parson", 2], ["parso", 2], ["कल", 1], ["kal", 1], ["अभी", 0],
  ["ಇವತ್ತಿಂದ", 0], ["ಇವತ್ತಿನಿಂದ", 0], ["ಇಂದಿನಿಂದ", 0], ["ಇವತ್ತು", 0], ["ಇವತ್", 0], ["ಇಂದು", 0], ["ivattu", 0], ["ಮೊನ್ನೆ", 2], ["monne", 2], ["ನಿನ್ನೆ", 1], ["ninne", 1],
] as [string, number][]).map(([w, n]): [string[], number] => [normalize(w, PLAIN).split(" "), n]).sort((a, b) => b[0].length - a[0].length);
/** "2 days ago", "2 दिन पहले", "2 ದಿನದ ಹಿಂದೆ". */
export const DAY = list("day days din दिन ದಿನ ದಿನದ ದಿನಗಳ dina");
export const AGO = list("ago back before pehle पहले ಹಿಂದೆ ಮುಂಚೆ hinde");
