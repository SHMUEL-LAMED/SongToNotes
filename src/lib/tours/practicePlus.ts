import type { TourStep } from "./types";

/** Tours of the practice tools added in December: singing, note reading, the chord book and the calculator. */
export const PRACTICE_PLUS_TOURS: Record<string, TourStep[]> = {
  sing: [
    {
      target: ".tool-body.sing-tool .settings-panel",
      title: "טווח ודיוק",
      text: "בוחרים טווח שנוח לקול, תו בודד או סולם עולה, וכמה מדויק צריך לשיר. „כל אוקטבה נחשבת” מקבל את אותו התו גם באוקטבה אחרת.",
    },
    {
      target: ".tool-body.sing-tool .sing-stage .primary-button, .tool-body.sing-tool .sing-stage",
      title: "משמיעים ושרים",
      text: "„התחל” משמיע תו ומבקש גישה למיקרופון. שרים את התו — האתר לא מקשיב בזמן שהתו מתנגן, כדי לא לספור את הרמקול.",
    },
    {
      target: ".tool-body.sing-tool .sing-meter",
      title: "המחוג",
      text: "האזור הירוק הוא „על התו”. המחוג זז שמאלה כשהקול נמוך וימינה כשהוא גבוה, והכיתוב אומר בכמה חצאי טון. מחזיקים את התו עד שהפס מתמלא.",
      optional: true,
    },
    {
      target: ".tool-body.sing-tool .ear-score",
      title: "ניקוד",
      text: "כמה תווים שרתם מדויק, כמה תרגילים סיימתם והרצף הכי ארוך. הניקוד נשמר בדפדפן הזה.",
    },
  ],

  reading: [
    {
      target: ".tool-body.reading-tool .settings-panel",
      title: "מפתח ורמה",
      text: "מפתח סול, מפתח פה או שניהם לסירוגין. ברמות הגבוהות התווים יוצאים מהחמשה אל קווי העזר. אפשר לבחור שמות דו רה מי או C D E.",
    },
    {
      target: ".tool-body.reading-tool .reading-staff, .tool-body.reading-tool .reading-stage",
      title: "התו על החמשה",
      text: "תו אחד בכל פעם. „התחל תרגול” מציג את הראשון; תשובה נכונה עוברת לבד לתו הבא.",
    },
    {
      target: ".tool-body.reading-tool .reading-answers",
      title: "עונים",
      text: "לוחצים על שם התו, או במקלדת: האותיות C D E F G A B (גם כשהמקלדת בעברית) או הספרות 1–7. אחרי התשובה התו נשמע.",
      optional: true,
    },
    {
      target: ".tool-body.reading-tool .ear-score",
      title: "דיוק ומהירות",
      text: "אחוז התשובות הנכונות, כמה שניות בממוצע לוקח לזהות תו, והרצף הכי ארוך.",
    },
  ],

  chordbook: [
    {
      target: ".tool-body.chordbook-tool .settings-panel",
      title: "שני כיוונים",
      text: "„מילון אקורדים” מראה אקורד שבוחרים. „מה האקורד?” עובד הפוך: לוחצים תווים על הפסנתר ומגלים איזה אקורד הם.",
    },
    {
      target: ".tool-body.chordbook-tool .chordbook-pickers",
      title: "בוחרים אקורד",
      text: "שורה ראשונה — תו הבסיס, שורה שנייה — סוג האקורד: מז׳ור, מינור, ספטאקורד ועוד.",
      optional: true,
    },
    {
      target: ".tool-body.chordbook-tool .chordbook-views",
      title: "גיטרה ופסנתר",
      text: "תרשים האצבעות לגיטרה והקלידים בפסנתר. עם קאפו, התרשים מראה איזו צורה לנגן כדי שיישמע האקורד שבחרתם.",
      optional: true,
    },
    {
      target: ".tool-body.chordbook-tool .chordbook-play, .tool-body.chordbook-tool .chordbook-find-actions",
      title: "לשמוע",
      text: "„נגן יחד” משמיע את כל התווים בבת אחת, ו„נגן בפריטה” אחד אחרי השני.",
    },
  ],

  calculator: [
    {
      target: ".tool-body.calc-tool .calc-tempo",
      title: "טמפו",
      text: "מקלידים BPM או מקישים „טאפ” (או מקש הרווח) בקצב השיר. הכפתורים מזיזים את הקצב, מכפילים או חוצים אותו.",
    },
    {
      target: ".tool-body.calc-tool .calc-lengths",
      title: "אורכי תווים ודיליי",
      text: "כמה מילישניות נמשך כל תו בקצב שנבחר — רגיל, עם נקודה וטריולה. אלה הזמנים לכיוון דיליי וריוורב שמתאימים לשיר.",
    },
    {
      target: ".tool-body.calc-tool .calc-pitch",
      title: "תדר ותו",
      text: "מקלידים תדר ומקבלים את התו והסטייה בסנטים, או בוחרים תו ומקבלים את התדר. „השמע” מנגן אותו.",
    },
    {
      target: ".tool-body.calc-tool .calc-duration",
      title: "משך ומהירות",
      text: "כמה זמן נמשכים כך וכך תיבות, איזה טמפו צריך כדי להגיע לאורך מסוים, ומה קורה לטמפו ולגובה כשמאיצים או מאטים.",
    },
  ],
};
