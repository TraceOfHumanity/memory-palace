# Тестування React-компонентів

React-компонент — функція, що з пропсів і стану повертає опис інтерфейсу. Тест компонента рендерить його в емульований DOM, діє як користувач і перевіряє, що бачить користувач, — не внутрішній стан і не структуру JSX. Нотатка пояснює налаштування Vitest для React, `render` і `screen` з `@testing-library/react`, прибирання між тестами, `act` і чому без нього стан «не оновлюється», взаємодію через `user-event`, асинхронні компоненти (завантаження даних, `Suspense`), контекст і провайдери через обгортку, кастомні хуки через `renderHook`, моки модулів у компонентах, а також що в компоненті варто тестувати, а що ні.

Пов'язані нотатки: [[09 Моки модулів|Моки модулів]], [[11 Знімки|Знімки]], [[12 Тестування DOM|Тестування DOM]], [[14 HTTP, мережа і база даних|HTTP, мережа і база даних]], [[Vitest — зміст]].

---

## 1. Кілька способів зрозуміти тест компонента

### Компонент як чорна скринька з входами і виходами

Входи компонента: пропси, контекст, дані з мережі, дії користувача. Виходи: DOM, виклики колбеків, запити. Тест задає входи і перевіряє виходи. Як компонент усередині тримає стан (`useState`, `useReducer`, зовнішній стор) — деталь реалізації, яку тест не повинен знати.

### Користувач, а не розробник

Тест, що перевіряє `state.count === 1` або «викликано `setCount`», ламається при рефакторингу, хоча користувач нічого не помітить. Тест «після кліку на "+" видно "Count: 1"» переживе будь-який рефакторинг, що не змінює поведінку.

### React працює пакетами

React не оновлює DOM миттєво після `setState`: він збирає оновлення і застосовує їх пакетом. `act(...)` каже React: «виконай усі оновлення й ефекти зараз». `render`, `user-event` і асинхронні запити Testing Library загортають дії в `act` самі; ручний `element.click()` чи зміна стану поза ними — ні.

### Ключовий приклад чотирма способами

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'happy-dom', setupFiles: ['./setup.ts'] },
});
```

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
```

```tsx
import { useState } from 'react';

export function Counter({ initial = 0, onChange }: { initial?: number; onChange?: (n: number) => void }) {
  const [n, setN] = useState(initial);
  const change = (d: number) => {
    setN(n + d);
    onChange?.(n + d);
  };
  return (
    <div>
      <p>Count: {n}</p>
      <button onClick={() => change(-1)} disabled={n === 0}>
        Decrement
      </button>
      <button onClick={() => change(1)}>Increment</button>
    </div>
  );
}
```

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Counter } from './Counter';

test('1: raw click outside act', () => {
  render(<Counter />);
  screen.getByRole('button', { name: 'Increment' }).click();
  console.log(screen.getByText(/Count/).textContent);
});

test('2: raw click inside act', () => {
  render(<Counter />);
  act(() => screen.getByRole('button', { name: 'Increment' }).click());
  expect(screen.getByText('Count: 1')).toBeInTheDocument();
});

test('3: fireEvent wraps act for you', () => {
  render(<Counter />);
  fireEvent.click(screen.getByRole('button', { name: 'Increment' }));
  expect(screen.getByText('Count: 1')).toBeInTheDocument();
});

test('4: user-event, props and callbacks', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<Counter initial={1} onChange={onChange} />);
  await user.click(screen.getByRole('button', { name: 'Decrement' }));
  expect(screen.getByText('Count: 0')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Decrement' })).toBeDisabled();
  expect(onChange).toHaveBeenCalledExactlyOnceWith(0);
});
```

```text
▶ Count: 0
✓ 1: raw click outside act
✓ 2: raw click inside act
✓ 3: fireEvent wraps act for you
✓ 4: user-event, props and callbacks
```

Перший тест показує пастку: клік відбувся, але React ще не застосував оновлення — у DOM досі `Count: 0`. Другий явно загортає дію в `act`. Третій і четвертий використовують `fireEvent` і `user-event`, які роблять це самі. Четвертий — повноцінний тест: пропси на вході, видимий результат і виклик колбека на виході.

---

## 2. Налаштування

| Що | Як |
|---|---|
| JSX | працює без налаштувань: Vite перетворює `.tsx`/`.jsx` з автоматичним runtime React |
| DOM | `environment: 'happy-dom'` або `'jsdom'` |
| матчери | `import '@testing-library/jest-dom/vitest'` у `setupFiles` |
| прибирання | `afterEach(cleanup)` у `setupFiles` — потрібне, якщо `globals: false` |
| плагін React | `@vitejs/plugin-react` потрібен для особливих трансформацій (React Compiler, Babel-плагіни), не для звичайного JSX |

React Testing Library реєструє `cleanup` автоматично лише тоді, коли `afterEach` доступний глобально (`globals: true`). Без глобалів і без `afterEach(cleanup)` компоненти з попередніх тестів лишаються змонтованими, і запити знаходять по кілька елементів:

```sh
cat > nocleanup.config.ts <<'EOF'
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { environment: 'happy-dom' } });
EOF
cat > src/leak.test.tsx <<'EOF'
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';

test('a', () => {
  render(<button>Save</button>);
});

test('b', () => {
  render(<button>Save</button>);
  console.log('buttons:', screen.getAllByRole('button').length);
});
EOF
vitest run src/leak.test.tsx --config nocleanup.config.ts --reporter=verbose 2>&1 | grep -E "buttons|✓|×"| sed 's/ [0-9]*ms$//'
```

```text
buttons: 2
 ✓ src/leak.test.tsx > a
 ✓ src/leak.test.tsx > b
```

---

## 3. `render` і що він повертає

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Counter } from './Counter';

test('render result', () => {
  const { container, rerender, unmount, asFragment } = render(<Counter initial={3} />);
  console.log(container.outerHTML.slice(0, 40));
  rerender(<Counter initial={10} />);
  console.log(screen.getByText(/Count/).textContent);
  console.log(asFragment().firstChild?.nodeName);
  unmount();
  console.log(document.body.innerHTML);
});
```

```text
▶ <div><div><p>Count: 3</p><button>Decreme
▶ Count: 3
▶ DIV
▶ <div></div>
✓ render result
```

| Поле | Для чого |
|---|---|
| `container` | `<div>`, у який змонтовано компонент (уникати прямих `querySelector`) |
| `rerender(ui)` | повторний рендер з новими пропсами — той самий екземпляр, стан зберігається |
| `unmount()` | розмонтувати: перевірити прибирання ефектів |
| `asFragment()` | копія DOM для знімка |
| `baseElement` | корінь для порталів (за замовчуванням `document.body`) |

`rerender` з іншим `initial` не змінив число: `useState(initial)` бере початкове значення лише при першому рендері. Тест показав справжню поведінку компонента — на це варто зважати при проєктуванні пропсів.

Запити краще брати зі `screen`, а не з результату `render`: `screen` бачить увесь `document.body`, включно з порталами (модалки, тултіпи).

---

## 4. Асинхронні компоненти

```tsx
import { useEffect, useState } from 'react';

type User = { id: number; name: string };

export function UserCard({ id, load }: { id: number; load: (id: number) => Promise<User> }) {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setUser(null);
    load(id)
      .then(u => !cancelled && setUser(u))
      .catch(e => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id, load]);

  if (error) return <p role="alert">Failed: {error}</p>;
  if (!user) return <p>Loading…</p>;
  return <h2>{user.name}</h2>;
}
```

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { UserCard } from './UserCard';

test('shows loading, then the user', async () => {
  const load = vi.fn().mockResolvedValue({ id: 1, name: 'Ann' });
  render(<UserCard id={1} load={load} />);
  expect(screen.getByText('Loading…')).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Ann' })).toBeInTheDocument();
  expect(load).toHaveBeenCalledWith(1);
});

test('shows an error', async () => {
  const load = vi.fn().mockRejectedValue(new Error('404'));
  render(<UserCard id={1} load={load} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed: 404');
});

test('a stale response is ignored after the id changes', async () => {
  const slow = Promise.withResolvers<{ id: number; name: string }>();
  const load = vi.fn((id: number) => (id === 1 ? slow.promise : Promise.resolve({ id, name: 'Bob' })));
  const { rerender } = render(<UserCard id={1} load={load} />);
  rerender(<UserCard id={2} load={load} />);
  expect(await screen.findByRole('heading', { name: 'Bob' })).toBeInTheDocument();
  slow.resolve({ id: 1, name: 'Ann' });
  await new Promise(r => setTimeout(r, 0));
  expect(screen.getByRole('heading')).toHaveTextContent('Bob');
});

test('asserting without waiting sees only the loading state', () => {
  render(<UserCard id={1} load={async () => ({ id: 1, name: 'Ann' })} />);
  expect(screen.queryByRole('heading')).toBeNull();
});
```

```text
✓ shows loading, then the user
✓ shows an error
✓ a stale response is ignored after the id changes
✓ asserting without waiting sees only the loading state
```

- `findBy...` загортає очікування в `act`, тож оновлення стану з промісів застосовуються;
- третій тест перевіряє гонку детерміновано: керований проміс ([[07 Асинхронний код|нотатка 07]]) вирішує, яка відповідь прийде пізніше;
- залежність `load` передано пропсом — це шов для тесту. Якщо компонент імпортує API-модуль, використовують `vi.mock` ([[09 Моки модулів|нотатка 09]]) або MSW ([[14 HTTP, мережа і база даних|нотатка 14]]).

---

## 5. Контекст і провайдери

```tsx
import { createContext, useContext, useState, type ReactNode } from 'react';

const ThemeContext = createContext<{ theme: string; toggle: () => void } | null>(null);

export function ThemeProvider({ children, initial = 'light' }: { children: ReactNode; initial?: string }) {
  const [theme, setTheme] = useState(initial);
  return <ThemeContext value={{ theme, toggle: () => setTheme(t => (t === 'light' ? 'dark' : 'light')) }}>{children}</ThemeContext>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}

export function ThemeButton() {
  const { theme, toggle } = useTheme();
  return <button onClick={toggle}>Theme: {theme}</button>;
}
```

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { ThemeProvider, ThemeButton } from './theme';

function renderWithProviders(ui: ReactNode, { theme = 'light' } = {}) {
  return render(ui, { wrapper: ({ children }) => <ThemeProvider initial={theme}>{children}</ThemeProvider> });
}

test('toggles the theme', async () => {
  const user = userEvent.setup();
  renderWithProviders(<ThemeButton />);
  await user.click(screen.getByRole('button'));
  expect(screen.getByRole('button')).toHaveTextContent('Theme: dark');
});

test('starts with the given theme', () => {
  renderWithProviders(<ThemeButton />, { theme: 'dark' });
  expect(screen.getByRole('button')).toHaveTextContent('Theme: dark');
});

test('without the provider', () => {
  using _ = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => render(<ThemeButton />)).toThrow('useTheme must be used inside ThemeProvider');
});
```

```text
✓ toggles the theme
✓ starts with the given theme
✓ without the provider
```

Функція `renderWithProviders` (часто в `test/utils.tsx`) збирає всі провайдери застосунку: тему, роутер, клієнт запитів, стор. Тести викликають її замість `render` і задають лише те, що їм важливо. `console.error` у третьому тесті приглушено: React друкує помилку рендеру, і без шпигуна вона засмічує вивід.

---

## 6. Кастомні хуки

```tsx
import { useCallback, useState } from 'react';

export function useToggle(initial = false) {
  const [on, setOn] = useState(initial);
  const toggle = useCallback(() => setOn(v => !v), []);
  return { on, toggle, set: setOn };
}
```

```tsx
import { test, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useToggle } from './useToggle';

test('toggle', () => {
  const { result } = renderHook(() => useToggle());
  expect(result.current.on).toBe(false);
  act(() => result.current.toggle());
  expect(result.current.on).toBe(true);
});

test('stale reference', () => {
  const { result } = renderHook(() => useToggle());
  const snapshot = result.current;
  act(() => snapshot.toggle());
  console.log(snapshot.on, result.current.on);
});

test('rerender with new props', () => {
  const { result, rerender } = renderHook(({ initial }) => useToggle(initial), { initialProps: { initial: true } });
  rerender({ initial: false });
  console.log(result.current.on);
});
```

```text
▶ false true
▶ true
✓ toggle
✓ stale reference
✓ rerender with new props
```

- `result.current` — значення, яке хук повернув в останньому рендері; кожен рендер створює новий об'єкт, тому збережене посилання (`snapshot`) застаріває;
- виклики, що змінюють стан, загортають в `act`;
- `renderHook` приймає `wrapper` для провайдерів, як і `render`;
- хук, який використовується лише одним компонентом, простіше тестувати через компонент.

---

## 7. Моки в компонентах

```tsx
export async function fetchProducts(): Promise<{ id: number; title: string; price: number }[]> {
  throw new Error('network in tests!');
}
```

```tsx
import { useEffect, useState } from 'react';
import { fetchProducts } from './api';

export function ProductList() {
  const [items, setItems] = useState<{ id: number; title: string; price: number }[] | null>(null);
  useEffect(() => {
    fetchProducts().then(setItems);
  }, []);
  if (!items) return <p>Loading…</p>;
  if (!items.length) return <p>No products</p>;
  return (
    <ul aria-label="Products">
      {items.map(p => (
        <li key={p.id}>
          {p.title} — {p.price} UAH
        </li>
      ))}
    </ul>
  );
}
```

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ProductList } from './ProductList';
import { fetchProducts } from './api';

vi.mock('./api', () => ({ fetchProducts: vi.fn() }));

test('renders products', async () => {
  vi.mocked(fetchProducts).mockResolvedValue([
    { id: 1, title: 'Tea', price: 120 },
    { id: 2, title: 'Coffee', price: 250 },
  ]);
  render(<ProductList />);
  const list = await screen.findByRole('list', { name: 'Products' });
  expect(within(list).getAllByRole('listitem').map(li => li.textContent)).toEqual(['Tea — 120 UAH', 'Coffee — 250 UAH']);
});

test('empty state', async () => {
  vi.mocked(fetchProducts).mockResolvedValue([]);
  render(<ProductList />);
  expect(await screen.findByText('No products')).toBeInTheDocument();
});
```

```text
✓ renders products
✓ empty state
```

Дочірні компоненти зазвичай **не** мокають: тест рендерить справжнє дерево. Мок дочірнього компонента виправданий, лише якщо він важкий або має власні залежності (карта, графік, редактор), — тоді `vi.mock('./Map', () => ({ Map: () => <div>map</div> }))`.

---

## 8. Що тестувати в компоненті

| Тестувати | Не тестувати |
|---|---|
| що бачить користувач за різних пропсів і станів (порожньо, завантаження, помилка) | значення `useState`, кількість рендерів |
| реакцію на дії: клік, введення, клавіатура | що викликано `setState` чи конкретний хук |
| виклики колбеків і дані, які компонент віддає назовні | структуру `div` і класи (крім важливих для поведінки) |
| доступність: ролі, імена, стани `aria-*`, фокус | розміри і позиції (не працюють в емуляції) |
| граничні випадки: довгий текст, 0 елементів, помилка мережі | бібліотечні компоненти (вони протестовані авторами) |

Знімок усього компонента ([[11 Знімки|нотатка 11]]) — слабка заміна цим перевіркам: він ловить будь-яку зміну розмітки, а про поведінку нічого не каже.

---

## 9. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| «Після `element.click()` DOM уже оновлено» | лише всередині `act`; `user-event` і `fireEvent` роблять це самі |
| «RTL сам прибирає між тестами» | лише з глобальним `afterEach`; інакше `afterEach(cleanup)` |
| «Для JSX потрібен `@vitejs/plugin-react`» | ні, Vite перетворює JSX сам |
| «`rerender` з новим `initial` скине стан» | той самий екземпляр, `useState` ігнорує нове початкове значення |
| «`result.current` можна зберегти» | після кожного рендеру — новий об'єкт |
| «Перевірка одразу після `render` побачить завантажені дані» | побачить стан завантаження; потрібні `findBy`/`waitFor` |
| «Треба мокати дочірні компоненти» | рендерять справжнє дерево; мокають лише важкі залежності |
| «Тест має перевіряти стан компонента» | перевіряє видимий результат і виклики назовні |
| «Помилки в консолі під час тесту не важливі» | це попередження React (`act`, ключі, витоки); їх виправляють або свідомо приглушують |

---

## 10. Шпаргалка

```tsx
import { render, screen, within, renderHook, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

afterEach(cleanup);

const user = userEvent.setup();
render(<Form onSubmit={onSubmit} />);
await user.type(screen.getByLabelText('Email'), 'ann@x.dev');
await user.click(screen.getByRole('button', { name: 'Send' }));
expect(onSubmit).toHaveBeenCalledWith({ email: 'ann@x.dev' });

expect(await screen.findByRole('alert')).toHaveTextContent('Saved');

render(ui, { wrapper: ({ children }) => <Providers>{children}</Providers> });
const { rerender, unmount } = render(<C a={1} />);

const { result } = renderHook(() => useToggle());
act(() => result.current.toggle());
```

---

## Задачі для закріплення

Відповідь на задачу з кодом — що покаже `vitest run`: `✓` пройдено, `✗` провалено, `▶` вивід консолі. Усі задачі виконуються в `happy-dom`, `jest-dom` підключено, `cleanup` — після кожного тесту.

### Рівень 1. Рендер і запити

**1.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';

function Hello({ name }: { name: string }) {
  return <h1>Hello, {name}!</h1>;
}

test('t', () => {
  render(<Hello name="Ann" />);
  console.log(screen.getByRole('heading').textContent);
});
```

**2.** Що покаже Vitest?

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

function Badge({ count }: { count: number }) {
  return count > 0 ? <span>{count} new</span> : null;
}

test('zero', () => {
  render(<Badge count={0} />);
  expect(screen.queryByText(/new/)).not.toBeInTheDocument();
});

test('three', () => {
  render(<Badge count={3} />);
  expect(screen.getByText('3 new')).toBeInTheDocument();
});
```

**3.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render } from '@testing-library/react';

test('t', () => {
  const { container } = render(<p>Hi</p>);
  console.log(container.outerHTML, document.body.innerHTML);
});
```

**4.** Що покаже Vitest?

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

function Price({ value }: { value: number }) {
  return <p>Price: {value.toFixed(2)} UAH</p>;
}

test('t', () => {
  render(<Price value={10} />);
  expect(screen.getByText('Price: 10.00 UAH')).toBeInTheDocument();
});
```

**5.** Що покаже Vitest?

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

function List({ items }: { items: string[] }) {
  return (
    <ul>
      {items.map(i => (
        <li key={i}>{i}</li>
      ))}
    </ul>
  );
}

test('t', () => {
  render(<List items={['a', 'b', 'c']} />);
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(screen.getByRole('list')).toHaveTextContent('abc');
});
```

**6.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';

function Modal() {
  return createPortal(<div role="dialog" aria-label="Info">Hello</div>, document.body);
}

test('t', () => {
  const { container } = render(<div><Modal /></div>);
  console.log(container.querySelector('[role=dialog]'), screen.getByRole('dialog').textContent);
});
```

**7.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useState } from 'react';

function Field({ initial }: { initial: string }) {
  const [v] = useState(initial);
  return <p>{v}</p>;
}

test('t', () => {
  const { rerender } = render(<Field initial="a" />);
  rerender(<Field initial="b" />);
  console.log(screen.getByRole('paragraph').textContent);
});
```

**8.** Що виведе той самий тест, якщо в `rerender` передати `<Field key="new" initial="b" />`, а в перший рендер — `<Field key="old" initial="a" />`?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useState } from 'react';

function Field({ initial }: { initial: string }) {
  const [v] = useState(initial);
  return <p>{v}</p>;
}

test('t', () => {
  const { rerender } = render(<Field key="old" initial="a" />);
  rerender(<Field key="new" initial="b" />);
  console.log(screen.getByRole('paragraph').textContent);
});
```

**9.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render } from '@testing-library/react';
import { useEffect } from 'react';

function Tracker() {
  useEffect(() => {
    console.log('mounted');
    return () => console.log('unmounted');
  }, []);
  return null;
}

test('t', () => {
  const { unmount } = render(<Tracker />);
  console.log('before unmount');
  unmount();
});
```

**10.** Напишіть тест, що компонент `<Avatar name="Ann Lee" />` показує ініціали `AL` і має `img`-роль з доступним ім'ям `Ann Lee`.

```tsx
export function Avatar({ name }: { name: string }) {
  const initials = name.split(' ').map(p => p[0]).join('').toUpperCase();
  return (
    <span role="img" aria-label={name}>
      {initials}
    </span>
  );
}
```

### Рівень 2. Взаємодія і `act`

**11.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useState } from 'react';

function Like() {
  const [liked, setLiked] = useState(false);
  return <button onClick={() => setLiked(!liked)}>{liked ? 'Unlike' : 'Like'}</button>;
}

test('t', () => {
  render(<Like />);
  screen.getByRole('button').click();
  console.log(screen.getByRole('button').textContent);
});
```

**12.** Що виведе той самий тест із `await userEvent.setup().click(...)`?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

function Like() {
  const [liked, setLiked] = useState(false);
  return <button onClick={() => setLiked(!liked)}>{liked ? 'Unlike' : 'Like'}</button>;
}

test('t', async () => {
  render(<Like />);
  await userEvent.setup().click(screen.getByRole('button'));
  console.log(screen.getByRole('button').textContent);
});
```

**13.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

function Buggy() {
  const [n, setN] = useState(0);
  return (
    <button
      onClick={() => {
        setN(n + 1);
        setN(n + 1);
      }}
    >
      {n}
    </button>
  );
}

test('t', async () => {
  render(<Buggy />);
  await userEvent.setup().click(screen.getByRole('button'));
  console.log(screen.getByRole('button').textContent);
});
```

**14.** Як виправити компонент із задачі 13, щоб клік додавав 2? Яку перевірку варто написати?

**15.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

function Upper() {
  const [v, setV] = useState('');
  return <input aria-label="Name" value={v} onChange={e => setV(e.target.value.toUpperCase())} />;
}

test('t', async () => {
  render(<Upper />);
  await userEvent.setup().type(screen.getByRole('textbox'), 'ann');
  console.log((screen.getByRole('textbox') as HTMLInputElement).value);
});
```

**16.** Що покаже Vitest?

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

function Form({ onSubmit }: { onSubmit: (v: string) => void }) {
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSubmit(new FormData(e.currentTarget).get('q') as string);
      }}
    >
      <input name="q" aria-label="Query" />
      <button>Search</button>
    </form>
  );
}

test('t', async () => {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<Form onSubmit={onSubmit} />);
  await user.type(screen.getByLabelText('Query'), 'tea{Enter}');
  expect(onSubmit).toHaveBeenCalledWith('tea');
});
```

**17.** Напишіть тест для `<Tabs>`: клік по вкладці «Reviews» робить її `aria-selected="true"` і показує панель з текстом `No reviews yet`.

```tsx
import { useState } from 'react';

export function Tabs() {
  const [tab, setTab] = useState<'info' | 'reviews'>('info');
  return (
    <div>
      <div role="tablist">
        <button role="tab" aria-selected={tab === 'info'} onClick={() => setTab('info')}>
          Info
        </button>
        <button role="tab" aria-selected={tab === 'reviews'} onClick={() => setTab('reviews')}>
          Reviews
        </button>
      </div>
      <div role="tabpanel">{tab === 'info' ? 'Fresh tea from Ceylon' : 'No reviews yet'}</div>
    </div>
  );
}
```

**18.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useState } from 'react';

function Hover() {
  const [h, setH] = useState(false);
  return <div onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}>{h ? 'tip' : 'hover me'}</div>;
}

test('t', () => {
  render(<Hover />);
  fireEvent.mouseEnter(screen.getByText('hover me'));
  console.log(document.body.textContent);
  fireEvent.mouseLeave(screen.getByText('tip'));
  console.log(document.body.textContent);
});
```

**19.** Що виведе файл?

```tsx
import { test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

function Danger({ onDelete }: { onDelete: () => void }) {
  return (
    <button onClick={() => confirm('Sure?') && onDelete()}>Delete</button>
  );
}

test('t', async () => {
  const onDelete = vi.fn();
  vi.stubGlobal('confirm', vi.fn(() => false));
  render(<Danger onDelete={onDelete} />);
  await userEvent.setup().click(screen.getByRole('button'));
  console.log(onDelete.mock.calls.length, vi.mocked(confirm).mock.calls[0]);
  vi.unstubAllGlobals();
});
```

**20.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';

function FocusInput() {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input aria-label="Name" ref={ref} />
      <button onClick={() => ref.current?.focus()}>Edit</button>
    </>
  );
}

test('t', async () => {
  render(<FocusInput />);
  await userEvent.setup().click(screen.getByRole('button'));
  console.log(document.activeElement?.getAttribute('aria-label'));
});
```

### Рівень 3. Асинхронність

**21.** Що покаже Vitest?

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';

function Delayed() {
  const [text, setText] = useState('…');
  useEffect(() => {
    setTimeout(() => setText('ready'), 20);
  }, []);
  return <p>{text}</p>;
}

test('sync', () => {
  render(<Delayed />);
  expect(screen.getByText('ready')).toBeInTheDocument();
});

test('async', async () => {
  render(<Delayed />);
  expect(await screen.findByText('ready')).toBeInTheDocument();
});
```

**22.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render } from '@testing-library/react';
import { useEffect, useState } from 'react';

function Effects() {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(1);
  }, []);
  console.log('render', n);
  return null;
}

test('t', () => {
  render(<Effects />);
});
```

**23.** Що покаже Vitest?

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Suspense, use } from 'react';

function UserName({ promise }: { promise: Promise<string> }) {
  return <h2>{use(promise)}</h2>;
}

test('t', async () => {
  const promise = Promise.resolve('Ann');
  render(
    <Suspense fallback={<p>Loading…</p>}>
      <UserName promise={promise} />
    </Suspense>,
  );
  expect(await screen.findByRole('heading', { name: 'Ann' })).toBeInTheDocument();
});
```

**24.** Напишіть тест для `<UserCard>` з розділу 4: при зміні `id` з 1 на 2 знову показується `Loading…`, потім ім'я другого користувача.

```tsx
import { useEffect, useState } from 'react';

type User = { id: number; name: string };

export function UserCard({ id, load }: { id: number; load: (id: number) => Promise<User> }) {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setUser(null);
    load(id)
      .then(u => !cancelled && setUser(u))
      .catch(e => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id, load]);

  if (error) return <p role="alert">Failed: {error}</p>;
  if (!user) return <p>Loading…</p>;
  return <h2>{user.name}</h2>;
}
```

**25.** Що покаже Vitest?

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

function Save({ save }: { save: () => Promise<void> }) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  return (
    <button
      disabled={state === 'saving'}
      onClick={async () => {
        setState('saving');
        await save();
        setState('saved');
      }}
    >
      {state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : 'Save'}
    </button>
  );
}

test('t', async () => {
  const d = Promise.withResolvers<void>();
  render(<Save save={() => d.promise} />);
  await userEvent.setup().click(screen.getByRole('button'));
  expect(screen.getByRole('button')).toHaveTextContent('Saving…');
  expect(screen.getByRole('button')).toBeDisabled();
  d.resolve();
  expect(await screen.findByRole('button', { name: 'Saved' })).toBeEnabled();
});
```

**26.** Що виведе файл?

```tsx
import { test, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { useEffect, useState } from 'react';

function Clock() {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT(x => x + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return <p>{t}s</p>;
}

test('t', () => {
  vi.useFakeTimers();
  render(<Clock />);
  act(() => vi.advanceTimersByTime(3000));
  console.log(screen.getByRole('paragraph').textContent);
  vi.useRealTimers();
});
```

**27.** Що виведе той самий тест без `act` навколо `vi.advanceTimersByTime(3000)`?

```tsx
import { test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';

function Clock() {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT(x => x + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return <p>{t}s</p>;
}

test('t', () => {
  vi.useFakeTimers();
  render(<Clock />);
  vi.advanceTimersByTime(3000);
  console.log(screen.getByRole('paragraph').textContent);
  vi.useRealTimers();
});
```

**28.** Що покаже Vitest?

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Component, type ReactNode } from 'react';

class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) {
    return { error: e.message };
  }
  render() {
    return this.state.error ? <p role="alert">Oops: {this.state.error}</p> : this.props.children;
  }
}

function Broken(): ReactNode {
  throw new Error('bad data');
}

test('t', () => {
  using _ = vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <Boundary>
      <Broken />
    </Boundary>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Oops: bad data');
});
```

**29.** Навіщо в задачі 28 шпигун на `console.error`? Що буде без нього?

**30.** Що покаже Vitest?

```tsx
import { test, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';

function Poll() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN(x => x + 1), 30);
    return () => clearInterval(id);
  }, []);
  return <p>{n}</p>;
}

test('t', async () => {
  render(<Poll />);
  await waitFor(() => expect(Number(screen.getByRole('paragraph').textContent)).toBeGreaterThanOrEqual(3));
});
```

### Рівень 4. Контекст, хуки, моки

**31.** Що покаже Vitest?

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createContext, useContext } from 'react';

const Lang = createContext('en');
const Greeting = () => <p>{useContext(Lang) === 'uk' ? 'Привіт' : 'Hello'}</p>;

test('default', () => {
  render(<Greeting />);
  expect(screen.getByText('Hello')).toBeInTheDocument();
});

test('wrapper', () => {
  render(<Greeting />, { wrapper: ({ children }) => <Lang value="uk">{children}</Lang> });
  expect(screen.getByText('Привіт')).toBeInTheDocument();
});
```

**32.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useState } from 'react';

function useCounter() {
  const [n, setN] = useState(0);
  return { n, inc: () => setN(n + 1) };
}

test('t', async () => {
  const { result } = renderHook(() => useCounter());
  act(() => {
    result.current.inc();
    result.current.inc();
  });
  console.log(result.current.n);
});
```

**33.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useMemo } from 'react';

test('t', () => {
  let computed = 0;
  const { rerender } = renderHook(({ a }) => useMemo(() => (computed++, a * 2), [a]), { initialProps: { a: 1 } });
  rerender({ a: 1 });
  rerender({ a: 2 });
  console.log(computed);
});
```

**34.** Напишіть тест для хука `useDebouncedValue(value, ms)` з фейковими таймерами: значення оновлюється лише через `ms` після останньої зміни.

```tsx
import { useEffect, useState } from 'react';

export function useDebouncedValue<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}
```

**35.** Що покаже Vitest?

```tsx
export function Chart({ data }: { data: number[] }) {
  throw new Error('canvas is not supported here');
}
```

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Chart } from './src/heavy';

vi.mock('./src/heavy', () => ({ Chart: ({ data }: { data: number[] }) => <div aria-label="chart">{data.length} points</div> }));

function Dashboard() {
  return (
    <section>
      <h1>Sales</h1>
      <Chart data={[1, 2, 3]} />
    </section>
  );
}

test('t', () => {
  render(<Dashboard />);
  expect(screen.getByLabelText('chart')).toHaveTextContent('3 points');
});
```

**36.** Що покаже Vitest?

```tsx
import { test, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useContext, createContext } from 'react';

const Ctx = createContext<string | null>(null);
function useRequired() {
  const v = useContext(Ctx);
  if (v === null) throw new Error('no provider');
  return v;
}

test('t', () => {
  const { result } = renderHook(() => useRequired(), { wrapper: ({ children }) => <Ctx value="ok">{children}</Ctx> });
  expect(result.current).toBe('ok');
});
```

**37.** Напишіть функцію `renderWithUser(ui)`, яка повертає `{ user, ...renderResult }`, і використайте її в тесті кнопки-лічильника.

**38.** Що виведе файл?

```tsx
import { test, vi } from 'vitest';
import { render } from '@testing-library/react';
import { memo } from 'react';

const renders = vi.fn();
const Child = memo(function Child({ label }: { label: string }) {
  renders(label);
  return <span>{label}</span>;
});

test('t', () => {
  const { rerender } = render(<Child label="a" />);
  rerender(<Child label="a" />);
  rerender(<Child label="b" />);
  console.log(renders.mock.calls.length);
});
```

**39.** Чи варто перевіряти кількість рендерів, як у задачі 38, у звичайних тестах компонентів? Коли це виправдано?

**40.** Компонент використовує `useNavigate()` з роутера. Тест падає з помилкою про відсутній роутер. Як це вирішити без мока роутера?

### Рівень 5. Практика

**41.** Напишіть тести для `<SearchBox>`: введення тексту і натискання `Enter` викликає `onSearch` з обрізаним (trim) текстом; порожній запит не викликає.

```tsx
import { useState } from 'react';

export function SearchBox({ onSearch }: { onSearch: (q: string) => void }) {
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      onSubmit={e => {
        e.preventDefault();
        if (q.trim()) onSearch(q.trim());
      }}
    >
      <input aria-label="Search" value={q} onChange={e => setQ(e.target.value)} />
    </form>
  );
}
```

**42.** Напишіть тести для `<Cart>`: додавання товару збільшує загальну суму; видалення останнього товару показує «Cart is empty».

```tsx
import { useState } from 'react';

type Item = { id: number; title: string; price: number };

export function Cart({ catalog }: { catalog: Item[] }) {
  const [items, setItems] = useState<Item[]>([]);
  const total = items.reduce((s, i) => s + i.price, 0);
  return (
    <div>
      {catalog.map(p => (
        <button key={p.id} onClick={() => setItems([...items, p])}>
          Add {p.title}
        </button>
      ))}
      {items.length === 0 ? (
        <p>Cart is empty</p>
      ) : (
        <ul aria-label="Cart">
          {items.map((i, idx) => (
            <li key={idx}>
              {i.title}
              <button onClick={() => setItems(items.filter((_, k) => k !== idx))}>Remove {i.title}</button>
            </li>
          ))}
        </ul>
      )}
      <p>Total: {total} UAH</p>
    </div>
  );
}
```

**43.** Що не так із цим тестом? Перепишіть.

```tsx
import { test, expect } from 'vitest';
import { render } from '@testing-library/react';
import { useState } from 'react';

function Toggle() {
  const [on, setOn] = useState(false);
  return <button className={on ? 'btn on' : 'btn'} onClick={() => setOn(!on)}>{on ? 'ON' : 'OFF'}</button>;
}

test('t', () => {
  const { container } = render(<Toggle />);
  expect(container.innerHTML).toBe('<button class="btn">OFF</button>');
});
```

**44.** Напишіть тест для модального вікна: кнопка «Open» відкриває `dialog` з заголовком «Confirm»; `Escape` закриває його.

```tsx
import { useEffect, useState } from 'react';

export function ConfirmModal() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && (
        <div role="dialog" aria-labelledby="t">
          <h2 id="t">Confirm</h2>
        </div>
      )}
    </>
  );
}
```

**45.** Напишіть тест, що `<ProductList>` з розділу 7 показує `Loading…` до відповіді, використовуючи керований проміс у моку `fetchProducts`.

```tsx
export async function fetchProducts(): Promise<{ id: number; title: string; price: number }[]> {
  throw new Error('network in tests!');
}
```

```tsx
import { useEffect, useState } from 'react';
import { fetchProducts } from './api';

export function ProductList() {
  const [items, setItems] = useState<{ id: number; title: string; price: number }[] | null>(null);
  useEffect(() => {
    fetchProducts().then(setItems);
  }, []);
  if (!items) return <p>Loading…</p>;
  if (!items.length) return <p>No products</p>;
  return (
    <ul aria-label="Products">
      {items.map(p => (
        <li key={p.id}>
          {p.title} — {p.price} UAH
        </li>
      ))}
    </ul>
  );
}
```

**46.** Що виведе файл?

```tsx
import { test } from 'vitest';
import { render, screen } from '@testing-library/react';

function Status({ online }: { online: boolean }) {
  return <span aria-live="polite">{online ? 'Online' : 'Offline'}</span>;
}

test('t', () => {
  const { rerender } = render(<Status online={false} />);
  const el = screen.getByText('Offline');
  rerender(<Status online={true} />);
  console.log(el.textContent, el === screen.getByText('Online'));
});
```

**47.** Колега тестує форму реєстрації і перевіряє, що `useState` для `email` дорівнює введеному значенню (через експорт внутрішнього стану). Що запропонувати натомість?

**48.** Що виведе файл?

```tsx
import { test, vi } from 'vitest';
import { render } from '@testing-library/react';

function Item({ id }: { id: number }) {
  return <li>{id}</li>;
}

test('t', () => {
  using spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <ul>
      {[1, 2].map(id => (
        <Item id={id} />
      ))}
    </ul>,
  );
  console.log(spy.mock.calls.length > 0, String(spy.mock.calls[0]?.[0]).includes('key'));
});
```

**49.** Напишіть тест для `<Counter>` з розділу 1, який перевіряє межу: при `initial={0}` кнопка `Decrement` неактивна, а після одного `Increment` — активна.

```tsx
import { useState } from 'react';

export function Counter({ initial = 0, onChange }: { initial?: number; onChange?: (n: number) => void }) {
  const [n, setN] = useState(initial);
  const change = (d: number) => {
    setN(n + d);
    onChange?.(n + d);
  };
  return (
    <div>
      <p>Count: {n}</p>
      <button onClick={() => change(-1)} disabled={n === 0}>
        Decrement
      </button>
      <button onClick={() => change(1)}>Increment</button>
    </div>
  );
}
```

**50.** Складіть контрольний список для рев'ю тесту React-компонента (6–8 пунктів).

### Відповіді

**1.**

```text
▶ Hello, Ann!
✓ t
```

**2.**

```text
✓ zero
✓ three
```

**3.**

```text
▶ <div><p>Hi</p></div> <div><p>Hi</p></div>
✓ t
```

`render` монтує компонент у новий `<div>`, який додає до `document.body`.

**4.**

```text
✓ t
```

**5.**

```text
✓ t
```

**6.**

```text
▶ null Hello
✓ t
```

Портал рендериться поза `container`, але `screen` шукає по всьому `document.body`.

**7.**

```text
▶ a
✓ t
```

**8.**

```text
▶ b
✓ t
```

Новий `key` — новий екземпляр компонента зі свіжим станом.

**9.**

```text
▶ mounted
▶ before unmount
▶ unmounted
✓ t
```

**10.**

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Avatar } from './src/Avatar';

test('initials and accessible name', () => {
  render(<Avatar name="Ann Lee" />);
  expect(screen.getByRole('img', { name: 'Ann Lee' })).toHaveTextContent('AL');
});
```

**11.**

```text
▶ Like
✓ t
```

Клік поза `act`: React ще не застосував оновлення.

**12.**

```text
▶ Unlike
✓ t
```

**13.**

```text
▶ 1
✓ t
```

Обидва виклики бачать те саме `n` з замикання.

**14.** Функціональне оновлення: `setN(x => x + 1); setN(x => x + 1);`. Тест: після одного кліку видно `2` — `await user.click(button); expect(button).toHaveTextContent('2')`. Саме такий тест ловить баг із задачі 13.

**15.**

```text
▶ ANN
✓ t
```

**16.**

```text
✓ t
```

**17.**

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs } from './src/Tabs';

test('switches to reviews', async () => {
  const user = userEvent.setup();
  render(<Tabs />);
  const reviews = screen.getByRole('tab', { name: 'Reviews' });
  expect(reviews).toHaveAttribute('aria-selected', 'false');
  await user.click(reviews);
  expect(reviews).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tab', { name: 'Info' })).toHaveAttribute('aria-selected', 'false');
  expect(screen.getByRole('tabpanel')).toHaveTextContent('No reviews yet');
});
```

**18.**

```text
▶ tip
▶ hover me
✓ t
```

**19.**

```text
▶ 0 [ 'Sure?' ]
✓ t
```

**20.**

```text
▶ Name
✓ t
```

**21.**

```text
✗ sync — Unable to find an element with the text: ready. This could be because the text is broken up by multiple elements. In this case, you can provide a function for your text matcher to make your matcher more flexible.
✓ async
```

**22.**

```text
▶ render 0
▶ render 1
✓ t
```

`render` виконується в `act`, тож ефект і повторний рендер відбулися до завершення `render`.

**23.**

```text
⚠ A component suspended inside an `act` scope, but the `act` call was not awaited. When testing React components that depend on asynchronous data, you must await the result:
✗ t — Unable to find role="heading" and name "Ann"
```

Компонент призупинився (`use` на промісі) всередині синхронного `act`, який виконує `render`. React вимагає асинхронного `act` для `Suspense`: `await act(async () => render(...))`, після чого `findByRole` знайде заголовок.

**24.**

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { UserCard } from './src/UserCard';

test('reloads when id changes', async () => {
  const load = vi.fn(async (id: number) => ({ id, name: id === 1 ? 'Ann' : 'Bob' }));
  const { rerender } = render(<UserCard id={1} load={load} />);
  expect(await screen.findByRole('heading', { name: 'Ann' })).toBeInTheDocument();
  rerender(<UserCard id={2} load={load} />);
  expect(screen.getByText('Loading…')).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Bob' })).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(2);
});
```

**25.**

```text
✓ t
```

**26.**

```text
▶ 3s
✓ t
```

**27.**

```text
▶ 0s
✓ t
```

Таймери спрацювали, але оновлення стану поза `act` React не застосував до моменту перевірки.

**28.**

```text
✓ t
```

**29.** React у режимі розробки логує помилки, перехоплені межею помилок, через `console.error` — з повним стеком. Тест пройде й без шпигуна, але вивід засмітиться десятками рядків, серед яких легко пропустити справжні попередження. Тому в тесті, де помилка очікувана, `console.error` приглушують лише на час цього тесту (`using`), і за бажання перевіряють, що виклик був.

**30.**

```text
✓ t
```

**31.**

```text
✓ default
✓ wrapper
```

**32.**

```text
▶ 1
✓ t
```

Обидва `inc` бачать `n = 0` із того самого рендеру, тож результат — 1, а не 2.

**33.**

```text
▶ 2
✓ t
```

**34.**

```tsx
import { test, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDebouncedValue } from './src/useDebouncedValue';

afterEach(() => {
  vi.useRealTimers();
});

test('updates only after the pause', () => {
  vi.useFakeTimers();
  const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v, 300), { initialProps: { v: 'a' } });
  rerender({ v: 'ab' });
  act(() => vi.advanceTimersByTime(200));
  rerender({ v: 'abc' });
  act(() => vi.advanceTimersByTime(299));
  expect(result.current).toBe('a');
  act(() => vi.advanceTimersByTime(1));
  expect(result.current).toBe('abc');
});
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

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';

function renderWithUser(ui: ReactElement) {
  return { user: userEvent.setup(), ...render(ui) };
}

function Clicker() {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>Clicked {n}</button>;
}

test('counts clicks', async () => {
  const { user } = renderWithUser(<Clicker />);
  await user.click(screen.getByRole('button'));
  await user.click(screen.getByRole('button'));
  expect(screen.getByRole('button')).toHaveTextContent('Clicked 2');
});
```

**38.**

```text
▶ 2
✓ t
```

`memo` пропустив рендер з тими самими пропсами.

**39.** Ні: кількість рендерів — деталь реалізації, вона змінюється з версіями React (StrictMode, компілятор, конкурентний рендер), і тести на неї крихкі. Виправдано лише в тестах продуктивності для критичних місць (довгі списки, `memo`-оптимізації, які вже ламалися), і краще з профайлером, ніж з точним числом.

**40.** Рендерити компонент усередині справжнього роутера в пам'яті: обгортка `wrapper` з `MemoryRouter` (`initialEntries={['/cart']}`) або тестовий роутер бібліотеки. Тоді навігацію перевіряють за результатом — що відрендерилась інша сторінка або змінився `location`, — а не за викликом `navigate`.

**41.**

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SearchBox } from './src/SearchBox';

test('submits trimmed query', async () => {
  const user = userEvent.setup();
  const onSearch = vi.fn();
  render(<SearchBox onSearch={onSearch} />);
  await user.type(screen.getByRole('textbox', { name: 'Search' }), '  green tea  {Enter}');
  expect(onSearch).toHaveBeenCalledExactlyOnceWith('green tea');
});

test('ignores empty query', async () => {
  const user = userEvent.setup();
  const onSearch = vi.fn();
  render(<SearchBox onSearch={onSearch} />);
  await user.type(screen.getByRole('textbox', { name: 'Search' }), '   {Enter}');
  expect(onSearch).not.toHaveBeenCalled();
});
```

**42.**

```tsx
import { test, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Cart } from './src/Cart';

const catalog = [
  { id: 1, title: 'Tea', price: 120 },
  { id: 2, title: 'Cake', price: 80 },
];

test('adding items updates the total', async () => {
  const user = userEvent.setup();
  render(<Cart catalog={catalog} />);
  expect(screen.getByText('Cart is empty')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Add Tea' }));
  await user.click(screen.getByRole('button', { name: 'Add Cake' }));
  expect(within(screen.getByRole('list', { name: 'Cart' })).getAllByRole('listitem')).toHaveLength(2);
  expect(screen.getByText('Total: 200 UAH')).toBeInTheDocument();
});

test('removing the last item shows the empty state', async () => {
  const user = userEvent.setup();
  render(<Cart catalog={catalog} />);
  await user.click(screen.getByRole('button', { name: 'Add Tea' }));
  await user.click(screen.getByRole('button', { name: 'Remove Tea' }));
  expect(screen.getByText('Cart is empty')).toBeInTheDocument();
  expect(screen.getByText('Total: 0 UAH')).toBeInTheDocument();
});
```

**43.**

```text
✓ t
```

Тест зелений, але перевіряє рядок HTML: зміна класу чи атрибута зламає його, а поведінку (перемикання) він не перевіряє взагалі. Краще:

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

function Toggle() {
  const [on, setOn] = useState(false);
  return <button className={on ? 'btn on' : 'btn'} onClick={() => setOn(!on)}>{on ? 'ON' : 'OFF'}</button>;
}

test('toggles', async () => {
  const user = userEvent.setup();
  render(<Toggle />);
  const button = screen.getByRole('button', { name: 'OFF' });
  await user.click(button);
  expect(button).toHaveTextContent('ON');
  await user.click(button);
  expect(button).toHaveTextContent('OFF');
});
```

**44.**

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmModal } from './src/ConfirmModal';

test('opens and closes with Escape', async () => {
  const user = userEvent.setup();
  render(<ConfirmModal />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Open' }));
  expect(screen.getByRole('dialog', { name: 'Confirm' })).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
```

**45.**

```tsx
import { test, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { ProductList } from './src/ProductList';
import { fetchProducts } from './src/api';

vi.mock('./src/api', () => ({ fetchProducts: vi.fn() }));

test('loading until the response arrives', async () => {
  const d = Promise.withResolvers<{ id: number; title: string; price: number }[]>();
  vi.mocked(fetchProducts).mockReturnValue(d.promise);
  render(<ProductList />);
  expect(screen.getByText('Loading…')).toBeInTheDocument();
  await act(async () => d.resolve([{ id: 1, title: 'Tea', price: 120 }]));
  expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
  expect(screen.getByRole('listitem')).toHaveTextContent('Tea — 120 UAH');
});
```

**46.**

```text
▶ Online true
✓ t
```

React оновив той самий DOM-вузол, а не створив новий.

**47.** Тестувати видимий результат і вихід форми: ввести email через `user.type`, перевірити `toHaveValue` поля, повідомлення валідації (`getByRole('alert')`) і дані, з якими викликано `onSubmit` або відправлено запит. Експорт внутрішнього стану для тестів прив'язує тест до реалізації і псує API компонента.

**48.**

```text
▶ true true
✓ t
```

React попереджає про відсутні `key` через `console.error`. Такі попередження в тестах варто не приглушувати, а виправляти.

**49.**

```tsx
import { test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Counter } from './src/Counter';

test('decrement is disabled at zero', async () => {
  const user = userEvent.setup();
  render(<Counter initial={0} />);
  const dec = screen.getByRole('button', { name: 'Decrement' });
  expect(dec).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Increment' }));
  expect(dec).toBeEnabled();
  expect(screen.getByText('Count: 1')).toBeInTheDocument();
});
```

**50.** (1) Елементи знайдено за ролями, підписами, текстом — без класів, `id` і `data-testid` без потреби. (2) Дії — через `user-event` з `await`. (3) Асинхронні зміни — через `findBy`/`waitFor`, без `sleep`. (4) Перевіряється видимий результат і виклики назовні, а не стан і хуки. (5) Покрито стани: завантаження, порожньо, помилка, граничні значення. (6) Провайдери — через спільну обгортку `renderWithProviders`. (7) Моки — лише на межі (мережа, важкі віджети), дочірні компоненти справжні. (8) Немає попереджень React у виводі (`act`, `key`), прибирання налаштоване.
