# npm і package.json

Ви пишете сто рядків, а запускаєте мільйон чужих. Хто вирішує, яка саме версія кожного пакета потрапить на сервер? Чому вчора збиралося, а сьогодні ні? Відповідь — у двох файлах і одному правилі про три числа.

Пов'язані нотатки: [модулі](../../common/modules.md), [[03 Процес, аргументи і сигнали]], [[13 Node у продакшні]], [[17 CI для проєкту на Node]], [[22 Образи для Node.js, Python, Go і Java]].

---

## 1. `package.json`

```json
{
  "name": "shop-api",
  "version": "1.4.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=24" },
  "scripts": {
    "dev": "node --watch --env-file=.env src/main.js",
    "test": "node --test",
    "build": "tsc"
  },
  "dependencies": { "fastify": "^5.0.0" },
  "devDependencies": { "typescript": "~5.9.0" }
}
```

- `private: true` не дасть випадково опублікувати.
- `type`, `exports`, `imports` — у [нотатці про модулі](../../common/modules.md).

| Поле | Кому потрібне |
|---|---|
| `dependencies` | програмі під час роботи |
| `devDependencies` | розробникові: тести, збирання, типи |
| `peerDependencies` | плагіну: «принесіть свій React» |
| `optionalDependencies` | можна й без нього |

## 2. Три числа

`MAJOR.MINOR.PATCH`: зламали сумісність · додали · виправили.

| Запис | Дозволяє |
|---|---|
| `1.4.2` | лише її |
| `~1.4.2` | `1.4.x`, від 2 |
| `^1.4.2` | `1.x.x`, від 1.4.2 |
| `^0.4.2` | лише `0.4.x`: до першої версії кожен `minor` може ламати |
| `>=1.4 <3` | проміжок |

```js
const parse = (v) => v.split(".").map(Number);
const compare = (a, b) => parse(a).map((x, i) => x - parse(b)[i]).find((d) => d !== 0) ?? 0;
const satisfies = (version, range) => {
  const [, sign, base] = /^([~^]?)(.+)$/.exec(range);
  const [M, m] = parse(base);
  if (!sign) return compare(version, base) === 0;
  const limit = sign === "~" || M === 0 ? `${M}.${m + 1}.0` : `${M + 1}.0.0`;
  return compare(version, base) >= 0 && compare(version, limit) < 0;
};
console.log(["1.4.1", "1.4.2", "1.10.0", "2.0.0"].map((v) => satisfies(v, "^1.4.2")));
console.log(satisfies("1.5.0", "~1.4.2"), satisfies("0.5.0", "^0.4.2"), ["1.10.0", "1.9.0"].toSorted(compare));
```

```text
[ false, true, true, false ]
false false [ '1.9.0', '1.10.0' ]
```

Спрощення: справжній `^0.0.3` дозволяє лише `0.0.3`, а є ще попередні версії на кшталт `2.0.0-beta.1`.

Semver — **обіцянка** автора, а не гарантія. Тому потрібен файл-замок.

## 3. Файл-замок

`package.json` каже «підійде будь-яка 5.x». `package-lock.json` каже «ось **ця**, з цієї адреси, з цим гешем» — для всього дерева.

- Його **комітять**. Завжди.
- **`npm ci`** — у CI і в образі: ставить точно за замком, падає, якщо він розійшовся з `package.json`, спершу стирає `node_modules`.
- **`npm install`** — на робочій машині: може змінити замок.

Так «у мене працює» і «на сервері» стають тим самим.

## 4. Дерево й дублікати

Пакет A просить `x@1`, пакет B — `x@2`. npm покладе одну версію нагорі, другу — всередині пакета. Обидві живуть у програмі, і `instanceof` між ними не спрацює.

```bash
npm ls react
npm explain lodash
npm dedupe
```

`npm explain` відповідає, **хто** притягнув пакет. Примусити версію глибоко в дереві — поле `overrides`.

**Примарна залежність.** Код імпортує `lodash`, якого немає у вашому `package.json`: він випадково лежить нагорі, бо потрібен комусь. Той оновиться — ви впадете. `pnpm` таке забороняє своєю будовою папок.

## 5. Скрипти

`package.json`

```json
{
  "name": "demo",
  "version": "1.0.0",
  "scripts": {
    "prehello": "echo before",
    "hello": "node -p \"process.env.npm_package_version\"",
    "fail": "exit 3"
  }
}
```

```text
$ npm run --silent hello
before
1.0.0
$ npm run --silent fail; echo "code $?"
code 3
```

- `pre…` і `post…` запускаються самі.
- Аргументи скрипту — після `--`.
- `node_modules/.bin` уже в `PATH`, тож досить `tsc`, а не повного шляху.
- `node --run test` запускає скрипт швидше, без npm і без `pre`/`post`.
- `npx name` завантажить і виконає пакет, якого немає. Звіряйте назву: помилка в літері — чужий код.

## 6. Монорепозиторій

`package.json`

```json
{ "name": "root", "private": true, "workspaces": ["packages/*"] }
```

`packages/core/package.json`

```json
{ "name": "@shop/core", "version": "1.0.0", "type": "module", "exports": "./index.js" }
```

`packages/core/index.js`

```js
export const tax = 0.2;
```

`packages/api/package.json`

```json
{ "name": "@shop/api", "version": "1.0.0", "type": "module", "scripts": { "start": "node main.js" }, "dependencies": { "@shop/core": "1.0.0" } }
```

`packages/api/main.js`

```js
import { tax } from "@shop/core";
console.log("tax", tax);
```

```bash
npm install --offline --no-audit --no-fund --silent && npm run --silent start -w @shop/api
```

```text
tax 0.2
```

`@shop/core` — посилання на сусідню папку: змінили — видно одразу, публікувати не треба.

## 7. Безпека ланцюга постачання

Встановлення пакета може **виконати його код** (`postinstall`) з вашими правами. Напади йдуть через викрадені облікові записи авторів, схожі назви й покинуті пакети.

1. Менше залежностей. Перш ніж ставити, спитайте, чи не вміє цього Node: `fetch`, `parseArgs`, `--env-file`, `node:test`, `styleText`, `crypto.randomUUID`.
2. `npm ci` і замок.
3. `ignore-scripts=true` у `.npmrc`; дозволяйте тим, кому справді треба.
4. Не хапайте версію, якій година: зачекайте кілька днів. Dependabot і Renovate вміють таку паузу.
5. `npm audit --omit=dev`: читайте, а не панікуйте. Вразливість у тестовій бібліотеці не дорівнює дірі на сервері.
6. Публікуєте — двофакторний вхід і публікація з CI через OIDC, без сталого токена.

Перед публікацією подивіться, **що** поїде:

`package.json`

```json
{ "name": "lib", "version": "1.0.0", "files": ["dist"] }
```

`dist/index.js`

```js
export const a = 1;
```

`.env`

```text
KEY=test
```

```bash
npm pack --dry-run 2>&1 | grep -oE "(dist/index.js|package.json|\.env)$"
```

```text
dist/index.js
package.json
```

`files` — список дозволеного: `.env` лишився вдома.

## 8. Оновлювати

- Часто й потроху, а не раз на рік усе.
- `npm outdated` показує відсталі. `patch` і `minor` — групою, `major` — по одному, з прочитаним списком змін.
- Тести мають бути такі, щоб оновлення не страшило.

npm, pnpm, Yarn розуміють той самий `package.json`. pnpm економить диск і суворіший, тож часто кращий для монорепозиторію. Замок — лише одного з них; який саме, фіксує поле `packageManager`.

## Ключовий приклад: «локально працює, на сервері впало»

**Спосіб 1. Стерти `node_modules` і встановити знову.** Інколи допомагає, нічого не пояснює.

**Спосіб 2. Закріпити всі версії** без `^`. Прямі залежності сталі, а їхні власні — ні.

**Спосіб 3. Замок у git, `npm ci` у CI та образі, однакова версія Node** (`engines`, `.nvmrc`, образ). Одне дерево всюди.

**Урок:** «та сама програма» — це код **і** точне дерево залежностей **і** версія середовища.

## Кілька способів зрозуміти

- **Рецепт і чек.** `package.json` — «борошно, будь-яке вищого ґатунку». Замок — чек із маркою та штрихкодом.
- **Гості гостей.** Запросили десятьох, прийшло тисяча. `npm explain` каже, хто кого привів.

## Передбачте

```js
console.log(["1.9.0", "1.10.0", "1.2.0"].toSorted());
console.log(["1.9.0", "1.10.0", "1.2.0"].toSorted((a, b) => a.localeCompare(b, "en", { numeric: true })));
```

```text
[ '1.10.0', '1.2.0', '1.9.0' ]
[ '1.2.0', '1.9.0', '1.10.0' ]
```

*Міркування:* рядки порівнюють посимвольно, а `1` менше за `9`. Версії — числа між крапками.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Замок у `.gitignore` | різні версії | комітити |
| `npm install` у CI | дерево пливе | `npm ci` |
| Типи й тести в `dependencies` | товстий образ | `devDependencies` |
| `npm audit fix --force` наосліп | зламані `major` | читати |
| `node_modules` з macOS у Linux-образ | рідні модулі падають | ставити всередині |
| Токен у `.npmrc` в git | викрадення | змінна середовища |

## Шпаргалка

| Треба | Команда |
|---|---|
| Точно за замком | `npm ci` |
| Лише для роботи | `npm ci --omit=dev` |
| Хто притягнув | `npm explain name` |
| Застарілі | `npm outdated` |
| Скрипт у пакеті | `npm run test -w name` |
| Що опублікується | `npm pack --dry-run` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що дозволяє `^2.3.1`: 2.3.0, 2.9.0, 3.0.0?

**2.** Виправили помилку, додали необов'язковий параметр, перейменували функцію. Які версії після 1.2.3?

**3.** Куди `typescript`, а куди `pg`?

**4.** Чим `npm ci` відрізняється від `npm install`?

### Рівень 2. Розібратися

**5.** Після `npm ci --omit=dev` служба не знаходить `dotenv`. Чому?

**6.** `import x from "y"` працює, хоча `y` немає в `package.json`. Чи добре це?

**7.** У замку конфлікт злиття. Що робити?

**8.** Плагін для React має React у `dependencies`. Чим це загрожує?

### Рівень 3. Написати

**9.** Знайти найновішу версію, яку дозволяє `^`.

**10.** Знайти імпорти, яких немає в `package.json`.

**11.** Впорядкувати пакети монорепозиторію так, щоб залежності збиралися першими.

### Відповіді

1. Лише 2.9.0.

2. 1.2.4; 1.3.0; 2.0.0.

3. `typescript` — у `devDependencies`, `pg` — у `dependencies`.

4. Ставить точно за замком, не змінює його, падає в разі розбіжності й починає з чистої папки.

5. Його записали в `devDependencies`, а програма імпортує під час роботи. Або обійтися `--env-file`.

6. Ні, це примарна залежність. Додайте явно.

7. Не правити руками. Розв'язати `package.json`, взяти одну версію замка й виконати `npm install`: npm добудує.

8. Друга копія React і «Invalid hook call». Потрібне `peerDependencies`.

9. Один з розв'язків:

   ```js
   const nums = (v) => v.split(".").map(Number);
   const less = (a, b) => {
     const [x, y] = [nums(a), nums(b)];
     const i = x.findIndex((n, k) => n !== y[k]);
     return i !== -1 && x[i] < y[i];
   };
   const best = (versions, base) =>
     versions.filter((v) => nums(v)[0] === nums(base)[0] && !less(v, base)).reduce((a, b) => (a && less(b, a) ? a : b), null);
   console.log(best(["1.2.0", "1.10.1", "1.9.9", "2.0.0"], "1.3.0"), best(["1.0.0"], "1.3.0"));
   ```

   ```text
   1.10.1 null
   ```

10. Один з розв'язків:

   ```js
   import { builtinModules } from "node:module";
   const packageName = (s) => s.split("/").slice(0, s.startsWith("@") ? 2 : 1).join("/");
   const missing = (code, pkg) => {
     const known = new Set([...Object.keys(pkg.dependencies ?? {}), ...builtinModules]);
     const used = [...code.matchAll(/from\s+["']([^."'#][^"']*)["']/g)].map((m) => m[1]).filter((s) => !s.startsWith("node:"));
     return [...new Set(used.map(packageName))].filter((n) => !known.has(n));
   };
   const code = 'import a from "lodash/map.js";\nimport b from "@x/y/z";\nimport c from "fs";\nimport d from "./d.js";\nimport e from "pg";';
   console.log(missing(code, { dependencies: { pg: "^8" } }));
   ```

   ```text
   [ 'lodash', '@x/y' ]
   ```

11. Один з розв'язків:

   ```js
   const buildOrder = (packages) => {
     const byName = new Map(packages.map((p) => [p.name, p]));
     const done = new Set();
     const visit = (p, path = []) => {
       if (done.has(p.name)) return;
       if (path.includes(p.name)) throw new Error(`cycle: ${[...path, p.name].join(" → ")}`);
       for (const d of Object.keys(p.dependencies ?? {})) if (byName.has(d)) visit(byName.get(d), [...path, p.name]);
       done.add(p.name);
     };
     packages.forEach((p) => visit(p));
     return [...done];
   };
   console.log(buildOrder([{ name: "api", dependencies: { core: "1", pg: "8" } }, { name: "web", dependencies: { ui: "1" } }, { name: "ui", dependencies: { core: "1" } }, { name: "core" }]));
   ```

   ```text
   [ 'core', 'api', 'ui', 'web' ]
   ```
