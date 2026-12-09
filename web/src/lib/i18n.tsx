// Arabic and English for the driver and employee pages. The dispatcher pages are in English.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const en = {
  appName: "Shuttle",
  "login.staffId": "Staff ID", "login.password": "Password", "login.submit": "Sign in", "login.failed": "Wrong staff ID or password.",
  "common.logout": "Sign out", "common.cancel": "Cancel", "common.back": "Back", "common.noTrips": "No trips today.",
  "common.offline": "{n} action(s) waiting for signal. They will be sent automatically.",
  "common.morning": "To the plant", "common.evening": "To home", "common.bus": "Bus {plate}", "common.driver": "Driver: {name}",
  "common.alerts": "Alerts",
  "status.planned": "Not started", "status.active": "On the way", "status.done": "Finished", "status.cancelled": "Cancelled",
  "boarding.pending": "Waiting", "boarding.boarded": "On board", "boarding.missed": "Missed", "boarding.excused": "Not riding", "boarding.dropped_off": "Dropped off",
  "driver.todaysTrips": "Today's trips", "driver.startTrip": "Start trip", "driver.endTrip": "End trip", "driver.departStop": "Leave this stop",
  "driver.scanQr": "Scan QR", "driver.stopScan": "Stop scanning", "driver.currentStop": "Current stop", "driver.stop": "Stop {n}",
  "driver.noPassengers": "No passengers at this stop.", "driver.tapToBoard": "Tap a name to check them in. Tap again to undo.",
  "driver.confirmDepart": "{n} passenger(s) not checked in will be marked missed. Leave the stop?",
  "driver.confirmEnd": "End the trip?", "driver.reportDelay": "Report delay", "driver.sos": "SOS",
  "driver.sosConfirm": "Send an emergency alert to the dispatcher?", "driver.sent": "Sent",
  "driver.scanned": "{name} checked in", "driver.invalidQr": "Code not valid. Ask the passenger to reopen their QR code.",
  "driver.notOnTrip": "This person is not on this trip.", "driver.cameraBlocked": "Allow camera access to scan QR codes.",
  "driver.allStopsDone": "All stops done.",
  "employee.myTrips": "My trips today", "employee.showQr": "Show my QR code", "employee.hideQr": "Hide QR code",
  "employee.notRiding": "I'm not riding this trip", "employee.riding": "I will ride after all",
  "employee.yourStop": "Your stop: {name}", "employee.pickup": "Pickup about {time}", "employee.departs": "Leaves the plant {time}",
  "employee.qrHelp": "Show this code to the driver. It changes every 30 seconds.", "employee.whatsappDriver": "WhatsApp the driver",
  "employee.busNotStarted": "The bus has not started yet.", "employee.busOnWay": "The bus is on its way. Stop {n} of {total} is done.",
  "employee.installHint": "Tip: add this page to your home screen to open it like an app.",
};
type Key = keyof typeof en;

const ar: Record<Key, string> = {
  appName: "النقل",
  "login.staffId": "الرقم الوظيفي", "login.password": "كلمة المرور", "login.submit": "دخول", "login.failed": "الرقم الوظيفي أو كلمة المرور غير صحيحة.",
  "common.logout": "تسجيل الخروج", "common.cancel": "إلغاء", "common.back": "رجوع", "common.noTrips": "لا توجد رحلات اليوم.",
  "common.offline": "{n} إجراء بانتظار الشبكة. سيُرسل تلقائياً.",
  "common.morning": "إلى المحطة", "common.evening": "إلى المنزل", "common.bus": "الحافلة {plate}", "common.driver": "السائق: {name}",
  "common.alerts": "التنبيهات",
  "status.planned": "لم تبدأ", "status.active": "في الطريق", "status.done": "انتهت", "status.cancelled": "ملغاة",
  "boarding.pending": "بالانتظار", "boarding.boarded": "في الحافلة", "boarding.missed": "فاتته", "boarding.excused": "لن يركب", "boarding.dropped_off": "تم الإنزال",
  "driver.todaysTrips": "رحلات اليوم", "driver.startTrip": "بدء الرحلة", "driver.endTrip": "إنهاء الرحلة", "driver.departStop": "مغادرة هذه المحطة",
  "driver.scanQr": "مسح QR", "driver.stopScan": "إيقاف المسح", "driver.currentStop": "المحطة الحالية", "driver.stop": "المحطة {n}",
  "driver.noPassengers": "لا يوجد ركاب في هذه المحطة.", "driver.tapToBoard": "اضغط على الاسم لتسجيل الصعود. اضغط مرة أخرى للتراجع.",
  "driver.confirmDepart": "سيُسجَّل {n} راكب لم يصعد كغائب. مغادرة المحطة؟",
  "driver.confirmEnd": "إنهاء الرحلة؟", "driver.reportDelay": "الإبلاغ عن تأخير", "driver.sos": "طوارئ",
  "driver.sosConfirm": "إرسال تنبيه طوارئ إلى المنسق؟", "driver.sent": "تم الإرسال",
  "driver.scanned": "تم تسجيل صعود {name}", "driver.invalidQr": "الرمز غير صالح. اطلب من الراكب إعادة فتح رمز QR.",
  "driver.notOnTrip": "هذا الشخص ليس ضمن هذه الرحلة.", "driver.cameraBlocked": "اسمح باستخدام الكاميرا لمسح رموز QR.",
  "driver.allStopsDone": "تمت جميع المحطات.",
  "employee.myTrips": "رحلاتي اليوم", "employee.showQr": "عرض رمز QR", "employee.hideQr": "إخفاء الرمز",
  "employee.notRiding": "لن أركب هذه الرحلة", "employee.riding": "سأركب الرحلة",
  "employee.yourStop": "محطتك: {name}", "employee.pickup": "الصعود حوالي {time}", "employee.departs": "المغادرة من المحطة {time}",
  "employee.qrHelp": "اعرض هذا الرمز على السائق. يتغير كل 30 ثانية.", "employee.whatsappDriver": "واتساب السائق",
  "employee.busNotStarted": "لم تبدأ الحافلة بعد.", "employee.busOnWay": "الحافلة في الطريق. انتهت المحطة {n} من {total}.",
  "employee.installHint": "نصيحة: أضف هذه الصفحة إلى الشاشة الرئيسية لفتحها كتطبيق.",
};

export type Lang = "ar" | "en";
type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: Key, vars?: Record<string, string | number>) => string };
const I18n = createContext<Ctx | null>(null);
const KEY = "shuttle.lang";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem(KEY) as Lang) || (navigator.language.startsWith("en") ? "en" : "ar"));
  useEffect(() => {
    localStorage.setItem(KEY, lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  const t = (k: Key, vars?: Record<string, string | number>) =>
    (lang === "ar" ? ar : en)[k].replace(/\{(\w+)\}/g, (_, v) => String(vars?.[v] ?? ""));
  return <I18n.Provider value={{ lang, setLang, t }}>{children}</I18n.Provider>;
}

export function useT() {
  const c = useContext(I18n);
  if (!c) throw new Error("useT outside I18nProvider");
  return c;
}
