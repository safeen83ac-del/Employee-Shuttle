import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { I18nManager } from "react-native";
import { initReactI18next } from "react-i18next";

const en = {
  appName: "Shuttle",
  login: { title: "Sign in", staffId: "Staff ID", password: "Password", submit: "Sign in", failed: "Wrong staff ID or password." },
  common: {
    retry: "Try again", cancel: "Cancel", back: "Back", logout: "Sign out", language: "Language",
    offline: "{{count}} action(s) waiting for signal", loading: "Loading…", noTrips: "No trips today.",
    restartForLayout: "Close and reopen the app to switch the layout direction.",
    morning: "To the plant", evening: "To home", bus: "Bus {{plate}}", driver: "Driver: {{name}}",
    status: { planned: "Not started", active: "On the way", done: "Finished", cancelled: "Cancelled" },
    boarding: { pending: "Waiting", boarded: "On board", missed: "Missed", excused: "Not riding", dropped_off: "Dropped off" },
  },
  driver: {
    todaysTrips: "Today's trips", startTrip: "Start trip", endTrip: "End trip", departStop: "Leave this stop",
    scanQr: "Scan QR", nextStop: "Current stop", passengers: "Passengers here", noPassengers: "No passengers at this stop.",
    tapToBoard: "Tap a name to check them in. Tap again to undo.",
    confirmDepart: "{{count}} passenger(s) not checked in will be marked missed. Leave the stop?",
    confirmEnd: "End the trip and stop sharing location?",
    trackingTitle: "Trip in progress", trackingBody: "Sharing bus location with passengers",
    needLocation: "Location permission \"Always\" is needed to share the bus position while the screen is off.",
    reportDelay: "Report delay", sos: "SOS", sosConfirm: "Send an emergency alert to the dispatcher?", sent: "Sent",
    scanned: "{{name}} checked in", invalidQr: "This code is not valid. Ask the passenger to reopen their QR screen.",
    notOnTrip: "This person is not on this trip.", allBoarded: "Gate", stop: "Stop {{n}}",
  },
  employee: {
    myTrips: "My trips today", showQr: "Show my QR code", notRiding: "I'm not riding this trip", riding: "I will ride after all",
    eta: "Bus arrives in about {{min}} min", etaArrived: "Bus is at your stop", busNotStarted: "The bus has not started yet.",
    yourStop: "Your stop: {{name}}", pickup: "Pickup {{time}}", departs: "Leaves the plant {{time}}",
    qrHelp: "Show this code to the driver. It changes every 30 seconds.", callDriver: "Call driver",
  },
};

const ar: typeof en = {
  appName: "النقل",
  login: { title: "تسجيل الدخول", staffId: "الرقم الوظيفي", password: "كلمة المرور", submit: "دخول", failed: "الرقم الوظيفي أو كلمة المرور غير صحيحة." },
  common: {
    retry: "حاول مرة أخرى", cancel: "إلغاء", back: "رجوع", logout: "تسجيل الخروج", language: "اللغة",
    offline: "{{count}} إجراء بانتظار الشبكة", loading: "جارٍ التحميل…", noTrips: "لا توجد رحلات اليوم.",
    restartForLayout: "أغلق التطبيق وافتحه من جديد لتغيير اتجاه الواجهة.",
    morning: "إلى المحطة", evening: "إلى المنزل", bus: "الحافلة {{plate}}", driver: "السائق: {{name}}",
    status: { planned: "لم تبدأ", active: "في الطريق", done: "انتهت", cancelled: "ملغاة" },
    boarding: { pending: "بالانتظار", boarded: "في الحافلة", missed: "فاتته", excused: "لن يركب", dropped_off: "تم الإنزال" },
  },
  driver: {
    todaysTrips: "رحلات اليوم", startTrip: "بدء الرحلة", endTrip: "إنهاء الرحلة", departStop: "مغادرة هذه المحطة",
    scanQr: "مسح QR", nextStop: "المحطة الحالية", passengers: "الركاب هنا", noPassengers: "لا يوجد ركاب في هذه المحطة.",
    tapToBoard: "اضغط على الاسم لتسجيل الصعود. اضغط مرة أخرى للتراجع.",
    confirmDepart: "سيُسجَّل {{count}} راكب لم يصعد كغائب. مغادرة المحطة؟",
    confirmEnd: "إنهاء الرحلة وإيقاف مشاركة الموقع؟",
    trackingTitle: "الرحلة جارية", trackingBody: "تتم مشاركة موقع الحافلة مع الركاب",
    needLocation: "يلزم إذن الموقع \"دائماً\" لمشاركة موقع الحافلة عند إطفاء الشاشة.",
    reportDelay: "الإبلاغ عن تأخير", sos: "طوارئ", sosConfirm: "إرسال تنبيه طوارئ إلى المنسق؟", sent: "تم الإرسال",
    scanned: "تم تسجيل صعود {{name}}", invalidQr: "هذا الرمز غير صالح. اطلب من الراكب إعادة فتح شاشة الرمز.",
    notOnTrip: "هذا الشخص ليس ضمن هذه الرحلة.", allBoarded: "البوابة", stop: "المحطة {{n}}",
  },
  employee: {
    myTrips: "رحلاتي اليوم", showQr: "عرض رمز QR", notRiding: "لن أركب هذه الرحلة", riding: "سأركب الرحلة",
    eta: "تصل الحافلة خلال {{min}} دقيقة تقريباً", etaArrived: "الحافلة في محطتك", busNotStarted: "لم تبدأ الحافلة بعد.",
    yourStop: "محطتك: {{name}}", pickup: "الصعود {{time}}", departs: "المغادرة من المحطة {{time}}",
    qrHelp: "اعرض هذا الرمز على السائق. يتغير كل 30 ثانية.", callDriver: "اتصل بالسائق",
  },
};

const LANG_KEY = "settings.language";

export async function initI18n() {
  const saved = (await AsyncStorage.getItem(LANG_KEY)) as "ar" | "en" | null;
  const device = getLocales()[0]?.languageCode === "ar" ? "ar" : "en";
  await i18n.use(initReactI18next).init({
    resources: { en: { translation: en }, ar: { translation: ar } },
    lng: saved ?? device,
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
  applyDirection(i18n.language as "ar" | "en");
}

// Returns true if the layout direction changed and the app must be reopened.
export async function setLanguage(lang: "ar" | "en"): Promise<boolean> {
  await AsyncStorage.setItem(LANG_KEY, lang);
  await i18n.changeLanguage(lang);
  return applyDirection(lang);
}

function applyDirection(lang: "ar" | "en"): boolean {
  const rtl = lang === "ar";
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL === rtl) return false;
  I18nManager.forceRTL(rtl);
  return true;
}

export default i18n;
