# React і TypeScript: договір, який перевіряють

Компонент — функція, пропси — її аргумент. TypeScript перевіряє цей договір, поки ви пишете: забутий пропс, хибна назва, `null` замість користувача. Потрібно знати з десяток типів; решту він виведе сам.

Пов'язані нотатки: [03-components-and-props.md](03-components-and-props.md), [TypeScript — зміст](../typescript/TypeScript%20—%20зміст.md), [narrowing-and-type-guards.md](../typescript/narrowing-and-type-guards.md).

## 1. Пропси

```tsx
type ButtonProps = {
  label: string;
  tone?: "plain" | "danger";
  onPress: (id: number) => void;
};
const Button = ({ label, tone = "plain", onPress }: ButtonProps) => (
  <button className={tone} onClick={() => onPress(1)}>
    {label}
  </button>
);
const good = <Button label="ok" onPress={(id) => id.toFixed()} />;
const noHandler = <Button label="ok" />;
const badTone = <Button label="ok" tone="loud" onPress={() => {}} />;
```

```text
line 12: Property 'onPress' is missing in type '{ label: string; }' but required in type 'ButtonProps'.
line 13: Type '"loud"' is not assignable to type '"plain" | "danger" | undefined'.
```

`React.FC` не потрібен: звичайна функція з типом пропсів виводить усе сама й уміє бути загальною.

## 2. `children` і вміст

| Тип | Що приймає |
|---|---|
| `ReactNode` | усе, що можна намалювати: текст, елемент, масив, `null` |
| `ReactElement` | лише елемент |
| `string` | лише текст |
| `(item: T) => ReactNode` | функція-пропс |
| `ComponentType<P>` / `ElementType` | сам компонент або тег |

```tsx
type CardProps = { title: ReactNode; children?: ReactNode };
const Card = ({ title, children }: CardProps) => (
  <section>
    <h2>{title}</h2>
    {children}
  </section>
);
const text = <Card title="Tea">hot</Card>;
const rich = <Card title={<b>Tea</b>}>{[1, 2].map(String)}</Card>;
const wrong = <Card title="Tea">{{ hot: true }}</Card>;
```

```text
line 10: Object literal may only specify known properties, and 'hot' does not exist in type 'ReactElement<unknown, string | JSXElementConstructor<any>> | Iterable<ReactNode> | ReactPortal | Promise<...>'.
```

## 3. Обгортка над тегом

`ComponentProps<"button">` — усі атрибути кнопки разом із `ref`:

```tsx
type Props = ComponentProps<"button"> & { tone?: "plain" | "danger" };
const Button = ({ tone = "plain", className = "", ...rest }: Props) => (
  <button type="button" className={`${tone} ${className}`} {...rest} />
);
const App = () => {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={ref}
      tone="danger"
      aria-label="delete"
      disabled
      onClick={(event) => event.currentTarget.blur()}
    >
      x
    </Button>
  );
};
const wrong = <Button href="/x">link</Button>;
```

```text
line 19: Type '{ children: string; href: string; }' is not assignable to type 'IntrinsicAttributes & ClassAttributes<HTMLButtonElement> & ButtonHTMLAttributes<HTMLButtonElement> & { ...; }'.
```

Перевизначити атрибут — спершу прибрати: `Omit<ComponentProps<"input">, "onChange"> & { onChange: (value: string) => void }`.

## 4. Хуки

```tsx
type User = { id: number; name: string };
const App = () => {
  const [count, setCount] = useState(0);
  const [user, setUser] = useState<User | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  setCount((n) => n + 1);
  setTags((old) => [...old, "tea"]);
  input.current?.focus();
  timer.current = window.setTimeout(() => {}, 0);
  setCount("1");
  return user.name;
};
```

```text
line 12: Argument of type 'string' is not assignable to parameter of type 'SetStateAction<number>'.
line 13: 'user' is possibly 'null'.
```

- Початкове значення вже все каже — тип не пишіть.
- Пишіть його, коли початок **бідніший** за майбутнє: `null`, `[]`, `"idle"`.
- `useState([])` дав би `never[]` і помилку під час додавання.
- `useRef` вимагає аргумента: `useRef<HTMLInputElement>(null)`.

## 5. Події

В обробнику **на місці** тип виводиться. Окремій функції — підказати:

```tsx
const App = () => {
  const [value, setValue] = useState("");
  const change = (event: ChangeEvent<HTMLInputElement>) => setValue(event.target.value);
  const press = (event: KeyboardEvent<HTMLInputElement>) => event.key === "Enter" && setValue("");
  return (
    <>
      <input value={value} onChange={change} onKeyDown={press} />
      <div onClick={(event) => event.target.value} />
    </>
  );
};
```

```text
line 8: Property 'value' does not exist on type 'EventTarget'.
```

Помилка слушна: `target` — будь-який вузол усередині. Свій вузол — `currentTarget`. Ще простіше — тип усього обробника: `const change: ComponentProps<"input">["onChange"] = (event) => …`.

## 6. Стан, у якому не помилитися

Об'єднання з позначкою прибирає неможливе й змушує перевірити:

```tsx
type State =
  { status: "loading" } | { status: "error"; message: string } | { status: "done"; data: string[] };
const List = ({ state }: { state: State }) => {
  if (state.status === "loading") return <p>…</p>;
  if (state.status === "error") return <p>{state.message}</p>;
  return <p>{state.data.length}</p>;
};
const Careless = ({ state }: { state: State }) => <p>{state.data.length}</p>;
const impossible: State = { status: "loading", data: [] };
```

```text
line 8: Property 'data' does not exist on type 'State'.
line 9: Object literal may only specify known properties, and 'data' does not exist in type '{ status: "loading"; }'.
```

Те саме для подій редуктора — і вичерпність перевіряється сама:

```tsx
type Event = { type: "add"; id: string } | { type: "clear" } | { type: "rename"; id: string; name: string };
const reducer = (state: string[], event: Event): string[] => {
  switch (event.type) {
    case "add":
      return [...state, event.id];
    case "clear":
      return [];
    default: {
      const missing: never = event;
      return missing;
    }
  }
};
```

```text
line 9: Type '{ type: "rename"; id: string; name: string; }' is not assignable to type 'never'.
```

Забули `rename` — помилка вказала, де саме.

## 7. Пропси, що залежать один від одного

```tsx
type LinkProps = { href: string; onClick?: never };
type ActionProps = { onClick: () => void; href?: never };
type Props = { children: ReactNode } & (LinkProps | ActionProps);
const Item = (props: Props) =>
  props.href !== undefined ? (
    <a href={props.href}>{props.children}</a>
  ) : (
    <button onClick={props.onClick}>{props.children}</button>
  );
const link = <Item href="/">home</Item>;
const both = (
  <Item href="/" onClick={() => {}}>
    home
  </Item>
);
```

```text
line 12: Type '{ children: string; href: string; onClick: () => void; }' is not assignable to type 'IntrinsicAttributes & Props'.
```

## 8. Загальні компоненти

```tsx
type ListProps<T> = {
  items: readonly T[];
  keyOf: (item: T) => string | number;
  children: (item: T) => ReactNode;
};
const List = <T,>({ items, keyOf, children }: ListProps<T>) => (
  <ul>
    {items.map((item) => (
      <li key={keyOf(item)}>{children(item)}</li>
    ))}
  </ul>
);
const goods = [{ sku: "t1", price: 50 }];
const ok = (
  <List items={goods} keyOf={(item) => item.sku}>
    {(item) => item.price.toFixed(2)}
  </List>
);
const wrong = (
  <List items={goods} keyOf={(item) => item.id}>
    {(item) => item.price}
  </List>
);
```

```text
line 20: Property 'id' does not exist on type '{ sku: string; price: number; }'.
```

Кома в `<T,>` — щоб `.tsx` не сплутав його з тегом.

## 9. Контекст

```tsx
type Session = { user: string; logout: () => void };
const SessionContext = createContext<Session | null>(null);
const useSession = () => {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs <SessionContext>");
  return session;
};
const Name = () => <b>{useSession().user}</b>;
const Unsafe = () => <b>{useContext(SessionContext).user}</b>;
```

```text
line 9: Object is possibly 'null'.
```

Перевірка в одному місці — і `null` більше ніде не заважає.

## 10. Дані ззовні

TypeScript не бачить, що надішле сервер. `await response.json()` — це `any`, і перевірки тихо зникають. Перевіряйте **під час виконання** схемою (Zod, Valibot) і виводьте тип із неї — або генеруйте типи з опису API.

```tsx
type User = { id: number; name: string };
const isUser = (value: unknown): value is User =>
  typeof value === "object" &&
  value !== null &&
  "id" in value &&
  typeof value.id === "number" &&
  "name" in value &&
  typeof value.name === "string";
const load = async (id: number): Promise<User> => {
  const data: unknown = await (await fetch(`/users/${id}`)).json();
  if (!isUser(data)) throw new Error("unexpected answer");
  return data;
};
```

## Кілька способів зрозуміти

**1. Як форма розетки.** Не та вилка — не ввімкнете. Дізнаєтеся одразу, а не з диму.

**2. Як документація, що не бреше.** Тип пропсів — перше, що читають, і єдине, що не застаріє.

### Ключовий приклад: поле вибору — трьома способами

```tsx
type Size = "s" | "m" | "l";

const Loose = ({ options, onPick }: { options: any[]; onPick: (value: any) => void }) => (
  <>
    {options.map((option) => (
      <button key={option} onClick={() => onPick(option)}>
        {option}
      </button>
    ))}
  </>
);
const Fixed = ({ options, onPick }: { options: string[]; onPick: (value: string) => void }) => (
  <>
    {options.map((option) => (
      <button key={option} onClick={() => onPick(option)}>
        {option}
      </button>
    ))}
  </>
);
const Generic = <T extends string>({
  options,
  onPick,
}: {
  options: readonly T[];
  onPick: (value: T) => void;
}) => (
  <>
    {options.map((option) => (
      <button key={option} onClick={() => onPick(option)}>
        {option}
      </button>
    ))}
  </>
);

const App = () => {
  const [size, setSize] = useState<Size>("m");
  const sizes: Size[] = ["s", "m", "l"];
  return (
    <>
      <Loose options={["xxl"]} onPick={setSize} />
      <Fixed options={sizes} onPick={setSize} />
      <Generic options={sizes} onPick={setSize} />
      <Generic options={["xxl"]} onPick={setSize} />
      {size}
    </>
  );
};
```

```text
line 43: Type 'Dispatch<SetStateAction<Size>>' is not assignable to type '(value: string) => void'.
line 45: Type 'Dispatch<SetStateAction<Size>>' is not assignable to type '(value: "xxl") => void'.
```

- **`any`** — компілятор мовчить, а в стан потрапить `"xxl"`.
- **`string`** — не пускає навіть правильного вжитку: `setSize` не приймає довільного рядка.
- **Загальний** ✓ — правильне проходить, хибне спинено.

**Урок:** `any` не розв'язує суперечності, а ховає її. Коли тип «заважає», спитайте, що саме він намагається сказати.

### Передбачте

1. `useState(null)` і потім `set(user)`. 2. Чи перевіряє TypeScript пропси під час роботи? 3. `event.target.value` у `onChange` поля.

*Міркування:* 1 — помилка: тип `null`. 2 — ні, типи зникають під час збірки. 3 — `string`, навіть для `type="number"`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `any`, `as User` для відповіді сервера | помилка сплине далеко | перевірка схемою |
| `useState([])` | `never[]` | `useState<Item[]>([])` |
| `user!.name` | впаде, коли `null` | перевірити |
| `React.FC` за звичкою | зайве | тип параметра |
| `Function`, `object`, `{}` | майже нічого не перевіряють | точна форма |
| п'ять необов'язкових пропсів | суперечливі поєднання | об'єднання |

## Шпаргалка

```tsx
ReactNode                         що малюється
ComponentProps<"button">          пропси тега;  ComponentProps<typeof Card> — компонента
useState<User | null>(null)       useRef<HTMLInputElement>(null)
ChangeEvent<HTMLInputElement>     currentTarget — свій вузол
<T,>({ items }: Props<T>) => …    загальний компонент
type State = { status: "a" } | { status: "b"; data: D }
```

## Задачі для закріплення

### Рівень 1. Типи

**1.** Опишіть пропси: обов'язковий `name`, необов'язковий `age`, подія `onSave` з об'єктом.

**2.** Який тип у `set`, якщо `const [x, set] = useState("a")`?

**3.** `useState([])`, далі `set(["a"])` — помилка. Чому?

**4.** Тип для пропса `icon`, якщо передають `<Icon />`? А якщо сам `Icon`?

**5.** Дістаньте тип пропсів із чужого компонента, що їх не експортує.

### Рівень 2. Форми

**6.** `onChange`, що віддає одразу рядок.

```jsx
type Props = Omit<React.ComponentProps<"input">, "onChange"> & { onChange: (v: string) => void };
const Input = ({ onChange, ...rest }: Props) => (
  <input {...rest} onChange={(e) => onChange(e.target.value)} />
);
await render(<Input onChange={(v) => console.log(v.toUpperCase())} />);
await type("tea");
```

**7.** Пропси: або `isLoading: true`, або `data`.

**8.** Типізуйте `FormData` зі словом: чому `data.get("age")` — не число?

**9.** Доведіть вичерпність вигляду для трьох статусів без `switch`.

**10.** Кортеж із власного хука: чому `const [on, toggle] = useToggle()` дає об'єднання типів?

### Рівень 3. Міркування

**11.** Чи робити тип пропсів окремим файлом?

**12.** `strict: false` у старому проєкті. Як увімкнути?

**13.** Навіщо схема, якщо типи API вже згенеровано?

### Відповіді

1. `type Props = { name: string; age?: number; onSave: (user: { name: string; age?: number }) => void };`

2. `Dispatch<SetStateAction<string>>`: приймає рядок або функцію `(old: string) => string`. Для пропса зазвичай досить простішого `(value: string) => void`.

3. З порожнього масиву виведено `never[]`: у ньому не може бути елементів. `useState<string[]>([])`.

4. `ReactNode`; `ComponentType<{ size?: number }>` або `ElementType`.

5. `type CardProps = ComponentProps<typeof Card>;`

6. `TEA`

7. `type Props = { isLoading: true; data?: never } | { isLoading?: false; data: Item[] };`

8. `get` повертає `FormDataEntryValue | null` — рядок, файл або нічого. Перетворіть і перевірте: `Number(data.get("age"))`.

9. `const views = { … } satisfies Record<Status, ReactNode>;` Новий статус без вигляду — помилка збірки.

10. Масив без підказки — `(boolean | (() => void))[]`. Додайте `as const` до `return [on, toggle]`.

11. Ні, доки ним користується один компонент. Поруч його легше читати й змінювати разом із кодом.

12. По одному прапорцю або по теках; спершу `strictNullChecks` — він знаходить найбільше справжніх помилок. Докладно — [tsconfig-and-strict.md](../typescript/tsconfig-and-strict.md).

13. Генерований тип каже, що сервер **обіцяє**. Схема перевіряє, що він **надіслав**. Для свого сервера часто досить типів, для чужого — потрібне друге.
