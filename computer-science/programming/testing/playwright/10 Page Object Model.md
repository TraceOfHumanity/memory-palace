# Page Object Model

Page Object Model (POM) — спосіб організувати тести, за якого знання про будову сторінки (локатори, послідовності дій) живе в окремому класі, а тест говорить мовою предметної області: «додай лампу в кошик», «оформи замовлення». Коли розмітка змінюється, правлять один клас, а не сто тестів. Нотатка пояснює, що класти в сторінковий об'єкт, а що — ні, як описати локатори, дії й компоненти, як повертати наступну сторінку, чи місце перевіркам у POM, як підключати об'єкти через фікстури, як поєднувати їх з `test.step`, і коли POM — зайвий шар, а краще прості функції.

Пов'язані нотатки: [[04 Локатори|Локатори]], [[09 Фікстури|Фікстури]], [[18 Практика|Практика]], [[Playwright — зміст]].

---

## 1. Кілька способів зрозуміти POM

### Сторінковий об'єкт — словник сторінки

Тест не повинен знати, що кнопка додавання — це `getByTestId('product-lamp').getByRole('button')`. Він має знати, що на сторінці каталогу можна «додати товар». Клас перекладає слова тесту на локатори: одне місце, де зібрані всі знання про розмітку.

### Сторінковий об'єкт — API для людей

Метод `catalog.add('Desk lamp')` — це API для автора тестів, як API бібліотеки для програміста. Хороший API простий, послідовний і приховує деталі; поганий — дублює кожен клік (`clickAddButtonOfFirstCard`).

### Сторінковий об'єкт — межа змін

Дизайнер переніс кнопку, розробник замінив `id` на `data-testid`, кнопку *Checkout* перейменували на *Place order* — змінюється сторінковий об'єкт, тести залишаються. Якщо після зміни розмітки треба правити тести, межа проведена неправильно.

### Ключовий приклад чотирма способами

Сторінка магазину з нотатки [[04 Локатори|Локатори]]. Сценарій: додати лампу і крісло, перевірити кошик.

```ts
import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT ?? 3000);

export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  workers: 1,
  use: { baseURL: `http://localhost:${port}` },
  webServer: { command: 'node site/serve.mjs', url: `http://localhost:${port}/shop.html` },
});
```

**1. Локатори в тесті:**

```ts
import { test, expect } from '@playwright/test';

test('cart with two products', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByTestId('product-lamp').getByRole('button', { name: 'Add to cart' }).click();
  await page.getByTestId('product-chair').getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('complementary', { name: 'Cart' }).getByRole('listitem')).toHaveText(['Desk lamp', 'Desk chair']);
  await expect(page.getByTestId('cart-total')).toHaveText('$145');
});
```

```text
✓ cart with two products
```

Для одного тесту добре. Для двадцяти — двадцять копій `getByTestId('product-lamp').getByRole('button', …)`.

**2. Функції-кроки:**

```ts
import type { Page } from '@playwright/test';

export async function openShop(page: Page) {
  await page.goto('/shop.html');
}

export async function addToCart(page: Page, name: string) {
  await page.locator('.card').filter({ has: page.getByRole('heading', { name, exact: true }) }).getByRole('button', { name: 'Add to cart' }).click();
}

export function cartItems(page: Page) {
  return page.getByRole('complementary', { name: 'Cart' }).getByRole('listitem');
}
```

```ts
import { test, expect } from '@playwright/test';
import { openShop, addToCart, cartItems } from './steps';

test('cart with two products', async ({ page }) => {
  await openShop(page);
  await addToCart(page, 'Desk lamp');
  await addToCart(page, 'Desk chair');
  await expect(cartItems(page)).toHaveText(['Desk lamp', 'Desk chair']);
});
```

```text
✓ cart with two products
```

Просто й зрозуміло. Але кожна функція отримує `page`, і знання про сторінку розкидане по окремих функціях без спільної структури.

**3. Клас сторінки:**

```ts
import type { Locator, Page } from '@playwright/test';

export class ShopPage {
  readonly heading: Locator;
  readonly cart: Locator;
  readonly cartItems: Locator;
  readonly total: Locator;
  readonly checkout: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
    this.cart = page.getByRole('complementary', { name: 'Cart' });
    this.cartItems = this.cart.getByRole('listitem');
    this.total = page.getByTestId('cart-total');
    this.checkout = this.cart.getByRole('button', { name: 'Checkout' });
  }

  async goto() {
    await this.page.goto('/shop.html');
  }

  product(name: string) {
    return this.page.locator('.card').filter({ has: this.page.getByRole('heading', { name, exact: true }) });
  }

  async add(...names: string[]) {
    for (const name of names) {
      await this.product(name).getByRole('button', { name: 'Add to cart' }).click();
    }
  }
}
```

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('cart with two products', async ({ page }) => {
  const shop = new ShopPage(page);
  await shop.goto();
  await shop.add('Desk lamp', 'Desk chair');
  await expect(shop.cartItems).toHaveText(['Desk lamp', 'Desk chair']);
  await expect(shop.total).toHaveText('$145');
});
```

```text
✓ cart with two products
```

**4. Клас через фікстуру:**

```ts
import { test as base, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

export const test = base.extend<{ shop: ShopPage }>({
  shop: async ({ page }, use) => {
    const shop = new ShopPage(page);
    await shop.goto();
    await use(shop);
  },
});

export { expect };
```

```ts
import { test, expect } from './fixtures';

test('cart with two products', async ({ shop }) => {
  await shop.add('Desk lamp', 'Desk chair');
  await expect(shop.cartItems).toHaveText(['Desk lamp', 'Desk chair']);
  await expect(shop.total).toHaveText('$145');
});
```

```text
✓ cart with two products
```

Тест — лише сценарій і перевірки. Створення об'єкта і відкриття сторінки — у фікстурі.

## 2. Що класти в сторінковий об'єкт

| Належить | Не належить |
|---|---|
| Локатори елементів сторінки | Дані тесту (імена, суми), крім значень за замовчуванням |
| Дії користувача: `add`, `search`, `checkout` | Логіка вибору сценарію (`if` за роллю, середовищем) |
| Навігація: `goto()`, перехід на наступну сторінку | Перевірки бізнес-правил («сума зі знижкою правильна») |
| Параметризовані локатори: `product(name)` | Знання про інші сторінки, крім повернення їх об'єктів |
| Очікування, без яких дія не завершена | `waitForTimeout`, `force: true` |

### Локатори: поля чи гетери

Локатор лінивий: створення `page.getByRole(...)` нічого не шукає. Тому локатори в конструкторі — це безпечно, вони не застаріють після перезавантаження чи перемальовування:

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('locators created before the page exists', async ({ page }) => {
  const shop = new ShopPage(page);
  console.log('created on', JSON.stringify(page.url()));
  await shop.goto();
  await shop.add('Desk lamp');
  await page.reload();
  await shop.add('Desk chair');
  await expect(shop.cartItems).toHaveText(['Desk chair']);
  console.log(String(shop.cartItems));
});
```

```text
▶ created on "about:blank"
▶ getByRole('complementary', { name: 'Cart' }).getByRole('listitem')
✓ locators created before the page exists
```

Поля `readonly` в конструкторі — найпоширеніший стиль у документації Playwright. Гетери (`get total() { return … }`) теж працюють і зручні, коли локатор залежить від стану об'єкта.

### Дії повертають результат або наступну сторінку

Метод, що веде на іншу сторінку, повертає її об'єкт — тоді тест не може випадково шукати елементи не на тій сторінці:

```ts
import type { Locator, Page } from '@playwright/test';

export class CartPage {
  readonly heading: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByRole('heading', { level: 1 });
  }
}
```

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';
import { CartPage } from '../pages/cart-page';

class NavShopPage extends ShopPage {
  async openCart() {
    await this.page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cart' }).click();
    await this.page.waitForURL('**/cart.html');
    return new CartPage(this.page);
  }
}

test('navigates to the cart page', async ({ page }) => {
  const shop = new NavShopPage(page);
  await shop.goto();
  const cart = await shop.openCart();
  console.log(cart.constructor.name, new URL(cart.page.url()).pathname);
  await expect(cart.page.getByText('not found')).toBeVisible();
});
```

```text
▶ CartPage /cart.html
✓ navigates to the cart page
```

Сторінки `cart.html` немає на сервері, тож об'єкт показує сторінку з 404 — але перехід описаний одним методом.

## 3. Перевірки: у тесті чи в об'єкті

Офіційна рекомендація і загальна практика — **перевірки в тестах**, об'єкти лише дають локатори:

```ts
await expect(shop.total).toHaveText('$145');
```

Так у звіті й коді видно, що саме перевіряється, а об'єкт не роздувається методами `verifyTotalIs145`. Винятки, які часто роблять:

- **очікування як частина дії**: `login()` чекає, поки з'явиться ім'я користувача, бо без цього дія не завершена;
- **повторювана складна перевірка**, яку природно назвати мовою предметної області: `expectCart(['Desk lamp'], '$25')`.

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

class CheckedShopPage extends ShopPage {
  async expectCart(items: string[], total: string) {
    await test.step(`cart has ${items.length} item(s), total ${total}`, async () => {
      await expect(this.cartItems).toHaveText(items);
      await expect(this.total).toHaveText(total);
    }, { box: true });
  }
}

test('domain assertion', async ({ page }) => {
  const shop = new CheckedShopPage(page);
  await shop.goto();
  await shop.add('Desk lamp');
  await shop.expectCart(['Desk lamp'], '$25');
  await shop.expectCart(['Desk lamp'], '$30');
});
```

```text
✘ domain assertion
    Error: expect(locator).toHaveText(expected) failed
    Locator:  getByTestId('cart-total')
    Expected: "$30"
    Received: "$25"
    Timeout:  5000ms
    - waiting for getByTestId('cart-total')
```

`box: true` у `test.step` робить так, що помилка вказує на рядок тесту, а не на рядок усередині методу, — тест читається як специфікація навіть у звіті про падіння.

## 4. Компоненти

Повторювані частини інтерфейсу (шапка, кошик, модальне вікно, рядок таблиці) — окремі класи, що приймають **корінний локатор**. Сторінки складаються з компонентів:

```ts
import type { Locator, Page } from '@playwright/test';

export class ProductCard {
  readonly name: Locator;
  readonly price: Locator;
  readonly addButton: Locator;

  constructor(readonly root: Locator) {
    this.name = root.getByRole('heading');
    this.price = root.locator('.price');
    this.addButton = root.getByRole('button');
  }

  async add() {
    await this.addButton.click();
  }
}

export class CartWidget {
  readonly items: Locator;
  readonly total: Locator;

  constructor(readonly root: Locator) {
    this.items = root.getByRole('listitem');
    this.total = root.getByTestId('cart-total');
  }
}

export class Catalog {
  readonly cart: CartWidget;

  constructor(readonly page: Page) {
    this.cart = new CartWidget(page.getByRole('complementary', { name: 'Cart' }));
  }

  card(testId: string) {
    return new ProductCard(this.page.getByTestId(testId));
  }

  async cards() {
    return (await this.page.locator('.card').all()).map(root => new ProductCard(root));
  }
}
```

```ts
import { test, expect } from '@playwright/test';
import { Catalog } from '../pages/components';

test('composes components', async ({ page }) => {
  await page.goto('/shop.html');
  const catalog = new Catalog(page);
  await catalog.card('product-chair').add();
  await expect(catalog.cart.items).toHaveText(['Desk chair']);
  await expect(catalog.cart.total).toHaveText('$120');

  for (const card of await catalog.cards()) {
    console.log(await card.name.textContent(), await card.price.textContent(), await card.addButton.isEnabled());
  }
});
```

```text
▶ Desk lamp $25 true
▶ Desk chair $120 true
▶ Lamp shade $8 false
✓ composes components
```

Компонент шукає все **всередині** свого кореня, тож дві однакові картки не плутаються. `cards()` з `all()` не чекає: його викликають, коли список уже відомий як завантажений.

## 5. Об'єкти через фікстури

Фікстура створює об'єкт для кожного тесту, який його назвав. Кілька сторінок — кілька фікстур в одному `extend`:

```ts
import { test as base, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';
import { Catalog } from '../pages/components';

const test = base.extend<{ shop: ShopPage; catalog: Catalog }>({
  shop: async ({ page }, use) => {
    const shop = new ShopPage(page);
    await shop.goto();
    await use(shop);
  },
  catalog: async ({ page, shop }, use) => {
    await use(new Catalog(page));
  },
});

test('two views of the same page', async ({ shop, catalog }) => {
  await shop.add('Desk lamp');
  await expect(catalog.cart.total).toHaveText('$25');
  console.log(shop.page === catalog.page);
});
```

```text
▶ true
✓ two views of the same page
```

Обидва об'єкти працюють з тією самою `page` тесту. `catalog` залежить від `shop`, тож сторінку відкрито до того, як тест почнеться.

## 6. Кроки у звіті

Методи сторінкових об'єктів — природні кроки звіту. `test.step` усередині методу показує в trace і HTML-звіті «Add Desk lamp» замість трьох внутрішніх дій:

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

class SteppedShopPage extends ShopPage {
  async add(...names: string[]) {
    for (const name of names) {
      await test.step(`add ${name}`, () => super.add(name));
    }
  }
}

test('reports steps', async ({ page }) => {
  const shop = new SteppedShopPage(page);
  await shop.goto();
  await shop.add('Desk lamp', 'Desk chair');
  await expect(shop.total).toHaveText('$145');
});
```

```text
✓ reports steps
```

```sh
PLAYWRIGHT_LIST_PRINT_STEPS=1 npx playwright test tests/steps.spec.ts > run.log
grep -E "add |✓" run.log | sed -E 's/ \([0-9.]+m?s\)//; s/^ +//'
```

```text
1.1 tests/steps.spec.ts:12:1 › reports steps › add Desk lamp
1.2 tests/steps.spec.ts:12:1 › reports steps › add Desk chair
✓  1 tests/steps.spec.ts:12:1 › reports steps
```

## 7. Коли POM зайвий

| Ситуація | Краще |
|---|---|
| Кілька тестів на просту сторінку | Локатори в тесті або функції-кроки |
| Сторінка змінюється рідко і тестів мало | Функції-кроки |
| Елемент використовується в одному тесті | Локатор у тесті, не в об'єкті |
| Об'єкт став «божественним класом» на 50 методів | Розбити на компоненти |
| Тести перевіряють API, а не інтерфейс | Фікстури з клієнтом API (див. [[13 API-тестування|API-тестування]]) |

Ознаки поганого сторінкового об'єкта: методи на кожен клік (`clickAddButton`), перевірки з конкретними даними (`checkTotalIs145`), `if` за типом користувача, методи, що повертають сирі рядки CSS-селекторів замість локаторів, `waitForTimeout` усередині.

Альтернативи: **функції-кроки** (простіше, без класів), **Screenplay** (актори, завдання, питання — для дуже великих наборів), **компонентні фікстури** (кожна фікстура повертає маленький об'єкт без класу).

## 8. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| POM обов'язковий у Playwright | Це підхід, не вимога; для малих наборів функції простіші |
| Локатори в конструкторі застаріють після перезавантаження | Локатор лінивий і шукає елемент у момент дії |
| Кожен клік — окремий метод | Метод — дія користувача мовою предметної області |
| Перевірки мають бути в сторінкових об'єктах | Зазвичай — у тестах; в об'єкті хіба що доменні перевірки з `test.step` |
| Сторінковий об'єкт знає про тестові дані | Дані передає тест параметрами |
| Компонент шукає елементи на всій сторінці | Компонент шукає всередині свого кореневого локатора |
| `new ShopPage(page)` відкриває сторінку | Конструктор лише описує локатори; відкриває `goto()` або фікстура |
| Для кожного тесту треба вручну створювати об'єкти | Фікстура створює їх і передає параметром |
| Метод навігації може повертати `void` | Краще повертати об'єкт наступної сторінки |
| `all()` у компоненті дочекається списку | Не чекає; спершу дочекатися перевіркою |

## 9. Шпаргалка

| Що | Як |
|---|---|
| Клас сторінки | `class ShopPage { constructor(readonly page: Page) { this.x = page.getBy…(…) } }` |
| Локатор | `readonly total: Locator` у конструкторі або гетер |
| Параметризований локатор | `product(name: string) { return this.page.locator('.card').filter({ has: … }) }` |
| Дія | `async add(name: string) { await this.product(name).getByRole('button').click() }` |
| Навігація | `async goto() { await this.page.goto('/shop.html') }` |
| Перехід | `async openCart() { …; return new CartPage(this.page) }` |
| Компонент | `class CartWidget { constructor(readonly root: Locator) {…} }` |
| Через фікстуру | `shop: async ({ page }, use) => { const s = new ShopPage(page); await s.goto(); await use(s) }` |
| Крок у звіті | `await test.step('add lamp', async () => {...}, { box: true })` |
| Перевірка | у тесті: `await expect(shop.total).toHaveText('$145')` |

## Задачі для закріплення

Сторінка — `shop.html`, класи — `pages/shop-page.ts`, `pages/components.ts` з розділів 1 і 4. Відповідь — що виведе тест.

### Рівень 1. Основи

**1.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('heading', async ({ page }) => {
  const shop = new ShopPage(page);
  await shop.goto();
  console.log(await shop.heading.textContent(), await shop.total.textContent());
});
```

**2.** Яку проблему розв'язує POM? Опишіть одним реченням.

**3.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('constructor does not navigate', async ({ page }) => {
  const shop = new ShopPage(page);
  console.log(JSON.stringify(page.url()), await shop.heading.count());
});
```

**4.** Де мають бути перевірки — у тесті чи в сторінковому об'єкті? Чому?

**5.** Що виведе тест?

```ts
import { test, expect } from './fixtures';

test('one product', async ({ shop }) => {
  await shop.add('Desk chair');
  console.log(await shop.cartItems.allTextContents(), await shop.total.textContent());
});
```

**6.** Чим метод `add('Desk lamp')` кращий за метод `clickAddButtonInFirstCard()`?

**7.** Що виведе тест?

```ts
import { test, expect } from './fixtures';

test('product locator', async ({ shop }) => {
  console.log(await shop.product('Lamp shade').locator('.price').textContent());
  console.log(await shop.product('Lamp').count());
});
```

**8.** Чому `product(name)` використовує `exact: true` у фільтрі за заголовком?

**9.** Що виведе тест?

```ts
import { test, expect } from './fixtures';

test('disabled product', async ({ shop }) => {
  await expect(shop.product('Lamp shade').getByRole('button')).toBeDisabled();
  await expect(shop.checkout).toBeEnabled();
  console.log(await shop.product('Lamp shade').getByRole('button').textContent());
});
```

**10.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('to string', async ({ page }) => {
  const shop = new ShopPage(page);
  console.log(String(shop.checkout));
});
```

### Рівень 2. Дії і стан

**11.** Що виведе тест?

```ts
import { test, expect } from './fixtures';

test('add the same product twice', async ({ shop }) => {
  await shop.add('Desk lamp', 'Desk lamp');
  await expect(shop.total).toHaveText('$50');
  console.log(await shop.cartItems.count());
});
```

**12.** Що виведе тест?

```ts
import { test } from './fixtures';

test('out of stock product', async ({ shop }) => {
  test.setTimeout(3000);
  await shop.add('Lamp shade');
});
```

**13.** Що виведе тест?

```ts
import { test } from './fixtures';

test('unknown product', async ({ shop, page }) => {
  await shop.product('Desk fan').getByRole('button', { name: 'Add to cart' }).click({ timeout: 1000 });
});
```

**14.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('two objects, one page', async ({ page }) => {
  const a = new ShopPage(page);
  const b = new ShopPage(page);
  await a.goto();
  await a.add('Desk lamp');
  console.log(await b.total.textContent());
});
```

**15.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('object per tab', async ({ page, context }) => {
  const first = new ShopPage(page);
  const second = new ShopPage(await context.newPage());
  await first.goto();
  await second.goto();
  await first.add('Desk chair');
  console.log(await first.total.textContent(), await second.total.textContent());
});
```

**16.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

class SearchableShop extends ShopPage {
  readonly search = this.page.getByRole('searchbox', { name: 'Search' });

  async searchFor(text: string) {
    await this.search.fill(text);
    await this.search.press('Enter');
  }
}

test('subclass adds an action', async ({ page }) => {
  const shop = new SearchableShop(page);
  await shop.goto();
  await shop.searchFor('chair');
  await page.waitForURL(/\?/);
  console.log(JSON.stringify(page.url().replace(/^.*\//, '')));
});
```

**17.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { Catalog } from '../pages/components';

test('card fields', async ({ page }) => {
  await page.goto('/shop.html');
  const card = new Catalog(page).card('product-lamp');
  console.log(await card.name.textContent(), await card.price.textContent());
  console.log(String(card.price));
});
```

**18.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { Catalog } from '../pages/components';

test('cards before load', async ({ page }) => {
  const catalog = new Catalog(page);
  console.log((await catalog.cards()).length);
  await page.goto('/shop.html');
  console.log((await catalog.cards()).length);
});
```

**19.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

class ShopWithGetter extends ShopPage {
  get firstPrice() {
    return this.page.locator('.price').first();
  }
}

test('getter', async ({ page }) => {
  const shop = new ShopWithGetter(page);
  await shop.goto();
  console.log(await shop.firstPrice.textContent(), shop.firstPrice === shop.firstPrice);
});
```

**20.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('reload keeps the object working', async ({ page }) => {
  const shop = new ShopPage(page);
  await shop.goto();
  await shop.add('Desk lamp');
  await page.reload();
  console.log(await shop.total.textContent());
});
```

### Рівень 3. Компоненти і навігація

**21.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { Catalog } from '../pages/components';

test('enabled cards', async ({ page }) => {
  await page.goto('/shop.html');
  const cards = await new Catalog(page).cards();
  const enabled = [];
  for (const card of cards) if (await card.addButton.isEnabled()) enabled.push(await card.name.textContent());
  console.log(enabled);
});
```

**22.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { CartWidget } from '../pages/components';

test('widget scoped to its root', async ({ page }) => {
  await page.goto('/shop.html');
  const widget = new CartWidget(page.getByRole('main'));
  console.log(await widget.total.count(), await widget.items.count());
});
```

**23.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ProductCard } from '../pages/components';

test('card from a filter', async ({ page }) => {
  await page.goto('/shop.html');
  const card = new ProductCard(page.locator('.card').filter({ hasText: '$120' }));
  await card.add();
  console.log(await card.name.textContent(), await page.getByTestId('cart-total').textContent());
});
```

**24.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { ProductCard } from '../pages/components';

test('ambiguous root', async ({ page }) => {
  await page.goto('/shop.html');
  const card = new ProductCard(page.locator('.card').filter({ hasText: 'Desk' }));
  await card.add();
});
```

**25.** Що виведе тест?

```ts
import { test, expect, type Page, type Locator } from '@playwright/test';

class Banner {
  readonly close: Locator;
  constructor(readonly root: Locator) {
    this.close = root.getByRole('button', { name: 'Close banner' });
  }
}

class Header {
  readonly banner: Banner;
  readonly links: Locator;
  constructor(readonly page: Page) {
    const root = page.getByRole('banner');
    this.banner = new Banner(root.locator('.banner'));
    this.links = root.getByRole('navigation', { name: 'Main' }).getByRole('link');
  }
}

test('nested components', async ({ page }) => {
  await page.goto('/shop.html');
  const header = new Header(page);
  console.log(await header.links.allTextContents());
  console.log(String(header.banner.close));
});
```

**26.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

class FluentShop extends ShopPage {
  async addAll(names: string[]) {
    await this.add(...names);
    return this;
  }
}

test('fluent', async ({ page }) => {
  const shop = new FluentShop(page);
  await shop.goto();
  const same = await shop.addAll(['Desk lamp']);
  console.log(same === shop, await (await same.addAll(['Desk chair'])).total.textContent());
});
```

**27.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { CartPage } from '../pages/cart-page';

test('page object for a 404', async ({ page }) => {
  await page.goto('/cart.html');
  const cart = new CartPage(page);
  console.log(await cart.heading.count(), await page.textContent('body'));
});
```

**28.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { Catalog } from '../pages/components';

test('cart widget after adding', async ({ page }) => {
  await page.goto('/shop.html');
  const catalog = new Catalog(page);
  for (const id of ['product-lamp', 'product-chair', 'product-lamp']) await catalog.card(id).add();
  await expect(catalog.cart.items).toHaveCount(3);
  console.log(await catalog.cart.items.allTextContents(), await catalog.cart.total.textContent());
});
```

**29.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { Catalog } from '../pages/components';

test('price sum through components', async ({ page }) => {
  await page.goto('/shop.html');
  let sum = 0;
  for (const card of await new Catalog(page).cards()) sum += Number((await card.price.textContent())!.slice(1));
  console.log(sum);
});
```

**30.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('object from the popup', async ({ page }) => {
  await page.goto('/shop.html');
  await page.evaluate(() => {
    const a = Object.assign(document.createElement('a'), { href: '/shop.html', target: '_blank', textContent: 'Open in a new tab' });
    document.body.append(a);
  });
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Open in a new tab' }).click();
  const shop = new ShopPage(await popupPromise);
  await shop.add('Desk lamp');
  console.log(await shop.total.textContent(), await page.getByTestId('cart-total').textContent());
});
```

### Рівень 4. Фікстури, кроки, перевірки

**31.** Що виведе тест?

```ts
import { test as base } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

const test = base.extend<{ shop: ShopPage }>({
  shop: async ({ page }, use) => {
    console.log('creating ShopPage');
    await use(new ShopPage(page));
  },
});

test('uses shop', async ({ shop }) => console.log('test with', shop.constructor.name));
test('does not use shop', async ({ page }) => console.log('test without'));
```

**32.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

class CheckedShop extends ShopPage {
  async expectTotal(total: string) {
    await test.step(`total is ${total}`, async () => {
      await expect(this.total).toHaveText(total, { timeout: 500 });
    }, { box: true });
  }
}

test('boxed step error location', async ({ page }) => {
  const shop = new CheckedShop(page);
  await shop.goto();
  await shop.expectTotal('$1');
});
```

**33.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

class StepShop extends ShopPage {
  async addWithStep(name: string) {
    return test.step(`add ${name}`, async () => {
      await this.add(name);
      return this.total.textContent();
    });
  }
}

test('step returns a value', async ({ page }) => {
  const shop = new StepShop(page);
  await shop.goto();
  console.log(await shop.addWithStep('Desk chair'));
});
```

**34.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

class StepShop extends ShopPage {
  async buy(name: string) {
    await test.step(`buy ${name}`, async () => {
      await test.step('add to cart', () => this.add(name));
      await test.step('checkout', () => this.checkout.click());
    });
  }
}

test('nested steps', async ({ page }) => {
  const shop = new StepShop(page);
  await shop.goto();
  await shop.buy('Desk lamp');
});
```

```sh
PLAYWRIGHT_LIST_PRINT_STEPS=1 npx playwright test tests/t34.spec.ts > run.log
grep -E "buy|add to cart|checkout|✓" run.log | sed -E 's/ \([0-9.]+m?s\)//; s/^ +//'
```

**35.** Що виведе тест?

```ts
import { test as base, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';
import { Catalog } from '../pages/components';

const test = base.extend<{ shop: ShopPage; catalog: Catalog }>({
  shop: async ({ page }, use) => {
    const shop = new ShopPage(page);
    await shop.goto();
    await use(shop);
  },
  catalog: async ({ page }, use) => use(new Catalog(page)),
});

test('catalog without shop', async ({ catalog, page }) => {
  console.log(JSON.stringify(page.url()), (await catalog.cards()).length);
});
```

**36.** Що виведе тест?

```ts
import { test, expect } from './fixtures';

test.describe('cart', () => {
  test.beforeEach(async ({ shop }) => {
    await shop.add('Desk lamp');
  });

  test('has the lamp', async ({ shop }) => {
    await expect(shop.cartItems).toHaveText(['Desk lamp']);
    console.log('total', await shop.total.textContent());
  });
});
```

**37.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('expect with a POM locator and a message', async ({ page }) => {
  const shop = new ShopPage(page);
  await shop.goto();
  await expect(shop.total, 'cart should be empty for a new visitor').toHaveText('$0');
  await expect(shop.cartItems).toHaveCount(0);
  console.log('ok');
});
```

**38.** Що виведе тест?

```ts
import { test } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('page object properties', async ({ page }) => {
  const shop = new ShopPage(page);
  console.log(Object.keys(shop));
});
```

**39.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

test('parameterized test with POM', async ({ page }) => {
  const shop = new ShopPage(page);
  for (const [name, total] of [['Desk lamp', '$25'], ['Desk chair', '$145']] as const) {
    await test.step(name, async () => {
      if (name === 'Desk lamp') await shop.goto();
      await shop.add(name);
      await expect(shop.total).toHaveText(total);
    });
  }
  console.log(await shop.cartItems.allTextContents());
});
```

**40.** Що виведе тест?

```ts
import { test as base, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

const test = base.extend<{ shop: ShopPage }>({
  shop: async ({ page }, use) => {
    const shop = new ShopPage(page);
    await shop.goto();
    await use(shop);
    console.log('after test, items:', await shop.cartItems.count());
  },
});

test('fixture sees the final state', async ({ shop }) => {
  await shop.add('Desk lamp', 'Desk chair');
});
```

### Рівень 5. Практика

**41.** Напишіть сторінковий об'єкт `SearchForm` як компонент з методом `search(text)` і локатором `input`.

**42.** Додайте до `ShopPage` метод `addAll()`, що додає всі доступні товари, і перевірте суму.

**43.** Перепишіть поганий сторінковий об'єкт:

```ts
class Shop {
  constructor(public page: Page) {}
  async clickLampButton() { await this.page.click('[data-testid=product-lamp] button'); }
  async checkTotalIs25() { expect(await this.page.textContent('[data-testid=cart-total]')).toBe('$25'); }
  async waitABit() { await this.page.waitForTimeout(1000); }
}
```

**44.** Зробіть фікстуру `pages`, що повертає об'єкт з усіма сторінковими об'єктами (`pages.shop`, `pages.catalog`).

**45.** Напишіть доменну перевірку `expectProducts(names)` у `Catalog` з `test.step` і `box: true`.

**46.** Як організувати папки для 30 сторінкових об'єктів і 10 компонентів?

**47.** Розробник замінив `data-testid="product-lamp"` на `data-testid="sku-101"`. Що змінити, щоб тести продовжили працювати, і що це каже про якість POM?

**48.** Тест має пройти сценарій: каталог → кошик → оформлення → підтвердження. Як описати переходи, щоб тест не міг викликати метод не тієї сторінки?

**49.** Коли ви відмовилися б від POM на користь функцій-кроків?

**50.** Сторінковий об'єкт отримав 60 методів. Як його розбити?

### Відповіді

**1.**

```text
▶ Catalog $0
✓ heading
```

**2.** Дублювання знань про розмітку в тестах: POM збирає локатори й дії сторінки в одному місці, тож зміна розмітки правиться один раз, а тести читаються мовою предметної області.

**3.**

```text
▶ "about:blank" 0
✓ constructor does not navigate
```

Конструктор лише створює локатори; сторінка ще порожня (`about:blank`).

**4.** У тестах: так видно, що саме перевіряє тест, звіт показує конкретну перевірку, а об'єкт не обростає методами під кожне значення. Винятки — очікування, без якого дія не завершена, і доменні перевірки, які повторюються в багатьох тестах (тоді з `test.step` і `box: true`).

**5.**

```text
▶ [ 'Desk chair' ] $120
✓ one product
```

**6.** Він описує дію користувача, а не розмітку: тест не зміниться, якщо картки переставлять, а кнопку перейменують. Він параметризований — один метод для всіх товарів.

**7.**

```text
▶ $8
▶ 0
✓ product locator
```

`exact: true` не дає `Lamp` збігтися з `Desk lamp` і `Lamp shade`.

**8.** Без `exact` назва `Desk lamp` збіглася б як підрядок і з заголовком `Desk lamp`, і з будь-яким `Desk lamp pro`; `Lamp` — з `Desk lamp` і `Lamp shade`. Точний збіг робить параметризований локатор однозначним.

**9.**

```text
▶ Out of stock
✓ disabled product
```

**10.**

```text
▶ getByRole('complementary', { name: 'Cart' }).getByRole('button', { name: 'Checkout' })
✓ to string
```

**11.**

```text
▶ 2
✓ add the same product twice
```

**12.**

```text
✘ out of stock product
    Test timeout of 3000ms exceeded.
    Error: locator.click: Test timeout of 3000ms exceeded.
    - waiting for locator('.card').filter({ has: getByRole('heading', { name: 'Lamp shade', exact: true }) }).getByRole('button', { name: 'Add to cart' })
```

Кнопка вимкнена, і клік чекає, поки вона стане активною, — до тайм-ауту тесту.

**13.**

```text
✘ unknown product
    TimeoutError: locator.click: Timeout 1000ms exceeded.
    - waiting for locator('.card').filter({ has: getByRole('heading', { name: 'Desk fan', exact: true }) }).getByRole('button', { name: 'Add to cart' })
```

**14.**

```text
▶ $25
✓ two objects, one page
```

Обидва об'єкти — лише описи над однією сторінкою.

**15.**

```text
▶ $120 $0
✓ object per tab
```

**16.**

```text
▶ "shop.html?"
✓ subclass adds an action
```

Форма пошуку без `action` відправляється на ту саму адресу. Поле не має атрибута `name`, тож у запит не потрапляє нічого — лишається порожній `?`.

**17.**

```text
▶ Desk lamp $25
▶ getByTestId('product-lamp').locator('.price')
✓ card fields
```

**18.**

```text
▶ 0
▶ 3
✓ cards before load
```

`all()` не чекає: до `goto` карток немає.

**19.**

```text
▶ $25 false
✓ getter
```

Гетер щоразу створює новий об'єкт локатора, але це не має значення: локатори порівнюють за поведінкою, а не за посиланням.

**20.**

```text
▶ $0
✓ reload keeps the object working
```

Локатор пережив перезавантаження, а стан кошика — ні: він тримався в пам'яті сторінки.

**21.**

```text
▶ [ 'Desk lamp', 'Desk chair' ]
✓ enabled cards
```

**22.**

```text
▶ 0 3
✓ widget scoped to its root
```

Компонент шукає лише всередині свого кореня: у `main` кошика немає.

**23.**

```text
▶ Desk chair $120
✓ card from a filter
```

**24.**

```text
✘ ambiguous root
    Error: locator.click: Error: strict mode violation: locator('.card').filter({ hasText: 'Desk' }).getByRole('button') resolved to 2 elements:
    - waiting for locator('.card').filter({ hasText: 'Desk' }).getByRole('button')
```

**25.**

```text
▶ [ 'Catalog', 'Cart' ]
▶ getByRole('banner').locator('.banner').getByRole('button', { name: 'Close banner' })
✓ nested components
```

**26.**

```text
▶ true $145
✓ fluent
```

**27.**

```text
▶ 0 not found
✓ page object for a 404
```

**28.**

```text
▶ [ 'Desk lamp', 'Desk chair', 'Desk lamp' ] $170
✓ cart widget after adding
```

**29.**

```text
▶ 153
✓ price sum through components
```

**30.**

```text
▶ $25 $0
✓ object from the popup
```

Новий об'єкт для нової вкладки; кошики вкладок незалежні, бо стан у пам'яті сторінки.

**31.**

```text
▶ creating ShopPage
▶ test with ShopPage
✓ uses shop
▶ test without
✓ does not use shop
```

**32.**

```text
  ✘  1 tests/t32.spec.ts:12:1 › boxed step error location
    Error: expect(locator).toHaveText(expected) failed
    > 15 |   await shop.expectTotal('$1');
```

З `box: true` помилка вказує на рядок тесту, де викликано `expectTotal`, а не на рядок усередині методу.

**33.**

```text
▶ $120
✓ step returns a value
```

**34.**

```text
1.1 tests/t34.spec.ts:13:1 › nested steps › buy Desk lamp › add to cart
1.2 tests/t34.spec.ts:13:1 › nested steps › buy Desk lamp › checkout
1.3 tests/t34.spec.ts:13:1 › nested steps › buy Desk lamp
✓  1 tests/t34.spec.ts:13:1 › nested steps
```

**35.**

```text
▶ "about:blank" 0
✓ catalog without shop
```

`catalog` не залежить від `shop`, тож сторінку ніхто не відкрив.

**36.**

```text
▶ total $25
✓ cart › has the lamp
```

**37.**

```text
▶ ok
✓ expect with a POM locator and a message
```

**38.**

```text
▶ [ 'heading', 'cart', 'cartItems', 'total', 'checkout', 'page' ]
✓ page object properties
```

**39.**

```text
▶ [ 'Desk lamp', 'Desk chair' ]
✓ parameterized test with POM
```

**40.**

```text
▶ after test, items: 2
✓ fixture sees the final state
```

**41.**

```ts
import { test, expect, type Locator } from '@playwright/test';

class SearchForm {
  readonly input: Locator;
  readonly submit: Locator;

  constructor(readonly root: Locator) {
    this.input = root.getByRole('searchbox');
    this.submit = root.getByRole('button', { name: 'Search' });
  }

  async search(text: string) {
    await this.input.fill(text);
    await this.submit.click();
  }
}

test('search component', async ({ page }) => {
  await page.goto('/shop.html');
  const form = new SearchForm(page.getByRole('search'));
  await form.search('chair');
  await expect(page).toHaveURL(/shop\.html\?$/);
  console.log(await form.input.inputValue());
});
```

```text
✓ search component
```

**42.**

```ts
import { test, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';

class ShopWithAddAll extends ShopPage {
  async addAll() {
    const buttons = this.page.locator('.card').getByRole('button', { name: 'Add to cart' });
    await buttons.first().waitFor();
    for (const button of await buttons.all()) await button.click();
  }
}

test('adds every available product', async ({ page }) => {
  const shop = new ShopWithAddAll(page);
  await shop.goto();
  await shop.addAll();
  await expect(shop.cartItems).toHaveText(['Desk lamp', 'Desk chair']);
  await expect(shop.total).toHaveText('$145');
});
```

```text
✓ adds every available product
```

Кнопка *Out of stock* має іншу назву, тож у вибірку не потрапляє.

**43.**

```ts
class ShopPage {
  readonly total: Locator;

  constructor(readonly page: Page) {
    this.total = page.getByTestId('cart-total');
  }

  product(name: string) {
    return this.page.locator('.card').filter({ has: this.page.getByRole('heading', { name, exact: true }) });
  }

  async add(name: string) {
    await this.product(name).getByRole('button', { name: 'Add to cart' }).click();
  }
}

await shop.add('Desk lamp');
await expect(shop.total).toHaveText('$25');
```

Метод на один конкретний клік замінено параметризованою дією, перевірку з зашитим значенням — локатором, який тест перевіряє сам, а пауза зникла: дія і перевірка чекають самі.

**44.**

```ts
import { test as base, expect } from '@playwright/test';
import { ShopPage } from '../pages/shop-page';
import { Catalog } from '../pages/components';

type Pages = { shop: ShopPage; catalog: Catalog };

const test = base.extend<{ pages: Pages }>({
  pages: async ({ page }, use) => {
    await use({ shop: new ShopPage(page), catalog: new Catalog(page) });
  },
});

test('all page objects in one fixture', async ({ pages }) => {
  await pages.shop.goto();
  await pages.catalog.card('product-lamp').add();
  await expect(pages.shop.total).toHaveText('$25');
});
```

```text
✓ all page objects in one fixture
```

**45.**

```ts
import { test, expect } from '@playwright/test';
import { Catalog } from '../pages/components';

class CheckedCatalog extends Catalog {
  async expectProducts(names: string[]) {
    await test.step(`catalog shows ${names.join(', ')}`, async () => {
      await expect(this.page.locator('.card').getByRole('heading')).toHaveText(names);
    }, { box: true });
  }
}

test('domain check', async ({ page }) => {
  await page.goto('/shop.html');
  await new CheckedCatalog(page).expectProducts(['Desk lamp', 'Desk chair', 'Lamp shade']);
});
```

```text
✓ domain check
```

**46.** Окремо від тестів: `pages/` для сторінок (`pages/catalog.page.ts`, `pages/checkout.page.ts`), `pages/components/` для компонентів (`cart-widget.ts`, `header.ts`), `fixtures/` для фікстур, що створюють об'єкти, `tests/` — лише спеки за функціональністю (`tests/cart/…`). `fixtures/index.ts` експортує `test` і `expect`, спеки імпортують лише його.

**47.** Змінити один рядок у сторінковому об'єкті (локатор картки) — або, краще, взагалі не залежати від `data-testid`: шукати картку за доступною назвою товару, як `product(name)`. Якщо довелось правити тести, межа POM проведена погано: тести знали про розмітку.

**48.** Кожен метод переходу повертає об'єкт наступної сторінки: `const cart = await catalog.openCart(); const checkout = await cart.proceed(); const done = await checkout.pay(card);`. Тест має змінну лише потрібного типу, і TypeScript не дасть викликати `pay` на каталозі. Кожен метод переходу чекає URL чи заголовок нової сторінки перед поверненням.

**49.** Коли тестів мало і сторінки прості, коли команда невелика і всі знають розмітку, коли більшість тестів — API, а інтерфейс перевіряється кількома наскрізними сценаріями. Функції-кроки простіші, не потребують класів і так само усувають дублювання.

**50.** За частинами інтерфейсу: компоненти для шапки, фільтрів, списку, картки, кошика, модальних вікон, кожен з кореневим локатором; сторінка лише складає їх (`catalog.filters`, `catalog.cart`). Методи, що описують сценарії через кілька сторінок, — у функції-кроки чи фікстури, а не в сторінковий об'єкт.
