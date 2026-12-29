# Vue і TypeScript: договір, перевірений збирачем

У `<script setup lang="ts">` типи виводяться майже самі: `ref(0)` — число, `computed` — те, що повертає. Руками описують межі: пропси, події, порожні початкові значення, ключі `provide`. Решту робить інструмент.

Пов'язані нотатки: [13-props-and-emits.md](composition/13-props-and-emits.md), [12-typescript.md](../react-js/12-typescript.md), [TypeScript — зміст](../typescript/TypeScript%20—%20зміст.md).

## 1. Інструменти

Звичайний `tsc` файлів `.vue` не розуміє — перевіряє **`vue-tsc`**, він бачить і шаблон. Vite лише **прибирає** типи й помилок не покаже, тож `vue-tsc --noEmit` — окремий крок у CI. У редакторі — розширення Vue (Official).

Нижче — вміст `<script setup lang="ts">`; під ним повідомлення з номером рядка.

## 2. Стан

```ts
type User = { id: number; name: string };
const count = ref(0);
const user = ref<User | null>(null);
const tags = ref<string[]>([]);
const input = useTemplateRef<HTMLInputElement>("input");
const double = computed(() => count.value * 2);
tags.value.push("tea");
input.value?.focus();
count.value = "1";
user.value.name;
double.value.toUpperCase();
```

```text
line 9: Type 'string' is not assignable to type 'number'.
line 10: 'user.value' is possibly 'null'.
line 11: Property 'toUpperCase' does not exist on type 'number'.
```

- Початкове значення вже каже тип — не пишіть його.
- Пишіть, коли початок **бідніший**: `null`, `[]`, `"idle"`.
- `ref([])` без типу — `never[]`.
- Тип самої коробки — `Ref<number>`; лише для читання — `ComputedRef<number>`, `Readonly<Ref<number>>`.

## 3. Пропси

```ts
type Props = {
  title: string;
  count?: number;
  tone?: "plain" | "loud";
  tags?: string[];
};
const { title, count = 1, tone = "plain", tags = [] } = defineProps<Props>();
title.toUpperCase();
count.toFixed();
tags.map((tag) => tag.trim());
if (tone === "red") console.log(tone);
```

```text
line 11: This comparison appears to be unintentional because the types '"plain" | "loud"' and '"red"' have no overlap.
```

Із типу збирач сам робить перевірку **під час роботи**. Тип можна імпортувати з іншого файла. Без деструктуризації типові значення дає `withDefaults(defineProps<Props>(), { tags: () => [] })`.

Або об'єктом, а складний тип — `PropType`:

```ts
type User = { id: number; name: string };
const props = defineProps({
  user: { type: Object as PropType<User>, required: true },
  count: { type: Number, default: 0 },
});
props.user.name.trim();
props.user.age;
```

```text
line 7: Property 'age' does not exist on type 'User'.
```

## 4. Події, модель, слоти

```ts
const emit = defineEmits<{
  save: [id: number, draft: boolean];
  close: [];
}>();
emit("save", 1, true);
emit("close");
emit("save", "1", true);
emit("remove");
```

```text
line 7: Argument of type 'string' is not assignable to parameter of type 'number'.
line 8: Argument of type '"remove"' is not assignable to parameter of type '"close"'.
```

```ts
const model = defineModel<string>({ required: true });
const page = defineModel<number>("page", { default: 1 });
model.value = "tea";
page.value++;
model.value = 5;
defineSlots<{ default(props: { item: string }): unknown }>();
```

```text
line 5: Type 'number' is not assignable to type 'string'.
```

## 5. Обробники

У шаблоні тип події виводиться. Окремій функції — підказати:

```ts
const value = ref("");
const change = (event: Event) => {
  value.value = (event.target as HTMLInputElement).value;
};
const press = (event: KeyboardEvent) => event.key === "Enter" && (value.value = "");
const wrong = (event: Event) => event.target.value;
```

```text
line 6: 'event.target' is possibly 'null'.
line 6: Property 'value' does not exist on type 'EventTarget'.
```

`v-model` позбавляє від цього зовсім. Де можна — `currentTarget`, а не `target`.

## 6. Стан без неможливого

```ts
type State =
  { status: "loading" } | { status: "error"; message: string } | { status: "done"; data: string[] };
const state = ref<State>({ status: "loading" });
const text = computed(() => {
  switch (state.value.status) {
    case "loading":
      return "…";
    case "error":
      return state.value.message;
    case "done":
      return state.value.data.join();
  }
});
text.value.trim();
state.value = { status: "done" };
state.value.data;
```

```text
line 15: Type '{ status: "done"; }' is not assignable to type 'State | { status: "loading"; } | { status: "error"; message: string; } | { status: "done"; data: string[]; }'.
line 16: Property 'data' does not exist on type '{ status: "loading"; } | { status: "error"; message: string; } | { status: "done"; data: string[]; }'.
```

У шаблоні `v-if="state.status === 'error'"` теж звужує тип.

## 7. Загальний компонент

```vue
<script setup lang="ts" generic="T extends { id: number }">
const { items } = defineProps<{ items: T[] }>();
const emit = defineEmits<{ pick: [item: T] }>();
defineSlots<{ default(props: { item: T }): unknown }>();
</script>

<template>
  <button v-for="item in items" :key="item.id" @click="emit('pick', item)"><slot :item="item" /></button>
</template>
```

Батько передав товари — у слоті `item` теж товар, з усіма полями.

## 8. Composable

```ts
const useFetch = <T, I>(source: MaybeRefOrGetter<I>, load: (input: I) => Promise<T>) => {
  const data = shallowRef<T | null>(null);
  watchEffect(async () => {
    data.value = await load(toValue(source));
  });
  return { data };
};
const id = ref(1);
const { data } = useFetch(id, async (value) => ({ name: `user ${value.toFixed()}` }));
useFetch(
  () => id.value + 1,
  async (value) => value,
);
data.value?.name.trim();
data.value.name;
```

```text
line 15: 'data.value' is possibly 'null'.
```

`MaybeRefOrGetter<T>` — «значення, `ref` або геттер».

## 9. `provide`, маршрути, глобальне

```ts
type Cart = { items: Readonly<Ref<string[]>>; add: (name: string) => void };
const CartKey: InjectionKey<Cart> = Symbol("cart");
const useCart = () => {
  const cart = inject(CartKey);
  if (!cart) throw new Error("no cart");
  return cart;
};
useCart().add("tea");
useCart().add(5);
```

```text
line 9: Argument of type 'number' is not assignable to parameter of type 'string'.
```

- `route.params.id` — `string | string[]`; з маршрутами з файлів тип точний.
- `meta` маршруту — розширити `RouteMeta` у `declare module "vue-router"`.
- `$t` і подібне — `ComponentCustomProperties` у `declare module "vue"`.
- Тип компонента: `InstanceType<typeof Modal>` або, для загальних, `ComponentExposed` з `vue-component-type-helpers`.

## 10. Дані ззовні

`await response.json()` — `any`: перевірка тихо зникає. Схема (Zod, Valibot) перевіряє **під час роботи** й дає тип:

```ts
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

**1. Креслення вилки й розетки.** Пропси — розетка, батько — вилка. Не та форма — видно до ввімкнення.

**2. Типи всередині виводяться, на межах — оголошуються.** Внутрішнє ніхто чужий не вживає, межу — всі.

### Ключовий приклад: composable приймає id — трьома способами

```ts
const byNumber = (id: number) => computed(() => `user ${id}`);
const byRef = (id: Ref<number>) => computed(() => `user ${id.value}`);
const byAny = (id: MaybeRefOrGetter<number>) => computed(() => `user ${toValue(id).toFixed()}`);
const props = defineProps<{ id: number }>();
const local = ref(1);
byNumber(props.id);
byNumber(local);
byRef(local);
byRef(() => props.id);
byAny(5);
byAny(local);
byAny(() => props.id);
byAny("5");
```

```text
line 7: Argument of type 'Ref<number, number>' is not assignable to parameter of type 'number'.
line 9: Argument of type '() => number' is not assignable to parameter of type 'Ref<number, number>'.
line 13: Argument of type 'string' is not assignable to parameter of type 'MaybeRefOrGetter<number>'.
```

- **Число** — компілятор задоволений, а зв'язок утрачено: типи цього **не бачать**.
- **`Ref`** — геттер доведеться загортати.
- **`MaybeRefOrGetter`** ✓ — усе правильне проходить, хибне спинено.

**Урок:** тип може підказати, що функція **хоче живе**. Він не скаже, що ви передали мертве.

### Передбачте

1. `const n = ref<number>()`. 2. Чи впаде збірка Vite через помилку типу? 3. `defineProps<Props>()`, де `Props` імпортовано.

*Міркування:* 1 — `Ref<number | undefined>`. 2 — ні: потрібен `vue-tsc`. 3 — працює для більшості простих типів.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `ref([])` | `never[]` | `ref<Item[]>([])` |
| лише `vite build` у CI | помилки типів проходять | `vue-tsc --noEmit` |
| `as User` на відповідь | помилка далеко | схема |
| `reactive<User>({} as User)` | обман | `ref<User \| null>(null)` |
| `any` у подіях | мовчить | `defineEmits<{ … }>` |

## Шпаргалка

```text
defineProps<{ a: string; b?: number }>()      defineEmits<{ save: [id: number] }>()
defineModel<string>()      defineSlots<{ default(p: { item: T }): unknown }>()
ref<User | null>(null)     useTemplateRef<HTMLInputElement>("x")
Ref<T> · ComputedRef<T> · MaybeRefOrGetter<T> · InjectionKey<T> · PropType<T>
<script setup lang="ts" generic="T extends { id: number }">
```

## Задачі для закріплення

### Рівень 1

**1.** Тип для `const user = ref(null)`, куди потім кладуть користувача?

**2.** Опишіть події: `change` з рядком, `close` без нічого.

**3.** Необов'язковий пропс із типовим значенням: який тип усередині?

**4.** Як типізувати вузол `<canvas>`?

**5.** Що поверне `computed(() => list.value.find(…))`?

### Рівень 2

**6.** Пропси: або `href`, або `onClick`.

**7.** Сховище Pinia: де писати типи?

**8.** Тип того, що відкрив `<Modal>` через `defineExpose`.

**9.** Доведіть, що вигляд є для кожного статусу.

### Рівень 3

**10.** Чому `useUser(props.id)` не є помилкою типів, хоч і не оновлюється?

**11.** Старий проєкт на JavaScript. З чого почати?

### Відповіді

1. `ref<User | null>(null)`. Інакше виведеться `Ref<null>`, і присвоїти користувача не вийде.

2. `defineEmits<{ change: [value: string]; close: [] }>()`

3. `const { count = 1 } = defineProps<{ count?: number }>()` — усередині просто `number`.

4. `const canvas = useTemplateRef<HTMLCanvasElement>("canvas")`; значення — `HTMLCanvasElement | null`. Для статичних `ref` інструмент виведе й сам.

5. `ComputedRef<Item | undefined>`: `find` може не знайти.

6. `defineProps<{ label: string } & ({ href: string } | { href?: never; kind: "button" })>()`. Події в пропсах не описують: для них `defineEmits`.

7. Майже ніде: функціональний стиль виводить усе. Лише порожні початки: `ref<CartItem[]>([])`.

8. `const modal = useTemplateRef<InstanceType<typeof Modal>>("modal")`, далі `modal.value?.open()`.

9. `const views = { loading: Spinner, error: Failure, done: List } satisfies Record<Status, Component>`: новий статус без вигляду — помилка.

10. Для TypeScript `props.id` — просто число, а реактивність — властивість **місця читання**, не типу. Допоможуть лінтер і параметр, що приймає лише геттер.

11. `allowJs`, `checkJs` вимкнено; нові файли — `lang="ts"`; спершу типи даних API і сховищ, бо вони розходяться всюди; суворість підвищувати по теках.
