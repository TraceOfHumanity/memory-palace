# Безпека й доступність: дві речі, яких не видно

Застосунок працює — у вас, мишею, з добрими намірами. Є ще людина, що вставляє в коментар `<img onerror>`, і людина, що ходить сторінкою клавіатурою або слухає її. React дещо робить сам для обох. Решта — на вас.

Пов'язані нотатки: [02-jsx.md](02-jsx.md), [07-events-and-forms.md](07-events-and-forms.md), [10-server.md](10-server.md).

## 1. Що React захищає

Текст у `{…}` завжди екранується: чужий рядок не стане тегом.

```jsx
globalThis.stolen = 0;
const evil = `<img src="x" onerror="stolen++">`;
await render(<p>{evil}</p>);
await sleep(60);
console.log("as text:", stolen, $("p").children.length);
await render(<p key="2" dangerouslySetInnerHTML={{ __html: evil }} />);
await sleep(60);
console.log("as html:", stolen, $("p").children.length);
```

```text
as text: 0 0
as html: 0 1
```

Це **XSS**: чужий код виконався на вашій сторінці й може все, що може користувач.

## 2. Чотири двері, що лишилися відчиненими

**1. `dangerouslySetInnerHTML`.** Потрібен форматований текст від людей — очистіть бібліотекою (DOMPurify) або вживайте Markdown без HTML. Самому писати очищення регулярними виразами — програшна справа.

**2. Адреси.** `href={user.website}`: адреса може бути кодом. React блокує `javascript:`, але перевіряйте самі — ще й заради `data:` та чужих сайтів:

```jsx
const safeUrl = (value) => {
  const url = URL.parse(value, "https://shop.test");
  return url && ["https:", "http:", "mailto:"].includes(url.protocol) ? url.href : undefined;
};
for (const value of ["https://a.test/x", "/cart", "javascript:alert(1)", "data:text/html,hi"])
  console.log(value, "→", safeUrl(value));
```

```text
https://a.test/x → https://a.test/x
/cart → https://shop.test/cart
javascript:alert(1) → undefined
data:text/html,hi → undefined
```

**3. Розгортання чужого об'єкта.** `<div {...dataFromServer} />` — у даних може виявитися `dangerouslySetInnerHTML`. Беріть лише відомі поля.

**4. Дані в `<script>`.** Стан, вбудований у серверний HTML, має бути екранований від `</script>`: каркаси це роблять.

## 3. Секрети й довіра

- **Усе в клієнтському коді — публічне.** Змінні `VITE_…`, `NEXT_PUBLIC_…` потрапляють у збірку. Ключ, за який платять, — лише на сервері.
- **Клієнтська перевірка — для зручності.** Права, ціни, межі перевіряє сервер. Схована кнопка нічого не захищає.
- **Токен сеансу** — у cookie з `HttpOnly`, `Secure`, `SameSite`: код сторінки його не прочитає, отже, й чужий теж. У `localStorage` — прочитає.
- **Заголовок `Content-Security-Policy`** — другий рубіж, якщо XSS таки стався.
- **Залежності** — теж ваш код: оновлюйте, фіксуйте версії, не ставте пакет заради п'яти рядків.

Ширше — [url.md](../browser/url.md) про адреси та CORS.

## 4. Правильний тег — дев'ять десятих справи

```jsx
const takesFocus = (node) => {
  node.focus();
  return document.activeElement === node;
};
await render(
  <>
    <div id="fake" onClick={() => {}}>
      Delete
    </div>
    <button id="real" onClick={() => {}}>
      Delete
    </button>
  </>,
);
for (const id of ["fake", "real"]) console.log(id, "| takes focus:", takesFocus($(`#${id}`)));
```

```text
fake | takes focus: false
real | takes focus: true
```

`<button>` дає безкоштовно: фокус, `Enter` і пробіл, роль для читача екрана, стан `disabled`. `<div onClick>` не дає нічого.

| Дія | Тег |
|---|---|
| щось зробити | `<button type="button">` |
| кудись перейти | `<a href>` |
| ввести | `<input>` із `<label>` |
| вікно | `<dialog>` |
| згорнути | `<details>` |
| каркас сторінки | `<header> <nav> <main> <footer>`, один `<h1>` |

## 5. Назва в усього

Кожен елемент керування має **назву**. Іконка назви не має:

```jsx
<button type="button" aria-label="Видалити чай"><TrashIcon aria-hidden /></button>
```

- `alt` зображення — зміст, а не «фото»; для прикраси — `alt=""`.
- Підпис поля — `<label>`, а не `placeholder`: той зникає з першою літерою.
- Помилку пов'яжіть із полем:

```jsx
const Field = ({ label, error, ...rest }) => {
  const id = useId();
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...rest}
      />
      {error && (
        <p id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </>
  );
};
await render(<Field label="Email" name="email" error="need an @" />);
const input = $("input");
console.log(
  input.labels[0].textContent,
  input.ariaInvalid,
  document.getElementById(input.getAttribute("aria-describedby")).textContent,
);
```

```text
Email true need an @
```

Перше правило ARIA: **не вживати ARIA**, якщо є правильний тег. Хибна роль гірша за жодну.

## 6. Фокус

У застосунку без перезавантажень фокус — ваша справа.

- **Змінили сторінку** — переведіть фокус на заголовок, інакше читач екрана мовчить.
- **Видалили елемент** — фокус зник у `body`. Поставте на сусіда.
- **Відкрили вікно** — `<dialog>.showModal()` зробить усе сам.
- Не прибирайте `outline`; для миші й клавіатури окремо є `:focus-visible`.

```jsx
const List = () => {
  const [items, setItems] = useState(["tea", "mug", "jam"]);
  const list = useRef(null);
  const remove = (index) => {
    flushSync(() => setItems(items.toSpliced(index, 1)));
    const buttons = list.current.querySelectorAll("button");
    (buttons[Math.min(index, buttons.length - 1)] ?? list.current).focus();
  };
  return (
    <ul ref={list} tabIndex={-1}>
      {items.map((item, index) => (
        <li key={item}>
          <button onClick={() => remove(index)}>{`delete ${item}`}</button>
        </li>
      ))}
    </ul>
  );
};
await render(<List />);
await click("delete mug");
console.log(document.activeElement.textContent);
await click("delete jam");
await click("delete tea");
console.log(document.activeElement.localName);
```

```text
delete jam
ul
```

## 7. Повідомити про зміну

Зряча людина помітить «Збережено» в кутку. Читач екрана — лише якщо вузол позначено, і той **уже був** на сторінці:

```jsx
<div role="status">{message}</div>
<div role="alert">{error}</div>
```

`status` чекає паузи, `alert` перебиває. Для завантаження — `aria-busy`.

## 8. Перевірити за п'ять хвилин

1. Відкладіть мишу: `Tab`, `Enter`, `Escape`, стрілки. Видно, де ви?
2. Масштаб 200 %: нічого не зникло?
3. Увімкніть читач екрана (VoiceOver: `Cmd+F5`) і пройдіть головний сценарій.
4. Lighthouse або axe — знайдуть приблизно третину, але миттєво.
5. Лінтер `eslint-plugin-jsx-a11y` — ще до запуску.

Складні віджети (список із пошуком, меню, календар) не пишіть самі: Radix, React Aria, Base UI — років роботи над клавіатурою й читачами.

## Кілька способів зрозуміти

**1. Безпека — як кухня ресторану.** Гість може написати в побажаннях будь-що. Кухар читає це як **текст**, а не виконує.

**2. Доступність — як пандус.** Роблять для візка, а користуються всі: з валізою, з коляскою, зі зламаною ногою. Клавіатура, контраст і великі кнопки допомагають і вам.

### Ключовий приклад: коментар із виділенням — трьома способами

Людина пише `*слово*`, має бути жирним. Дехто пише інше.

```jsx
globalThis.hacked = 0;
const comments = ["good *tea*", `*<img src=x onerror="hacked++">*`];
const check = async (name, View) => {
  hacked = 0;
  await render(
    <section key={name}>
      {comments.map((comment) => (
        <View key={comment} text={comment} />
      ))}
    </section>,
  );
  await sleep(60);
  console.log(name.padEnd(8), "bold:", $("b")?.textContent ?? "none", "| hacked:", hacked > 0);
};
const toHtml = (value) => value.replace(/\*(.+?)\*/g, "<b>$1</b>");
await check("html", ({ text }) => <p dangerouslySetInnerHTML={{ __html: toHtml(text) }} />);

const escape = (value) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
await check("escaped", ({ text }) => <p dangerouslySetInnerHTML={{ __html: toHtml(escape(text)) }} />);

await check("elements", ({ text }) => (
  <p>{text.split(/\*(.+?)\*/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}</p>
));
```

```text
html     bold: tea | hacked: true
escaped  bold: tea | hacked: false
elements bold: tea | hacked: false
```

- **HTML із рядка** — злам.
- **Спершу екранувати** ✓ — працює, та безпека тримається на порядку двох викликів.
- **Елементи** ✓ — чужий текст ніколи не стає HTML: зламати нічого.

**Урок:** будуйте **елементи**, а не рядки HTML. Небезпечний шлях має бути винятком, який видно з назви.

### Передбачте

1. `<p>{"<b>hi</b>"}</p>` 2. Ключ API у файлі `.env` з назвою `VITE_KEY`. 3. `<button><Icon /></button>` — що почує людина?

*Міркування:* 1 — теги буде видно як текст. 2 — у збірці, доступний усім. 3 — просто «кнопка».

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `dangerouslySetInnerHTML` з чужим текстом | XSS | елементи або очищення |
| секрет у клієнті | викрадуть | сервер |
| права лише в інтерфейсі | обійдуть запитом | сервер |
| `<div onClick>` | недоступно з клавіатури | `<button>` |
| `placeholder` замість підпису | губиться назва | `<label>` |
| `outline: none` | не видно, де фокус | `:focus-visible` |
| помилка лише кольором | не всі розрізнять | текст та іконка |

## Шпаргалка

```text
{text} — безпечно;   dangerouslySetInnerHTML, href, {...чуже} — перевіряти
клієнт публічний: секрети, права, ціни — на сервері
правильний тег → назва → фокус → повідомлення
клавіатура + масштаб 200 % + читач екрана — п'ять хвилин
```

## Задачі для закріплення

### Рівень 1

**1.** Що на екрані?

```jsx
await render(<p>{"a &amp; b <i>c</i>"}</p>);
console.log(text());
```

**2.** Відкрийте чужий сайт у новій вкладці безпечно.

```jsx
await render(
  <a href="https://a.test" target="_blank" rel="noreferrer">
    site
  </a>,
);
console.log($("a").rel);
```

**3.** Дайте назву кнопці з хрестиком.

```jsx
await render(
  <button type="button" aria-label="Close">
    <span aria-hidden="true">×</span>
  </button>,
);
console.log($("button").ariaLabel);
```

**4.** `alt` для: логотипа-посилання на головну; графіка продажів; хвилястої лінії-прикраси?

**5.** Чому `tabIndex={5}` — погана думка?

### Рівень 2

**6.** Приймайте з об'єкта лише дозволені поля.

```jsx
const pick = (o, ...k) => Object.fromEntries(k.filter((x) => x in o).map((x) => [x, o[x]]));
const data = { title: "hi", dangerouslySetInnerHTML: { __html: "<i>x</i>" } };
await render(<p {...pick(data, "title", "lang")}>ok</p>);
console.log(html());
```

**7.** Підсвітіть знайдене в тексті без HTML-рядків.

```jsx
const Mark = ({ t, q }) =>
  t.split(new RegExp(`(${RegExp.escape(q)})`, "gi")).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p));
await render(
  <p>
    <Mark t="1+1 = <2>" q="1+" />
  </p>,
);
console.log(html());
```

**8.** Перемикач, доступний читачеві екрана.

```jsx
const S = () => {
  const [on, set] = useState(false);
  return (
    <button role="switch" aria-checked={on} onClick={() => set(!on)}>
      Sound
    </button>
  );
};
await render(<S />);
await click("Sound");
console.log($("button").ariaChecked);
```

**9.** Після відправлення форми з помилками — фокус на перше хибне поле.

```jsx
const F = () => {
  const [bad, set] = useState([]);
  const f = useRef(null);
  const go = (e) => {
    e.preventDefault();
    const b = [...f.current.elements].filter((x) => x.name && !x.value).map((x) => x.name);
    flushSync(() => set(b));
    f.current.elements[b[0]]?.focus();
  };
  return (
    <form ref={f} onSubmit={go}>
      {["a", "b"].map((n) => (
        <input key={n} name={n} defaultValue={n === "a" ? "x" : ""} aria-invalid={bad.includes(n)} />
      ))}
      <button>go</button>
    </form>
  );
};
await render(<F />);
await click("go");
console.log(document.activeElement.name);
```

### Рівень 3

**10.** Коментарі мають підтримувати посилання, списки, жирний. План?

**11.** Адмін-сторінку сховано з меню для звичайних користувачів. Чи досить?

**12.** Чому не можна прочитати токен із cookie `HttpOnly` і це добре?

**13.** Замовник каже: «сліпих користувачів у нас немає». Відповідь?

### Відповіді

1. `a &amp; b <i>c</i>`

   Рядок показано як є: у JavaScript-рядку сутності HTML не розкриваються.

2. `noreferrer`

   Сучасні браузери самі від'єднують `opener`; `noreferrer` ще й не каже, звідки прийшли.

3. `Close`

4. «Назва компанії, на головну»; короткий висновок із графіка плюс таблиця поруч; порожній `alt=""`.

5. Додатні числа ламають природний порядок усієї сторінки. Вживайте `0` і `-1`, а порядок задавайте розміткою.

6. `<p title="hi">ok</p>`

7. `<p><mark>1+</mark>1 = &lt;2&gt;</p>`

   `RegExp.escape` потрібен, бо запит теж чужий.

8. `true`

   Назва стала, стан — у `aria-checked`. Не міняйте обидва водночас.

9. `b`

10. Markdown-бібліотека, що дає React-елементи й не пропускає HTML; адреси — через `safeUrl`; CSP — на випадок помилки.

11. Ні. Адресу можна ввести, запит надіслати. Сервер перевіряє роль у кожній операції.

12. Його надсилає сам браузер, а код сторінки не бачить — отже, не винесе й шкідливий скрипт.

13. Клавіатурою користуються й зрячі, субтитрами — у метро, контрастом — на сонці. У багатьох країнах це ще й закон, а виправляти наприкінці дорожче, ніж одразу взяти правильний тег.
