---
name: physics-professional-pass
description: Professional pass over physics/ — DONE 2026-12-23, 104 notes in 8 folders, pipeline
metadata:
  type: project
---

User (2026-12-23): «наступна тема physics» — same treatment as [[math-professional-pass]]: number notes, deepen old ones in place (keep user's text and 50 tasks, add «Рівень 6» with 10 tasks), write missing topics (50 tasks), hub per folder, main hub table, covered.md «## Фізика». Don't ask between topics. No commits.

**Pipeline:** scratchpad `phys/pt.py` (imports math/mt.py, ROOT=physics; `PT.N(q, value, unit)` computes answers; `new(rel, body, t)`; ```js + @@OUT@@ runs code), one generator per note, `phub.py` for hubs.

**Program (• = new):**
- basics: 01 Фізика як наука і вимірювання, •02 Похибки і обробка вимірювань, •03 Розмірності, подібність і оцінки, •04 Математичний апарат фізики, •05 Моделювання руху на комп'ютері
- mechanics: 01 Механічний рух, 02 Рівноприскорений рух, •03 Кінематика з похідними і векторами, 04 Рух по колу, 05 Закони Ньютона, 06 Сили в механіці, 07 Застосування законів Ньютона, •08 Рух з опором середовища, •09 Неінерціальні системи відліку, 10 Закон всесвітнього тяжіння, 11 Імпульс…, 12 Механічна робота і потужність, 13 Механічна енергія, •14 Зіткнення і центр мас, 15 Рівновага тіл і момент сили, 16 Прості механізми, •17 Обертання твердого тіла, •18 Момент імпульсу і гіроскоп, •19 Рух у полі тяжіння: орбіти, •20 Аналітична механіка, 21 Маса і густина, 22 Тиск і закон Паскаля, 23 Атмосферний тиск, 24 Закон Архімеда…, 25 Рух рідин і газів, •26 В'язкість і турбулентність
- molecular: old 9 + •Розподіли Максвелла і Больцмана, •Явища перенесення, •Ентропія і термодинамічні потенціали, •Реальні гази і фазові переходи, •Статистична фізика
- electrodynamics: old 13 + •Теорема Гаусса, •Діелектрики, •Складні кола, •Перехідні процеси, •Закони Біо–Савара і Ампера, •Магнетики, •Транзистори і напівпровідникові прилади, •Рівняння Максвелла
- oscillations-waves: old 5 + •Згасаючі і вимушені коливання, •Зв'язані коливання, •Хвильове рівняння і стоячі хвилі, •Акустика, •Комплексні опори
- optics: old 4 + •Принцип Ферма і оптичні системи, •Інтерференція, •Дифракція, •Поляризація, •Фотометрія і колір, •Лазери і волоконна оптика
- modern: old 5 + •Простір-час і чотиривектори, •Теплове випромінювання, •Квантова механіка, •Атоми і молекули, •Фізика твердого тіла, •Стандартна модель, •Загальна теорія відносності
- astronomy: old 2 + •Спостережна астрономія, •Будова й еволюція зір, •Космологія, •Екзопланети і космічні польоти

**Progress:** basics 01–05 DONE; mechanics 01–26 DONE, molecular 01–14 DONE, electrodynamics 01–21 DONE, oscillations-waves 01–10 DONE, optics 01–10 DONE, modern 01–12 DONE, astronomy 01–06 DONE (hubs, covered.md). `deep()` in pt.py deepens an old note (auto-renumbers sections, exactly 10 tasks), `phub.py` rename()+section(), `lint.py <folder>`. At the end renumber/clean the main hub headings.
Order molecular: 01 Будова речовини, 02 Температура, 03 Кількість теплоти, 04 Зміна агрегатних станів, 05 Ідеальний газ, •06 Розподіли Максвелла і Больцмана, •07 Явища перенесення, 08 Пара і вологість, 09 Властивості рідин і твердих тіл, 10 Перший закон, 11 Теплові машини, •12 Ентропія і термодинамічні потенціали, •13 Реальні гази і фазові переходи, •14 Статистична фізика.

**Status: ALL DONE 2026-12-23** (basics 5, mechanics 26, molecular 14, electrodynamics 21, oscillations-waves 10, optics 10, modern 12, astronomy 6). Not committed by me; the user commits.
