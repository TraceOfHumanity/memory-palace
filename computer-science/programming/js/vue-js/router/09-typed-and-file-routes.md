# Типи й маршрути з файлів

`{ name: "good", params: { Id: 7 } }` — дві одруківки, жодного попередження, біла сторінка у відвідувача. Назва маршруту й параметри — рядки, розкидані по всьому застосунку, і JavaScript про їхній зв'язок не здогадується. TypeScript може, якщо йому розповісти таблицю. А ще краще — щоб таблицю й типи складала машина, дивлячись на файли.

Пов'язані нотатки: [02-route-matching.md](02-route-matching.md), [06-url-state.md](06-url-state.md), [13-vue-typescript.md](../13-vue-typescript.md), [[TypeScript — зміст]], [[Vue Router — зміст]].

---

## 1. Що TypeScript знає без допомоги

```ts
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";

const routes: RouteRecordRaw[] = [{ path: "/goods/:id", name: "goods", component: {} }];
const router = createRouter({ history: createMemoryHistory(), routes });
router.push({ name: "good", params: { Id: 7 } });
const id = router.currentRoute.value.params.id;
id.toUpperCase();
```

```text
7: Property 'toUpperCase' does not exist on type 'string | string[]'.
```

Одруківки пройшли. Єдина скарга — на `id`: із шаблону шляху тип не виводиться, тож параметр — «рядок або масив». Люди глушать це `as string`, і коли маршрут зміниться на `:id+`, компілятор промовчить.

## 2. Розповісти таблицю

`TypesConfig` — порожній інтерфейс, який бібліотека лишила для вас. Допишіть у нього карту: назва → шлях і параметри.

`typed.d.ts`

```ts
import type { ParamValue, ParamValueOneOrMore, RouteRecordInfo } from "vue-router";

declare module "vue-router" {
  interface TypesConfig {
    RouteNamedMap: {
      home: RouteRecordInfo<"home", "/", Record<never, never>, Record<never, never>>;
      goods: RouteRecordInfo<"goods", "/goods/:id", { id: ParamValue<true> }, { id: ParamValue<false> }>;
      file: RouteRecordInfo<"file", "/files/:path+", { path: ParamValueOneOrMore<true> }, { path: ParamValueOneOrMore<false> }>;
    };
  }
  interface RouteMeta {
    title?: string;
    needs?: "orders.read" | "orders.refund";
  }
}
```

```ts
import { useRoute, useRouter } from "vue-router";

const router = useRouter();
router.push({ name: "goods", params: { id: 7 } });
router.push({ name: "good", params: { id: 7 } });
router.push({ name: "goods", params: { Id: 7 } });
router.push({ name: "file", params: { path: [] } });
const goods = useRoute("goods");
goods.params.id.toUpperCase();
goods.params.ID;
goods.meta.needs === "orders.write";
```

```text
5: Argument of type '{ name: "good"; params: { id: number; }; }' is not assignable to parameter of type …
6: Argument of type '{ name: "goods"; params: { Id: number; }; }' is not assignable to parameter of type …
7: Argument of type '{ name: "file"; params: { path: []; }; }' is not assignable to parameter of type …
10: Property 'ID' does not exist on type '{ id: string; }'. Did you mean 'id'?
11: This comparison appears to be unintentional because the types '"orders.read" | "orders.refund" | undefined' and '"orders.write"' have no overlap.
```

Тепер кожна одруківка — помилка **до** запуску. Розгляньмо два параметри `RouteRecordInfo`: те, що ви **даєте** (`ParamValue<true>`: рядок або число), і те, що **отримуєте** (`ParamValue<false>`: лише рядок). Це той самий факт, що й у [02-route-matching.md](02-route-matching.md): туди — зручно, назад — текст.

`useRoute("goods")` — **ваше твердження**, що компонент стоїть саме на цьому маршруті. Під час виконання його ніхто не перевіряє: вжийте компонент деінде — і тип збреше.

`RouteMeta` розширюють окремо, і це варто зробити в кожному проєкті, навіть без решти: `meta` за замовчуванням приймає все, і `meta: { requiresAuht: true }` мовчки відчиняє двері.

## 3. Маршрути з файлів

Писати карту руками — ще одне місце, де помиляються. Додаток `vue-router/vite` читає теку сторінок, складає таблицю **і** типи.

`vite.config.js`

```js
import vue from "@vitejs/plugin-vue";
import VueRouter from "vue-router/vite";

export default {
  plugins: [VueRouter({ dts: "typed-router.d.ts", caseSensitive: true }), vue()],
};
```

`src/pages/index.vue`

```vue
<template><p>home</p></template>
```

`src/pages/about.vue`

```vue
<script setup>
definePage({ name: "about", meta: { public: true }, alias: ["/info"] });
</script>

<template><p>about</p></template>
```

`src/pages/goods.vue`

```vue
<template><RouterView /></template>
```

`src/pages/goods/index.vue`

```vue
<template><p>list</p></template>
```

`src/pages/goods/[id].vue`

```vue
<template><p>goods</p></template>
```

`src/pages/(admin)/users.vue`

```vue
<template><p>users</p></template>
```

`src/pages/[...path].vue`

```vue
<template><p>not found</p></template>
```

`main.js`

```js
import { createMemoryHistory, createRouter } from "vue-router";
import { routes } from "vue-router/auto-routes";

const router = createRouter({ history: createMemoryHistory(), routes });
for (const { path, name, meta } of router.getRoutes()) console.log(path.padEnd(14), String(name).padEnd(16), JSON.stringify(meta));
```

```bash
vite build --ssr main.js --logLevel error && node dist/main.js
```

```text
/goods/:id     /goods/[id]      {}
/              /                {}
/users         /(admin)/users   {}
/about         about            {"public":true}
/info          about            {"public":true}
/goods         /goods/          {}
/goods         /goods           {}
/:path(.*)     /[...path]       {}
```

Додаток має обробити `definePage` раніше, ніж компілятор Vue побачить незнайому функцію. Він сам проситься вперед, тож порядок у списку не ламає збірки, але читачеві зрозуміліше, коли він стоїть першим.

| Файл | Шлях |
|---|---|
| `index.vue` | адреса самої теки |
| `[id].vue` | `:id` |
| `[[id]].vue` | `:id?` |
| `[id]+.vue` | `:id+` |
| `[...path].vue` | усе решта |
| `goods.vue` поруч із текою `goods/` | батько з `RouterView` |
| `(admin)/users.vue` | дужки групують, у шлях не йдуть |
| `users.edit.vue` | `/users/edit` **без** вкладеності |

`definePage` зникає під час збірки: його вміст виймають і переносять у таблицю. Тому всередині не можна посилатися на змінні компонента — їх ще немає.

`[...path]` став `:path(.*)` **без** зірочки: параметр тут — один рядок, а не масив шматків, як у `/:rest(.*)*`. Переносячи таблицю на файли, перевірте місця, де його складають.

Зверніть увагу на два записи для `/goods`: батько й порожня дитина. Це те саме попередження, що й раніше: посилайтеся на `/goods/`, дитину.

## 4. Згенеровані типи

Той самий додаток пише `typed-router.d.ts` — карту з §2, тільки без вашої участі:

```bash
vite build --ssr main.js --logLevel error && grep -A6 "'/goods/\[id\]': RouteRecordInfo" typed-router.d.ts
```

```text
    '/goods/[id]': RouteRecordInfo<
      '/goods/[id]',
      '/goods/:id',
      { id: ParamValue<true> },
      { id: ParamValue<false> },
      | never
    >,
```

Файл комітять: інакше перевірка типів у CI, що йде перед збіркою, не знатиме маршрутів. І додають у `tsconfig.json` до `include`.

У редакторі з розширенням Vue `useRoute()` без аргументу вже знатиме свій маршрут: додаток зіставляє файл сторінки з назвою.

## 5. Дані сторінки — теж поруч

Файл сторінки описує адресу, мітки й типи; логічно описати там і дані. Завантажувач, **експортований** зі сторінки, додаток знайде й приєднає до маршруту сам — `meta.loaders` писати не треба:

```vue
<script lang="ts">
import { defineBasicLoader } from "vue-router/experimental";

export const useGoods = defineBasicLoader("/goods/[id]", async (to, { signal }) => {
  const response = await fetch(`/api/goods/${to.params.id}`, { signal });
  return (await response.json()) as { title: string };
});
</script>

<script setup lang="ts">
const { data: goods, isLoading, error, reload } = useGoods();
</script>

<template>
  <h1>{{ goods.title }}</h1>
</template>
```

Перший аргумент — назва маршруту: з неї TypeScript знає, що `to.params.id` існує. Звичайний `<script>` поруч із `<script setup>` тут обов'язковий: із `setup` нічого експортувати не можна. Як завантажувач поводиться під час переходів, розібрано в [05-param-changes-and-data-loading.md](05-param-changes-and-data-loading.md), §6; це досі експериментальна частина, і в довгому проєкті її варто сховати за власною функцією.

## 6. Файли чи таблиця?

| | Таблиця руками | З файлів |
|---|---|---|
| Огляд | усе в одному місці | структура тек |
| Типи | руками | самі |
| Ліниві сторінки | пишете `import()` | самі |
| Незвичайне: один файл на три адреси, умовні маршрути | природно | обхідними шляхами |
| Нова людина | читає таблицю | шукає файл за адресою — і знаходить |

Файли виграють у великих застосунках із передбачуваними адресами, таблиця — у малих і в тих, де адреси успадковано від старого сайту. Можна й змішати: `[...routes, власні]`.

Підступ файлового підходу: допоміжний компонент, покладений у `pages/`, стане сторінкою з власною адресою. Тримайте їх поза текою або виключіть у налаштуванні `exclude`.

## 7. Від рядків до справжніх типів

Навіть із типами `id` лишається рядком: компілятор не перетворює. Межу проводять один раз — у `props` або схемі запиту:

```ts
import type { RouteLocationNormalizedLoaded } from "vue-router";

const goodsProps = (route: RouteLocationNormalizedLoaded<"goods">) => {
  const id = Number(route.params.id);
  return { id, tab: route.query.tab === "reviews" ? ("reviews" as const) : ("about" as const) };
};
type Props = ReturnType<typeof goodsProps>;
const props: Props = { id: 7, tab: "photos" };
```

```text
8: Type '"photos"' is not assignable to type '"reviews" | "about"'.
```

Тип звузив `tab` до двох слів, і третього не пропустив. А от `route.query` нетипізований навмисно: адресу пише людина, і жодна декларація не зробить її чесною. Типи описують **ваш** код, перевірка — **чужі** дані; одне не замінює другого.

## 8. Перехід зі старих версій

Vue Router 5 об'єднав окремий додаток `unplugin-vue-router` із самим маршрутизатором; звичайні маршрути четвертої версії працюють без змін. Якщо ви бачите в проєкті:

| Було | Стало |
|---|---|
| `unplugin-vue-router/vite` | `vue-router/vite` |
| `vue-router/auto` | `vue-router` і `vue-router/auto-routes` |
| `next()` у вартових | повернене значення |
| `mode: "history"` (версія 3) | `history: createWebHistory()` |
| `path: "*"` (версія 3) | `/:rest(.*)*` |
| `router.app`, `this.$route` у всьому | `useRoute`, `useRouter` |

## Ключовий приклад: перейменували параметр

Маршрут `/goods/:id` став `/goods/:slug`. У застосунку — сорок посилань.

**Спосіб 1 — пошук рядком.** `"/goods/" + id` не містить слова `id` поруч із назвою параметра; частину пропустять.

**Спосіб 2 — тест «туди й назад»** ([02-route-matching.md](02-route-matching.md), задачі). Ловить зламану таблицю, але не зламане посилання в компоненті, якого тест не відкрив.

**Спосіб 3 — типи.** Змінили карту — компілятор дав список усіх місць.

`typed.d.ts`

```ts
import type { ParamValue, RouteRecordInfo } from "vue-router";

declare module "vue-router" {
  interface TypesConfig {
    RouteNamedMap: {
      goods: RouteRecordInfo<"goods", "/goods/:slug", { slug: ParamValue<true> }, { slug: ParamValue<false> }>;
    };
  }
}
```

```ts
import type { RouteLocationRaw } from "vue-router";

const fromCart = (item: { id: number }): RouteLocationRaw => ({ name: "goods", params: { id: item.id } });
const fromSearch = (id: number): RouteLocationRaw => `/goods/${id}`;
```

```text
3: Object literal may only specify known properties, and 'id' does not exist in type '{ slug: string | number; }'.
```

Зауважте: рядкове посилання компілятор пропустив — для нього `/goods/7` справний рядок.

**Урок:** типи захищають лише те, що написано структурою. Посилання за назвою — не стиль, а умова, за якої машина може допомогти.

## Кілька способів зрозуміти

- **Паспортний контроль.** Типи перевіряють своїх громадян (ваш код); туристів (адресу з рядка браузера) перевіряє схема.
- **Одне джерело.** Файл сторінки — і адреса, і назва, і тип. Розійтися нічому, бо нічого не записано двічі.
- **Контракт.** `RouteRecordInfo` — угода з двома сторонами: що прийму (`Raw`) і що віддам.

## Передбачте

1. Файл `pages/goods/[id]/edit.vue` без `pages/goods/[id].vue`.

*Міркування:* `/goods/:id/edit` без батька: вкладеності немає, сторінка повна.

2. `definePage({ meta: { title: props.title } })`.

*Міркування:* помилка збірки: `definePage` виконується поза компонентом.

3. `useRoute("goods")` у шапці сайту.

*Міркування:* компілятор задоволений, а на головній `params.id` — `undefined`. Там беруть `useRoute()` без твердження.

4. Типи є, а сервер повернув `next=/old-page`.

*Міркування:* типи мовчать: це дані. Перевіряє `router.resolve(next).matched.length`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `as string` на параметрі | мовчить, коли став масивом | карта маршрутів |
| Змінна компонента в `definePage` | помилка збірки | лише сталі значення |
| Не комітити `typed-router.d.ts` | CI без типів | комітити |
| Допоміжний компонент у `pages/` | зайва адреса | інша тека, `exclude` |
| Рядкові посилання | типи безсилі | за назвою |

## Шпаргалка

- `TypesConfig.RouteNamedMap` — маршрути; `RouteMeta` — мітки.
- `useRoute("name")` — твердження, не перевірка.
- `vue-router/vite` + `vue-router/auto-routes`.
- `[id]`, `[[id]]`, `[...path]`, `(group)`, `a.b`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Яка адреса в `pages/shops/[shop]/goods/[id].vue`?

**2.** Як назвати файл для `/blog/2027/01`, де частин довільна кількість?

**3.** Чому `params: { id: 7 }` дозволено, а `route.params.id` — рядок?

### Рівень 2. Розуміння

**4.** Навіщо розширювати `RouteMeta`, якщо решта типів не потрібна?

**5.** Чому згенерований файл типів комітять, хоча він похідний?

**6.** Коли файлові маршрути заважають?

### Рівень 3. Застосування

**7.** Напишіть функцію `to`, що приймає назву й параметри так, щоб параметри вимагалися лише там, де вони є.

```ts
type Pages = { home: {}; goods: { id: string | number }; order: { shop: string; id: number } };
type Args<Name extends keyof Pages> = keyof Pages[Name] extends never ? [] : [params: Pages[Name]];
const to = <Name extends keyof Pages>(name: Name, ...[params]: Args<Name>) => ({ name, params });
to("home");
to("goods", { id: 7 });
to("goods");
to("order", { shop: "tea" });
```

**8.** Виведіть імена параметрів просто зі шляху.

```ts
type Names<Path extends string> = Path extends `${infer Head}/${infer Tail}` ? Names<Head> | Names<Tail> : Path extends `:${infer Name}` ? Name : never;
type Params = Record<Names<"/shops/:shop/goods/:id">, string>;
const good: Params = { shop: "tea", id: "7" };
const bad: Params = { shop: "tea" };
```

**9.** Додаток додав сторінку `/GoodsCard`, якої ви не хотіли. Що сталося?

### Відповіді

1. `/shops/:shop/goods/:id`.

2. `pages/blog/[...path].vue`.

3. Туди число перетворюють на текст самі; назад в адресі лише текст.

4. Одруківка в мітці доступу відчиняє сторінку без жодного симптому. Це найдешевший захист.

5. Перевірка типів не запускає збірку, а редактор потребує типів одразу після клонування.

6. Адреси успадковано й вони не збігаються зі структурою; маршрути приходять із сервера; одна сторінка на багато адрес.

7. Вивід:

   ```text
   6: Expected 2 arguments, but got 1.
   7: Argument of type '{ shop: string; }' is not assignable to parameter of type '{ shop: string; id: number; }'.
   ```

   Залежний список аргументів: для маршрутів без параметрів він порожній.

8. `4: Property 'id' is missing in type '{ shop: string; }' but required in type 'Params'.` — шаблонні типи розрізають рядок. Повторів, виразів і `?` ця версія не знає — тому бібліотека й генерує карту, а не виводить.

9. `GoodsCard.vue` лежить у `pages/`. Перенесіть або виключіть маскою.
