# E2E-тестування і Playwright

E2E-тест (end-to-end, «від краю до краю») запускає справжній браузер, відкриває ваш застосунок і робить те, що робив би користувач: вводить текст, натискає кнопки, переходить сторінками. Потім він перевіряє, що на екрані з'явилось потрібне. Playwright — бібліотека керування браузерами Chromium, Firefox і WebKit і тест-раннер Playwright Test поверх неї. Нотатка пояснює, що саме перевіряє e2e-тест і чим він відрізняється від unit-тесту, як Playwright влаштований усередині (клієнт, драйвер, браузер, контекст, сторінка), чому тести в ньому ізольовані й самі чекають на сторінку, і як від порожньої папки дійти до першого червоного й зеленого тесту.

Пов'язані нотатки: [[02 Встановлення, запуск і CLI|Встановлення, запуск і CLI]], [[03 Структура тестів і конфігурація|Структура тестів і конфігурація]], [[Playwright — зміст]], [[Vitest — зміст]].

---

## 1. Кілька способів зрозуміти e2e-тест

### E2E-тест — робот-користувач

Unit-тест викликає функцію напряму: `total([10, 20])`. E2E-тест не знає жодної функції. Він бачить тільки те, що бачить людина: сторінку, кнопки з підписами, поля з мітками, текст. Тому й перевіряє він сценарій мовою користувача: «ввів *Buy milk*, натиснув *Add* — у списку з'явився пункт, лічильник показує *1 item left*». Якщо цей тест зелений, сценарій справді працює: HTML, JavaScript, сервер і мережа разом.

### E2E-тест — перевірка всієї системи одним дотиком

Між натисканням кнопки і текстом на екрані стоять десятки ланок: обробник події, стан, запит, маршрутизація на сервері, база, відповідь, рендеринг, CSS. Unit-тести перевіряють ланки окремо, e2e — ланцюг цілком. Зате коли e2e падає, він каже лише «ланцюг розірвано», а де саме — доводиться шукати. Тому e2e-тести не замінюють unit-тестів: вони відповідають на інше питання.

### E2E-тест — дорогий експеримент

Кожен e2e-тест запускає сторінку в браузері, тож він повільніший за unit-тест у сотні разів, а приводів для збою в нього більше: мережа, анімації, час, порядок завантаження. Тому e2e-тестів мало, і пишуть їх на сценарії, поломка яких найдорожча: вхід, оплата, реєстрація, головний робочий потік.

### E2E-тест — розмова з тим, що змінюється в часі

Сторінка не відповідає миттєво: після натискання кнопки дані йдуть на сервер, повертаються, React перемальовує список. Код тесту, який перевіряє результат одразу після кліку, перевіряє минуле. Головна ідея Playwright — **чекати автоматично**: дія чекає, поки елемент стане придатним для неї, а перевірка повторюється, доки умова не справдиться або не вийде час.

### Ключовий приклад чотирма способами

Сценарій один: ввести *Buy milk*, натиснути *Add*, переконатися, що лічильник показує `1 item left`. Застосунок — список справ, який додає пункт через 300 мс після натискання, як справжній застосунок після відповіді сервера. Ось його код і сервер:

```js
import http from 'node:http';
import fs from 'node:fs';

const port = Number(process.env.PORT ?? 3000);
const page = fs.readFileSync(new URL('./index.html', import.meta.url));

http
  .createServer((req, res) => {
    if (req.url === '/') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(page);
      return;
    }
    res.statusCode = 404;
    res.end('not found');
  })
  .listen(port, () => console.log(`listening on http://localhost:${port}`));
```

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Todos</title></head>
<body>
  <h1>Todos</h1>
  <form id="new">
    <input name="title" placeholder="What needs to be done?" aria-label="New todo">
    <button>Add</button>
  </form>
  <ul id="list"></ul>
  <p data-testid="count">0 items left</p>
  <script>
    const list = document.getElementById('list');
    const count = document.querySelector('[data-testid=count]');
    const saved = JSON.parse(localStorage.getItem('todos') ?? '[]');

    function render(todos) {
      list.replaceChildren(...todos.map((t, i) => {
        const li = document.createElement('li');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = t.done;
        box.setAttribute('aria-label', 'Toggle ' + t.title);
        box.onchange = () => { t.done = box.checked; save(todos); };
        const del = document.createElement('button');
        del.textContent = 'Delete';
        del.setAttribute('aria-label', 'Delete ' + t.title);
        del.onclick = () => { todos.splice(i, 1); save(todos); };
        li.append(box, ' ' + t.title + ' ', del);
        return li;
      }));
      const left = todos.filter(t => !t.done).length;
      count.textContent = left + (left === 1 ? ' item left' : ' items left');
    }

    function save(todos) {
      localStorage.setItem('todos', JSON.stringify(todos));
      render(todos);
    }

    document.getElementById('new').onsubmit = e => {
      e.preventDefault();
      const input = e.target.title;
      const title = input.value.trim();
      input.value = '';
      if (!title) return;
      setTimeout(() => {
        saved.push({ title, done: false });
        save(saved);
      }, 300);
    };

    render(saved);
  </script>
</body>
</html>
```

**1. Вручну.** Людина відкриває сторінку і проходить чек-лист:

```text
1. Open http://localhost:3000
2. Type "Buy milk" into "New todo"
3. Click "Add"
4. Check: the list has "Buy milk", the counter says "1 item left"
```

Це працює, але щоразу коштує хвилини людини, а після десятого повтору людина пропускає кроки.

**2. Скрипт на бібліотеці, без очікування.** Playwright можна викликати як звичайну бібліотеку з Node:

```js
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://localhost:${process.env.PORT ?? 3000}/`);
await page.getByLabel('New todo').fill('Buy milk');
await page.getByRole('button', { name: 'Add' }).click();
const text = await page.getByTestId('count').textContent();
await browser.close();

if (text !== '1 item left') {
  console.error(`expected "1 item left", got "${text}"`);
  process.exit(1);
}
console.log('ok');
```

```sh
node app/server.mjs > /dev/null & sleep 0.5
node manual.mjs; echo "exit code: $?"
```

```text
expected "1 item left", got "0 items left"
exit code: 1
```

Скрипт падає, хоча застосунок справний: `textContent()` прочитав лічильник одразу після кліку, до того як застосунок оновив сторінку. Це найтиповіша помилка e2e: перевірити стан, який ще не настав.

**3. Скрипт із паузою.** Можна почекати «на око»:

```js
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://localhost:${process.env.PORT ?? 3000}/`);
await page.getByLabel('New todo').fill('Buy milk');
await page.getByRole('button', { name: 'Add' }).click();
await page.waitForTimeout(1000);
const text = await page.getByTestId('count').textContent();
await browser.close();

if (text !== '1 item left') {
  console.error(`expected "1 item left", got "${text}"`);
  process.exit(1);
}
console.log('ok');
```

```sh
node app/server.mjs > /dev/null & sleep 0.5
node manual.mjs; echo "exit code: $?"
```

```text
ok
exit code: 0
```

Тепер зелене, але кожен прогін витрачає цілу секунду, навіть коли застосунок відповів за 300 мс. А на повільній CI-машині, де відповідь займе 1200 мс, тест знову впаде. Фіксована пауза завжди або задовга, або закоротка.

**4. Playwright Test.** Тест-раннер додає перевірки, які самі чекають (web-first assertions), сервер застосунку і звіт:

```ts
import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT ?? 3000);

export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  workers: 1,
  use: { baseURL: `http://localhost:${port}` },
  webServer: { command: 'node app/server.mjs', url: `http://localhost:${port}` },
});
```

```ts
import { test, expect } from '@playwright/test';

test('adds a todo', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('listitem')).toHaveText(['Buy milk Delete']);
  await expect(page.getByTestId('count')).toHaveText('1 item left');
});
```

```text
✓ adds a todo
```

`toHaveText` перевіряє лічильник знову і знову, поки текст не збігся (тут — приблизно через 300 мс) або поки не минуло 5 секунд. Тест такий швидкий, як застосунок, і такий терплячий, як треба. Раннер сам запускає сервер за `webServer`, відкриває кожному тесту чисту сторінку і закриває все після прогону.

У відповідях до задач цієї серії результат прогону показано стисло: `✓` — тест пройшов, `✘` — упав (під ним — перші рядки помилки), `-` — пропущений, `▶` — те, що тест вивів через `console.log`. Повний вивід раннера має такий вигляд:

```sh
npx playwright test
```

```text
Running 1 test using 1 worker

  ✓  1 tests/todo.spec.ts:3:1 › adds a todo

  1 passed
```

## 2. Що перевіряє e2e-тест

### Місце серед інших тестів

| Вид | Що запускається | Що підмінено | Швидкість | Що ловить |
|---|---|---|---|---|
| Unit | одна функція чи модуль | залежності (моки) | мілісекунди | помилки логіки |
| Компонентний | один компонент у DOM (jsdom або браузер) | мережа, сусідні компоненти | десятки мілісекунд | помилки рендерингу і взаємодії |
| Інтеграційний | кілька модулів разом, справжня БД | зовнішні сервіси | сотні мілісекунд | помилки стикування |
| API | HTTP-запити до сервера без браузера | нічого або сторонні сервіси | десятки мілісекунд | контракт сервера |
| E2E | весь застосунок у справжньому браузері | нічого або лише сторонні сервіси | секунди | поломки сценарію |
| Візуальний | знімок екрана сторінки чи компонента | дані, анімації | секунди | зміни вигляду |

Playwright уміє все, крім unit-тестів у Node: e2e і API-тести (`request`), візуальні знімки (`toHaveScreenshot`), експериментальні компонентні тести. Unit-рівень лишається за Vitest.

### Піраміда і чому e2e нагорі

Піраміда тестів: багато швидких unit-тестів унизу, менше інтеграційних посередині, кілька e2e нагорі. Причина — ціна. E2E-тест повільний, потребує запущеного застосунку і даних, а падає з більшої кількості причин. Якщо логіку знижки на корзину перевіряти в e2e, кожен варіант знижки коштуватиме кілька секунд і запуск браузера; у unit-тесті — мілісекунди.

Але e2e єдиний бачить те, що бачить користувач. Кнопка, яку перекрив банер; форма, що не відправляється в Safari; сторінка, яка ламається після зміни маршрутизації, — усе це unit-тести пропускають. Правило: **e2e — на шляхи користувача, unit — на варіанти логіки**. Один e2e-тест «користувач застосував промокод і побачив нову суму», а двадцять варіантів промокодів — unit-тести.

### Smoke, регресійні, критичні шляхи

- **Smoke-тести** — кілька найшвидших перевірок «застосунок узагалі живий»: головна відкривається, вхід працює. Їх запускають після кожного розгортання.
- **Критичні шляхи** — сценарії, поломка яких коштує грошей або довіри: реєстрація, оплата, відновлення пароля.
- **Регресійні** — тест на баг, який уже був: щоб він не повернувся.

## 3. Як Playwright влаштований

### Клієнт, драйвер, браузер

Код тесту не керує браузером напряму. Між ними три шари:

```text
test code (Node)  ──>  Playwright client  ──(Playwright protocol)──>  driver/server  ──(CDP / Juggler / WebKit protocol)──>  browser
```

- **Клієнт** — API, яке ви викликаєте: `page.click`, `locator.fill`. Кожен виклик — повідомлення.
- **Сервер (драйвер)** — частина Playwright, яка тримає з'єднання з браузерами, знає їхні протоколи й реалізує автоочікування. У Node-версії він працює в тому самому процесі, у Python, Java і .NET — окремим Node-процесом, тому API у всіх мовах однакове.
- **Браузер** керується через свій протокол налагодження: Chromium — через CDP (Chrome DevTools Protocol), Firefox і WebKit — через протоколи, які Playwright додає своїми патчами. Тому Playwright завантажує **власні збірки** браузерів, а кожна версія пакета прив'язана до конкретних ревізій.

Цей устрій пояснює дві властивості Playwright. Усі виклики асинхронні: кожен — це обмін повідомленнями, тому перед ними завжди `await`. І Playwright працює **поза сторінкою**: він не вбудовує свій JavaScript у ваш застосунок, а керує браузером ззовні. Тому йому однаково доступні кілька вкладок, кілька доменів, iframe, завантаження файлів і справжні події введення.

Версії браузерів, які йдуть з Playwright 1.66.1:

```js
import { chromium, firefox, webkit } from '@playwright/test';

for (const type of [chromium, firefox, webkit]) {
  const browser = await type.launch();
  console.log(type.name().padEnd(9), browser.version());
  await browser.close();
}
```

```text
chromium  161.0.8219.4
firefox   162.0.1
webkit    27.2
```

Chromium тут — Chrome for Testing, Firefox і WebKit — збірки з патчами Playwright. WebKit — рушій Safari, а не сам Safari: вони поводяться близько, але не тотожно. Справжній Chrome чи Edge можна підключити через `channel: 'chrome'`, якщо він установлений.

### Browser, BrowserContext, Page

Три рівні об'єктів:

```text
Browser            one running browser process
└─ BrowserContext  an isolated profile: cookies, localStorage, cache, permissions
   └─ Page         one tab
      └─ Frame     the main frame and every iframe
```

**Контекст** — головна ідея. Це як новий анонімний профіль: свої cookies, сховище, кеш, дозволи, геолокація, мова. Створюється він за мілісекунди, без запуску нового браузера. Два контексти одного браузера нічого не знають один про одного:

```js
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const alice = await browser.newContext();
const bob = await browser.newContext();
await alice.addCookies([{ name: 'session', value: 'alice', url: 'https://shop.test' }]);

console.log('alice cookies:', (await alice.cookies()).length);
console.log('bob cookies:', (await bob.cookies()).length);
console.log('contexts:', browser.contexts().length);
await browser.close();
```

```text
alice cookies: 1
bob cookies: 0
contexts: 2
```

Playwright Test дає **кожному тесту новий контекст** і нову сторінку в ньому. Тому тест не бачить cookies, `localStorage` і відкритих вкладок попереднього: порядок тестів не впливає на результат. А сам браузер між тестами одного воркера не перезапускається — це дешево.

### Воркери

Раннер запускає тести у **воркерах** — окремих Node-процесах. Кожен воркер запускає свій браузер і виконує тести один за одним. Кілька воркерів працюють паралельно. Після падіння тесту воркер знищується і замість нього стартує новий: так зламаний стан (завислий браузер, зіпсований глобальний об'єкт) не перейде на наступний тест.

```ts
import { test } from '@playwright/test';

test('first', async ({}, testInfo) => {
  console.log('first in worker', testInfo.workerIndex);
});

test('broken', async ({}, testInfo) => {
  console.log('broken in worker', testInfo.workerIndex);
  throw new Error('boom');
});

test('after failure', async ({}, testInfo) => {
  console.log('after failure in worker', testInfo.workerIndex);
});
```

```text
▶ first in worker 0
✓ first
▶ broken in worker 0
✘ broken
    Error: boom
▶ after failure in worker 1
✓ after failure
```

`workerIndex` після падіння змінився з 0 на 1: третій тест виконався вже в новому процесі.

### Автоочікування

Перед кожною дією Playwright перевіряє, чи можна її виконати. Для `click` елемент має бути приєднаний до DOM, видимий, стабільний (не анімується), приймати події (не перекритий іншим елементом) і бути увімкненим. Поки щось із цього не так, дія чекає, до тайм-ауту. Перевірки на кшталт `toHaveText` так само повторюються, доки не справдяться. Подробиці — у [[07 Автоочікування, тайм-аути і нестабільність|Автоочікування, тайм-аути і нестабільність]].

## 4. Бібліотека і тест-раннер

Пакет `@playwright/test` містить дві речі:

| | Бібліотека (`chromium`, `firefox`, `webkit`) | Тест-раннер (`test`, `expect`) |
|---|---|---|
| Хто запускає браузер | ви: `chromium.launch()` | раннер, один на воркер |
| Ізоляція | вручну: `newContext()` | новий контекст на кожен тест |
| Очікування | дії чекають, перевірки — ні | дії й web-first перевірки чекають |
| Паралельність, повтори, звіти | немає | воркери, `retries`, репортери, trace |
| Для чого | скрипти, скрапінг, генерація PDF, автоматизація | тести |

Пакет `playwright` — та сама бібліотека без раннера. Для тестів беруть `@playwright/test`: у ньому вже є і бібліотека, і раннер.

## 5. Playwright серед інших інструментів

| | Playwright | Cypress | Selenium / WebDriver | Puppeteer |
|---|---|---|---|---|
| Як керує браузером | ззовні, через протоколи налагодження | зсередини сторінки, тест працює в браузері | ззовні, через стандарт WebDriver | ззовні, через CDP |
| Браузери | Chromium, Firefox, WebKit | Chromium-сімейство, Firefox, WebKit експериментально | усі, через драйвери виробників | Chrome, Firefox |
| Кілька вкладок і доменів | так | обмежено | так | так |
| Автоочікування | дії й перевірки | команди й перевірки | ні, явні очікування | ні |
| Мови | JS/TS, Python, Java, .NET | JS/TS | багато | JS/TS |
| Раннер | вбудований | вбудований | сторонній | сторонній |

Cypress зручний для фронтенд-розробника завдяки інтерактивному режиму, але виконання всередині сторінки обмежує його у вкладках, доменах і iframe. Selenium — найстаріший і найуніверсальніший, працює зі справжніми браузерами через стандарт W3C WebDriver, але очікування доводиться писати вручну. Puppeteer — бібліотека автоматизації Chrome без раннера; Playwright починали ті самі люди і зробили його кросбраузерним. Новий стандарт WebDriver BiDi зближує ці підходи: двосторонній протокол, спільний для всіх браузерів.

## 6. Від порожньої папки до першого тесту

### Встановлення

```bash
npm init -y
npm i -D @playwright/test
npx playwright install chromium
```

Остання команда завантажує браузер у спільний кеш (`~/Library/Caches/ms-playwright` на macOS, `~/.cache/ms-playwright` на Linux). Інтерактивний майстер `npm init playwright@latest` робить те саме і ще створює приклад конфігурації, тесту й workflow для GitHub Actions.

### Конфігурація і застосунок

Мінімальна конфігурація з розділу 1 каже раннеру три речі: де шукати тести (`testDir`), куди ходить `page.goto('/')` (`baseURL`) і як запустити застосунок (`webServer`). Раннер запускає команду з `webServer`, чекає, поки `url` почне відповідати, проганяє тести і зупиняє сервер.

Без `baseURL` відносна адреса не має сенсу:

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({ testDir: './tests', reporter: 'list' });
```

```ts
import { test } from '@playwright/test';

test('relative goto', async ({ page }) => {
  await page.goto('/');
});
```

```text
✘ relative goto
    Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
```

### Червоний, потім зелений

Тест, який перевіряє, що лічильник рахує правильно, спершу пишуть так, щоб він упав: так видно, що він справді щось перевіряє.

```ts
import { test, expect } from '@playwright/test';

test('counts two todos', async ({ page }) => {
  await page.goto('/');
  for (const title of ['Buy milk', 'Walk the dog']) {
    await page.getByLabel('New todo').fill(title);
    await page.getByRole('button', { name: 'Add' }).click();
  }
  await expect(page.getByTestId('count')).toHaveText('3 items left');
});
```

```text
✘ counts two todos
    Error: expect(locator).toHaveText(expected) failed
    Locator:  getByTestId('count')
    Expected: "3 items left"
    Received: "2 items left"
    Timeout:  5000ms
    - waiting for getByTestId('count')
```

Повідомлення містить усе для діагнозу: який локатор, що очікувалось, що отримали, скільки чекали. Виправляємо очікування:

```ts
import { test, expect } from '@playwright/test';

test('counts two todos', async ({ page }) => {
  await page.goto('/');
  for (const title of ['Buy milk', 'Walk the dog']) {
    await page.getByLabel('New todo').fill(title);
    await page.getByRole('button', { name: 'Add' }).click();
  }
  await expect(page.getByTestId('count')).toHaveText('2 items left');
});
```

```text
✓ counts two todos
```

### Код виходу

Раннер завершується з кодом 0, якщо всі тести пройшли, і з 1, якщо хоч один упав. CI дивиться саме на цей код:

```sh
npx playwright test tests/count.spec.ts > /dev/null; echo "all passed: $?"
npx playwright test tests/workers.spec.ts > /dev/null; echo "one failed: $?"
```

```text
all passed: 0
one failed: 1
```

### Що лишається після прогону

```sh
npx playwright test tests/workers.spec.ts > /dev/null
find test-results -type f | sort
```

```text
test-results/.last-run.json
test-results/workers-broken/error-context.md
```

Файл `.last-run.json` запам'ятовує, які тести впали: його читає `--last-failed`. Для кожного упалого тесту раннер створює папку в `test-results` з файлом `error-context.md`: там помилка і знімок доступності сторінки на момент падіння. Залежно від налаштувань туди ж ідуть скриншот, відео і trace. Як ними користуватися — у [[16 Налагодження і trace viewer|Налагодження і trace viewer]].

## 7. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| E2E-тести можуть замінити unit-тести | E2E перевіряє сценарій, а не варіанти логіки. Двадцять варіантів знижки в e2e — це хвилини прогону замість мілісекунд |
| Якщо тест упав, застосунок зламаний | Часто тест перевірив стан, що ще не настав, або залежить від даних попереднього тесту. Спершу перевіряють сам тест |
| `waitForTimeout` — нормальний спосіб дочекатися | Фіксована пауза або задовга, або закоротка. Чекають на умову: web-first перевірку, `waitForResponse`, видимість елемента |
| `await locator.textContent()` + `expect(...).toBe` — те саме, що `toHaveText` | Перше читає текст один раз, друге повторює перевірку до тайм-ауту |
| Playwright вбудовується в сторінку, як Cypress | Він керує браузером ззовні через протоколи налагодження |
| Кожен тест запускає новий браузер | Браузер один на воркер; кожен тест отримує новий контекст — дешевий ізольований профіль |
| Тести можуть передавати одне одному дані через `localStorage` чи cookies | Кожен тест має свій контекст, стан не переходить |
| WebKit у Playwright — це Safari | Це рушій Safari у збірці Playwright; поведінка близька, але не тотожна |
| Можна оновити пакет і не оновлювати браузери | Версія пакета прив'язана до ревізій браузерів; після оновлення потрібен `npx playwright install` |
| Тест без `expect` нічого не перевіряє | Він перевіряє, що всі дії вдались: клік чекає на елемент і падає, якщо його нема. Але результату дії такий тест не перевіряє |

## 8. Шпаргалка

| Що | Як |
|---|---|
| Встановити | `npm i -D @playwright/test` і `npx playwright install` |
| Запустити всі тести | `npx playwright test` |
| Список тестів без запуску | `npx playwright test --list` |
| Тест | `test('name', async ({ page }) => { ... })` |
| Відкрити сторінку | `await page.goto('/')` з `baseURL` у конфігурації |
| Знайти елемент | `page.getByRole('button', { name: 'Add' })`, `page.getByLabel('New todo')`, `page.getByTestId('count')` |
| Дія | `await locator.fill('text')`, `await locator.click()` |
| Перевірка, що чекає | `await expect(locator).toHaveText('...')` |
| Запустити застосунок | `webServer: { command, url }` у `playwright.config.ts` |
| Бібліотека без раннера | `const browser = await chromium.launch(); const page = await browser.newPage();` |
| Ізольований профіль | `await browser.newContext()` |
| Інформація про тест | другий аргумент: `async ({ page }, testInfo) => ...` |
| Код виходу | 0 — усе пройшло, 1 — є падіння |
| Артефакти падіння | `test-results/<test>/error-context.md` |

## Задачі для закріплення

У задачах із кодом конфігурація і застосунок — з розділу 1, якщо не сказано інше. Відповідь — що покаже `npx playwright test` у стислому вигляді: `✓` — пройшов, `✘` — упав, `-` — пропущений, `▶` — вивід `console.log`.

### Рівень 1. Основи

**1.** Що таке e2e-тест одним реченням?

**2.** Назвіть три рушії браузерів, якими керує Playwright, і браузери, що на них побудовані.

**3.** Що покаже раннер?

```ts
import { test, expect } from '@playwright/test';

test('has a heading', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading')).toHaveText('Todos');
});

test('has a title', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Todo list');
});
```

**4.** Тест без жодної перевірки. Пройде?

```ts
import { test } from '@playwright/test';

test('just opens the page', async ({ page }) => {
  await page.goto('/');
});
```

**5.** Тест клікає кнопку, якої на сторінці нема. Що станеться і через скільки?

```ts
import { test } from '@playwright/test';

test('clicks a missing button', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Save' }).click();
});
```

**6.** Що робить `npx playwright install` і чому без нього тест не запуститься?

**7.** Що означає «headless»? Чи відрізняється поведінка сторінки в headless і headed режимах?

**8.** Який код виходу у `npx playwright test`, якщо з десяти тестів упав один? А якщо тестів не знайдено?

**9.** Чому перед кожним викликом Playwright стоїть `await`?

**10.** Які з файлів раннер знайде за замовчуванням: `todo.spec.ts`, `todo.test.js`, `todo.e2e.ts`, `spec-todo.ts`, `todo.spec.mjs`?

### Рівень 2. Як Playwright влаштований

**11.** Назвіть три шари між кодом тесту і браузером. Через що Playwright керує Chromium, а через що — Firefox і WebKit?

**12.** Чим `BrowserContext` відрізняється від `Browser` і від `Page`?

**13.** Що виведе скрипт?

```js
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const context = await browser.newContext();
const a = await context.newPage();
const b = await context.newPage();
await a.goto('data:text/html,<p>a</p>');
await context.addCookies([{ name: 'theme', value: 'dark', url: 'https://example.test' }]);
const other = await browser.newContext();

console.log('pages in context:', context.pages().length);
console.log('contexts:', browser.contexts().length);
console.log('cookies:', (await context.cookies()).length, (await other.cookies()).length);
await browser.close();
```

**14.** Перший тест записує в `localStorage`, другий читає. Що покаже раннер?

```ts
import { test, expect } from '@playwright/test';

test('writes', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('user', 'ann'));
});

test('reads', async ({ page }) => {
  await page.goto('/');
  const user = await page.evaluate(() => localStorage.getItem('user'));
  console.log('user:', user);
  expect(user).toBe('ann');
});
```

**15.** Чому Playwright завантажує власні збірки браузерів, а не використовує встановлений Chrome?

**16.** Що таке воркер? Скільки разів запуститься браузер, якщо один воркер виконає п'ять тестів, і жоден не впаде?

**17.** Що виведуть тести?

```ts
import { test, expect } from '@playwright/test';

test('a', async ({}, testInfo) => {
  console.log('a', testInfo.workerIndex);
});

test('b', async ({}, testInfo) => {
  console.log('b', testInfo.workerIndex);
  expect(1).toBe(2);
});

test('c', async ({}, testInfo) => {
  console.log('c', testInfo.workerIndex);
});

test('d', async ({}, testInfo) => {
  console.log('d', testInfo.workerIndex);
});
```

**18.** Чому Playwright без проблем працює з двома вкладками і двома доменами в одному тесті, а для інструменту, що виконується всередині сторінки, це складно?

**19.** Python-версія Playwright і Node-версія мають однаковий набір методів. Чому так вийшло?

**20.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('fixtures', async ({ page, context, browser, browserName }) => {
  console.log(browserName);
  console.log(page.context() === context);
  console.log(context.browser() === browser);
  console.log(context.pages().length, browser.contexts().length);
});
```

### Рівень 3. Перші тести

**21.** Тест читає текст одразу після кліку. Що покаже раннер? Виправте.

```ts
import { test, expect } from '@playwright/test';

test('adds a todo', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByRole('button', { name: 'Add' }).click();
  expect(await page.getByTestId('count').textContent()).toBe('1 item left');
});
```

**22.** Порожній рядок у полі. Що покаже раннер?

```ts
import { test, expect } from '@playwright/test';

test('ignores blank input', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('   ');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await expect(page.getByTestId('count')).toHaveText('0 items left');
});
```

**23.** Що покаже раннер?

```ts
import { test, expect } from '@playwright/test';

test('expects a wrong counter', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByTestId('count')).toHaveText('1 items left', { timeout: 1000 });
});
```

**24.** Пункт додається через 300 мс, а тест чекає лише 100. Що станеться?

```ts
import { test, expect } from '@playwright/test';

test('too impatient', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByTestId('count')).toHaveText('1 item left', { timeout: 100 });
});
```

**25.** Тест використовує `page.goto('http://localhost:3000/')`, а `baseURL` налаштовано. Що зміниться, якщо застосунок переїде на інший порт? Як писати правильно?

**26.** Що покаже раннер? Застосунок зберігає пункти в `localStorage`.

```ts
import { test, expect } from '@playwright/test';

test('keeps todos after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('listitem')).toHaveText(['Buy milk Delete']);
});
```

**27.** Що покаже `npx playwright test --list` для цього файлу?

```ts
import { test } from '@playwright/test';

test('opens', async ({ page }) => {});

test.describe('todos', () => {
  test('adds', async ({ page }) => {});
  test('deletes', async ({ page }) => {});
});
```

**28.** Що виведе скрипт? Сервер не запущено.

```js
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage();
try {
  await page.goto('http://localhost:65000/');
} catch (error) {
  console.log(error.message.split('\n')[0]);
}
await browser.close();
```

**29.** У конфігурації `webServer` вказано команду, яка одразу завершується з помилкою. Що станеться з прогоном?

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  webServer: { command: 'node app/missing.mjs', url: 'http://localhost:65001' },
});
```

**30.** Тест позначено `test.only`, поруч є ще два тести. Скільки виконається?

```ts
import { test } from '@playwright/test';

test('one', async () => {});
test.only('two', async () => {});
test('three', async () => {});
```

### Рівень 4. Добрі й погані e2e-тести

**31.** Які з цих перевірок варто писати як e2e, а які як unit: (а) користувач входить і бачить свій кабінет; (б) функція `formatPrice` правильно округлює 0.005; (в) кнопка «Оплатити» відправляє замовлення і показує номер; (г) валідація email відхиляє 15 різних неправильних адрес; (ґ) після зміни мови інтерфейс перекладено?

**32.** Назвіть п'ять причин, чому e2e-тест може бути нестабільним (flaky), хоча код застосунку не змінювався.

**33.** Тести `login`, `add to cart`, `checkout` написано так, що кожен продовжує з того місця, де закінчився попередній. Чому це погано в Playwright, навіть якщо зараз усе зелене?

**34.** Чим поганий локатор `page.locator('div.sc-1x7a9 > button:nth-child(2)')`? Що взяти замість нього?

**35.** Тест перевіряє `expect(await page.locator('#count').innerHTML()).toContain('<span>1</span>')`. Що з ним не так?

**36.** Команда хоче e2e-тест на кожне поле кожної форми. Чим це обернеться?

**37.** Тест перевіряє, що після оплати приходить лист через справжній поштовий сервіс і справжню платіжну систему. Які проблеми це створить?

**38.** Один тест на 200 рядків проходить весь сценарій від реєстрації до видалення акаунта. Що краще?

**39.** Чому тест варто спершу побачити червоним?

**40.** Що робити, коли e2e-тест падає раз на двадцять прогонів?

### Рівень 5. Практика

Задачі 41–50 — тести для застосунку з розділу 1. Напишіть тест, потім подивіться розв'язок і результат його прогону.

**41.** Пункт можна додати клавішею Enter, без кнопки.

**42.** Лічильник: після трьох пунктів показує `3 items left`, після позначення одного виконаним — `2 items left`.

**43.** Кнопка *Delete* видаляє саме той пункт, біля якого стоїть.

**44.** Після додавання поле введення стає порожнім.

**45.** Пробіли навколо назви обрізаються: `'  Buy milk  '` стає `Buy milk`.

**46.** Позначка «виконано» зберігається після перезавантаження сторінки.

**47.** Новий тест не бачить пунктів, доданих у попередньому тесті. Напишіть два тести, що це показують.

**48.** Напишіть скрипт на бібліотеці (без раннера), який відкриває застосунок у трьох браузерах і друкує заголовок сторінки та текст лічильника.

**49.** Перевірте, що порядок пунктів відповідає порядку додавання.

**50.** Тест, що впаде, якщо лічильник колись почне писати `1 items left`.

### Відповіді

**1.** Автоматичний тест, який керує справжнім браузером так, як користувач, і перевіряє видимий результат усього застосунку разом.

**2.** Chromium (Chrome, Edge, Opera, Brave), Gecko (Firefox), WebKit (Safari, усі браузери на iOS).

**3.**

```text
✓ has a heading
✘ has a title
    Error: expect(page).toHaveTitle(expected) failed
    Expected: "Todo list"
    Received: "Todos"
    Timeout:  5000ms
```

Заголовок сторінки — `Todos`, а не `Todo list`. `toHaveTitle` перевіряє вміст `<title>`.

**4.**

```text
✓ just opens the page
```

Тест падає лише через виняток. `goto` вдався — тест зелений, хоч і нічого не перевірив про вміст.

**5.**

```text
✘ clicks a missing button
    Test timeout of 3000ms exceeded.
    Error: locator.click: Test timeout of 3000ms exceeded.
    - waiting for getByRole('button', { name: 'Save' })
```

Клік чекає, поки кнопка з'явиться, і падає за загальним тайм-аутом тесту — тут 3 секунди, за замовчуванням 30. Помилка каже, на що саме чекали.

**6.** Завантажує збірки браузерів тієї ревізії, до якої прив'язана встановлена версія пакета, у спільний кеш (`~/Library/Caches/ms-playwright`, `~/.cache/ms-playwright`). Пакет npm містить лише код керування, без браузерів; без завантаження `launch` падає з помилкою `Executable doesn't exist` і підказкою запустити `npx playwright install`.

**7.** Браузер працює без видимого вікна. Сторінка виконується так само, але деталі можуть відрізнятися: для headless Chromium за замовчуванням використовується окрема збірка `chromium-headless-shell` з іншим рядком User-Agent (`HeadlessChrome`), інакше обробляються деякі медіа і GPU-можливості. Тому рідкісний тест буває зеленим в одному режимі й червоним в іншому; для налагодження є `--headed`.

**8.** 1 в обох випадках. Без тестів раннер пише `Error: No tests found` і завершується з кодом 1, щоб помилка у фільтрі чи шляху не перетворилася на «зелений» прогін.

**9.** Кожен виклик — повідомлення драйверу і браузеру, відповідь приходить асинхронно. Без `await` тест іде далі, не дочекавшись дії, а помилка дії вилітає поза тестом або губиться.

**10.** `todo.spec.ts`, `todo.test.js`, `todo.spec.mjs`. Шаблон за замовчуванням — `**/*.@(spec|test).?(c|m)[jt]s?(x)`: потрібен суфікс `.spec` або `.test` перед розширенням.

**11.** Клієнт (API тесту), сервер-драйвер (протокол Playwright, автоочікування), браузер. Chromium — через CDP, Firefox і WebKit — через власні протоколи, які додають патчі Playwright (для Firefox — Juggler).

**12.** `Browser` — запущений процес браузера. `BrowserContext` — ізольований профіль у ньому: cookies, сховище, кеш, дозволи; створюється без нового процесу. `Page` — вкладка в контексті. Один браузер — багато контекстів, один контекст — багато сторінок.

**13.**

```text
pages in context: 2
contexts: 2
cookies: 1 0
```

Дві сторінки в одному контексті, два контексти в браузері. Cookie є лише в контексті, куди його додали.

**14.**

```text
✓ writes
▶ user: null
✘ reads
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: "ann"
    Received: null
```

Другий тест працює в новому контексті з порожнім `localStorage`. Дані між тестами передають не через браузер, а через фікстури або підготовку даних у кожному тесті.

**15.** Playwright керує браузерами через протоколи налагодження, а для Firefox і WebKit — через протоколи, яких немає в звичайних збірках. Кожна версія пакета перевірена з конкретними ревізіями браузерів, тож поведінка повторювана на будь-якій машині. Встановлений Chrome або Edge можна взяти через `channel: 'chrome'` / `'msedge'`, якщо треба перевірити саме фірмовий браузер.

**16.** Окремий Node-процес, який запускає свій браузер і виконує тести послідовно. Браузер запуститься один раз: кожен із п'яти тестів отримає новий контекст у тому самому браузері.

**17.**

```text
▶ a 0
✓ a
▶ b 0
✘ b
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: 2
    Received: 1
▶ c 1
✓ c
▶ d 1
✓ d
```

Після падіння `b` воркер 0 завершився, `c` і `d` виконались у новому воркері 1.

**18.** Playwright керує браузером ззовні, тож вкладки й домени для нього — просто різні об'єкти `Page` і фрейми. Інструмент, що живе всередині сторінки, обмежений тим самим, що й скрипт сторінки: політикою одного походження (same-origin) і межами однієї вкладки.

**19.** У Python, Java і .NET клієнт спілкується з тим самим Node-драйвером через протокол Playwright. Логіка (автоочікування, локатори, керування браузерами) реалізована один раз у драйвері, клієнти — тонкі обгортки.

**20.**

```text
▶ chromium
▶ true
▶ true
▶ 1 1
✓ fixtures
```

`page` належить `context`, `context` — `browser`. У контексті тесту одна сторінка, у браузері — один контекст: контекст попереднього тесту вже закрито.

**21.**

```text
✘ adds a todo
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: "1 item left"
    Received: "0 items left"
```

`textContent()` читає текст один раз, одразу після кліку, коли пункт ще не додано. Виправлення — web-first перевірка, яка чекає:

```ts
import { test, expect } from '@playwright/test';

test('adds a todo', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByTestId('count')).toHaveText('1 item left');
});
```

```text
✓ adds a todo
```

**22.**

```text
✓ ignores blank input
```

Застосунок обрізає пробіли і нічого не додає. Але перевірка «нічого не з'явилось» пройде миттєво — ще до того, як застосунок міг би щось додати через 300 мс. Такий тест може бути зеленим і з зламаним застосунком; надійніше після порожнього вводу додати справжній пункт і перевірити, що в списку тільки він.

**23.**

```text
✘ expects a wrong counter
    Error: expect(locator).toHaveText(expected) failed
    Locator:  getByTestId('count')
    Expected: "1 items left"
    Received: "1 item left"
    Timeout:  1000ms
    - waiting for getByTestId('count')
```

Помилка показує очікуване й отримане значення: застосунок правильно відмінює `item`.

**24.**

```text
✘ too impatient
    Error: expect(locator).toHaveText(expected) failed
    Locator:  getByTestId('count')
    Expected: "1 item left"
    Received: "0 items left"
    Timeout:  100ms
    - waiting for getByTestId('count')
```

Перевірка здалась раніше, ніж застосунок оновив сторінку. Тайм-аути перевірок не скорочують без причини: швидкий застосунок пройде швидко і з типовими 5 секундами.

**25.** Тест зламається, бо жорстко прив'язаний до порту. З `baseURL` пишуть відносну адресу `page.goto('/')`, а адресу змінюють в одному місці конфігурації — або через змінну середовища для різних середовищ (локально, staging).

**26.**

```text
✓ keeps todos after reload
```

`reload` перезавантажує сторінку в тому самому контексті, тож `localStorage` зберігся. Між тестами він не зберігся б.

**27.**

```text
Listing tests:
  t27.spec.ts:3:1 › opens
  t27.spec.ts:6:3 › todos › adds
  t27.spec.ts:7:3 › todos › deletes
Total: 3 tests in 1 file
```

**28.**

```text
page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:65000/
```

Помилка `net::ERR_CONNECTION_REFUSED` — сервер не відповідає. У тесті вона б провалила тест; тут її спіймав `try`.

**29.**

```text
[WebServer] Error: Cannot find module 'app/missing.mjs'
Error: Process from config.webServer was not able to start. Exit code: 1
exit code: 1
```

Тести не запускаються зовсім: раннер повідомляє, що процес `webServer` завершився, і виходить з кодом 1.

**30.**

```text
✓ two
```

`only` в файлі залишає тільки позначені тести. Решта не позначаються як пропущені — вони просто не потрапляють у прогін. У CI з налаштуванням `forbidOnly: !!process.env.CI` такий прогін упав би, щоб забутий `only` не сховав решту тестів.

**31.** E2E: (а), (в), (ґ) — це сценарії користувача, і важливо, що вони працюють у браузері цілком. Unit: (б) і (г) — варіанти логіки однієї функції; в e2e лишають один-два представники, щоб перевірити, що валідацію взагалі підключено.

**32.** Наприклад: перевірка стану, що ще не настав; залежність від даних попереднього тесту чи спільної бази; анімації й перекриття елементів; мережеві затримки й сторонні сервіси; поточна дата, часовий пояс і випадковість; паралельні тести, які змінюють ті самі записи; фіксовані паузи `waitForTimeout`.

**33.** Кожен тест отримує новий контекст і нову сторінку, тож «продовжити» неможливо: стан браузера не переходить. Навіть якщо стан зберігається на сервері, тести стають залежними від порядку: окремий запуск `checkout`, паралельність, повтор після падіння чи перемішування ламають їх. Кожен тест має сам готувати свої передумови — через UI, API або збережений стан автентифікації.

**34.** Він прив'язаний до згенерованого класу і позиції в розмітці: зміна стилів чи порядку кнопок зламає тест, хоча для користувача нічого не змінилось. Краще шукати так, як шукає користувач: `page.getByRole('button', { name: 'Save' })`, за міткою або, якщо немає доступної назви, за `data-testid`.

**35.** Перевіряється HTML-розмітка, а не видимий текст: зміна тегу зламає тест. І значення читається один раз, без очікування. Краще `await expect(page.getByTestId('count')).toHaveText('1 item left')`.

**36.** Сотнями повільних тестів, які падають від будь-якої зміни розмітки і годинами виконуються. Валідацію полів перевіряють unit- і компонентними тестами, а e2e — один сценарій заповнення форми з успіхом і, можливо, один з помилкою.

**37.** Тест повільний і нестабільний через чужі сервіси, витрачає справжні гроші чи ліміти, залежить від доступності сторонніх систем і може вдарити по справжніх даних. Сторонні сервіси підміняють (мережеві моки, тестовий режим платіжної системи, тестова поштова скринька), а з ними окремо перевіряють тільки контракт.

**38.** Кілька коротких тестів, кожен на одну поведінку, з підготовкою стану через API чи збережену сесію. Падіння тоді одразу показує, що зламалось, тести виконуються паралельно, а повтор одного не вимагає проходити весь шлях. Довгий тест виправданий хіба що як один smoke-сценарій.

**39.** Червоний тест доводить, що він здатен впасти, тобто справді перевіряє те, що заявлено. Тест, який зелений одразу, міг нічого не перевіряти: помилка в локаторі, перевірка не того елемента, перевірка, що проходить миттєво.

**40.** Не ставити `retries` і не забувати. Відтворити: запустити тест багато разів (`--repeat-each=50`), зібрати trace (`--trace on`), подивитися, на що він чекав. Причина майже завжди в тесті: стан, що ще не настав, залежність від інших тестів, від часу чи порядку. Повтори в CI — тимчасова латка, яка видає нестабільний тест як `flaky` у звіті.

**41.**

```ts
import { test, expect } from '@playwright/test';

test('adds a todo with Enter', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByLabel('New todo').press('Enter');
  await expect(page.getByRole('listitem')).toHaveText(['Buy milk Delete']);
});
```

```text
✓ adds a todo with Enter
```

**42.**

```ts
import { test, expect } from '@playwright/test';

test('counts only unfinished todos', async ({ page }) => {
  await page.goto('/');
  for (const title of ['Buy milk', 'Walk the dog', 'Read a book']) {
    await page.getByLabel('New todo').fill(title);
    await page.getByLabel('New todo').press('Enter');
    await expect(page.getByRole('listitem').last()).toContainText(title);
  }
  await expect(page.getByTestId('count')).toHaveText('3 items left');
  await page.getByLabel('Toggle Walk the dog').check();
  await expect(page.getByTestId('count')).toHaveText('2 items left');
});
```

```text
✓ counts only unfinished todos
```

Після кожного додавання тест чекає, поки пункт з'явиться: застосунок обробляє додавання із затримкою, і без цього наступне введення могло б випередити попереднє.

**43.**

```ts
import { test, expect } from '@playwright/test';

test('deletes the right todo', async ({ page }) => {
  await page.goto('/');
  for (const title of ['Buy milk', 'Walk the dog', 'Read a book']) {
    await page.getByLabel('New todo').fill(title);
    await page.getByLabel('New todo').press('Enter');
    await expect(page.getByRole('listitem').last()).toContainText(title);
  }
  await page.getByRole('button', { name: 'Delete Walk the dog' }).click();
  await expect(page.getByRole('listitem')).toHaveText(['Buy milk Delete', 'Read a book Delete']);
});
```

```text
✓ deletes the right todo
```

**44.**

```ts
import { test, expect } from '@playwright/test';

test('clears the input after adding', async ({ page }) => {
  await page.goto('/');
  const input = page.getByLabel('New todo');
  await input.fill('Buy milk');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(page.getByRole('listitem')).toHaveCount(1);
});
```

```text
✓ clears the input after adding
```

**45.**

```ts
import { test, expect } from '@playwright/test';

test('trims the title', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('  Buy milk  ');
  await page.getByLabel('New todo').press('Enter');
  await expect(page.getByRole('checkbox', { name: 'Toggle Buy milk', exact: true })).toBeVisible();
});
```

```text
✓ trims the title
```

Мітка чекбокса складається з назви пункту, тож точний збіг `Toggle Buy milk` можливий лише після обрізання пробілів.

**46.**

```ts
import { test, expect } from '@playwright/test';

test('keeps the done state after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByLabel('New todo').press('Enter');
  await page.getByLabel('Toggle Buy milk').check();
  await expect(page.getByTestId('count')).toHaveText('0 items left');
  await page.reload();
  await expect(page.getByLabel('Toggle Buy milk')).toBeChecked();
  await expect(page.getByTestId('count')).toHaveText('0 items left');
});
```

```text
✓ keeps the done state after reload
```

`check()` сам чекає, поки чекбокс з'явиться, тож окремої перевірки після додавання не треба.

**47.**

```ts
import { test, expect } from '@playwright/test';

test('adds a todo', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByLabel('New todo').press('Enter');
  await expect(page.getByRole('listitem')).toHaveCount(1);
});

test('starts with an empty list', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await expect(page.getByTestId('count')).toHaveText('0 items left');
});
```

```text
✓ adds a todo
✓ starts with an empty list
```

Другий тест зелений і після першого, і окремо: кожен має свій `localStorage`.

**48.**

```js
import { chromium, firefox, webkit } from '@playwright/test';

const url = `http://localhost:${process.env.PORT ?? 3000}/`;
for (const type of [chromium, firefox, webkit]) {
  const browser = await type.launch();
  const page = await browser.newPage();
  await page.goto(url);
  const count = await page.getByTestId('count').textContent();
  console.log(type.name(), await page.title(), count);
  await browser.close();
}
```

```text
chromium Todos 0 items left
firefox Todos 0 items left
webkit Todos 0 items left
```

**49.**

```ts
import { test, expect } from '@playwright/test';

test('keeps the order of adding', async ({ page }) => {
  await page.goto('/');
  const titles = ['Buy milk', 'Walk the dog', 'Read a book'];
  for (const title of titles) {
    await page.getByLabel('New todo').fill(title);
    await page.getByLabel('New todo').press('Enter');
    await expect(page.getByRole('listitem').last()).toContainText(title);
  }
  await expect(page.getByRole('listitem')).toHaveText(titles.map(t => `${t} Delete`));
});
```

```text
✓ keeps the order of adding
```

`toHaveText` з масивом перевіряє і кількість елементів, і текст кожного в порядку.

**50.**

```ts
import { test, expect } from '@playwright/test';

test('uses singular for one todo', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('New todo').fill('Buy milk');
  await page.getByLabel('New todo').press('Enter');
  await expect(page.getByTestId('count')).toHaveText('1 item left');
  await expect(page.getByTestId('count')).not.toHaveText(/items/);
});
```

```text
✓ uses singular for one todo
```

Перша перевірка вже ловить `1 items left`. Друга явно фіксує правило; `not.toHaveText` теж чекає, поки текст перестане збігатися.
