# `useDebugValue`: підпис для React DevTools

У React DevTools біля компонента видно його хуки: `State: true`, `State: 3`, `Ref: {…}`. Що з цього означає «друг у мережі», здогадайтеся самі. `useDebugValue` дає **власному хукові** підпис, і поруч із його назвою з'являється зрозуміле: `OnlineStatus: "online"`.

На роботу застосунку він не впливає ніяк.

Пов'язані нотатки: [20-custom-hooks.md](20-custom-hooks.md), [11-useSyncExternalStore.md](11-useSyncExternalStore.md).

## 1. Вжиток

```jsx
const useOnline = () => {
  const [isOnline] = useState(true);
  useDebugValue(isOnline ? "online" : "offline");
  return isOnline;
};
const App = () => <p>{String(useOnline())}</p>;
await render(<App />);
console.log(html());
```

```text
<p>true</p>
```

На сторінці — жодного сліду. У DevTools: вкладка **Components** → вибрати `App` → праворуч `hooks` → `Online: "online"`. Приставку `use` DevTools відкидає.

## 2. Відкладене форматування

Другий аргумент — функція, яку викличе **лише** DevTools, коли компонент оглядають:

```jsx
let formatted = 0;
const useDate = (date) => {
  useDebugValue(date, (value) => {
    formatted++;
    return value.toISOString();
  });
  return date;
};
const App = () => <p>{useDate(new Date(0)).getTime()}</p>;
await render(<App />);
console.log("formatted:", formatted);
```

```text
formatted: 0
```

Дороге форматування нічого не коштує, доки ніхто не дивиться.

## 3. Коли варто

- Хук **спільної бібліотеки**, який оглядатимуть люди, що його не писали.
- Стан складний, а суть — одне слово: `"stale"`, `"3 of 10 loaded"`.

У звичайному хукові застосунку — зайвий рядок: DevTools і так показує внутрішні `useState`.

Викликати його слід у власному хуці; у компоненті підпису ніде з'явитися.

### Передбачте

1. Чи з'явиться підпис у `console`? 2. Чи викличеться функція форматування в робочій збірці без DevTools?

*Міркування:* 1 — ні. 2 — ні.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| у тілі компонента | нічого не видно | у власному хуці |
| `useDebugValue(JSON.stringify(big))` | обчислюється щорендеру | друга функція |
| у кожному хуці | шум | лише де стан неочевидний |

## Шпаргалка

```js
useDebugValue(value);
useDebugValue(value, (v) => format(v));     форматує лише DevTools
```

## Задачі для закріплення

### Завдання

**1.** Додайте підпис до `useFetch` зі станами `loading`, `error`, `success`.

```jsx
const useFetch = () => {
  const [s] = useState({ status: "success", data: [1, 2, 3] });
  useDebugValue(s, ({ status, data }) => (data ? `${status}: ${data.length} items` : status));
  return s;
};
const A = () => useFetch().status;
await render(<A />);
console.log(text());
```

**2.** Скільки разів виконається `slow()`: `useDebugValue(slow(x))` проти `useDebugValue(x, slow)`?

```jsx
let a = 0,
  b = 0;
const useX = (x) => {
  useDebugValue(
    ((x) => {
      a++;
      return x;
    })(x),
  );
  useDebugValue(x, () => {
    b++;
  });
};
const A = ({ x }) => {
  useX(x);
  return null;
};
for (const x of [1, 2, 3]) await render(<A x={x} />);
console.log(a, b);
```

**3.** Чи можна замінити ним `console.log`?

**4.** Хук `usePrevious` чи `useAuth`: де підпис корисніший?

### Відповіді

1. `success`

2. `3 0`

3. Ні: він не залишає історії, лише поточне значення під час огляду. Для історії — журнал або Profiler.

4. `useAuth`: усередині кілька комірок, а людині потрібне «Ann, admin». `usePrevious` показує одне значення й без підпису.
