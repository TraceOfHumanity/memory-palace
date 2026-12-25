# Тестування DOM

Код інтерфейсу працює з DOM: створює елементи, слухає кліки, читає значення полів. У Node немає браузера, тому Vitest підставляє емуляцію DOM — `happy-dom` або `jsdom`. Поверх неї тести пишуть за допомогою Testing Library: шукають елементи так, як їх бачить користувач (за роллю, підписом, текстом), взаємодіють через `user-event` і перевіряють стан зручними матчерами `jest-dom`. Нотатка пояснює оточення і їхні межі, запити `getBy`/`queryBy`/`findBy` і пріоритет запитів, ролі й доступні імена, `user-event` проти `fireEvent`, асинхронні зміни DOM, матчери `jest-dom`, прибирання між тестами і що не можна перевірити без справжнього браузера.

Пов'язані нотатки: [[07 Асинхронний код|Асинхронний код]], [[10 Глобальні об'єкти, змінні середовища і час|Глобальні об'єкти, змінні середовища і час]], [[11 Знімки|Знімки]], [[13 Тестування React-компонентів|Тестування React-компонентів]], [[Vitest — зміст]].

---

## 1. Кілька способів зрозуміти тестування DOM

### Тест очима користувача

Користувач не знає про `id`, класи і структуру `div`. Він бачить кнопку «Надіслати», поле з підписом «Email» і повідомлення «Невірний пароль». Тест, що шукає елементи так само, не ламається від зміни верстки і заодно перевіряє доступність: якщо поле не знаходиться за підписом, його не знайде й екранний читач.

### Емуляція, а не браузер

`happy-dom` і `jsdom` — реалізації DOM на JavaScript. Вони вміють дерево елементів, події, форми, `localStorage`, але не малюють сторінку: немає розмітки, розмірів, прокрутки, реального CSS-каскаду, `IntersectionObserver`. Перевіряти в них логіку — так; перевіряти «кнопка видима над футером» — ні, це робота браузерного режиму або Playwright.

### Три кроки тесту

| Крок | Інструмент |
|---|---|
| знайти елемент | запити `screen.getByRole(...)`, `getByLabelText`, `getByText` |
| подіяти | `userEvent.click`, `type`, `keyboard`, `selectOptions` |
| перевірити | матчери `toBeVisible`, `toHaveValue`, `toBeDisabled`, `toHaveTextContent` |

### Ключовий приклад чотирма способами

Лічильник: кнопка збільшує число в тексті.

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'happy-dom', setupFiles: ['./setup.ts'] },
});
```

```ts
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';

afterEach(() => {
  if (typeof document !== 'undefined') document.body.innerHTML = '';
});
```

```ts
export function mountCounter(root: HTMLElement) {
  root.innerHTML = `<p id="value">Count: 0</p><button class="btn-inc">Increment</button>`;
  let n = 0;
  root.querySelector('button')!.addEventListener('click', () => {
    n++;
    root.querySelector('#value')!.textContent = `Count: ${n}`;
  });
}
```

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { mountCounter } from './counter';

test('1: raw DOM API', () => {
  mountCounter(document.body);
  (document.querySelector('.btn-inc') as HTMLButtonElement).click();
  expect(document.querySelector('#value')!.textContent).toBe('Count: 1');
});

test('2: fireEvent-style dispatch', () => {
  mountCounter(document.body);
  document.querySelector('button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(document.body.textContent).toContain('Count: 1');
});

test('3: Testing Library + user-event', async () => {
  const user = userEvent.setup();
  mountCounter(document.body);
  await user.click(screen.getByRole('button', { name: 'Increment' }));
  expect(screen.getByText('Count: 1')).toBeInTheDocument();
});

test('4: two clicks, jest-dom matcher', async () => {
  const user = userEvent.setup();
  mountCounter(document.body);
  const button = screen.getByRole('button', { name: /increment/i });
  await user.dblClick(button);
  expect(screen.getByText(/^Count:/)).toHaveTextContent('Count: 2');
});
```

```text
✓ 1: raw DOM API
✓ 2: fireEvent-style dispatch
✓ 3: Testing Library + user-event
✓ 4: two clicks, jest-dom matcher
```

Перші два тести прив'язані до класу і `id`: перейменування класу зламає тест, хоча для користувача нічого не змінилось. Третій і четвертий шукають кнопку за роллю й текстом, а `user-event` імітує справжній клік (з `pointerdown`, `mousedown`, `focus`, `mouseup`, `click`).

---

## 2. Оточення

| Спосіб | Приклад |
|---|---|
| для всього проєкту | `test: { environment: 'happy-dom' }` |
| для одного файлу | коментар `// @vitest-environment jsdom` першим рядком |
| для частини файлів | окремий проєкт у `projects` з `include` і своїм `environment` |

```ts
import { test } from 'vitest';

test('what exists in happy-dom', () => {
  console.log(typeof window, typeof document, typeof localStorage, typeof HTMLElement);
  console.log(window.location.href, navigator.language);
  const div = document.createElement('div');
  document.body.append(div);
  console.log('layout:', div.getBoundingClientRect().width, div.offsetHeight);
});
```

```text
▶ object object object function
▶ http://localhost:3000/ en-US
▶ layout: 0 0
✓ what exists in happy-dom
```

```ts
// @vitest-environment node
import { test } from 'vitest';

test('node environment has no DOM', () => {
  console.log(typeof window, typeof document);
});
```

```text
▶ undefined undefined
✓ node environment has no DOM
```

| | `happy-dom` | `jsdom` |
|---|---|---|
| швидкість | швидший старт і операції | повільніший |
| відповідність стандартам | добра, але є прогалини | точніша, довше розвивається |
| коли брати | більшість тестів компонентів | коли бракує API в `happy-dom` |

Обидва повертають `0` для розмірів (`getBoundingClientRect`, `offsetWidth`), не виконують CSS-розмітку і не мають `IntersectionObserver`/`ResizeObserver` (їх підставляють через `vi.stubGlobal`). Для перевірок, що залежать від розмітки, — браузерний режим Vitest або Playwright.

---

## 3. Запити Testing Library

### Три сімейства

| Префікс | Не знайдено | Знайдено кілька | Асинхронний |
|---|---|---|---|
| `getBy...` | кидає помилку | кидає помилку | ні |
| `queryBy...` | повертає `null` | кидає помилку | ні |
| `findBy...` | відхиляє проміс після таймауту | відхиляє | так (чекає до 1000 мс) |
| `getAllBy...` / `queryAllBy...` / `findAllBy...` | помилка / `[]` / відхилення | масив | — |

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('get, query, find', async () => {
  document.body.innerHTML = `<ul><li>Apple</li><li>Pear</li></ul>`;
  expect(screen.getByText('Apple')).toBeInTheDocument();
  expect(screen.queryByText('Plum')).toBeNull();
  expect(screen.getAllByRole('listitem')).toHaveLength(2);

  setTimeout(() => document.querySelector('ul')!.insertAdjacentHTML('beforeend', '<li>Plum</li>'), 50);
  expect(await screen.findByText('Plum')).toBeInTheDocument();
});

test('getBy fails loudly and prints the DOM', () => {
  document.body.innerHTML = `<button>Save</button>`;
  screen.getByRole('button', { name: 'Delete' });
});

test('getBy with several matches', () => {
  document.body.innerHTML = `<button>Save</button><button>Save</button>`;
  screen.getByRole('button', { name: 'Save' });
});
```

```text
✓ get, query, find
✗ getBy fails loudly and prints the DOM — Unable to find an accessible element with the role "button" and name "Delete"
✗ getBy with several matches — Found multiple elements with the role "button" and name "Save"
```

Правило вибору: `getBy` — коли елемент має бути; `queryBy` — лише щоб перевірити **відсутність** (`expect(queryBy...).not.toBeInTheDocument()`); `findBy` — коли елемент з'явиться пізніше.

### Пріоритет запитів

| Пріоритет | Запит | Коли |
|---|---|---|
| 1 | `getByRole(role, { name })` | майже завжди: кнопки, посилання, поля, заголовки, списки |
| 2 | `getByLabelText` | поля форми з підписом |
| 3 | `getByPlaceholderText` | лише якщо підпису немає (і це проблема доступності) |
| 4 | `getByText` | неінтерактивний текст |
| 5 | `getByDisplayValue` | поле з конкретним значенням |
| 6 | `getByAltText`, `getByTitle` | зображення, підказки |
| 7 | `getByTestId` | останній засіб: немає ні ролі, ні тексту |

### Ролі і доступні імена

```ts
import { test, expect } from 'vitest';
import { screen, within } from '@testing-library/dom';

test('implicit roles and accessible names', () => {
  document.body.innerHTML = `
    <h1>Shop</h1>
    <nav aria-label="Main"><a href="/cart">Cart (2)</a></nav>
    <form>
      <label>Search <input type="search" /></label>
      <input type="checkbox" id="s" /><label for="s">In stock</label>
      <select aria-label="Sort"><option>Price</option><option>Name</option></select>
      <button type="submit"><svg aria-hidden="true"></svg>Find</button>
    </form>
    <table><tr><th>Item</th></tr><tr><td>Apple</td></tr></table>`;

  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Shop');
  const nav = screen.getByRole('navigation', { name: 'Main' });
  expect(within(nav).getByRole('link', { name: /cart/i })).toHaveAttribute('href', '/cart');
  expect(screen.getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'In stock' })).not.toBeChecked();
  expect(screen.getByRole('combobox', { name: 'Sort' })).toHaveValue('Price');
  expect(screen.getByRole('button', { name: 'Find' })).toBeEnabled();
  expect(screen.getAllByRole('row')).toHaveLength(2);
});
```

```text
✓ implicit roles and accessible names
```

- роль часто **неявна**: `<button>` — `button`, `<a href>` — `link`, `<input type="checkbox">` — `checkbox`, `<select>` — `combobox`, `<h1>` — `heading`;
- доступне ім'я береться з `aria-label`, `aria-labelledby`, `<label>`, тексту вмісту або `alt`;
- `within(element)` обмежує пошук частиною сторінки;
- приховані (`display: none`, `hidden`, `aria-hidden`) елементи `getByRole` за замовчуванням не бачить — як і екранний читач.

### Налагодження

`screen.debug()` друкує поточний DOM, `screen.logTestingPlaygroundURL()` дає посилання на підбір запиту, а `logRoles(container)` показує всі ролі з іменами.

```ts
import { test } from 'vitest';
import { logRoles } from '@testing-library/dom';

test('logRoles', () => {
  document.body.innerHTML = `<main><h2>Profile</h2><button aria-label="Close">x</button></main>`;
  logRoles(document.body);
});
```

```text
stdout | logRoles
main:

Name "":
<main />

--------------------------------------------------
heading:

Name "Profile":
<h2 />

--------------------------------------------------
button:

Name "Close":
<button
 aria-label="Close"
/>

--------------------------------------------------

✓ logRoles

Test Files  1 passed (1)
     Tests  1 passed (1)
```

---

## 4. Взаємодія: `user-event` і `fireEvent`

```ts
import { test, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

function mountForm() {
  document.body.innerHTML = `
    <label for="name">Name</label><input id="name" maxlength="5" />
    <label for="role">Role</label><select id="role"><option>user</option><option>admin</option></select>
    <button disabled>Locked</button>`;
}

test('user.type respects maxlength and fires per-key events', async () => {
  mountForm();
  const user = userEvent.setup();
  const onInput = vi.fn();
  const input = screen.getByLabelText('Name');
  input.addEventListener('input', onInput);
  await user.type(input, 'Alexander');
  console.log((input as HTMLInputElement).value, onInput.mock.calls.length);
});

test('fireEvent.change sets the value directly', () => {
  mountForm();
  const input = screen.getByLabelText('Name') as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'Alexander' } });
  console.log(input.value);
});

test('user-event refuses to click a disabled button', async () => {
  mountForm();
  const user = userEvent.setup();
  const onClick = vi.fn();
  const button = screen.getByRole('button', { name: 'Locked' });
  button.addEventListener('click', onClick);
  await user.click(button);
  fireEvent.click(button);
  console.log('clicks:', onClick.mock.calls.length);
});

test('select, keyboard, tab', async () => {
  mountForm();
  const user = userEvent.setup();
  await user.selectOptions(screen.getByLabelText('Role'), 'admin');
  expect(screen.getByLabelText('Role')).toHaveValue('admin');
  await user.click(screen.getByLabelText('Name'));
  await user.keyboard('Ann{Backspace}{Backspace}na');
  expect(screen.getByLabelText('Name')).toHaveValue('Ana');
  await user.tab();
  expect(screen.getByLabelText('Role')).toHaveFocus();
});
```

```text
▶ Alexa 5
▶ Alexander
▶ clicks: 0
✓ user.type respects maxlength and fires per-key events
✓ fireEvent.change sets the value directly
✓ user-event refuses to click a disabled button
✓ select, keyboard, tab
```

| | `user-event` | `fireEvent` |
|---|---|---|
| що робить | імітує дії користувача: послідовність подій, фокус, обмеження | диспатчить одну подію |
| `disabled`, `maxlength`, `readonly` | враховує | ігнорує |
| асинхронність | методи повертають проміс — `await` обов'язковий | синхронно |
| коли | за замовчуванням | рідкісні події без аналога (`scroll`, власні події) |

`userEvent.setup()` викликають на початку тесту (до рендеру), а не глобально. З фейковими таймерами передають `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })`, інакше внутрішні затримки `user-event` зависнуть.

---

## 5. Асинхронні зміни DOM

```ts
export function mountSearch(root: HTMLElement, search: (q: string) => Promise<string[]>) {
  root.innerHTML = `<label for="q">Search</label><input id="q" /><p role="status"></p><ul></ul>`;
  const input = root.querySelector('input')!;
  const status = root.querySelector('[role=status]')!;
  const list = root.querySelector('ul')!;
  input.addEventListener('change', async () => {
    status.textContent = 'Loading…';
    list.innerHTML = '';
    try {
      const results = await search(input.value);
      status.textContent = results.length ? `${results.length} found` : 'Nothing found';
      list.innerHTML = results.map(r => `<li>${r}</li>`).join('');
    } catch {
      status.textContent = 'Error, try again';
    }
  });
}
```

```ts
import { test, expect, vi } from 'vitest';
import { screen, waitFor, waitForElementToBeRemoved, fireEvent } from '@testing-library/dom';
import { mountSearch } from './search';

const search = (q: string) => new Promise<string[]>(r => setTimeout(() => r(q === 'ap' ? ['apple', 'apricot'] : []), 30));

function submit(q: string) {
  const input = screen.getByLabelText('Search') as HTMLInputElement;
  input.value = q;
  fireEvent.change(input);
}

test('findBy waits for the results', async () => {
  mountSearch(document.body, search);
  submit('ap');
  expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  expect(await screen.findAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByRole('status')).toHaveTextContent('2 found');
});

test('waitFor retries an assertion', async () => {
  mountSearch(document.body, search);
  submit('zz');
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Nothing found'));
});

test('error state', async () => {
  mountSearch(document.body, vi.fn().mockRejectedValue(new Error('500')));
  submit('ap');
  expect(await screen.findByText('Error, try again')).toBeInTheDocument();
});

test('expecting synchronously misses the update', () => {
  mountSearch(document.body, search);
  submit('ap');
  expect(screen.queryAllByRole('listitem')).toHaveLength(2);
});
```

```text
✓ findBy waits for the results
✓ waitFor retries an assertion
✓ error state
✗ expecting synchronously misses the update — expected [] to have a length of 2 but got +0
```

| Інструмент | Що робить |
|---|---|
| `findBy...` | `waitFor` + `getBy`: чекає появи елемента |
| `waitFor(fn)` | повторює `fn`, доки не перестане кидати (за замовчуванням 1000 мс, крок 50 мс) |
| `waitForElementToBeRemoved(el)` | чекає зникнення елемента (спінер) |
| `expect.poll`, `vi.waitFor` | Vitest-аналоги, теж працюють з DOM |

Усередині `waitFor` — лише перевірки, без дій: клік у `waitFor` повториться кілька разів.

---

## 6. Матчери `jest-dom`

Підключаються в `setupFiles` рядком `import '@testing-library/jest-dom/vitest'` (він же додає типи).

| Матчер | Перевіряє |
|---|---|
| `toBeInTheDocument()` | елемент приєднано до документа |
| `toBeVisible()` | не прихований (`display`, `visibility`, `hidden`, `opacity: 0`) по всьому ланцюгу батьків |
| `toBeEnabled()` / `toBeDisabled()` | стан `disabled` (зокрема через `fieldset`) |
| `toHaveValue(v)` / `toHaveDisplayValue(v)` | значення поля / видимий текст опції |
| `toBeChecked()`, `toBeRequired()`, `toBeInvalid()` | стан полів форми |
| `toHaveTextContent(text \| regex)` | текст (підрядок за замовчуванням) |
| `toHaveAttribute(name, value?)`, `toHaveClass(...)` | атрибути, класи |
| `toHaveFocus()` | `document.activeElement` |
| `toHaveAccessibleName(name)`, `toHaveAccessibleDescription(d)` | доступне ім'я / опис |
| `toHaveFormValues(obj)` | значення всіх полів форми за `name` |
| `toHaveStyle(css)` | обчислений стиль (лише інлайн і `<style>` в емуляції) |

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('matchers give readable failures', () => {
  document.body.innerHTML = `
    <form aria-label="Signup">
      <input name="email" type="email" value="ann@x.dev" required />
      <input name="terms" type="checkbox" checked />
      <fieldset disabled><button>Pay</button></fieldset>
      <p hidden>Secret</p>
    </form>`;
  expect(screen.getByRole('form', { name: 'Signup' })).toHaveFormValues({ email: 'ann@x.dev', terms: true });
  expect(screen.getByRole('button', { name: 'Pay' })).toBeDisabled();
  expect(screen.getByText('Secret')).not.toBeVisible();
  expect(screen.getByRole('textbox')).toBeRequired();
});

test('compare with a plain assertion', () => {
  document.body.innerHTML = `<button disabled>Pay</button>`;
  expect(screen.getByRole('button')).toBeEnabled();
});
```

```text
✓ matchers give readable failures
✗ compare with a plain assertion — expect(element).toBeEnabled()
```

---

## 7. Прибирання і ізоляція

Кожен тестовий файл отримує своє оточення, але **тести одного файлу ділять один `document`**. Без прибирання елементи з попереднього тесту залишаються, і `getByRole` знаходить кілька кнопок.

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('a', () => {
  document.body.insertAdjacentHTML('beforeend', '<button>Save</button>');
  expect(screen.getByRole('button')).toBeInTheDocument();
});

test('b sees a clean body thanks to the setup file', () => {
  document.body.insertAdjacentHTML('beforeend', '<button>Save</button>');
  console.log(document.querySelectorAll('button').length);
});
```

```text
▶ 1
✓ a
✓ b sees a clean body thanks to the setup file
```

Тут прибирає `afterEach` з `setup.ts`. Бібліотеки рендеру (React Testing Library тощо) мають власний `cleanup`, який розмонтовує компоненти. Крім DOM, між тестами лишаються `localStorage`, `document.cookie`, `location`, слухачі на `window` — їх теж очищують у `afterEach` (`localStorage.clear()`).

---

## 8. Що не перевіряється в емуляції

| Потреба | Чому не в `happy-dom`/`jsdom` | Де |
|---|---|---|
| розміри, позиції, перекриття | немає розмітки | браузерний режим, Playwright |
| реальний CSS (медіазапити, каскад з файлів) | стилі не застосовуються повністю | браузер |
| навігація між сторінками, `iframe` з іншого домену | обмежено | E2E |
| `canvas`, WebGL, відео | немає рендеру | браузер, візуальні тести |
| вигляд (кольори, шрифти) | немає пікселів | візуальна регресія (`toMatchScreenshot`) |

Емуляція — для логіки інтерфейсу: що показується, що приховано, які стани, які дані відправлено. Межу варто тримати свідомо: перенесення тестів «чи видно елемент на екрані» в емуляцію дає зелені тести на зламаній сторінці.

---

## 9. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| «`getBy` повертає `null`, якщо не знайдено» | кидає помилку; `null` — у `queryBy` |
| «`findBy` можна без `await`» | це проміс, без `await` перевірка не відбудеться |
| «`querySelector('.btn')` — нормальний спосіб пошуку» | прив'язує тест до верстки; спершу ролі й підписи |
| «`getByTestId` — найнадійніший» | останній засіб: не перевіряє доступність |
| «`fireEvent.click` = клік користувача» | одна подія без фокуса, без перевірки `disabled` |
| «`user.click` синхронний» | повертає проміс |
| «Емуляція знає розміри елементів» | повертає 0 |
| «`toBeInTheDocument` = видимий» | лише приєднаний; видимість — `toBeVisible` |
| «Тести файлу мають чистий `document`» | спільний; потрібне прибирання |
| «У `waitFor` можна клікати» | дії повторяться; у `waitFor` — лише перевірки |

---

## 10. Шпаргалка

```ts
// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { screen, within, waitFor } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

const user = userEvent.setup();
await user.click(screen.getByRole('button', { name: 'Save' }));
await user.type(screen.getByLabelText('Email'), 'ann@x.dev');
await user.selectOptions(screen.getByRole('combobox', { name: 'Role' }), 'admin');
await user.keyboard('{Enter}');

expect(screen.queryByText('Error')).not.toBeInTheDocument();
expect(await screen.findByRole('alert')).toHaveTextContent('Saved');
await waitFor(() => expect(spy).toHaveBeenCalled());
within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' });

screen.debug();
```

---

## Задачі для закріплення

Відповідь на задачу з кодом — що покаже `vitest run`: `✓` пройдено, `✗` провалено, `▶` вивід консолі. Усі задачі виконуються в `happy-dom` з підключеним `jest-dom`.

### Рівень 1. Запити

**1.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<p>Hello</p>';
  console.log(screen.queryByText('Bye'), screen.getByText('Hello').tagName);
});
```

**2.** Що покаже Vitest?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<p>Hello world</p>';
  screen.getByText('Hello');
});
```

**3.** Як знайти абзац із задачі 2 за частиною тексту? Напишіть два варіанти.

**4.** Що покаже Vitest?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<li>a</li><li>b</li>';
  console.log(screen.queryByRole('listitem'));
});
```

**5.** Що виведе файл?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = `
    <a href="/a">A</a><a>no href</a>
    <input type="text" /><input type="number" /><input type="radio" />
    <textarea></textarea><img alt="logo" src="x.png" /><img alt="" src="d.png" />`;
  console.log(
    screen.getAllByRole('link').length,
    screen.getAllByRole('textbox').length,
    screen.getAllByRole('spinbutton').length,
    screen.getAllByRole('radio').length,
    screen.getAllByRole('img').length,
  );
});
```

**6.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<button aria-label="Close dialog">×</button>';
  expect(screen.getByRole('button', { name: 'Close dialog' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '×' })).toBeInTheDocument();
});
```

**7.** Що виведе файл?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<button style="display:none">Hidden</button><button>Shown</button>';
  console.log(screen.getAllByRole('button').length, screen.getAllByRole('button', { hidden: true }).length);
});
```

**8.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<label>Email</label><input />';
  expect(screen.getByLabelText('Email')).toBeInTheDocument();
});
```

**9.** Виправте розмітку з задачі 8 двома способами, щоб поле знаходилось за підписом.

**10.** Що виведе файл?

```ts
import { test } from 'vitest';
import { screen, within } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = `
    <section aria-label="Cart"><button>Remove</button><button>Remove</button></section>
    <section aria-label="Wishlist"><button>Remove</button></section>`;
  const cart = screen.getByRole('region', { name: 'Cart' });
  console.log(within(cart).getAllByRole('button').length, screen.getAllByRole('button', { name: 'Remove' }).length);
});
```

### Рівень 2. Взаємодія

**11.** Що виведе файл?

```ts
import { test, vi } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

test('t', async () => {
  document.body.innerHTML = '<button>Go</button>';
  const events: string[] = [];
  const btn = screen.getByRole('button');
  for (const e of ['pointerdown', 'mousedown', 'focus', 'pointerup', 'mouseup', 'click']) btn.addEventListener(e, () => events.push(e));
  await userEvent.setup().click(btn);
  console.log(events.join(','));
});
```

**12.** Що виведе той самий код з `fireEvent.click(btn)` замість `user.click`?

```ts
import { test } from 'vitest';
import { screen, fireEvent } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<button>Go</button>';
  const events: string[] = [];
  const btn = screen.getByRole('button');
  for (const e of ['pointerdown', 'mousedown', 'focus', 'pointerup', 'mouseup', 'click']) btn.addEventListener(e, () => events.push(e));
  fireEvent.click(btn);
  console.log(events.join(','));
});
```

**13.** Що виведе файл?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

test('t', async () => {
  document.body.innerHTML = '<input aria-label="Qty" value="1" />';
  const user = userEvent.setup();
  const input = screen.getByRole('textbox') as HTMLInputElement;
  await user.type(input, '5');
  console.log(input.value);
  await user.clear(input);
  await user.type(input, '5');
  console.log(input.value);
});
```

**14.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

test('t', async () => {
  document.body.innerHTML = '<input aria-label="Name" readonly value="fixed" />';
  await userEvent.setup().type(screen.getByRole('textbox'), 'x');
  expect(screen.getByRole('textbox')).toHaveValue('fixedx');
});
```

**15.** Що виведе файл?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

test('t', async () => {
  document.body.innerHTML = '<form><input aria-label="Q" /><button type="submit">Go</button></form>';
  let submitted = 0;
  document.querySelector('form')!.addEventListener('submit', e => {
    e.preventDefault();
    submitted++;
  });
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox'), 'apple{Enter}');
  await user.click(screen.getByRole('button'));
  console.log(submitted);
});
```

**16.** Що виведе файл?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

test('t', async () => {
  document.body.innerHTML = '<input aria-label="A" /><button>B</button><a href="#">C</a>';
  const user = userEvent.setup();
  const seq: string[] = [];
  for (let i = 0; i < 3; i++) {
    await user.tab();
    seq.push(document.activeElement!.tagName);
  }
  await user.tab({ shift: true });
  seq.push(document.activeElement!.tagName);
  console.log(seq.join(' > '));
});
```

**17.** Що виведе файл?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

test('t', async () => {
  document.body.innerHTML = '<input type="checkbox" aria-label="Agree" />';
  const user = userEvent.setup();
  const box = screen.getByRole('checkbox') as HTMLInputElement;
  await user.click(box);
  await user.click(box);
  await user.click(box);
  console.log(box.checked);
});
```

**18.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

test('t', () => {
  document.body.innerHTML = '<input aria-label="Name" />';
  userEvent.setup().type(screen.getByRole('textbox'), 'Ann');
  expect(screen.getByRole('textbox')).toHaveValue('Ann');
});
```

**19.** Напишіть тест: у полі `Tags` користувач вводить `a,b` і натискає `Enter`; обробник `keydown` на `Enter` перетворює значення на список `<li>`. Перевірте, що з'явилися два елементи списку.

```ts
export function mountTags(root: HTMLElement) {
  root.innerHTML = '<label for="t">Tags</label><input id="t" /><ul></ul>';
  const input = root.querySelector('input')!;
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    root.querySelector('ul')!.innerHTML = input.value.split(',').map(t => `<li>${t.trim()}</li>`).join('');
    input.value = '';
  });
}
```

**20.** Що виведе файл?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

test('t', async () => {
  document.body.innerHTML = '<select aria-label="Size" multiple><option>S</option><option>M</option><option>L</option></select>';
  const user = userEvent.setup();
  await user.selectOptions(screen.getByRole('listbox'), ['S', 'L']);
  const sel = screen.getByRole('listbox') as HTMLSelectElement;
  console.log([...sel.selectedOptions].map(o => o.value));
});
```

### Рівень 3. Асинхронність

**21.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', async () => {
  setTimeout(() => (document.body.innerHTML = '<p>Ready</p>'), 50);
  expect(await screen.findByText('Ready')).toBeInTheDocument();
});
```

**22.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', async () => {
  setTimeout(() => (document.body.innerHTML = '<p>Ready</p>'), 1500);
  expect(await screen.findByText('Ready')).toBeInTheDocument();
});
```

**23.** Як виправити задачу 22, не змінюючи затримку в коді?

**24.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen, waitForElementToBeRemoved } from '@testing-library/dom';

test('t', async () => {
  document.body.innerHTML = '<p>Loading…</p>';
  setTimeout(() => (document.body.innerHTML = '<p>Done</p>'), 30);
  await waitForElementToBeRemoved(() => screen.queryByText('Loading…'));
  expect(screen.getByText('Done')).toBeInTheDocument();
});
```

**25.** Що покаже Vitest?

```ts
import { test } from 'vitest';
import { screen, waitForElementToBeRemoved } from '@testing-library/dom';

test('t', async () => {
  document.body.innerHTML = '<p>Done</p>';
  await waitForElementToBeRemoved(() => screen.queryByText('Loading…'));
});
```

**26.** Що виведе файл?

```ts
import { test, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/dom';

test('t', async () => {
  let n = 0;
  setTimeout(() => (document.body.innerHTML = '<p>3</p>'), 120);
  await waitFor(() => {
    n++;
    expect(screen.getByText('3')).toBeInTheDocument();
  });
  console.log(n > 1);
});
```

**27.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', async () => {
  setTimeout(() => (document.body.innerHTML = '<p>Ready</p>'), 20);
  expect(screen.findByText('Ready')).toBeDefined();
});
```

**28.** Чому тест у задачі 27 нічого не перевіряє, хоч і зелений?

**29.** Що виведе файл?

```ts
import { test, vi } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';

test('t', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<button>Go</button>';
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(screen.getByRole('button'));
  console.log('clicked with fake timers');
  vi.useRealTimers();
});
```

**30.** Напишіть тест для тосту, що з'являється після кліку і зникає через 3 секунди. Використайте фейкові таймери.

```ts
export function mountToast(root: HTMLElement) {
  root.innerHTML = '<button>Save</button><div role="status"></div>';
  const status = root.querySelector('[role=status]')!;
  root.querySelector('button')!.addEventListener('click', () => {
    status.textContent = 'Saved';
    setTimeout(() => (status.textContent = ''), 3000);
  });
}
```

### Рівень 4. Матчери і стан

**31.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<div style="visibility:hidden"><span>Inner</span></div>';
  expect(screen.getByText('Inner')).toBeInTheDocument();
  expect(screen.getByText('Inner')).toBeVisible();
});
```

**32.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<p>Total: 10 UAH</p>';
  expect(screen.getByText(/total/i)).toHaveTextContent('10');
  expect(screen.getByText(/total/i)).toHaveTextContent(/^Total: \d+ UAH$/);
  expect(screen.getByText(/total/i)).toHaveTextContent('Total: 1', { normalizeWhitespace: true });
});
```

**33.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<input aria-label="Age" type="number" value="42" />';
  expect(screen.getByRole('spinbutton')).toHaveValue('42');
});
```

**34.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<button class="btn btn-primary active">Buy</button>';
  expect(screen.getByRole('button')).toHaveClass('btn-primary');
  expect(screen.getByRole('button')).toHaveClass('btn', 'active');
  expect(screen.getByRole('button')).toHaveClass('btn', { exact: true });
});
```

**35.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = `
    <form aria-label="F">
      <input name="name" value="Ann" />
      <select name="role"><option value="u">User</option><option value="a" selected>Admin</option></select>
      <input type="radio" name="plan" value="free" /><input type="radio" name="plan" value="pro" checked />
    </form>`;
  expect(screen.getByRole('form')).toHaveFormValues({ name: 'Ann', role: 'a', plan: 'pro' });
});
```

**36.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<input aria-label="Email" aria-describedby="h" /><p id="h">We never share it</p>';
  expect(screen.getByRole('textbox')).toHaveAccessibleName('Email');
  expect(screen.getByRole('textbox')).toHaveAccessibleDescription('We never share it');
});
```

**37.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';

test('t', () => {
  const el = document.createElement('p');
  el.textContent = 'detached';
  expect(el).toBeInTheDocument();
});
```

**38.** Що виведе файл?

```ts
import { test } from 'vitest';

test('t', () => {
  const box = document.createElement('div');
  box.style.width = '200px';
  document.body.append(box);
  console.log(box.style.width, box.offsetWidth, getComputedStyle(box).width);
});
```

**39.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<style>.hide{display:none}</style><p class="hide">Ghost</p>';
  expect(screen.getByText('Ghost')).not.toBeVisible();
});
```

**40.** Що виведе файл?

```ts
import { test } from 'vitest';

test('a', () => {
  localStorage.setItem('token', 'abc');
});

test('b', () => {
  console.log(localStorage.getItem('token'));
});
```

### Рівень 5. Практика

**41.** Напишіть тести для форми входу: кнопка «Sign in» неактивна, поки обидва поля порожні; після введення email і пароля — активна; при сабміті викликається `onSubmit` з даними.

```ts
export function mountLogin(root: HTMLElement, onSubmit: (data: { email: string; password: string }) => void) {
  root.innerHTML = `
    <form aria-label="Login">
      <label for="email">Email</label><input id="email" type="email" />
      <label for="pw">Password</label><input id="pw" type="password" />
      <button type="submit" disabled>Sign in</button>
    </form>`;
  const form = root.querySelector('form')!;
  const [email, pw] = root.querySelectorAll('input');
  const button = root.querySelector('button')!;
  form.addEventListener('input', () => (button.disabled = !(email.value && pw.value)));
  form.addEventListener('submit', e => {
    e.preventDefault();
    onSubmit({ email: email.value, password: pw.value });
  });
}
```

**42.** Що знайдуть запити? Перепишіть тест без `querySelector` і `data-testid`.

```ts
import { test, expect } from 'vitest';

test('t', () => {
  document.body.innerHTML = `
    <div class="modal"><h2 class="title">Delete file?</h2>
    <div class="actions"><button class="btn-1">Cancel</button><button class="btn-2" data-testid="confirm">Delete</button></div></div>`;
  expect(document.querySelector('.modal .title')!.textContent).toBe('Delete file?');
  expect(document.querySelector('[data-testid=confirm]')!.textContent).toBe('Delete');
});
```

**43.** Напишіть тест для акордеону: заголовок — кнопка з `aria-expanded`; клік показує панель, повторний — ховає.

```ts
export function mountAccordion(root: HTMLElement) {
  root.innerHTML = `<h3><button aria-expanded="false" aria-controls="p">Shipping</button></h3><div id="p" hidden>Free over 1000 UAH</div>`;
  const button = root.querySelector('button')!;
  const panel = root.querySelector<HTMLElement>('#p')!;
  button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', String(!open));
    panel.hidden = open;
  });
}
```

**44.** Компонент використовує `IntersectionObserver` для лінивого завантаження. Тест у `happy-dom` падає з `IntersectionObserver is not defined`. Як це виправити в тесті?

**45.** Напишіть тест для списку задач: ввести текст у поле «New task», натиснути «Add» — у списку з'являється пункт; клік по чекбоксу пункту позначає його виконаним (`toBeChecked`).

```ts
export function mountTodo(root: HTMLElement) {
  root.innerHTML = '<label for="n">New task</label><input id="n" /><button>Add</button><ul aria-label="Tasks"></ul>';
  const input = root.querySelector('input')!;
  const list = root.querySelector('ul')!;
  root.querySelector('button')!.addEventListener('click', () => {
    const li = document.createElement('li');
    li.innerHTML = `<label><input type="checkbox" /> ${input.value}</label>`;
    list.append(li);
    input.value = '';
  });
}
```

**46.** Що виведе файл?

```ts
import { test } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<p>Price: <strong>10</strong> UAH</p>';
  console.log(screen.queryByText('Price: 10 UAH')?.tagName ?? null);
  console.log(screen.getByText((_, el) => el?.textContent === 'Price: 10 UAH').tagName);
});
```

**47.** Чим відрізняється перевірка «помилка показана» через `getByRole('alert')` від `getByText('Invalid email')`? Коли яка краща?

**48.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="t"><h2 id="t">Settings</h2></div>';
  expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
});
```

**49.** Напишіть тест для поля пошуку з debounce 300 мс: після введення `ab` обробник викликається один раз з `'ab'`. Використайте фейкові таймери з `user-event`.

```ts
export function mountDebounced(root: HTMLElement, onSearch: (q: string) => void) {
  root.innerHTML = '<input aria-label="Search" />';
  const input = root.querySelector('input')!;
  let t: ReturnType<typeof setTimeout>;
  input.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => onSearch(input.value), 300);
  });
}
```

**50.** Складіть перелік: що в UI варто тестувати в емуляції DOM, а що — у справжньому браузері (по 4–5 пунктів).

### Відповіді

**1.**

```text
▶ null P
✓ t
```

**2.**

```text
✗ t — Unable to find an element with the text: Hello. This could be because the text is broken up by multiple elements. In this case, you can provide a function for your text matcher to make your matcher more flexible.
```

`getByText` за замовчуванням вимагає повного збігу тексту елемента (після нормалізації пробілів).

**3.** `screen.getByText('Hello', { exact: false })` або регулярний вираз `screen.getByText(/hello/i)`.

**4.**

```text
✗ t — Found multiple elements with the role "listitem"
```

`queryBy` повертає `null` лише коли нічого не знайдено; кілька збігів — помилка.

**5.**

```text
▶ 1 2 1 1 1
✓ t
```

`<a>` без `href` — не посилання; `<img alt="">` — декоративне зображення з роллю `presentation`.

**6.**

```text
✗ t — Unable to find an accessible element with the role "button" and name "×"
```

Доступне ім'я береться з `aria-label`, а вміст `×` його не формує.

**7.**

```text
▶ 1 2
✓ t
```

**8.**

```text
✗ t — Found a label with the text of: Email, however no form control was found associated to that label. Make sure you're using the "for" attribute or "aria-labelledby" attribute correctly.
```

`<label>` ні з чим не пов'язаний.

**9.** `<label for="email">Email</label><input id="email" />` або вкладення `<label>Email <input /></label>`. Ще один варіант — `<input aria-label="Email" />`, але видимий підпис кращий.

**10.**

```text
▶ 2 3
✓ t
```

**11.**

```text
▶ pointerdown,mousedown,focus,pointerup,mouseup,click
✓ t
```

**12.**

```text
▶ click
✓ t
```

`fireEvent` диспатчить лише одну подію, без фокуса і подій вказівника.

**13.**

```text
▶ 15
▶ 5
✓ t
```

`type` дописує в кінець наявного значення.

**14.**

```text
✗ t — expect(element).toHaveValue(fixedx)
```

**15.**

```text
▶ 2
✓ t
```

**16.**

```text
▶ INPUT > BUTTON > A > BUTTON
✓ t
```

**17.**

```text
▶ true
✓ t
```

**18.**

```text
✗ t — expect(element).toHaveValue(Ann)
```

`type` асинхронний: без `await` перевірка виконалась раніше за введення.

**19.**

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { mountTags } from './src/tags';

test('enter turns input into list items', async () => {
  const user = userEvent.setup();
  mountTags(document.body);
  await user.type(screen.getByLabelText('Tags'), 'a, b{Enter}');
  const items = screen.getAllByRole('listitem');
  expect(items.map(li => li.textContent)).toEqual(['a', 'b']);
  expect(screen.getByLabelText('Tags')).toHaveValue('');
});
```

**20.**

```text
▶ [ 'S', 'L' ]
✓ t
```

**21.**

```text
✓ t
```

**22.**

```text
✗ t — Unable to find an element with the text: Ready. This could be because the text is broken up by multiple elements. In this case, you can provide a function for your text matcher to make your matcher more flexible.
```

`findBy` чекає 1000 мс за замовчуванням.

**23.** Передати більший таймаут: `await screen.findByText('Ready', {}, { timeout: 2000 })`, або налаштувати глобально `configure({ asyncUtilTimeout: 2000 })` з `@testing-library/dom`. Краще — фейкові таймери, щоб тест не чекав справжні 1.5 с.

**24.**

```text
✓ t
```

**25.**

```text
✗ t — The element(s) given to waitForElementToBeRemoved are already removed. waitForElementToBeRemoved requires that the element(s) exist(s) before waiting for removal.
```

`waitForElementToBeRemoved` вимагає, щоб елемент спершу був присутній.

**26.**

```text
▶ true
✓ t
```

**27.**

```text
✓ t
```

**28.** `findByText` повертає проміс, а `toBeDefined()` перевірив сам проміс, який завжди визначений. Елемент ніхто не чекав: тест закінчився раніше, і навіть відсутність тексту не зробила б його червоним. Потрібно `expect(await screen.findByText('Ready')).toBeInTheDocument()`.

**29.**

```text
▶ clicked with fake timers
✓ t
```

**30.**

```ts
import { test, expect, vi, afterEach } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { mountToast } from './src/toast';

afterEach(() => {
  vi.useRealTimers();
});

test('toast disappears after 3 seconds', async () => {
  vi.useFakeTimers();
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  mountToast(document.body);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByRole('status')).toHaveTextContent('Saved');
  vi.advanceTimersByTime(2999);
  expect(screen.getByRole('status')).toHaveTextContent('Saved');
  vi.advanceTimersByTime(1);
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
});
```

**31.**

```text
✗ t — expect(element).toBeVisible()
```

`toBeVisible` перевіряє весь ланцюг батьків.

**32.**

```text
✓ t
```

`toHaveTextContent` з рядком перевіряє підрядок: `'Total: 1'` міститься в `'Total: 10 UAH'`.

**33.**

```text
✗ t — expect(element).toHaveValue(42)
```

Для `type="number"` `toHaveValue` повертає число.

**34.**

```text
✗ t — expect(element).toHaveClass("btn")
```

**35.**

```text
✓ t
```

**36.**

```text
✓ t
```

**37.**

```text
✗ t — expect(element).toBeInTheDocument()
```

**38.**

```text
▶ 200px 0 200px
✓ t
```

Інлайн-стиль читається, а розміри без розмітки — нуль.

**39.**

```text
✓ t
```

**40.**

```text
▶ abc
✓ a
✓ b
```

`localStorage` не очищується між тестами одного файлу.

**41.**

```ts
import { test, expect, vi } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { mountLogin } from './src/login';

test('button is enabled only when both fields are filled', async () => {
  const user = userEvent.setup();
  mountLogin(document.body, vi.fn());
  const button = screen.getByRole('button', { name: 'Sign in' });
  expect(button).toBeDisabled();
  await user.type(screen.getByLabelText('Email'), 'ann@x.dev');
  expect(button).toBeDisabled();
  await user.type(screen.getByLabelText('Password'), 'secret');
  expect(button).toBeEnabled();
});

test('submits the data', async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  mountLogin(document.body, onSubmit);
  await user.type(screen.getByLabelText('Email'), 'ann@x.dev');
  await user.type(screen.getByLabelText('Password'), 'secret{Enter}');
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ email: 'ann@x.dev', password: 'secret' });
});
```

**42.**

```text
✓ t
```

Тест зелений, але прив'язаний до класів і `data-testid`. Варіант через ролі:

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';

test('t', () => {
  document.body.innerHTML = `
    <div class="modal"><h2 class="title">Delete file?</h2>
    <div class="actions"><button class="btn-1">Cancel</button><button class="btn-2" data-testid="confirm">Delete</button></div></div>`;
  expect(screen.getByRole('heading', { name: 'Delete file?' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
});
```

Запит заодно підказує, що модалці бракує `role="dialog"` і зв'язку з заголовком.

**43.**

```ts
import { test, expect } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { mountAccordion } from './src/accordion';

test('toggles the panel', async () => {
  const user = userEvent.setup();
  mountAccordion(document.body);
  const button = screen.getByRole('button', { name: 'Shipping' });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByText(/free over/i)).not.toBeVisible();

  await user.click(button);
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText(/free over/i)).toBeVisible();

  await user.click(button);
  expect(screen.getByText(/free over/i)).not.toBeVisible();
});
```

**44.** Підставити мок через `vi.stubGlobal('IntersectionObserver', vi.fn(class { observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn(); constructor(public cb: IntersectionObserverCallback) {} }))` у `beforeEach` (або в `setupFiles`) і з тесту викликати збережений колбек з `[{ isIntersecting: true, target }]`, щоб імітувати появу елемента у видимій зоні. Справжню поведінку прокрутки перевіряють у браузері.

**45.**

```ts
import { test, expect } from 'vitest';
import { screen, within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { mountTodo } from './src/todo';

test('adds and completes a task', async () => {
  const user = userEvent.setup();
  mountTodo(document.body);
  await user.type(screen.getByLabelText('New task'), 'Buy milk');
  await user.click(screen.getByRole('button', { name: 'Add' }));

  const list = screen.getByRole('list', { name: 'Tasks' });
  const checkbox = within(list).getByRole('checkbox', { name: /buy milk/i });
  expect(checkbox).not.toBeChecked();
  await user.click(checkbox);
  expect(checkbox).toBeChecked();
  expect(screen.getByLabelText('New task')).toHaveValue('');
});
```

**46.**

```text
▶ null
✗ t — Found multiple elements with the text: (_, el) => el?.textContent === "Price: 10 UAH"
```

Текст розбито між елементами, тому звичайний `getByText` нічого не знаходить. Функція-матчер перевіряє `textContent` кожного елемента, а такий самий текст мають і `<p>`, і `<body>`, і `<html>` — звідси кілька збігів. Функцію обмежують тегом: `(_, el) => el?.tagName === 'P' && el.textContent === 'Price: 10 UAH'`.

**47.** `getByRole('alert')` перевіряє, що повідомлення **оголошується** допоміжними технологіями (роль `alert` або `status`), а не лише показане; текст далі перевіряють `toHaveTextContent`. `getByText` перевіряє лише наявність тексту і пройде, навіть якщо помилка невидима для екранного читача. Для повідомлень про помилки і статусів краща роль + текст; для статичного тексту — `getByText`.

**48.**

```text
✓ t
```

**49.**

```ts
import { test, expect, vi, afterEach } from 'vitest';
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { mountDebounced } from './src/debounced-search';

afterEach(() => {
  vi.useRealTimers();
});

test('calls onSearch once after the pause', async () => {
  vi.useFakeTimers();
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const onSearch = vi.fn();
  mountDebounced(document.body, onSearch);
  await user.type(screen.getByLabelText('Search'), 'ab');
  expect(onSearch).not.toHaveBeenCalled();
  vi.advanceTimersByTime(300);
  expect(onSearch).toHaveBeenCalledExactlyOnceWith('ab');
});
```

**50.** В емуляції: логіка показу/приховування (`hidden`, умовний рендер), стан форм і валідація, реакція на події клавіатури й миші, доступні ролі та імена, виклики колбеків і дані, які відправляються. У справжньому браузері: розмітка і розміри (перекриття, прокрутка, адаптивність), реальний CSS і медіазапити, `IntersectionObserver`/`ResizeObserver` наживо, фокус і поведінка нативних віджетів (дати, `select` на мобільних), вигляд (візуальна регресія), навігація між сторінками.
