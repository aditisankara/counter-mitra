// What an alert says. VERIFY: Hindi and Kannada with a native speaker.

const TEXT = {
  en: {
    one: (a) => `${a.name}: mandi rate up ${a.pct}%`,
    many: (n) => `${n} mandi rates have gone up`,
    detail: (a) => `${a.market} mandi, since you set ₹${a.price}. With the same rise your price would be about ₹${a.suggested}.`,
    line: (a) => `${a.name}: up ${a.pct}%, ₹${a.price} → about ₹${a.suggested}`,
    more: (n) => `and ${n} more`,
    test: { title: "Test alert from Counter Mitra", body: "Alerts are working. This is only a test, no price has changed." },
  },
  hi: {
    one: (a) => `${a.name}: मंडी भाव ${a.pct}% बढ़ा`,
    many: (n) => `${n} मंडी भाव बढ़े हैं`,
    detail: (a) => `${a.market} मंडी, जब से आपने ₹${a.price} रखा। उतना ही बढ़ाएं तो आपका दाम लगभग ₹${a.suggested} होगा।`,
    line: (a) => `${a.name}: ${a.pct}% बढ़ा, ₹${a.price} → लगभग ₹${a.suggested}`,
    more: (n) => `और ${n}`,
    test: { title: "Counter Mitra से टेस्ट संदेश", body: "अलर्ट चालू हैं। यह सिर्फ़ टेस्ट है, कोई दाम नहीं बदला।" },
  },
  kn: {
    one: (a) => `${a.name}: ಮಂಡಿ ಬೆಲೆ ${a.pct}% ಏರಿದೆ`,
    many: (n) => `${n} ಮಂಡಿ ಬೆಲೆಗಳು ಏರಿವೆ`,
    detail: (a) => `${a.market} ಮಂಡಿ, ನೀವು ₹${a.price} ಇಟ್ಟ ನಂತರ. ಅಷ್ಟೇ ಏರಿಸಿದರೆ ನಿಮ್ಮ ಬೆಲೆ ಸುಮಾರು ₹${a.suggested} ಆಗುತ್ತದೆ.`,
    line: (a) => `${a.name}: ${a.pct}% ಏರಿದೆ, ₹${a.price} → ಸುಮಾರು ₹${a.suggested}`,
    more: (n) => `ಇನ್ನೂ ${n}`,
    test: { title: "Counter Mitra ಟೆಸ್ಟ್ ಸಂದೇಶ", body: "ಅಲರ್ಟ್ ಕೆಲಸ ಮಾಡುತ್ತಿದೆ. ಇದು ಟೆಸ್ಟ್ ಮಾತ್ರ, ಯಾವ ಬೆಲೆಯೂ ಬದಲಾಗಿಲ್ಲ." },
  },
};

const MOST = 5;

/** One message however many items rose. `alerts`: biggest rise first. */
export function noticeFor(alerts, lang) {
  const t = TEXT[lang] ?? TEXT.en;
  if (!alerts.length) return null;
  if (alerts.length === 1) return { title: t.one(alerts[0]), body: t.detail(alerts[0]) };
  const lines = alerts.slice(0, MOST).map(t.line);
  if (alerts.length > MOST) lines.push(t.more(alerts.length - MOST));
  return { title: t.many(alerts.length), body: lines.join("\n") };
}

export const testNotice = (lang) => (TEXT[lang] ?? TEXT.en).test;
