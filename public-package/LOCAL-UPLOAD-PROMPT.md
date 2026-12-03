משימה: להעלות את הסקיל hamoach ל-Agensi.io דרך הכרום שלי, ולעצור לאישור שלי לפני שהוא מתפרסם.

## הכנה
1. בריפו giladabelson/hamoach, משוך את הענף `claude/hamoach-public-package-gpsemn`:
   - אם הריפו כבר משוכפל אצלי: `git fetch origin claude/hamoach-public-package-gpsemn && git checkout claude/hamoach-public-package-gpsemn`
   - אחרת: שכפל אותו לתיקייה זמנית ועבור לענף הזה.
2. ודא שהקבצים האלה קיימים:
   - `public-package/hamoach.zip`: הקובץ להעלאה. בתוכו תיקייה `hamoach/` עם `SKILL.md`, `README.md`, `LICENSE`, `.env.example` ו-`server/`.
   - `public-package/AGENSI-LISTING.md`: הטקסט לכל שדות הטופס.
3. בדיקה מהירה לפני העלאה. פתח את ה-ZIP לתיקייה זמנית והרץ `gitleaks dir <תיקייה>`. אם אין gitleaks, הרץ grep לחיפוש `sk-`, `AIza`, `ghp_`, `github_pat_`, `Bearer ` ואת המייל שלי. הממצאים המותרים הם רק `Gilad Abelson` ב-LICENSE ו-`queue-microtask` ב-package-lock.json. אם יש משהו אחר, עצור ותדווח לי.

## העלאה בכרום
4. פתח בכרום את `https://www.agensi.io/dashboard/submit`.
   - אם אני לא מחובר, עצור ובקש ממני להתחבר בעצמי.
   - אל תקליד סיסמאות, קודים או פרטי תשלום, ואל תיצור חשבון בשמי.
5. העלה את `public-package/hamoach.zip`.
6. מלא את השדות לפי `AGENSI-LISTING.md`, בדיוק כמו שכתוב שם:
   - Name, Summary, What it does, Who it's for, Description, Technical details, See it in action, Compatibility note, Categories, Tags, Use cases, Limitations.
   - בקטגוריות, בחר מהרשימה של האתר את 3 הקרובות ביותר ל-Productivity, Developer Tools ו-Knowledge Management.
   - אל תוסיף קישורים חיצוניים, כי האתר אוסר אותם.
7. מחיר: אל תבחר לבד. שאל אותי לפני שאתה ממלא.
   - האפשרויות הן חינם, תשלום חד-פעמי (מינימום 1$) או מנוי (מינימום 5$ לחודש).
   - אם בחרתי בתשלום והאתר דורש הגדרת תשלומים או KYC, עצור ותגיד לי. את זה אני עושה בעצמי.
8. לוגו וצילומי מסך: לא חובה. אם יש שדה חובה כזה, עצור ושאל אותי.
9. "Permissions" שהאתר מזהה מה-ZIP: קרא לי מה הוא זיהה לפני שאתה מאשר.

## לפני פרסום
10. עצור לפני הלחיצה על Submit/Publish:
    - צלם מסך של התצוגה המקדימה.
    - כתוב לי בעברית, בקצרה, מה מילאת בכל שדה.
    - חכה ל"כן" ממני. רק אז שלח.
11. אחרי השליחה דווח לי:
    - הסטטוס (בבדיקה / עבר / אזהרה).
    - תוצאת סריקת האבטחה, אם מוצגת.
    - הקישור לטיוטה או לדף המוצר.
    - הבדיקה אצלם לוקחת בדרך כלל 24 עד 48 שעות.

## כללים
- אל תשנה קבצים בתוך ה-ZIP ואל תדחוף שום דבר ל-GitHub.
- אם משהו בטופס לא תואם למה שכתוב כאן, למשל שדה חדש או מגבלת אורך אחרת, עצור ושאל אותי במקום לנחש.
- אם הסריקה של Agensi נכשלת, העתק לי את הודעת השגיאה המלאה ואל תנסה "לעקוף" אותה.
