# TypeScript: декоратори

**Декоратор** — функція, яку застосовують до класу або його члена записом `@expr` перед оголошенням. Він отримує декорований елемент і може замінити його, обгорнути або зареєструвати додаткову логіку. Декоратори використовують для логування, кешування, валідації, dependency injection, ORM-мапінгу (NestJS, Angular, TypeORM, MobX, Lit).

У TS існує **дві несумісні реалізації**:

- **стандартні декоратори** (TS 5.0+) — за пропозицією ECMAScript (станом на грудень 2026 — стадія 2.7, раніше була на 3); працюють без жодних опцій;
- **експериментальні** («legacy») — старіша версія під опцією `experimentalDecorators`; на ній досі побудовані Angular і NestJS.

Основна частина нотатки — про стандартні декоратори; експериментальні — у §10.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [classes.md](classes.md), [functions.md](functions.md), [generics.md](generics.md), [tsconfig-and-strict.md](tsconfig-and-strict.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Перший декоратор: обгорнути метод

```ts
function log(target: Function, context: ClassMethodDecoratorContext) {
  const name = String(context.name);
  return function (this: unknown, ...args: unknown[]) {
    console.log(`→ ${name}(${args.join(", ")})`);
    const result = target.apply(this, args);
    console.log(`← ${name} = ${result}`);
    return result;
  };
}
class Calc {
  @log
  add(a: number, b: number) {
    return a + b;
  }
}
new Calc().add(2, 3);
```

```text
▶ → add(2, 3)
▶ ← add = 5
```

Що відбувається:

1. При **визначенні класу** (один раз, а не при кожному виклику) TS викликає `log(оригінальнийМетод, context)`.
2. `context` описує, що саме декорується: `kind: "method"`, `name: "add"`, `static`, `private` тощо.
3. Функція, яку повернув декоратор, **замінює** метод у прототипі класу.

## 2. Сигнатура стандартного декоратора

Будь-який стандартний декоратор має вигляд `(value, context) => replacement | void`:

| Що декорується | `value` | Що можна повернути | Тип `context` |
|---|---|---|---|
| клас | сам клас | новий клас | `ClassDecoratorContext` |
| метод | функція-метод | нову функцію | `ClassMethodDecoratorContext` |
| гетер / сетер | функція-гетер / сетер | нову функцію | `ClassGetterDecoratorContext` / `ClassSetterDecoratorContext` |
| поле | `undefined` | функцію-ініціалізатор `(initial) => value` | `ClassFieldDecoratorContext` |
| `accessor` | `{ get, set }` | `{ get?, set?, init? }` | `ClassAccessorDecoratorContext` |

Спільні властивості `context`:

- `kind` — `"class" | "method" | "getter" | "setter" | "field" | "accessor"`;
- `name` — ім'я члена (рядок або символ; для `#private` — рядок з `#`);
- `static`, `private` — для членів класу;
- `access` — об'єкт з `get`/`set`/`has`, щоб пізніше читати чи писати значення члена на конкретному об'єкті;
- `addInitializer(fn)` — зареєструвати функцію, яка виконається при створенні екземпляра (для членів) або після визначення класу (для класу);
- `metadata` — об'єкт метаданих класу (§8).

## 3. Типізація декоратора методу

Перший приклад використовував `Function` і `unknown`. Строго типізований декоратор зберігає типи `this`, аргументів і результату:

```ts
function log<This, Args extends unknown[], R>(
  target: (this: This, ...args: Args) => R,
  context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => R>,
) {
  return function (this: This, ...args: Args): R {
    return target.call(this, ...args);
  };
}
class Calc {
  @log
  add(a: number, b: number) {
    return a + b;
  }
}
const r = new Calc().add(1, 2);
```

```text
r: number
```

TS перевіряє, що декоратор підходить до місця застосування:

```ts
function onlyNumbers(target: (n: number) => number, context: ClassMethodDecoratorContext) {
  return target;
}
function forFields(value: undefined, context: ClassFieldDecoratorContext) {}
class A {
  @onlyNumbers
  ok(n: number) {
    return n;
  }
  @onlyNumbers
  bad(s: string) {
    return s;
  }
  @forFields
  method() {}
}
```

```text
✗ рядок 10, TS1241: Unable to resolve signature of method decorator when called as an expression.
✗ рядок 10, TS1270: Decorator function return type '(n: number) => number' is not assignable to type 'void | ((s: string) => string)'.
✗ рядок 14, TS1241: Unable to resolve signature of method decorator when called as an expression.
```

## 4. Фабрики декораторів

Щоб передати параметри, пишуть функцію, яка **повертає** декоратор. `@retry(3)` спочатку викликає `retry(3)`, а результат застосовується як декоратор:

```ts
function retry(times: number) {
  return function <This, Args extends unknown[], R>(
    target: (this: This, ...args: Args) => R,
    context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => R>,
  ) {
    return function (this: This, ...args: Args): R {
      for (let i = 1; ; i++) {
        try {
          return target.call(this, ...args);
        } catch (e) {
          console.log(`${String(context.name)}: attempt ${i} failed`);
          if (i >= times) throw e;
        }
      }
    };
  };
}
let calls = 0;
class Api {
  @retry(3)
  fetch() {
    if (++calls < 3) throw new Error("network");
    return "ok";
  }
}
console.log(new Api().fetch(), calls);
```

```text
▶ fetch: attempt 1 failed
▶ fetch: attempt 2 failed
▶ ok 3
```

## 5. Декоратори полів

Поле на момент визначення класу ще не має значення, тому `value` — `undefined`. Декоратор поля може повернути **ініціалізатор**: функцію, що отримує початкове значення і повертає справжнє:

```ts
function clamp(min: number, max: number) {
  return function (_: undefined, context: ClassFieldDecoratorContext<unknown, number>) {
    return (initial: number) => Math.min(max, Math.max(min, initial));
  };
}
function upper(_: undefined, context: ClassFieldDecoratorContext<unknown, string>) {
  return (initial: string) => initial.toUpperCase();
}
class Settings {
  @clamp(0, 100) volume = 150;
  @upper lang = "uk";
}
const s = new Settings();
console.log(s.volume, s.lang);
s.volume = 500;
console.log(s.volume);
```

```text
▶ 100 UK
▶ 500
```

Ініціалізатор впливає лише на **початкове** значення. Подальші присвоєння (`s.volume = 500`) він не перехоплює — для цього потрібен `accessor`.

## 6. `accessor` і декоратори

`accessor x = 1` (auto-accessor) створює приховане приватне поле і пару гетер/сетер. Декоратор отримує `{ get, set }` і може замінити їх — тобто перехопити **кожне** читання і запис:

```ts
function clamp(min: number, max: number) {
  return function <This>(
    target: ClassAccessorDecoratorTarget<This, number>,
    context: ClassAccessorDecoratorContext<This, number>,
  ): ClassAccessorDecoratorResult<This, number> {
    return {
      set(v) {
        target.set.call(this, Math.min(max, Math.max(min, v)));
      },
      init(v) {
        return Math.min(max, Math.max(min, v));
      },
    };
  };
}
class Player {
  @clamp(0, 100) accessor volume = 150;
}
const p = new Player();
console.log(p.volume);
p.volume = -5;
console.log(p.volume);
```

```text
▶ 100
▶ 0
```

Саме так влаштовані реактивні властивості в Lit і MobX 6+.

## 7. Декоратори класів і `addInitializer`

```ts
const registry = new Map<string, Function>();
function register(name: string) {
  return function (value: Function, context: ClassDecoratorContext) {
    context.addInitializer(() => {
      registry.set(name, value);
    });
  };
}
@register("user-service")
class UserService {}
@register("mail-service")
class MailService {}
console.log([...registry.keys()]);
```

```text
▶ [ 'user-service', 'mail-service' ]
```

Декоратор класу може повернути **новий клас** (наприклад, нащадка), але TS **не змінює тип** класу відповідно до повернутого значення: тип лишається типом оригінального класу.

```ts
function sealed(value: Function, context: ClassDecoratorContext) {
  context.addInitializer(function () {
    Object.seal(this);
    Object.seal((this as { prototype: object }).prototype);
  });
}
@sealed
class Point {
  x = 0;
}
console.log(Object.isSealed(Point), Object.isSealed(Point.prototype));
```

```text
▶ true true
```

### 7.1. `addInitializer` для членів: прив'язка `this`

Ініціалізатори членів виконуються на початку конструктора кожного екземпляра. Класичний приклад — `@bound`, який прив'язує метод до екземпляра і розв'язує проблему втрати `this` ([classes.md](classes.md), §6.1):

```ts
function bound<This, Args extends unknown[], R>(
  target: (this: This, ...args: Args) => R,
  context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => R>,
) {
  context.addInitializer(function () {
    const self = this as Record<PropertyKey, unknown>;
    self[context.name] = (self[context.name] as Function).bind(this);
  });
}
class Button {
  label = "OK";
  @bound
  click() {
    return this.label;
  }
}
const handler = new Button().click;
console.log(handler());
```

```text
▶ OK
```

## 8. Порядок виконання

Якщо на одному елементі кілька декораторів, їхні **вирази** обчислюються згори вниз, а **застосовуються** вони знизу вгору (найближчий до оголошення — першим):

```ts
function trace(label: string) {
  console.log("evaluate", label);
  return function <T>(target: T, context: ClassMethodDecoratorContext): T {
    console.log("apply", label);
    return target;
  };
}
class A {
  @trace("first")
  @trace("second")
  m() {}
}
```

```text
▶ evaluate first
▶ evaluate second
▶ apply second
▶ apply first
```

Як композиція функцій: `@f @g m` — це `f(g(m))`.

Між елементами класу порядок такий: спочатку декоратори статичних членів, потім методів і `accessor`-ів екземпляра, потім полів, і останнім — декоратор самого класу. Усе це відбувається один раз, при визначенні класу. А ініціалізатори полів і функції з `addInitializer` членів виконуються пізніше — при створенні кожного екземпляра.

```ts
function t(label: string) {
  return function (value: unknown, context: DecoratorContext) {
    console.log(label, context.kind);
  };
}
@t("class")
class A {
  @t("field") f = 1;
  @t("method") m() {}
  @t("static") static s() {}
  @t("accessor") accessor a = 1;
}
```

```text
▶ static method
▶ method method
▶ accessor accessor
▶ field field
▶ class class
```

## 9. Метадані (TS 5.2)

`context.metadata` — звичайний об'єкт, спільний для всіх декораторів одного класу. Після визначення класу він доступний як `Class[Symbol.metadata]`. Це стандартний спосіб «позначити» поля для серіалізації, валідації, DI:

```ts
(Symbol as { metadata?: symbol }).metadata ??= Symbol("Symbol.metadata");
function required(_: undefined, context: ClassFieldDecoratorContext) {
  const list = (context.metadata.required ??= []) as PropertyKey[];
  list.push(context.name);
}
class Form {
  @required email = "";
  @required password = "";
  remember = false;
}
const meta = (Form as unknown as Record<symbol, { required: PropertyKey[] }>)[Symbol.metadata];
console.log(meta.required);
```

```text
▶ [ 'email', 'password' ]
```

Перший рядок — поліфіл: `Symbol.metadata` ще не реалізований у всіх рушіях JS, а згенерований TS-код його використовує.

## 10. Експериментальні декоратори (`experimentalDecorators`)

Стара реалізація, на якій побудовані Angular, NestJS, TypeORM, class-validator. Відмінності:

| | Стандартні (TS 5+) | Експериментальні |
|---|---|---|
| Увімкнення | нічого не треба | `"experimentalDecorators": true` |
| Сигнатура методу | `(value, context)` | `(target, propertyKey, descriptor)` |
| Декоратори параметрів | **немає** | є: `constructor(@Inject() x)` |
| `emitDecoratorMetadata` (типи параметрів у рантаймі через `reflect-metadata`) | немає | є |
| Поля | ініціалізатор | лише `(target, key)` без доступу до значення |
| Метадані | `context.metadata` | `Reflect.defineMetadata` (бібліотека) |
| Сумісність | стандарт JS | лише TS/Babel |

```ts
function logLegacy(target: object, key: string, descriptor: PropertyDescriptor) {
  const original = descriptor.value;
  descriptor.value = function (...args: unknown[]) {
    console.log("legacy call", key, args);
    return original.apply(this, args);
  };
}
class Svc {
  @logLegacy
  run(x: number) {
    return x * 2;
  }
}
console.log(new Svc().run(21));
```

```text
▶ legacy call run [ 21 ]
▶ 42
```

Декоратори параметрів існують лише в експериментальному режимі:

```ts
class Ctrl {
  constructor(@Inject("db") db: unknown) {}
}
declare function Inject(token: string): ParameterDecorator;
```

```text
✗ рядок 2, TS1206: Decorators are not valid here.
```

Змішувати два види в одному проєкті не можна: опція `experimentalDecorators` перемикає **весь** проєкт.

## 11. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Функція вищого порядку** | `@log m` — це `m = log(m, ctx)`, як `const add = log(rawAdd)` |
| **Хук визначення класу** | декоратор виконується один раз, коли клас визначається, а не при кожному виклику |
| **Композиція** | кілька декораторів — `f(g(h(m)))`, застосовуються знизу вгору |
| **Анотації з поведінкою** | разом з метаданими — «позначки» на полях, які читають фреймворки |

### Ключовий приклад: кешування результату методу

Задача: метод `fib(n)` обчислюється довго; результати для однакових аргументів треба кешувати.

**Спосіб 1 — вручну в методі** (логіка кешу змішана з бізнес-логікою):

```ts
class MathSvc {
  #cache = new Map<number, number>();
  fib(n: number): number {
    if (this.#cache.has(n)) return this.#cache.get(n)!;
    const r = n < 2 ? n : this.fib(n - 1) + this.fib(n - 2);
    this.#cache.set(n, r);
    return r;
  }
}
console.log(new MathSvc().fib(50));
```

```text
▶ 12586269025
```

**Спосіб 2 — функція-обгортка** (без декораторів, працює з будь-якою функцією):

```ts
function memoize<A, R>(fn: (a: A) => R): (a: A) => R {
  const cache = new Map<A, R>();
  return (a) => {
    if (!cache.has(a)) cache.set(a, fn(a));
    return cache.get(a)!;
  };
}
const fib: (n: number) => number = memoize((n) => (n < 2 ? n : fib(n - 1) + fib(n - 2)));
console.log(fib(50));
```

```text
▶ 12586269025
```

**Спосіб 3 — стандартний декоратор** (кеш окремо для кожного екземпляра через `WeakMap`):

```ts
function memo<This extends object, A, R>(
  target: (this: This, a: A) => R,
  context: ClassMethodDecoratorContext<This, (this: This, a: A) => R>,
) {
  const caches = new WeakMap<This, Map<A, R>>();
  return function (this: This, a: A): R {
    let cache = caches.get(this);
    if (!cache) caches.set(this, (cache = new Map()));
    if (!cache.has(a)) cache.set(a, target.call(this, a));
    return cache.get(a)!;
  };
}
class MathSvc {
  @memo
  fib(n: number): number {
    return n < 2 ? n : this.fib(n - 1) + this.fib(n - 2);
  }
}
console.log(new MathSvc().fib(50));
```

```text
▶ 12586269025
```

Рекурсивні виклики `this.fib(...)` теж проходять через декорований метод, бо декоратор замінив метод у прототипі.

**Спосіб 4 — експериментальний декоратор** (для кодової бази на Angular/NestJS):

```ts
function memo(target: object, key: string, d: PropertyDescriptor) {
  const fn = d.value as (n: number) => number;
  const cache = new Map<number, number>();
  d.value = function (this: unknown, n: number) {
    if (!cache.has(n)) cache.set(n, fn.call(this, n));
    return cache.get(n);
  };
}
class MathSvc {
  @memo
  fib(n: number): number {
    return n < 2 ? n : this.fib(n - 1) + this.fib(n - 2);
  }
}
console.log(new MathSvc().fib(50));
```

```text
▶ 12586269025
```

## 12. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Писати декоратор у legacy-стилі `(target, key, descriptor)` без `experimentalDecorators` | інша сигнатура | `(value, context)` або увімкнути опцію |
| Декоратор параметра в стандартному режимі | їх немає в стандарті | DI через поля/фабрики або legacy-режим |
| Декоратор поля для перехоплення присвоєнь | ініціалізатор діє лише на початкове значення | `accessor` + декоратор |
| Чекати, що декоратор класу змінить тип класу | TS не відображає заміну в типах | явний тип, міксин-функція |
| Кеш у замиканні декоратора спільний для всіх екземплярів | декоратор виконується один раз на клас | `WeakMap` за екземпляром |
| Плутати порядок | вирази згори вниз, застосування знизу вгору | думати як про `f(g(m))` |
| Використовувати `Symbol.metadata` без поліфілу | ще не всюди реалізований | поліфіл |

## 13. Шпаргалка

- Стандартні: `(value, context) => replacement | void`; `context.kind`, `name`, `static`, `private`, `access`, `addInitializer`, `metadata`.
- Метод → нова функція; поле → ініціалізатор; `accessor` → `{ get, set, init }`; клас → новий клас або `addInitializer`.
- Типи: `ClassMethodDecoratorContext<This, Fn>`, `ClassFieldDecoratorContext<This, V>`, `ClassAccessorDecoratorTarget/Result`.
- Фабрика: `@retry(3)` = `retry(3)` повертає декоратор.
- Порядок: обчислення згори вниз, застосування знизу вгору.
- `experimentalDecorators` — legacy: `(target, key, descriptor)`, декоратори параметрів, `emitDecoratorMetadata`.

---

## Задачі для закріплення

### Рівень 1. Основи стандартних декораторів

**1.** Що виведе програма?

```ts
function hello(target: unknown, context: ClassMethodDecoratorContext) {
  console.log("decorating", String(context.name), context.kind);
}
class A {
  @hello
  run() {}
}
console.log("class ready");
```

**2.** Що виведе програма?

```ts
function twice<T, A extends unknown[]>(target: (this: T, ...a: A) => number, context: ClassMethodDecoratorContext) {
  return function (this: T, ...a: A) {
    return target.call(this, ...a) * 2;
  };
}
class A {
  @twice
  v() {
    return 21;
  }
}
console.log(new A().v());
```

**3.** Що виведе програма?

```ts
function info(_: unknown, c: ClassMethodDecoratorContext) {
  console.log(String(c.name), c.static, c.private);
}
class A {
  @info static s() {}
  @info #p() {}
  @info m() {}
}
```

**4.** Скільки разів виконається тіло декоратора?

```ts
let count = 0;
function d(_: unknown, c: ClassMethodDecoratorContext) {
  count++;
}
class A {
  @d m() {}
}
new A();
new A();
new A();
console.log(count);
```

**5.** Що скаже компілятор?

```ts
function f(_: undefined, c: ClassFieldDecoratorContext) {}
class A {
  @f m() {}
}
```

**6.** Що скаже компілятор?

```ts
function f(_: undefined, c: ClassFieldDecoratorContext) {}
class A {
  @f x = 1;
}
```

**7.** Що скаже компілятор?

```ts
function f(t: unknown, c: ClassMethodDecoratorContext) {}
@f
class A {}
```

**8.** Що скаже компілятор?

```ts
function f(t: unknown, c: DecoratorContext) {}
@f
class A {
  @f x = 1;
  @f m() {}
}
```

**9.** Який тип має `r`?

```ts
function keep<T>(t: T, c: ClassMethodDecoratorContext): T {
  return t;
}
class A {
  @keep
  m(x: string) {
    return x.length;
  }
}
const r = new A().m("abc");
```

**10.** Коли виконується декоратор методу — при кожному виклику методу чи один раз?

### Рівень 2. Фабрики, поля, accessor

**11.** Що виведе програма?

```ts
function tag(name: string) {
  console.log("factory", name);
  return function (_: unknown, c: ClassMethodDecoratorContext) {
    console.log("apply", name);
  };
}
class A {
  @tag("x") m() {}
}
```

**12.** Що виведе програма?

```ts
function def(v: number) {
  return function (_: undefined, c: ClassFieldDecoratorContext<unknown, number>) {
    return (init: number) => init ?? v;
  };
}
class A {
  @def(7) n!: number;
}
console.log(new A().n);
```

**13.** Що виведе програма?

```ts
function double(_: undefined, c: ClassFieldDecoratorContext<unknown, number>) {
  return (init: number) => init * 2;
}
class A {
  @double n = 5;
}
const a = new A();
a.n = 5;
console.log(a.n);
```

**14.** Що виведе програма?

```ts
function trim<This>(t: ClassAccessorDecoratorTarget<This, string>, c: ClassAccessorDecoratorContext<This, string>): ClassAccessorDecoratorResult<This, string> {
  return {
    set(v) {
      t.set.call(this, v.trim());
    },
    init(v) {
      return v.trim();
    },
  };
}
class Form {
  @trim accessor name = "  Ann ";
}
const f = new Form();
console.log(JSON.stringify(f.name));
f.name = "  Bob  ";
console.log(JSON.stringify(f.name));
```

**15.** Що виведе програма?

```ts
function readonlyAfterInit<This, V>(t: ClassAccessorDecoratorTarget<This, V>, c: ClassAccessorDecoratorContext<This, V>): ClassAccessorDecoratorResult<This, V> {
  return {
    set() {
      throw new Error(String(c.name) + " is read-only");
    },
  };
}
class A {
  @readonlyAfterInit accessor id = 1;
}
const a = new A();
try {
  a.id = 2;
} catch (e) {
  console.log((e as Error).message, a.id);
}
```

**16.** Що виведе програма?

```ts
class A {
  accessor x = 1;
}
const a = new A();
a.x = 5;
console.log(a.x, Object.keys(a), "x" in A.prototype);
```

**17.** Що скаже компілятор?

```ts
function f(_: undefined, c: ClassFieldDecoratorContext<unknown, number>) {
  return (init: number) => init;
}
class A {
  @f s = "text";
}
```

**18.** Що скаже компілятор?

```ts
function f(_: undefined, c: ClassFieldDecoratorContext<unknown, number>) {
  return (init: number) => String(init);
}
```

**19.** Який тип має `c` (параметр `context`)?

```ts
function f(t: unknown, c: ClassAccessorDecoratorContext<object, boolean>) {
  const k = c.kind;
}
```

**20.** Чому декоратор поля не може перехопити подальші присвоєння, а декоратор `accessor` — може?

### Рівень 3. Класи, addInitializer, порядок

**21.** Що виведе програма?

```ts
const seen: string[] = [];
function reg(v: Function, c: ClassDecoratorContext) {
  c.addInitializer(() => seen.push(String(c.name)));
}
@reg class A {}
@reg class B {}
console.log(seen);
```

**22.** Що виведе програма?

```ts
function d(l: string) {
  console.log("eval", l);
  return (v: unknown, c: ClassMethodDecoratorContext) => console.log("apply", l);
}
class A {
  @d("a") @d("b") @d("c") m() {}
}
```

**23.** Що виведе програма?

```ts
function wrap(l: string) {
  return function <T, A extends unknown[]>(t: (this: T, ...a: A) => string, c: ClassMethodDecoratorContext) {
    return function (this: T, ...a: A) {
      return l + "(" + t.call(this, ...a) + ")";
    };
  };
}
class A {
  @wrap("f") @wrap("g") m() {
    return "x";
  }
}
console.log(new A().m());
```

**24.** Що виведе програма?

```ts
function initLog(_: unknown, c: ClassMethodDecoratorContext) {
  c.addInitializer(function () {
    console.log("init for instance");
  });
}
class A {
  @initLog m() {}
}
console.log("defined");
new A();
new A();
```

**25.** Що виведе програма?

```ts
function bound<T, A extends unknown[], R>(t: (this: T, ...a: A) => R, c: ClassMethodDecoratorContext<T, (this: T, ...a: A) => R>) {
  c.addInitializer(function () {
    (this as any)[c.name] = t.bind(this);
  });
}
class C {
  n = 42;
  @bound get() {
    return this.n;
  }
}
const g = new C().get;
console.log(g());
```

**26.** Що виведе програма?

```ts
function addVersion<T extends new (...a: any[]) => object>(V: T, c: ClassDecoratorContext) {
  return class extends V {
    version = 2;
  };
}
@addVersion
class Api {
  name = "api";
}
console.log(JSON.stringify(new Api()));
```

**27.** Що скаже компілятор?

```ts
function addVersion<T extends new (...a: any[]) => object>(V: T, c: ClassDecoratorContext) {
  return class extends V {
    version = 2;
  };
}
@addVersion
class Api {}
new Api().version;
```

**28.** Що виведе програма?

```ts
function t(l: string) {
  return (v: unknown, c: DecoratorContext) => console.log(l);
}
@t("class")
class A {
  @t("instance field") f = 1;
  @t("static method") static s() {}
  @t("instance method") m() {}
}
```

**29.** Що виведе програма?

```ts
const log: string[] = [];
function d<V>(_: undefined, c: ClassFieldDecoratorContext<unknown, V>) {
  log.push("decorate " + String(c.name));
  return (v: V) => (log.push("init " + String(c.name)), v);
}
class A {
  @d a = 1;
  @d b = 2;
}
log.push("---");
new A();
console.log(log);
```

**30.** Чому декоратор класу, що повертає нащадка з новим полем, не робить це поле видимим у типах?

### Рівень 4. Метадані й експериментальні декоратори

**31.** Що виведе програма?

```ts
(Symbol as { metadata?: symbol }).metadata ??= Symbol("Symbol.metadata");
function col(name: string) {
  return function (_: undefined, c: ClassFieldDecoratorContext) {
    ((c.metadata.cols ??= {}) as Record<string, string>)[String(c.name)] = name;
  };
}
class User {
  @col("user_id") id = 0;
  @col("full_name") name = "";
}
console.log((User as any)[Symbol.metadata].cols);
```

**32.** Що виведе програма? (`experimentalDecorators`)

```ts
function legacy(target: any, key: string, d: PropertyDescriptor) {
  console.log(typeof target, key, typeof d.value);
}
class A {
  @legacy m() {}
}
```

**33.** Що виведе програма? (`experimentalDecorators`)

```ts
function upper(target: any, key: string, d: PropertyDescriptor) {
  const f = d.value;
  d.value = function (...a: unknown[]) {
    return String(f.apply(this, a)).toUpperCase();
  };
}
class A {
  @upper hi(n: string) {
    return "hi " + n;
  }
}
console.log(new A().hi("ann"));
```

**34.** Що виведе програма? (`experimentalDecorators`)

```ts
function p(target: any, key: string | undefined, index: number) {
  console.log("param", index, "of", key ?? "constructor");
}
class A {
  constructor(@p a: string, @p b: number) {}
  m(@p x: number) {}
}
```

**35.** Що скаже компілятор (стандартні декоратори)?

```ts
function p(target: any, key: string, index: number) {}
class A {
  m(@p x: number) {}
}
```

**36.** Що скаже компілятор з `experimentalDecorators`?

```ts
function std(v: unknown, c: ClassMethodDecoratorContext) {}
class A {
  @std m() {}
}
```

**37.** Що виведе програма? (`experimentalDecorators`, порядок)

```ts
function d(l: string) {
  console.log("eval", l);
  return (t: any, k: string) => console.log("apply", l);
}
class A {
  @d("a") @d("b") m() {}
}
```

**38.** Що виведе програма? (`experimentalDecorators`, декоратор класу)

```ts
function sealed(ctor: Function) {
  Object.seal(ctor.prototype);
}
@sealed
class A {
  m() {}
}
console.log(Object.isSealed(A.prototype));
```

**39.** Назвіть три можливості експериментальних декораторів, яких немає в стандартних.

**40.** Чи можна в одному проєкті використовувати і стандартні, і експериментальні декоратори?

### Рівень 5. Практика

**41.** Напишіть стандартний декоратор методу `@measure`, що виводить час виконання методу через `console.log`, зберігаючи типи.

**42.** Напишіть фабрику `@deprecated(message)`, що виводить попередження при першому виклику методу.

**43.** Напишіть декоратор `accessor` `@positive`, що кидає `RangeError` при присвоєнні від’ємного числа.

**44.** Напишіть декоратор класу `@singleton`, після якого повторне `new` повертає той самий екземпляр.

**45.** Перевірте розв’язок попередньої задачі: що виведе програма?

```ts
function singleton<T extends new (...args: any[]) => object>(Value: T, context: ClassDecoratorContext<T>) {
  let instance: InstanceType<T> | undefined;
  return class extends Value {
    constructor(...args: any[]) {
      if (instance) return instance;
      super(...args);
      instance = this as InstanceType<T>;
    }
  };
}
@singleton
class Config {
  v = Math.random();
}
console.log(new Config() === new Config());
```

**46.** Напишіть декоратор поля `@env(name)`, що бере початкове значення зі словника `ENV` (рядок), а якщо ключа немає — лишає значення з ініціалізатора.

**47.** Перевірте розв’язок попередньої задачі: що виведе програма?

```ts
const ENV: Record<string, string> = { PORT: "8080" };
function env(name: string) {
  return function (_: undefined, context: ClassFieldDecoratorContext<unknown, string>) {
    return (initial: string) => ENV[name] ?? initial;
  };
}
class Conf {
  @env("PORT") port = "3000";
  @env("HOST") host = "localhost";
}
console.log(JSON.stringify(new Conf()));
```

**48.** Що повертає декоратор методу і що відбувається, якщо він нічого не повертає?

**49.** Чим `context.access` корисний декоратору?

**50.** Чому кеш у декораторі `@memo` варто тримати у `WeakMap` за екземпляром, а не в звичайній змінній замикання?

### Відповіді

1. Вивід:

    ```text
    decorating run method
    class ready
    ```
2. `42`
3. Вивід:

    ```text
    s true false
    #p false true
    m false false
    ```
4. `1`
5. Помилка `TS1241: Unable to resolve signature of method decorator when called as an expression.`
6. Компілюється без помилок
7. Помилка `TS1238: Unable to resolve signature of class decorator when called as an expression.`
8. Компілюється без помилок
9. `number`
10. Один раз, коли визначається клас; виклики методу виконують уже повернуту декоратором функцію (обгортку)
11. Вивід:

    ```text
    factory x
    apply x
    ```
12. `7`
13. `5`
14. Вивід:

    ```text
    "Ann"
    "Bob"
    ```
15. `id is read-only 1`
16. `5 [] true`
17. Рядок 5: `TS1240: Unable to resolve signature of property decorator when called as an expression.`; рядок 5: `TS1270: Decorator function return type '(init: number) => number' is not assignable to type 'void | ((this: A, value: string) => string)'.`
18. Компілюється без помилок
19. `"accessor"`
20. Поле — звичайна властивість даних; декоратор може змінити лише його початкове значення через ініціалізатор. `accessor` — пара гетер/сетер, і декоратор може підмінити `set`, тож бачить кожне присвоєння
21. `[ 'A', 'B' ]`
22. Вивід:

    ```text
    eval a
    eval b
    eval c
    apply c
    apply b
    apply a
    ```
23. `f(g(x))`
24. Вивід:

    ```text
    defined
    init for instance
    init for instance
    ```
25. `42`
26. `{"name":"api","version":2}`
27. Помилка `TS2339: Property 'version' does not exist on type 'Api'.`
28. Вивід:

    ```text
    static method
    instance method
    instance field
    class
    ```
29. `[ 'decorate a', 'decorate b', '---', 'init a', 'init b' ]`
30. TS не змінює тип класу відповідно до значення, яке повернув декоратор: тип класу лишається таким, як оголошено, тож нове поле існує лише в рантаймі
31. `{ id: 'user_id', name: 'full_name' }`
32. `object m function`
33. `HI ANN`
34. Вивід:

    ```text
    param 0 of m
    param 1 of constructor
    param 0 of constructor
    ```
35. Помилка `TS1206: Decorators are not valid here.`
36. Помилка `TS1241: Unable to resolve signature of method decorator when called as an expression.`
37. Вивід:

    ```text
    eval a
    eval b
    apply b
    apply a
    ```
38. `true`
39. Декоратори параметрів; `emitDecoratorMetadata` (типи параметрів у рантаймі через `reflect-metadata`); доступ до дескриптора властивості `(target, key, descriptor)`
40. Ні: опція `experimentalDecorators` перемикає режим для всього проєкту, а сигнатури двох видів несумісні
41. Один із розв’язків:

    ```ts
    function measure<This, Args extends unknown[], R>(target: (this: This, ...args: Args) => R, context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => R>) {
      return function (this: This, ...args: Args): R {
        const start = performance.now();
        try {
          return target.call(this, ...args);
        } finally {
          console.log(String(context.name), (performance.now() - start).toFixed(2), "ms");
        }
      };
    }
    ```
42. Один із розв’язків:

    ```ts
    function deprecated(message: string) {
      return function <This, Args extends unknown[], R>(target: (this: This, ...args: Args) => R, context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => R>) {
        let warned = false;
        return function (this: This, ...args: Args): R {
          if (!warned) {
            console.warn(String(context.name) + ": " + message);
            warned = true;
          }
          return target.call(this, ...args);
        };
      };
    }
    ```
43. Один із розв’язків:

    ```ts
    function positive<This>(target: ClassAccessorDecoratorTarget<This, number>, context: ClassAccessorDecoratorContext<This, number>): ClassAccessorDecoratorResult<This, number> {
      return {
        set(v) {
          if (v < 0) throw new RangeError(String(context.name) + " must be positive");
          target.set.call(this, v);
        },
      };
    }
    ```
44. Один із розв’язків:

    ```ts
    function singleton<T extends new (...args: any[]) => object>(Value: T, context: ClassDecoratorContext<T>) {
      let instance: InstanceType<T> | undefined;
      return class extends Value {
        constructor(...args: any[]) {
          if (instance) return instance;
          super(...args);
          instance = this as InstanceType<T>;
        }
      };
    }
    ```
45. `true`
46. Один із розв’язків:

    ```ts
    const ENV: Record<string, string> = { PORT: "8080" };
    function env(name: string) {
      return function (_: undefined, context: ClassFieldDecoratorContext<unknown, string>) {
        return (initial: string) => ENV[name] ?? initial;
      };
    }
    ```
47. `{"port":"8080","host":"localhost"}`
48. Нову функцію, яка замінить метод у класі; якщо декоратор повертає `undefined`, метод лишається оригінальним (декоратор міг лише зареєструвати щось через `addInitializer` чи метадані)
49. Дає функції `get`/`set`/`has`, щоб пізніше прочитати або змінити значення декорованого члена на конкретному об’єкті — зокрема для `#private` членів, до яких інакше немає доступу ззовні класу
50. Тіло декоратора виконується один раз на клас, тож змінна замикання спільна для всіх екземплярів (результати змішаються); `WeakMap` дає окремий кеш для кожного об’єкта і не заважає збирачу сміття
