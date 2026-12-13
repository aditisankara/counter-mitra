import { db, getSettings } from "./db";
import type { Item, PriceChange } from "./types";

// 91 kirana items. Most are loose goods weighed or counted out; the five oils
// are litre-priced inventory requested by the shop owner.
//
// Prices are ESTIMATES from online stores, December 2026. The owner must replace
// them with the shop's own before real use.
//
// VERIFY: Hindi and Kannada names need a native speaker's check.
//
// Alias order matters: the first Hindi and first Kannada name is the one shown and
// spoken. A word shared by several items ("rice", "rava", "mirch") makes the app
// ask which one, so every item in that family must carry it.

type SeedItem = Omit<Item, "id" | "createdAt" | "updatedAt">;

export const SEED_ITEMS: SeedItem[] = [
  // Rice
  { name: "Sona Masoori regular", aliases: ["सोना मसूरी", "सादा सोना मसूरी", "sona masoori", "sona masuri", "sada sona masoori", "ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ", "sona masoori akki", "ಸೋನಾ ಮಸೂರಿ", "rice", "चावल", "chawal", "ಅಕ್ಕಿ", "akki"], baseUnit: "kg", pricePerUnit: 57, variantGroup: "rice" },
  { name: "Sona Masoori premium", aliases: ["बढ़िया सोना मसूरी", "कुरनूल सोना मसूरी", "badhiya sona masoori", "kurnool sona masoori", "ಒಳ್ಳೆ ಸೋನಾ ಮಸೂರಿ", "ಕರ್ನೂಲ್ ಸೋನಾ ಮಸೂರಿ", "olle sona masoori", "सोना मसूरी", "sona masoori", "sona masuri", "ಸೋನಾ ಮಸೂರಿ", "rice", "चावल", "chawal", "ಅಕ್ಕಿ", "akki"], baseUnit: "kg", pricePerUnit: 65, variantGroup: "rice" },
  { name: "Sona Masoori old", aliases: ["पुराना सोना मसूरी", "पुराना चावल", "purana sona masoori", "purana chawal", "ಹಳೆ ಸೋನಾ ಮಸೂರಿ", "ಹಳೆ ಅಕ್ಕಿ", "hale sona masoori", "hale akki", "सोना मसूरी", "sona masoori", "sona masuri", "ಸೋನಾ ಮಸೂರಿ", "rice", "चावल", "chawal", "ಅಕ್ಕಿ", "akki"], baseUnit: "kg", pricePerUnit: 90, variantGroup: "rice" },
  { name: "Basmati", aliases: ["बासमती चावल", "बिरयानी चावल", "basmati", "basmati chawal", "biryani chawal", "ಬಾಸ್ಮತಿ ಅಕ್ಕಿ", "ಬಿರಿಯಾನಿ ಅಕ್ಕಿ", "basmati akki", "biryani akki", "basmati rice", "biryani rice", "rice", "चावल", "chawal", "ಅಕ್ಕಿ", "akki"], baseUnit: "kg", pricePerUnit: 89, variantGroup: "rice" },
  { name: "Idli rice", aliases: ["इडली चावल", "उसना चावल", "idli chawal", "usna chawal", "ಇಡ್ಲಿ ಅಕ್ಕಿ", "idli akki", "rice", "चावल", "chawal", "ಅಕ್ಕಿ", "akki"], baseUnit: "kg", pricePerUnit: 41, variantGroup: "rice" },
  { name: "Red rice", aliases: ["लाल चावल", "lal chawal", "ಕೆಂಪು ಅಕ್ಕಿ", "kempu akki", "red raw rice", "rice", "चावल", "chawal", "ಅಕ್ಕಿ", "akki"], baseUnit: "kg", pricePerUnit: 89, variantGroup: "rice" },

  // Rava
  { name: "Upma rava", aliases: ["मोटी सूजी", "उपमा रवा", "moti suji", "upma rava", "bombay rava", "ಉಪ್ಪಿಟ್ಟು ರವೆ", "ಬಾಂಬೆ ರವೆ", "uppittu rave", "bombay rave", "bombay sooji", "semolina", "सूजी", "रवा", "suji", "sooji", "rava", "ರವೆ", "rave"], baseUnit: "kg", pricePerUnit: 40, variantGroup: "rava" },
  { name: "Chiroti rava", aliases: ["बारीक सूजी", "महीन रवा", "चिरोटी रवा", "barik suji", "mahin rava", "chiroti rava", "ಚಿರೋಟಿ ರವೆ", "ಸಣ್ಣ ರವೆ", "chiroti rave", "sanna rave", "fine sooji", "fine rava", "semolina", "सूजी", "रवा", "suji", "sooji", "rava", "ರವೆ", "rave"], baseUnit: "kg", pricePerUnit: 68, variantGroup: "rava" },
  { name: "Bansi rava", aliases: ["बंसी रवा", "बंसी सूजी", "bansi rava", "bansi suji", "ಬನ್ಸಿ ರವೆ", "bansi rave", "bansi sooji", "samba rava", "semolina", "सूजी", "रवा", "suji", "sooji", "rava", "ರವೆ", "rave"], baseUnit: "kg", pricePerUnit: 72, variantGroup: "rava" },
  { name: "Idli rava", aliases: ["इडली रवा", "चावल का रवा", "idli rava", "chawal ka rava", "ಇಡ್ಲಿ ರವೆ", "ಅಕ್ಕಿ ರವೆ", "idli rave", "akki rave", "semolina", "सूजी", "रवा", "suji", "sooji", "rava", "ರವೆ", "rave"], baseUnit: "kg", pricePerUnit: 35, variantGroup: "rava" },

  // Flours
  { name: "Wheat flour", aliases: ["आटा", "गेहूँ का आटा", "चक्की आटा", "atta", "gehu ka atta", "chakki atta", "ಗೋಧಿ ಹಿಟ್ಟು", "godhi hittu", "wheat", "aata"], baseUnit: "kg", pricePerUnit: 35, variantGroup: null },
  { name: "Maida", aliases: ["मैदा", "maida", "ಮೈದಾ ಹಿಟ್ಟು", "ಮೈದಾ", "maida hittu", "refined flour", "all purpose flour"], baseUnit: "kg", pricePerUnit: 35, variantGroup: null },
  { name: "Besan", aliases: ["बेसन", "चने का आटा", "besan", "chane ka atta", "ಕಡಲೆ ಹಿಟ್ಟು", "kadale hittu", "gram flour", "chickpea flour"], baseUnit: "kg", pricePerUnit: 66, variantGroup: null },
  { name: "Rice flour", aliases: ["चावल का आटा", "चावल पाउडर", "chawal ka atta", "chawal powder", "ಅಕ್ಕಿ ಹಿಟ್ಟು", "akki hittu"], baseUnit: "kg", pricePerUnit: 48, variantGroup: null },
  { name: "Ragi flour", aliases: ["रागी का आटा", "मंडुए का आटा", "नाचनी का आटा", "ragi atta", "mandua atta", "nachni atta", "ರಾಗಿ ಹಿಟ್ಟು", "ragi hittu", "finger millet flour"], baseUnit: "kg", pricePerUnit: 67, variantGroup: null },
  { name: "Jowar flour", aliases: ["ज्वार का आटा", "jowar atta", "jwar ka atta", "ಜೋಳದ ಹಿಟ್ಟು", "jolada hittu", "sorghum flour"], baseUnit: "kg", pricePerUnit: 72, variantGroup: null },
  { name: "Corn flour", aliases: ["कॉर्न फ्लोर", "कॉर्न स्टार्च", "corn flour", "corn starch", "ಕಾರ್ನ್ ಫ್ಲೋರ್", "cornflour"], baseUnit: "kg", pricePerUnit: 82, variantGroup: null },

  // Poha and similar
  { name: "Thick poha", aliases: ["मोटा पोहा", "मोटा चिवड़ा", "चूड़ा", "mota poha", "mota chivda", "chura", "ಗಟ್ಟಿ ಅವಲಕ್ಕಿ", "ದಪ್ಪ ಅವಲಕ್ಕಿ", "gatti avalakki", "dappa avalakki", "thick flattened rice", "पोहा", "चिवड़ा", "poha", "ಅವಲಕ್ಕಿ", "avalakki"], baseUnit: "kg", pricePerUnit: 51, variantGroup: "poha" },
  { name: "Thin poha", aliases: ["पतला पोहा", "पतला चिवड़ा", "patla poha", "patla chivda", "ತೆಳು ಅವಲಕ್ಕಿ", "ಪೇಪರ್ ಅವಲಕ್ಕಿ", "telu avalakki", "paper avalakki", "thin flattened rice", "पोहा", "चिवड़ा", "poha", "ಅವಲಕ್ಕಿ", "avalakki"], baseUnit: "kg", pricePerUnit: 89, variantGroup: "poha" },
  { name: "Puffed rice", aliases: ["मुरमुरा", "लाई", "मूड़ी", "कुरमुरा", "murmura", "lai", "mudi", "kurmura", "ಮಂಡಕ್ಕಿ", "ಕಡಲೆಪುರಿ", "mandakki", "kadle puri", "pori"], baseUnit: "kg", pricePerUnit: 140, variantGroup: null },
  { name: "Sabudana", aliases: ["साबूदाना", "सागूदाना", "sabudana", "sagudana", "ಸಬ್ಬಕ್ಕಿ", "ಸಾಬುದಾನ", "sabbakki", "sago", "tapioca pearls"], baseUnit: "kg", pricePerUnit: 122, variantGroup: null },

  // Dals
  { name: "Toor dal", aliases: ["तूर दाल", "अरहर दाल", "तुअर दाल", "toor dal", "arhar dal", "tuvar dal", "ತೊಗರಿ ಬೇಳೆ", "togari bele", "tur dal", "pigeon pea", "arhar", "toor", "tur", "दाल", "dal", "ಬೇಳೆ", "bele", "thoor dal", "thur dal", "tuar dal"], baseUnit: "kg", pricePerUnit: 149, variantGroup: "dal" },
  { name: "Moong dal", aliases: ["मूंग दाल", "धुली मूंग", "पीली मूंग", "moong dal", "dhuli moong", "pili moong", "ಹೆಸರು ಬೇಳೆ", "hesaru bele", "mung dal", "दाल", "dal", "ಬೇಳೆ", "bele", "मूंग", "moong"], baseUnit: "kg", pricePerUnit: 113, variantGroup: "dal" },
  { name: "Chana dal", aliases: ["चना दाल", "चने की दाल", "chana dal", "chane ki dal", "ಕಡಲೆ ಬೇಳೆ", "kadale bele", "दाल", "dal", "ಬೇಳೆ", "bele", "चना", "chana", "ಕಡಲೆ", "kadale"], baseUnit: "kg", pricePerUnit: 74, variantGroup: "dal" },
  { name: "Urad whole", aliases: ["साबुत उड़द", "उड़द गोटा", "sabut urad", "urad gota", "ಉದ್ದಿನ ಕಾಳು", "ಉದ್ದಿನ ಗುಂಡು", "uddina kalu", "uddina gundu", "black gram whole", "उड़द", "urad"], baseUnit: "kg", pricePerUnit: 126, variantGroup: "dal" },
  { name: "Urad split", aliases: ["उड़द दाल", "धुली उड़द", "urad dal", "dhuli urad", "ಉದ್ದಿನ ಬೇಳೆ", "uddina bele", "urad dal split", "दाल", "dal", "ಬೇಳೆ", "bele", "उड़द", "urad"], baseUnit: "kg", pricePerUnit: 150, variantGroup: "dal" },
  { name: "Masoor dal", aliases: ["मसूर दाल", "मलका मसूर", "लाल मसूर", "masoor dal", "malka masoor", "lal masoor", "ಮಸೂರ್ ಬೇಳೆ", "ಕೆಂಪು ಬೇಳೆ", "masoor bele", "kempu bele", "red lentils", "masoor", "दाल", "dal", "ಬೇಳೆ", "bele"], baseUnit: "kg", pricePerUnit: 106, variantGroup: "dal" },
  { name: "Fried gram", aliases: ["भुनी चना दाल", "फुटाना", "bhuni chana dal", "futana", "ಹುರಿಗಡಲೆ", "ಪುಟಾಣಿ", "hurigadale", "putani", "roasted gram", "roasted chana dal", "phutana"], baseUnit: "kg", pricePerUnit: 93, variantGroup: "dal" },

  // Whole pulses
  { name: "Green gram", aliases: ["साबुत मूंग", "हरी मूंग", "sabut moong", "hari moong", "ಹೆಸರು ಕಾಳು", "hesaru kalu", "green moong", "whole moong", "hesaru kaalu", "मूंग", "moong"], baseUnit: "kg", pricePerUnit: 119, variantGroup: null },
  { name: "Kabuli chana", aliases: ["काबुली चना", "छोले", "सफ़ेद चना", "kabuli chana", "chole", "safed chana", "ಕಾಬೂಲಿ ಕಡಲೆ", "ಬಿಳಿ ಕಡಲೆ", "kabuli kadale", "bili kadale", "chickpeas", "white chana", "चना", "chana", "ಕಡಲೆ", "kadale"], baseUnit: "kg", pricePerUnit: 141, variantGroup: null },
  { name: "Kala chana", aliases: ["काला चना", "देसी चना", "kala chana", "desi chana", "ಕಡಲೆ ಕಾಳು", "ಕಪ್ಪು ಕಡಲೆ", "kadale kalu", "kappu kadale", "brown chana", "black chana", "kadale kaalu", "चना", "chana", "ಕಡಲೆ", "kadale"], baseUnit: "kg", pricePerUnit: 69, variantGroup: null },
  { name: "Rajma", aliases: ["राजमा", "rajma", "ರಾಜ್ಮಾ", "kidney beans"], baseUnit: "kg", pricePerUnit: 143, variantGroup: null },
  { name: "Dry peas", aliases: ["सूखी मटर", "सूखा वटाणा", "sukhi matar", "vatana", "ಒಣ ಬಟಾಣಿ", "ona batani", "dried peas", "dried green peas"], baseUnit: "kg", pricePerUnit: 111, variantGroup: null },
  { name: "Black-eyed peas", aliases: ["लोबिया", "चौली", "रोंगी", "lobia", "chawli", "rongi", "ಅಲಸಂದೆ ಕಾಳು", "alasande kalu", "cowpea", "black eyed beans", "alasande kaalu"], baseUnit: "kg", pricePerUnit: 120, variantGroup: null },
  { name: "Horse gram", aliases: ["कुलथी", "गहत", "kulthi", "gahat", "ಹುರುಳಿ ಕಾಳು", "hurali kalu", "huruli kalu", "hurali kaalu"], baseUnit: "kg", pricePerUnit: 110, variantGroup: null },

  // Millets
  { name: "Ragi", aliases: ["रागी", "मंडुआ", "नाचनी", "ragi", "mandua", "nachni", "ರಾಗಿ", "finger millet"], baseUnit: "kg", pricePerUnit: 75, variantGroup: null },
  { name: "Jowar", aliases: ["ज्वार", "jowar", "jwar", "ಜೋಳ", "ಬಿಳಿ ಜೋಳ", "jola", "bili jola", "sorghum"], baseUnit: "kg", pricePerUnit: 73, variantGroup: null },
  { name: "Foxtail millet", aliases: ["कंगनी", "काकुन", "kangni", "kakun", "ನವಣೆ ಅಕ್ಕಿ", "ನವಣೆ", "navane", "navane akki", "navane millet"], baseUnit: "kg", pricePerUnit: 124, variantGroup: null },

  // Oils
  { name: "Mustard oil", aliases: ["सरसों का तेल", "सरसों तेल", "sarson ka tel", "sarson tel", "mustard oil", "ಎಣ್ಣೆ", "enne", "oil", "तेल", "tel"], baseUnit: "litre", pricePerUnit: 150, variantGroup: "oil" },
  { name: "Sunflower oil", aliases: ["सूरजमुखी तेल", "surajmukhi tel", "sunflower oil", "ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ", "suryakanti enne", "oil", "तेल", "tel", "ಎಣ್ಣೆ", "enne"], baseUnit: "litre", pricePerUnit: 145, variantGroup: "oil" },
  { name: "Groundnut oil", aliases: ["मूंगफली तेल", "मूंगफली का तेल", "moongphali tel", "groundnut oil", "peanut oil", "ಕಡಲೆಕಾಯಿ ಎಣ್ಣೆ", "kadalekayi enne", "oil", "तेल", "tel", "ಎಣ್ಣೆ", "enne"], baseUnit: "litre", pricePerUnit: 180, variantGroup: "oil" },
  { name: "Coconut oil", aliases: ["नारियल तेल", "नारियल का तेल", "nariyal tel", "coconut oil", "ತೆಂಗಿನ ಎಣ್ಣೆ", "tengina enne", "oil", "तेल", "tel", "ಎಣ್ಣೆ", "enne"], baseUnit: "litre", pricePerUnit: 220, variantGroup: "oil" },
  { name: "Rice bran oil", aliases: ["राइस ब्रान तेल", "चावल की भूसी का तेल", "rice bran tel", "rice bran oil", "ಅಕ್ಕಿ ಹೊಟ್ಟು ಎಣ್ಣೆ", "akki hottu enne", "oil", "तेल", "tel", "ಎಣ್ಣೆ", "enne"], baseUnit: "litre", pricePerUnit: 155, variantGroup: "oil" },

  // Basics
  { name: "Sugar", aliases: ["चीनी", "शक्कर", "chini", "cheeni", "shakkar", "ಸಕ್ಕರೆ", "sakkare"], baseUnit: "kg", pricePerUnit: 43, variantGroup: null },
  { name: "Crystal salt", aliases: ["खड़ा नमक", "मोटा नमक", "khada namak", "mota namak", "ಕಲ್ಲುಪ್ಪು", "ಹರಳುಪ್ಪು", "kalluppu", "haraluppu", "rock salt", "kallu uppu", "salt", "नमक", "namak", "ಉಪ್ಪು", "uppu"], baseUnit: "kg", pricePerUnit: 20, variantGroup: "salt" },
  { name: "Powder salt", aliases: ["पिसा नमक", "आयोडीन नमक", "pisa namak", "iodine namak", "table salt", "ಪುಡಿ ಉಪ್ಪು", "pudi uppu", "iodised salt", "salt", "नमक", "namak", "ಉಪ್ಪು", "uppu"], baseUnit: "kg", pricePerUnit: 26, variantGroup: "salt" },
  { name: "Jaggery block", aliases: ["गुड़", "गुड़ की भेली", "gud", "gur", "gud ki bheli", "ಬೆಲ್ಲ", "ಅಚ್ಚು ಬೆಲ್ಲ", "bella", "achchu bella", "jaggery"], baseUnit: "kg", pricePerUnit: 99, variantGroup: null },
  { name: "Jaggery powder", aliases: ["गुड़ पाउडर", "पिसा गुड़", "gud powder", "pisa gud", "ಬೆಲ್ಲದ ಪುಡಿ", "ಪುಡಿ ಬೆಲ್ಲ", "bellada pudi", "pudi bella"], baseUnit: "kg", pricePerUnit: 134, variantGroup: null },
  { name: "Tamarind", aliases: ["इमली", "imli", "ಹುಣಸೆ ಹಣ್ಣು", "ಹುಳಿ", "hunase hannu", "huli"], baseUnit: "kg", pricePerUnit: 259, variantGroup: null },

  // Whole spices
  { name: "Jeera", aliases: ["जीरा", "सफ़ेद जीरा", "jeera", "zeera", "safed jeera", "ಜೀರಿಗೆ", "jeerige", "cumin", "cumin seeds", "jira"], baseUnit: "kg", pricePerUnit: 341, variantGroup: null },
  { name: "Mustard seeds", aliases: ["राई", "सरसों", "rai", "sarson", "ಸಾಸಿವೆ", "sasive", "mustard"], baseUnit: "kg", pricePerUnit: 146, variantGroup: null },
  { name: "Methi seeds", aliases: ["मेथी दाना", "मेथी", "methi dana", "methi", "ಮೆಂತ್ಯ", "ಮೆಂತೆ ಕಾಳು", "menthya", "menthe kalu", "fenugreek", "fenugreek seeds"], baseUnit: "kg", pricePerUnit: 142, variantGroup: null },
  { name: "Black pepper", aliases: ["काली मिर्च", "गोल मिर्च", "kali mirch", "gol mirch", "ಕರಿ ಮೆಣಸು", "ಕಾಳು ಮೆಣಸು", "kari menasu", "kalu menasu", "pepper"], baseUnit: "kg", pricePerUnit: 1365, variantGroup: null },
  { name: "Cardamom", aliases: ["इलायची", "छोटी इलायची", "हरी इलायची", "elaichi", "chhoti elaichi", "hari elaichi", "ಏಲಕ್ಕಿ", "elakki", "yelakki", "elachi", "ilaychi", "कार्डमम", "काडमम", "कार्डमॉम"], baseUnit: "kg", pricePerUnit: 4335, variantGroup: null },
  { name: "Clove", aliases: ["लौंग", "लवंग", "laung", "lavang", "ಲವಂಗ", "lavanga", "cloves"], baseUnit: "kg", pricePerUnit: 1500, variantGroup: null },
  { name: "Cinnamon", aliases: ["दालचीनी", "तज", "dalchini", "taj", "ಚಕ್ಕೆ", "ದಾಲ್ಚಿನ್ನಿ", "chakke", "dalchinni", "cassia"], baseUnit: "kg", pricePerUnit: 540, variantGroup: null },
  { name: "Saunf", aliases: ["सौंफ", "मोटी सौंफ", "saunf", "moti saunf", "ಸೋಂಪು", "ಬಡೇಸೋಪು", "sompu", "bade sopu", "fennel", "fennel seeds", "sounf", "sonf"], baseUnit: "kg", pricePerUnit: 490, variantGroup: null },
  { name: "Ajwain", aliases: ["अजवाइन", "ajwain", "ಓಂ ಕಾಳು", "ಅಜವಾನ", "om kalu", "oma kalu", "ajwana", "carom", "carom seeds", "om kaalu"], baseUnit: "kg", pricePerUnit: 436, variantGroup: null },
  { name: "Coriander seeds", aliases: ["साबुत धनिया", "खड़ा धनिया", "धनिया बीज", "sabut dhaniya", "khada dhaniya", "dhaniya beej", "ಕೊತ್ತಂಬರಿ ಬೀಜ", "ಧನಿಯಾ", "kottambari beeja", "dhaniya", "dhania seeds", "coriander", "धनिया", "dhania", "ಕೊತ್ತಂಬರಿ", "kottambari"], baseUnit: "kg", pricePerUnit: 310, variantGroup: null },
  { name: "Bay leaf", aliases: ["तेज पत्ता", "तमालपत्र", "tej patta", "tamalpatra", "ಪಲಾವ್ ಎಲೆ", "palav ele", "pulao ele"], baseUnit: "kg", pricePerUnit: 440, variantGroup: null },
  { name: "Star anise", aliases: ["चक्र फूल", "बादयान", "chakra phool", "chakri phool", "badiyan", "ಚಕ್ರ ಮೊಗ್ಗು", "ಅನಾನಸ್ ಹೂವು", "chakra moggu", "ananas huvu", "star flower"], baseUnit: "kg", pricePerUnit: 1310, variantGroup: null },
  { name: "Poppy seeds", aliases: ["खसखस", "पोस्ता दाना", "khus khus", "khaskhas", "posta dana", "ಗಸಗಸೆ", "gasagase", "poppy"], baseUnit: "kg", pricePerUnit: 2070, variantGroup: null },
  { name: "Sesame seeds", aliases: ["तिल", "सफ़ेद तिल", "til", "safed til", "ಎಳ್ಳು", "ಬಿಳಿ ಎಳ್ಳು", "ellu", "bili ellu", "sesame"], baseUnit: "kg", pricePerUnit: 394, variantGroup: null },
  { name: "Byadgi chilli", aliases: ["ब्याडगी मिर्च", "बेडगी मिर्च", "byadgi mirch", "bedgi mirch", "ಬ್ಯಾಡಗಿ ಮೆಣಸಿನಕಾಯಿ", "byadgi menasinakayi", "byadagi chilli", "byadgi mirchi", "लाल मिर्च", "lal mirch", "red chilli", "सूखी मिर्च", "sukhi mirch", "ಒಣ ಮೆಣಸಿನಕಾಯಿ", "ona menasinakayi", "chilli", "मिर्च", "mirch", "mirchi"], baseUnit: "kg", pricePerUnit: 908, variantGroup: null },
  { name: "Guntur chilli", aliases: ["गुंटूर मिर्च", "तीखी सूखी मिर्च", "guntur mirch", "tikhi sukhi mirch", "ಗುಂಟೂರು ಮೆಣಸಿನಕಾಯಿ", "ಖಾರದ ಮೆಣಸಿನಕಾಯಿ", "guntur menasinakayi", "kharada menasinakayi", "guntur mirchi", "लाल मिर्च", "lal mirch", "red chilli", "सूखी मिर्च", "sukhi mirch", "ಒಣ ಮೆಣಸಿನಕಾಯಿ", "ona menasinakayi", "chilli", "मिर्च", "mirch", "mirchi"], baseUnit: "kg", pricePerUnit: 295, variantGroup: null },

  // Spice powders
  { name: "Turmeric powder", aliases: ["हल्दी", "हल्दी पाउडर", "haldi", "haldi powder", "ಅರಿಶಿನ", "ಅರಿಶಿನ ಪುಡಿ", "arishina", "arishina pudi", "turmeric"], baseUnit: "kg", pricePerUnit: 291, variantGroup: null },
  { name: "Red chilli powder", aliases: ["लाल मिर्च पाउडर", "पिसी लाल मिर्च", "lal mirch powder", "pisi lal mirch", "mirchi powder", "ಮೆಣಸಿನ ಪುಡಿ", "ಖಾರದ ಪುಡಿ", "menasina pudi", "kharada pudi", "chilli powder", "लाल मिर्च", "lal mirch", "red chilli", "chilli", "मिर्च", "mirch", "mirchi"], baseUnit: "kg", pricePerUnit: 383, variantGroup: null },
  { name: "Coriander powder", aliases: ["धनिया पाउडर", "पिसा धनिया", "dhaniya powder", "pisa dhaniya", "ಕೊತ್ತಂಬರಿ ಪುಡಿ", "ಧನಿಯಾ ಪುಡಿ", "kottambari pudi", "dhaniya pudi", "dhania powder", "coriander", "धनिया", "dhaniya", "dhania", "ಕೊತ್ತಂಬರಿ", "kottambari"], baseUnit: "kg", pricePerUnit: 266, variantGroup: null },

  // Nuts and dry fruits
  { name: "Cashew whole", aliases: ["काजू", "साबुत काजू", "kaju", "sabut kaju", "ಗೋಡಂಬಿ", "godambi", "cashew", "cashews", "cashew nuts"], baseUnit: "kg", pricePerUnit: 1000, variantGroup: null },
  { name: "Cashew broken", aliases: ["टुकड़ा काजू", "टूटा काजू", "tukda kaju", "toota kaju", "kaju tukdi", "ಗೋಡಂಬಿ ಚೂರು", "ಒಡೆದ ಗೋಡಂಬಿ", "godambi churu", "odeda godambi", "broken cashew", "cashew pieces"], baseUnit: "kg", pricePerUnit: 900, variantGroup: null },
  { name: "Almonds", aliases: ["बादाम", "badam", "ಬಾದಾಮಿ", "badami", "almond"], baseUnit: "kg", pricePerUnit: 1000, variantGroup: null },
  { name: "Raisins", aliases: ["किशमिश", "kishmish", "ಒಣ ದ್ರಾಕ್ಷಿ", "ದ್ರಾಕ್ಷಿ", "ona drakshi", "drakshi", "raisin", "dry grapes"], baseUnit: "kg", pricePerUnit: 500, variantGroup: null },
  { name: "Peanuts", aliases: ["मूंगफली", "सींगदाना", "moongphali", "singdana", "ಕಡಲೆಕಾಯಿ ಬೀಜ", "ಶೇಂಗಾ", "kadalekayi beeja", "shenga", "peanut", "groundnut", "groundnuts"], baseUnit: "kg", pricePerUnit: 143, variantGroup: null },
  { name: "Dry coconut", aliases: ["सूखा नारियल", "खोपरा", "गरी गोला", "sukha nariyal", "khopra", "gari gola", "ಒಣ ಕೊಬ್ಬರಿ", "ಕೊಬ್ಬರಿ", "ona kobbari", "kobbari", "copra"], baseUnit: "kg", pricePerUnit: 400, variantGroup: null },
  { name: "Dates", aliases: ["खजूर", "पिंड खजूर", "khajur", "pind khajur", "ಖರ್ಜೂರ", "kharjura", "date"], baseUnit: "kg", pricePerUnit: 280, variantGroup: null },

  // Tea and coffee
  { name: "Loose tea", aliases: ["चाय पत्ती", "खुली चाय", "chai patti", "khuli chai", "chai", "ಟೀ ಪುಡಿ", "ಚಹಾ ಪುಡಿ", "tea pudi", "chaha pudi", "tea", "tea powder", "tea leaves", "chaai", "टी"], baseUnit: "kg", pricePerUnit: 350, variantGroup: null },
  { name: "Coffee powder", aliases: ["कॉफ़ी", "कॉफ़ी पाउडर", "coffee", "coffee powder", "ಕಾಫಿ ಪುಡಿ", "coffee pudi", "kaapi pudi", "filter coffee"], baseUnit: "kg", pricePerUnit: 650, variantGroup: null },

  // Fresh
  { name: "Onion", aliases: ["प्याज़", "कांदा", "pyaaz", "pyaj", "kanda", "ಈರುಳ್ಳಿ", "ಉಳ್ಳಾಗಡ್ಡಿ", "eerulli", "ullagaddi"], baseUnit: "kg", pricePerUnit: 60, variantGroup: null },
  { name: "Potato", aliases: ["आलू", "बटाटा", "aloo", "batata", "ಆಲೂಗಡ್ಡೆ", "ಬಟಾಟೆ", "alugadde", "batate", "alu"], baseUnit: "kg", pricePerUnit: 30, variantGroup: null },
  { name: "Tomato", aliases: ["टमाटर", "tamatar", "ಟೊಮೆಟೊ", "tomato", "tomatoes", "tamaatar"], baseUnit: "kg", pricePerUnit: 43, variantGroup: null },
  { name: "Garlic", aliases: ["लहसुन", "lahsun", "lehsun", "ಬೆಳ್ಳುಳ್ಳಿ", "bellulli", "belluli"], baseUnit: "kg", pricePerUnit: 250, variantGroup: null },
  { name: "Ginger", aliases: ["अदरक", "adrak", "ಶುಂಠಿ", "ಹಸಿ ಶುಂಠಿ", "shunti", "hasi shunti", "shunthi", "fresh ginger"], baseUnit: "kg", pricePerUnit: 220, variantGroup: null },
  { name: "Green chilli", aliases: ["हरी मिर्च", "hari mirch", "hari mirchi", "ಹಸಿ ಮೆಣಸಿನಕಾಯಿ", "hasi menasinakayi", "green chillies", "chilli", "मिर्च", "mirch", "mirchi"], baseUnit: "kg", pricePerUnit: 100, variantGroup: null },
  { name: "Lemon", aliases: ["नींबू", "nimbu", "neembu", "ನಿಂಬೆ ಹಣ್ಣು", "ನಿಂಬೆಕಾಯಿ", "nimbe hannu", "nimbekayi", "lemons", "lime"], baseUnit: "piece", pricePerUnit: 7, variantGroup: null },
  { name: "Coconut", aliases: ["नारियल", "श्रीफल", "nariyal", "shrifal", "ತೆಂಗಿನಕಾಯಿ", "tenginakayi"], baseUnit: "piece", pricePerUnit: 45, variantGroup: null },
  { name: "Eggs", aliases: ["अंडा", "अंडे", "anda", "ande", "ಮೊಟ್ಟೆ", "ಕೋಳಿ ಮೊಟ್ಟೆ", "motte", "koli motte", "egg"], baseUnit: "piece", pricePerUnit: 8, variantGroup: null },
  { name: "Coriander leaves", aliases: ["हरा धनिया", "धनिया पत्ता", "कोथमीर", "hara dhaniya", "dhaniya patta", "kothmir", "ಕೊತ್ತಂಬರಿ ಸೊಪ್ಪು", "kottambari soppu", "cilantro", "fresh coriander", "coriander", "धनिया", "dhaniya", "dhania", "ಕೊತ್ತಂಬರಿ", "kottambari"], baseUnit: "bunch", pricePerUnit: 20, variantGroup: null },
  { name: "Curry leaves", aliases: ["कड़ी पत्ता", "करी पत्ता", "मीठा नीम", "kadi patta", "kari patta", "meetha neem", "ಕರಿಬೇವು", "ಕರಿಬೇವಿನ ಸೊಪ್ಪು", "karibevu", "karibevina soppu", "curry leaf"], baseUnit: "bunch", pricePerUnit: 10, variantGroup: null },

  // Pooja
  { name: "Betel nut", aliases: ["सुपारी", "supari", "ಅಡಿಕೆ", "adike", "areca nut", "arecanut"], baseUnit: "kg", pricePerUnit: 600, variantGroup: null },
  { name: "Camphor", aliases: ["कपूर", "kapoor", "kapur", "ಕರ್ಪೂರ", "karpura", "karpooram"], baseUnit: "kg", pricePerUnit: 1700, variantGroup: null },
  { name: "Kumkum", aliases: ["कुमकुम", "रोली", "kumkum", "roli", "ಕುಂಕುಮ", "kumkuma", "kunkuma"], baseUnit: "kg", pricePerUnit: 400, variantGroup: null },
];

/**
 * Populate the DB on first run only. Idempotent: does nothing if items exist.
 * Returns the number of items seeded (0 if already populated).
 */
export async function seedIfEmpty(now = Date.now()): Promise<number> {
  await getSettings(); // ensure settings row exists
  const count = await db.items.count();
  if (count > 0) return 0;

  return db.transaction("rw", db.items, db.priceHistory, async () => {
    let seeded = 0;
    for (const s of SEED_ITEMS) {
      const id = (await db.items.add({
        ...s,
        createdAt: now,
        updatedAt: now,
      })) as number;
      const history: PriceChange = {
        itemId: id,
        oldPrice: null,
        newPrice: s.pricePerUnit,
        changedAt: now,
        source: "seed",
      };
      await db.priceHistory.add(history);
      seeded++;
    }
    return seeded;
  });
}

/**
 * Names added to the list after shops had it, from what people really said. Given
 * once to items that still have their original name; prices are not touched.
 */
export const LATER_NAMES: Record<string, string[]> = {
  Cardamom: ["कार्डमम", "काडमम", "कार्डमॉम"],
  "Loose tea": ["tea", "टी"],
  "Fried gram": ["फुटाना", "phutana", "futana"],
};
const LATER_KEY = "later-names", LATER_VERSION = "1";

export async function addLaterNames(): Promise<void> {
  try {
    if (localStorage.getItem(LATER_KEY) === LATER_VERSION) return;
    await db.transaction("rw", db.items, async () => {
      const items = await db.items.toArray();
      const taken = new Set(items.flatMap((i) => [i.name, ...i.aliases].map((a) => a.toLowerCase())));
      for (const i of items) {
        const more = (LATER_NAMES[i.name] ?? []).filter((a) => !taken.has(a.toLowerCase()));
        if (more.length) await db.items.update(i.id as number, { aliases: [...i.aliases, ...more] });
      }
    });
    localStorage.setItem(LATER_KEY, LATER_VERSION);
  } catch { /* next time */ }
}

const LATER_ITEMS_KEY = "later-items", LATER_ITEMS_VERSION = "1";
const LATER_ITEMS = SEED_ITEMS.filter((item) => item.variantGroup === "oil");

/** Add newly introduced catalogue items without replacing the owner's changes. */
export async function addLaterItems(now = Date.now()): Promise<void> {
  try {
    if (localStorage.getItem(LATER_ITEMS_KEY) === LATER_ITEMS_VERSION) return;
    await db.transaction("rw", db.items, db.priceHistory, async () => {
      const existing = new Set((await db.items.toArray()).map((item) => item.name.toLowerCase()));
      for (const item of LATER_ITEMS) {
        if (existing.has(item.name.toLowerCase())) continue;
        const id = (await db.items.add({ ...item, createdAt: now, updatedAt: now })) as number;
        await db.priceHistory.add({
          itemId: id,
          oldPrice: null,
          newPrice: item.pricePerUnit,
          changedAt: now,
          source: "seed",
        });
      }
    });
    localStorage.setItem(LATER_ITEMS_KEY, LATER_ITEMS_VERSION);
  } catch { /* next time */ }
}

/**
 * Replace the item catalogue with the current seed (picks up new aliases, etc.).
 * Wipes items + price history ONLY — settings (owner PIN, language pack), lookup
 * logs and the missing list are kept. Returns the number of items seeded.
 */
export async function reseedItems(now = Date.now()): Promise<number> {
  await db.transaction("rw", db.items, db.priceHistory, async () => {
    await db.items.clear();
    await db.priceHistory.clear();
  });
  const seeded = await seedIfEmpty(now);
  // Stock notes are the owner's own records: keep them, under the new item ids.
  const ids = new Map((await db.items.toArray()).map((i) => [i.name, i.id as number]));
  await db.restocks.toCollection().modify((r) => { r.itemId = ids.get(r.itemName) ?? -1; });
  return seeded;
}
