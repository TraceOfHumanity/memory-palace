# `useOptimistic`: показати раніше, ніж станеться

Натиснули серце — воно має почервоніти **зараз**, а не за пів секунди, коли відповість сервер. Майже завжди сервер скаже «так». Отже, покажімо очікуване, а якщо помилилися — повернемо як було.

```js
const [shown, addOptimistic] = useOptimistic(real, update);
```

Головне: `shown` — **тимчасова накидка** на справжнє значення. Вона живе, поки триває дія, а потім зникає сама. Відкочувати вручну не треба.

Пов'язані нотатки: [12-useTransition.md](12-useTransition.md), [15-useActionState.md](15-useActionState.md), [03-useReducer.md](03-useReducer.md).

## 1. Життя однієї вподобайки

```jsx
const send = async (liked, fails) => {
  await sleep(100);
  if (fails) throw new Error("offline");
  return liked;
};
const Like = ({ fails }) => {
  const [liked, setLiked] = useState(false);
  const [shown, setShown] = useOptimistic(liked);
  const toggle = () =>
    startTransition(async () => {
      setShown(!shown);
      try {
        const saved = await send(!shown, fails);
        startTransition(() => setLiked(saved));
      } catch (error) {
        console.log("  error:", error.message);
      }
    });
  return <button onClick={toggle}>{shown ? "red" : "grey"}</button>;
};
for (const fails of [false, true]) {
  console.log(fails ? "server fails" : "server agrees");
  await render(<Like key={fails} fails={fails} />);
  await click("grey");
  console.log("  at once:", text());
  await sleep(150);
  console.log("  later:", text());
}
```

```text
server agrees
  at once: red
  later: red
server fails
  at once: red
  error: offline
  later: grey
```

- `setShown` спрацював **негайно**, хоча ми всередині переходу, де все інше чекає.
- Коли дія закінчилася, накидку знято й видно `liked`. Успіх — воно вже `true`. Невдача — лишилося `false`: **відкіт сам собою**.

## 2. Друга функція: як накласти

Для списків накидка — не значення, а **правка**:

```jsx
const Chat = () => {
  const [messages, setMessages] = useState(["hi"]);
  const [shown, addShown] = useOptimistic(messages, (list, text) => [...list, `${text} (sending)`]);
  const send = async (data) => {
    const message = data.get("message");
    addShown(message);
    await sleep(100);
    startTransition(() => setMessages((old) => [...old, message]));
  };
  return (
    <form action={send}>
      <output>{shown.join(" / ")}</output>
      <input name="message" />
      <button>send</button>
    </form>
  );
};
await render(<Chat />);
await type("tea?");
await click("send");
console.log($("output").textContent);
await sleep(150);
console.log($("output").textContent);
```

```text
hi / tea? (sending)
hi / tea?
```

`(поточне, правка) → показане` — знову редуктор. Він має бути чистим: React викликає його, коли змінюється **справжнє** значення, щоб накласти ті самі правки заново.

## 3. Справжнє змінилося під накидкою

Поки ваше повідомлення летить, прийшло чуже. Правка-функція правильно ляже зверху:

```jsx
let receive;
const Chat = () => {
  const [messages, setMessages] = useState(["hi"]);
  receive = (text) => setMessages((old) => [...old, text]);
  const [asFunction, add] = useOptimistic(messages, (list, text) => [...list, text]);
  const [asValue, set] = useOptimistic(messages);
  const send = () =>
    startTransition(async () => {
      add("mine");
      set([...messages, "mine"]);
      await sleep(150);
    });
  return (
    <>
      <output>{`function: ${asFunction} | value: ${asValue}`}</output>
      <button onClick={send}>send</button>
    </>
  );
};
await render(<Chat />);
await click("send");
receive("theirs");
await settle();
console.log($("output").textContent);
```

```text
function: hi,theirs,mine | value: hi,mine
```

Готове значення сховало чуже повідомлення. Правило те саме, що й для `setState`: залежить від попереднього — передавайте **дію**, а не результат.

## 4. Лише всередині дії

Накидка живе, поки триває перехід. Без нього нема чому її тримати:

```jsx
const App = () => {
  const [shown, setShown] = useOptimistic("real");
  return <button onClick={() => setShown("guess")}>{shown}</button>;
};
await render(<App />);
await click("real");
console.log(text());
```

```text
error: An optimistic state update occurred outside a transition or action. To fix, move the update to an action, or wrap with startTransition.
real
```

`<form action>`, `startTransition(async …)`, `useActionState` — усе це дії.

## 5. Тимчасовий номер

Новому елементу потрібен `key`, а справжній `id` дасть сервер. Створіть номер **на клієнті** й надішліть його: тоді ключ не зміниться, і React не перестворить елемент (не блимне, не втратить фокус):

```jsx
const Tasks = ({ keep }) => {
  const [tasks, setTasks] = useState([]);
  const [shown, add] = useOptimistic(tasks, (list, task) => [...list, task]);
  const create = () =>
    startTransition(async () => {
      const task = { id: "client-1", text: "tea" };
      add(task);
      await sleep(80);
      const saved = keep ? task : { ...task, id: "server-9" };
      startTransition(() => setTasks((old) => [...old, saved]));
    });
  return (
    <>
      <ul>
        {shown.map((task) => (
          <li key={task.id}>{task.text}</li>
        ))}
      </ul>
      <button onClick={create}>create</button>
    </>
  );
};
for (const keep of [false, true]) {
  await render(<Tasks key={keep} keep={keep} />);
  await click("create");
  const before = $("li");
  await sleep(130);
  console.log(keep ? "client id:" : "server id:", "same element:", before === $("li"));
}
```

```text
server id: same element: false
client id: same element: true
```

## 6. Коли не слід

- **Гроші, видалення назавжди, бронювання місця** — помилкове «готово» дорожче за очікування.
- **Результат непередбачуваний** — ціна з податком, відповідь помічника: нема чого показати наперед.
- **Часті відмови** — інтерфейс смикатиметься.

І завжди: показати, що це ще не остаточно (притушити, «надсилається»), і **сказати про невдачу**. Мовчазний відкіт спантеличує: «я ж натискав!».

## Кілька способів зрозуміти

**1. Як калька на карті.** Справжня карта внизу, на кальці — олівцем задумане. Дію завершено — кальку знімають. Якщо збудували, лінія вже є на самій карті.

**2. Як відповідь офіціанта «вже несу».** Страви ще немає, але ви спокійні. Не вийшло — він мусить повернутися й сказати.

**3. Як гілка з накладеними правками.** `показане = правки поверх справжнього`. Основа оновилася — правки перенакладено.

### Ключовий приклад: вподобайка — трьома способами

Спроба вдала, а потім — невдала; тим часом хтось інший теж вподобав.

```jsx
const check = async (App) => {
  let others;
  const server = async (fails) => {
    await sleep(120);
    if (fails) throw new Error("offline");
  };
  const story = [];
  await render(<App key={App.name} server={server} expose={(set) => (others = set)} />);
  await click("like");
  story.push($("output").textContent);
  await sleep(170);
  story.push($("output").textContent);
  await click("fail");
  others((n) => n + 100);
  await settle();
  story.push($("output").textContent);
  await sleep(170);
  story.push($("output").textContent);
  console.log(App.name.padEnd(8), story.join(" → "));
};
const View = ({ count, like }) => (
  <>
    <output>{count}</output>
    <button onClick={() => like(false)}>like</button>
    <button onClick={() => like(true)}>fail</button>
  </>
);

const Waiting = ({ server, expose }) => {
  const [count, setCount] = useState(5);
  expose(setCount);
  const like = async (fails) => {
    try {
      await server(fails);
      setCount((n) => n + 1);
    } catch {}
  };
  return <View count={count} like={like} />;
};
await check(Waiting);

const ByHand = ({ server, expose }) => {
  const [count, setCount] = useState(5);
  expose(setCount);
  const like = async (fails) => {
    const before = count;
    setCount(count + 1);
    try {
      await server(fails);
    } catch {
      setCount(before);
    }
  };
  return <View count={count} like={like} />;
};
await check(ByHand);

const Overlay = ({ server, expose }) => {
  const [count, setCount] = useState(5);
  expose(setCount);
  const [shown, add] = useOptimistic(count, (n, by) => n + by);
  const like = (fails) =>
    startTransition(async () => {
      add(1);
      try {
        await server(fails);
        startTransition(() => setCount((n) => n + 1));
      } catch {}
    });
  return <View count={shown} like={like} />;
};
await check(Overlay);
```

```text
Waiting  5 → 6 → 106 → 106
ByHand   6 → 6 → 107 → 6
Overlay  6 → 6 → 107 → 106
```

- **Чекати** ✓ — правильно, але кнопка здається мертвою.
- **Відкіт власноруч** — повернув `6`, **стерши сто чужих** вподобайок: запам'ятований знімок застарів.
- **Накидка** ✓ — одразу, правильно й без коду відкоту.

**Урок:** «зберегти старе, а потім повернути» небезпечне всюди, де хтось інший міг змінити значення. Краще не чіпати справжнього взагалі.

### Передбачте

1. Дія скінчилася, а справжнє значення не змінили. Що видно? 2. Дві вподобайки поспіль із `add(1)` — що показано? 3. Чи збережеться накидка після перезавантаження сторінки?

*Міркування:* 1 — старе справжнє. 2 — на два більше: правки складаються. 3 — ні.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| виклик поза дією | блимне й зникне, попередження | `startTransition` або `action` |
| забути оновити справжнє | «відкотиться» після успіху | `setReal` наприкінці |
| `setReal` після `await` без переходу | може блимнути проміжне | `startTransition` |
| готове значення замість правки | губляться чужі зміни | функція `(current, change)` |
| мовчазна невдача | незрозуміло, що сталося | повідомлення |
| новий `id` від сервера як `key` | елемент перестворено | номер із клієнта |

## Шпаргалка

```js
const [shown, add] = useOptimistic(real, (current, change) => next);
startTransition(async () => {
  add(change);                            видно негайно
  await save(change);
  startTransition(() => setReal(…));      справжнє
});                                       кінець дії → накидку знято
невдача = не оновлювати справжнє;   відкіт сам
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що видно під час і після дії без оновлення справжнього?

```jsx
const A = () => {
  const [s, set] = useOptimistic("real");
  return (
    <button
      onClick={() =>
        startTransition(async () => {
          set("guess");
          await sleep(100);
        })
      }
    >
      {s}
    </button>
  );
};
await render(<A />);
await click("real");
const a = text();
await sleep(150);
console.log(a, text());
```

**2.** Дві правки поспіль.

```jsx
const A = () => {
  const [n, set] = useState(1);
  const [s, add] = useOptimistic(n, (x, by) => x + by);
  return (
    <button
      onClick={() =>
        startTransition(async () => {
          add(1);
          add(10);
          await sleep(100);
        })
      }
    >{`s${s}`}</button>
  );
};
await render(<A />);
await click("s1");
console.log(text());
```

**3.** Оптимістичне видалення.

```jsx
const A = () => {
  const [l, set] = useState(["a", "b", "c"]);
  const [s, drop] = useOptimistic(l, (x, k) => x.filter((y) => y !== k));
  return (
    <>
      <output>{s.join()}</output>
      <button
        onClick={() =>
          startTransition(async () => {
            drop("b");
            await sleep(80);
            startTransition(() => set((x) => x.filter((y) => y !== "b")));
          })
        }
      >
        del
      </button>
    </>
  );
};
await render(<A />);
await click("del");
const a = $("output").textContent;
await sleep(130);
console.log(a, $("output").textContent);
```

**4.** Позначте елемент як «надсилається».

```jsx
const A = () => {
  const [l] = useState([{ t: "a" }]);
  const [s, add] = useOptimistic(l, (x, t) => [...x, { t, sending: true }]);
  return (
    <form
      action={async (d) => {
        add(d.get("t"));
        await sleep(100);
      }}
    >
      <input name="t" />
      <button>go</button>
      <output>{s.map((m) => m.t + (m.sending ? "…" : "")).join(" ")}</output>
    </form>
  );
};
await render(<A />);
await type("b");
await click("go");
console.log($("output").textContent);
```

### Рівень 2. Поєднання

**5.** З `useActionState`: стан — справжнє, накидка — очікуване.

```jsx
const A = () => {
  const [n, act] = useActionState(async (n, by) => {
    await sleep(100);
    return n + by;
  }, 0);
  const [s, add] = useOptimistic(n, (x, by) => x + by);
  return (
    <button
      onClick={() =>
        startTransition(() => {
          add(1);
          act(1);
        })
      }
    >{`s${s}`}</button>
  );
};
await render(<A />);
await click("s0");
await click("s1");
const a = text();
await sleep(300);
console.log(a, text());
```

**6.** Справжнє — пропс. Чи працює хук?

```jsx
let saved = 1;
const Child = ({ n, onSave }) => {
  const [s, set] = useOptimistic(n);
  return (
    <button
      onClick={() =>
        startTransition(async () => {
          set(n + 1);
          await onSave(n + 1);
        })
      }
    >{`s${s}`}</button>
  );
};
const P = () => {
  const [n, set] = useState(1);
  return (
    <Child
      n={n}
      onSave={async (x) => {
        await sleep(80);
        startTransition(() => set(x));
      }}
    />
  );
};
await render(<P />);
await click("s1");
const a = text();
await sleep(130);
console.log(a, text());
```

**7.** Повідомлення про невдачу разом із відкотом.

```jsx
const A = () => {
  const [on] = useState(false);
  const [s, set] = useOptimistic(on);
  const [err, setErr] = useState("");
  return (
    <>
      <button
        onClick={() =>
          startTransition(async () => {
            setErr("");
            set(true);
            await sleep(50);
            startTransition(() => setErr("could not save"));
          })
        }
      >
        {String(s)}
      </button>
      <output>{err}</output>
    </>
  );
};
await render(<A />);
await click("false");
await sleep(100);
console.log(text());
```

### Рівень 3. Міркування

**8.** Чому накидку не можна зробити звичайним `useState`?

**9.** Кнопку «вподобати» натиснули п'ять разів поспіль. Що надсилати?

**10.** Оплата: чому не оптимістично?

**11.** Сервер повернув не те, що очікували (обрізав текст). Що побачить користувач?

### Відповіді

1. `guess real`

2. `s12`

3. `a,c a,c`

4. `a b…`

5. `s2 s2`

6. `s2 s2`

   Так, це звичайний випадок: дані належать батькові або серверу.

7. `falsecould not save`

8. `set…` усередині переходу чекає на його завершення, тож показало б **після** відповіді. А поза переходом треба самому стежити, коли й до чого відкотити.

9. Кінцевий бажаний стан (`liked: true`), а не «перемкнути»: тоді повтор чи зміна порядку не зіпсує результату. Проміжні запити можна скасувати.

10. Відмова ймовірна й важлива, а хибне «сплачено» шкодить довірі. Покажіть чесне «обробляємо».

11. Після завершення дії — справжнє, тобто обрізане. Накидка не змагається з правдою. Щоб стрибок не дивував, перевірте обмеження на клієнті заздалегідь.
