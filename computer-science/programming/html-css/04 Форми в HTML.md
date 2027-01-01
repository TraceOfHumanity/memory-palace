# Форми в HTML

Форма — місце, де люди йдуть. Телефон показав літерну клавіатуру для номера картки; менеджер паролів не впізнав поля; помилка з'явилася червоним десь угорі, а введене зникло. Майже все з цього лагодить не скрипт, а правильний атрибут: браузер уже вміє клавіатури, автозаповнення, перевірку й відновлення — треба лише сказати йому, **що це за поле**.

Пов'язані нотатки: [[03 Дерево доступності]], [[06 Форми]], [[08 Селектори]], [[14 HTTP — повідомлення]], [[HTML і CSS — зміст]].

---

Тут — розмітка й те, що робить сам браузер. `FormData`, події й власна перевірка кодом — у [[06 Форми]].

## 1. Що надсилає форма

Форма — це пристрій, що складає **запит** без жодного скрипта. Поля дають пари `name=value`; нема `name` — поля для сервера нема.

```html
<form action="/search" method="get">
  <input name="q" value="red cap">
  <input name="size" type="checkbox" value="s" checked>
  <input name="size" type="checkbox" value="m">
  <input name="size" type="checkbox" value="l" checked>
  <input name="hidden" type="hidden" value="42">
  <input id="no-name" value="lost">
  <input name="off" value="lost too" disabled>
  <input name="fixed" value="sent" readonly>
  <button name="action" value="find">Find</button>
  <button name="action" value="save">Save</button>
</form>
```

```js
console.log(new URLSearchParams(new FormData($("form"), $("button"))).toString().replaceAll("&", "\n"));
```

```text
q=red+cap
size=s
size=l
hidden=42
fixed=sent
action=find
```

Читаймо уважно:

- неввімкнений прапорець **не надсилається взагалі** — сервер не відрізнить «зняли» від «не було»;
- `disabled` не надсилається, `readonly` — надсилається;
- з кнопок — лише натиснута: так одна форма має дві дії.

`method="get"` — для пошуку й фільтрів: адресу можна зберегти й переслати. `post` — для змін. Файли потребують `enctype="multipart/form-data"`, інакше піде тільки назва.

Кнопка у формі без `type` — **submit**. Звідси перезавантаження від «показати пароль». Пишіть `type="button"`.

## 2. Підпис

`<label>` дає полю ім'я **і** збільшує ціль: натиснули напис — фокус у полі, прапорець перемкнувся.

```html
<label for="mail">Email</label> <input id="mail" type="email">
<label><input type="checkbox" id="news"> Send me news</label>
```

Натиснімо на самі написи:

```js
console.log("focus:", document.activeElement.id);
```

```text
focus: mail
```

```js
console.log("checked:", $("#news").checked);
```

```text
checked: true
```

`placeholder` — не підпис: зникає, щойно почали писати; блідий; автозаповнене поле лишається без пояснення. Він для **зразка** («050 123 45 67»), і то краще зразок поруч.

Група прапорців чи перемикачів потребує спільного запитання — `fieldset` із `legend`:

```html
<fieldset>
  <legend>Delivery</legend>
  <label><input type="radio" name="d" value="post" checked> Post</label>
  <label><input type="radio" name="d" value="shop"> Shop</label>
</fieldset>
```

```text
page "Example"
  group "Delivery"
    Legend
      text "Delivery"
    radio "Post" [checked]
    radio "Shop"
```

Без неї людина чує «Post, перемикач» і не знає, про що мова. Радіо з однаковим `name` — одна група: одна зупинка Tab, вибір стрілками.

## 3. Тип, клавіатура, автозаповнення

Три **незалежні** речі:

- `type` — що це за дані: перевірка й вигляд;
- `inputmode` — яку показати клавіатуру;
- `autocomplete` — що саме це за відомості про людину.

| Поле | `type` | `inputmode` | `autocomplete` |
|---|---|---|---|
| Пошта | `email` | | `email` |
| Телефон | `tel` | | `tel` |
| Новий пароль | `password` | | `new-password` |
| Пароль входу | `password` | | `current-password` |
| Код з SMS | `text` | `numeric` | `one-time-code` |
| Номер картки | `text` | `numeric` | `cc-number` |
| Сума | `text` | `decimal` | `off` |
| Індекс | `text` | | `postal-code` |
| Кількість штук | `number` | | |

Чому номер картки не `number`? Бо це **не число**: його не додають. Поле `number` губить перші нулі, має стрілки, змінюється колесом миші й приймає `1e5`.

```html
<input id="n" type="number" value="007">
<input id="t" type="text" inputmode="numeric" pattern="[0-9]{3}" value="007">
<input id="d" type="date" value="2026-03-12">
```

```js
console.log($("#n").valueAsNumber, $("#t").value, "| date:", $("#d").value, $("#d").valueAsDate.toISOString());
$("#n").value = "1e3";
console.log("number accepts:", $("#n").value, "=", $("#n").valueAsNumber);
$("#n").value = "12,5";
console.log("and refuses:", JSON.stringify($("#n").value));
```

```text
7 007 | date: 2026-03-12 2026-03-12T00:00:00.000Z
number accepts: 1e3 = 1000
and refuses: ""
```

Дату показано за мовою людини, а значення завжди `рік-місяць-день`. Для дати народження три звичайні поля зручніші за календар: 1961 рік там за шістсот натискань.

`autocomplete` — не дрібниця: менеджер паролів за `new-password` пропонує згенерувати, за `current-password` — підставити. Забороняти вставку в поле пароля — шкодити безпеці.

## 4. Перевірка без скрипта

```html
<form>
  <input id="a" required>
  <input id="b" type="email" value="ann@">
  <input id="c" type="text" pattern="[A-Z]{2}[0-9]{4}" value="ab12">
  <input id="d" type="number" min="1" max="10" step="2" value="4">
  <input id="e" minlength="8" value="short">
</form>
```

```js
const why = (el) => {
  const found = [];
  for (const key in el.validity) if (key !== "valid" && el.validity[key]) found.push(key);
  return found.join(", ") || "valid";
};
for (const el of $$("input")) console.log(el.id, why(el));
console.log("form:", $("form").checkValidity());
```

```text
a valueMissing
b typeMismatch
c patternMismatch
d stepMismatch
e valid
form: false
```

Дві несподіванки:

- `step` рахують **від `min`**: дозволено 1, 3, 5… Тому 4 не годиться.
- `minlength` не спрацював: його перевіряють лише після того, як **людина** змінила поле. Значення з розмітки вважають прийнятим раніше.

Порожнє поле без `required` проходить **усі** інші перевірки: `pattern` і `email` не стосуються порожнього.

Пошта «`ann@b`» для браузера правильна: стандарт дозволяє адресу без крапки. Єдина справжня перевірка пошти — лист.

І головне: перевірка в браузері — **зручність**, не захист. Запит можна надіслати й без вашої сторінки. Сервер перевіряє все заново.

## 5. Коли показувати помилку

`:invalid` діє відразу: порожня форма вся червона ще до першого дотику. `:user-invalid` — лише після того, як людина попрацювала з полем:

```html
<style>
  input { border: 2px solid gray; }
  input:user-invalid { border-color: red; }
</style>
<label>Email <input id="m" type="email" required></label>
<button>Send</button>
```

```js
function state(when) {
  console.log(when.padEnd(14), "| :invalid", $("#m").matches(":invalid"), "| :user-invalid", $("#m").matches(":user-invalid"));
}
state("untouched");
$("#m").focus();
```

```text
untouched      | :invalid true | :user-invalid false
```

Пишемо «ann», потім Tab:

```js
state("while typing");
```

```text
while typing   | :invalid true | :user-invalid false
```

```js
state("after leaving");
```

```text
after leaving  | :invalid true | :user-invalid true
```

Браузер уже має правильну поведінку: не лаяти, поки пишуть.

Добра помилка:

1. текстом **біля поля**, зв'язана `aria-describedby`;
2. каже, **як виправити**: «Введіть дату як 31.12.2026», а не «Неправильне значення»;
3. не стирає введеного;
4. на довгій формі — ще й перелік угорі з посиланнями на поля, фокус — на нього.

```html
<label for="z">Postcode</label>
<input id="z" aria-describedby="hint err" aria-invalid="true" value="12">
<p id="hint">Five digits</p>
<p id="err">Write all 5 digits, for example 01001</p>
```

```text
page "Example"
  LabelText
    text "Postcode"
  textbox "Postcode" = 12 [invalid] (Five digits Write all 5 digits, for example 01001)
    text "12"
  paragraph
    text "Five digits"
  paragraph
    text "Write all 5 digits, for example 01001"
```

## 6. Вибрати з переліку

| Скільки варіантів | Що взяти |
|---|---|
| так / ні, діє після надсилання | `checkbox` |
| так / ні, діє одразу | кнопка-перемикач |
| 2–6, один | `radio` — усе видно |
| багато, один | `select` |
| дуже багато, можна своє | `input` із `datalist` |
| кілька | прапорці |

```html
<select name="size">
  <option value="">Choose a size</option>
  <optgroup label="Adult"><option>M</option><option selected>L</option></optgroup>
  <optgroup label="Child"><option disabled>S</option></optgroup>
</select>
<input list="cities" aria-label="City"><datalist id="cities"><option>Kyiv<option>Lviv</datalist>
```

```js
console.log($("select").value, $("select").selectedOptions[0].parentElement.label, "| city may be anything:", ($("input").value = "Oz", $("input").checkValidity()));
```

```text
L Adult | city may be anything: true
```

Список із «Choose a size» і `required`: порожнє значення першого варіанта не дасть надіслати. Вигляд рідного списку сьогодні можна змінити цілком — [[06 Діалоги, спливні вікна й розкриття]].

## 7. Дрібне й корисне

- `<textarea>` зростає за текстом: `field-sizing: content` у стилях, без скрипта.
- `enterkeyhint="search"` міняє напис клавіші Enter на телефоні.
- `form="id"` прив'язує поле чи кнопку, що лежать **поза** формою.
- `formaction` на кнопці — інша адреса для тієї самої форми.
- Enter у текстовому полі надсилає форму **першою** submit-кнопкою. Якщо перша — «Вилучити», буде прикро.
- Розмір шрифту поля менший за 16 пікселів змушує Safari на iPhone збільшувати сторінку. (Відомо з практики, тут не перевірялося.)

```html
<form id="f"><input name="q"><button name="do" value="delete">Delete</button><button name="do" value="save">Save</button></form>
<script>
  f.onsubmit = (e) => { e.preventDefault(); console.sent = e.submitter.value; };
  f.q.focus();
</script>
```

Натискаємо Enter у полі:

```js
console.log("pressed by Enter:", console.sent);
```

```text
pressed by Enter: delete
```

## 8. Чого не питати

Найкраще поле — якого нема. Стать для доставки взуття? Повторення пошти? (Вставлять із тієї самої помилки.) Ім'я окремо від прізвища? У світі є люди з одним іменем і з п'ятьма. Одне поле «Повне ім'я» чесніше.

Необов'язкове позначайте словом, а не зірочкою без пояснень. Довгу форму ділять на кроки за **змістом**, зберігаючи введене між ними.

## Ключовий приклад: поле для шестизначного коду з SMS

**Спосіб 1 — шість окремих полів.** Виглядає гарно; зламано: вставка, виправлення, читач («поле 1 з 6…»), автозаповнення.

**Спосіб 2 — `type="number"`.** Губить нулі: 004217 стане 4217.

**Спосіб 3 — одне текстове поле, точно описане.**

```html
<form>
  <label for="code">Code from the message</label>
  <input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
  <button>Confirm</button>
</form>
```

```js
for (const value of ["4217", "004217", "00421x"]) {
  $("#code").value = value;
  console.log(value, $("form").checkValidity() ? "ok" : "no");
}
```

```text
4217 no
004217 ok
00421x no
```

**Урок:** браузер і телефон зроблять решту самі: клавіатуру, підстановку з повідомлення, перевірку. Вигляд шести комірок можна намалювати міжлітерною відстанню.

## Кілька способів зрозуміти

- **Паперовий бланк:** рядок підписано, зразок поруч, помилку обводять і кажуть, що не так.
- **Оголошення типів:** `autocomplete="tel"` для браузера — те саме, що тип параметра для редактора коду.
- **Розмова:** «Куди доставити?» — «Поштою чи в крамницю?» — спершу запитання, потім варіанти.

## Передбачте

1. Прапорець «Підписатися» зняли й надіслали форму редагування профілю. Що отримає сервер?

*Міркування:* нічого про нього. Сервер має розуміти відсутність як «ні» або поруч класти приховане поле з `value="0"`.

2. На кнопку «Надіслати» поставили `disabled`, доки форма неправильна.

*Міркування:* людина не розуміє, чому не натискається, і не дізнається, що виправити. Краще дозволити й показати помилки.

3. У `pattern` написали `^[0-9]+$`.

*Міркування:* зайві якорі нешкідливі: `pattern` і так вимагає збігу **всього** значення.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `placeholder` замість `label` | підпис завжди видимий |
| `button` без `type` | `type="button"` для дій |
| `number` для номера картки | `text` + `inputmode` |
| стиль на `:invalid` | `:user-invalid` |
| перевірка лише в браузері | і на сервері |

## Шпаргалка

- Нема `name` — нема даних.
- `type` — дані, `inputmode` — клавіатура, `autocomplete` — зміст.
- `fieldset` + `legend` — запитання до групи.
- Помилка: біля поля, словами, як виправити.
- Рідна перевірка — зручність, сервер — правда.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які поля надішле форма?
```html
<form><input name="a" value="1"><input name="b" type="checkbox"><input id="c" value="3"><input name="d" value="4" disabled><select name="e"><option>x</option></select></form>
```

**2.** Оберіть `type`, `inputmode`, `autocomplete` для: а) пароля при реєстрації; б) номера будинку; в) адреси сайту.

**3.** Чому «Введіть правильні дані» — погана помилка?

### Рівень 2. Розуміння

**4.** `<input type="number" min="0" max="1" step="0.1">` приймає 0.15?

**5.** Чому порожнє поле з `type="email"` не є помилкою?

**6.** Чому група радіо має одну зупинку Tab?

### Рівень 3. Застосування

**7.** Зробіть перелік помилок угорі форми з посиланнями на поля.
```html
<form novalidate>
  <div id="sum" tabindex="-1"></div>
  <label for="n">Name</label><input id="n" required>
  <label for="e">Email</label><input id="e" type="email" required value="x">
</form>
```

**8.** Форма має кнопки «Зберегти чернетку» (без перевірки) й «Опублікувати». Як без скрипта?
```html
<form><input name="title" required><button name="do" value="draft" formnovalidate>Draft</button><button name="do" value="publish">Publish</button></form>
```

**9.** Напишіть перевірку всіх полів сторінки: без імені, без `name`, без `autocomplete` там, де він відомий.
```html
<input name="email" type="email" aria-label="Email"><input type="text" placeholder="Phone"><label>Tel <input type="tel" name="t" autocomplete="tel"></label>
```

### Відповіді

1. Лише `a` та `e`:
   ```js
   console.log(new URLSearchParams(new FormData($("form"))).toString());
   ```

   ```text
   a=1&e=x
   ```

2. А) `password`, `new-password`; б) `text` (буває «12-А»), `address-line1` разом із вулицею; в) `url`, `url`.

3. Не каже, яке поле і що зробити. Людина й так старалася ввести правильні.

4. Ні, але 0.3 приймає, хоч у двійковому записі воно неточне: браузер робить поправку.
   ```html
   <input type="number" min="0" max="1" step="0.1">
   ```
   ```js
   for (const v of ["0.15", "0.3", "1"]) console.log(v, (($("input").value = v), $("input").validity.stepMismatch) ? "no" : "ok");
   ```

   ```text
   0.15 no
   0.3 ok
   1 ok
   ```

5. Формат і обов'язковість — різні питання. За друге відповідає `required`.

6. Це **один** вибір. Стрілки рухають усередині, Tab веде до наступного запитання.

7. Один з розв'язків:

   ```js
   const wrong = $$("input").filter((i) => !i.checkValidity());
   $("#sum").replaceChildren(
     Object.assign(document.createElement("h2"), { textContent: `${wrong.length} fields need attention` }),
     ...wrong.map((i) => Object.assign(document.createElement("a"), { href: `#${i.id}`, textContent: `${i.labels[0].textContent}: ${i.validity.valueMissing ? "write it" : "check the form"}` })),
   );
   $("#sum").focus();
   console.log([...document.activeElement.children].map((x) => x.textContent).join(" | "));
   ```

   ```text
   2 fields need attention | Name: write it | Email: check the form
   ```
   Посилання `#id` на поле переносить туди й фокус.

8. `formnovalidate` на кнопці чернетки.
   ```js
   $("form").onsubmit = (e) => (e.preventDefault(), console.log("sent:", e.submitter.value));
   for (const b of $$("button")) $("form").requestSubmit(b);
   ```

   ```text
   sent: draft
   ```
   Друга кнопка зупинилася на порожній назві.

9. Один з розв'язків:

   ```js
   for (const i of $$("input")) {
     const problems = [!(i.labels.length || i.ariaLabel || i.getAttribute("aria-labelledby")) && "no label", !i.name && "no name", ["email", "tel", "password"].includes(i.type) && !i.autocomplete && "no autocomplete"].filter(Boolean);
     console.log(i.name || i.placeholder, "→", problems.join(", ") || "fine");
   }
   ```

   ```text
   email → no autocomplete
   Phone → no label, no name
   t → fine
   ```
