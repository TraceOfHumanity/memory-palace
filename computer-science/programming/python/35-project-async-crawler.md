# Проєкт: асинхронний обхід сайту

Програма, що починає з однієї сторінки, іде за посиланнями в межах сайту, знаходить биті й малює карту. Невелика, але справжня: черга, обмеження, повтори, межі часу, тести без мережі. Обходимо **власний навчальний** сайт на цій самій машині.

Пов'язані нотатки: [28-asyncio.md](28-asyncio.md), [31-scripts-and-automation.md](31-scripts-and-automation.md), [22-pytest-and-hypothesis.md](22-pytest-and-hypothesis.md), [граф](../js/common/data-structures/Graph/Graph.md), [[Python — зміст]].

---

## 1. Що будуємо

```text
        ┌────────── нові адреси ◄─────────┐
        ▼                                 │
      черга ──► робітник ──► fetch ──► посилання
                робітник      │
                робітник      └──► сторінка: код, назва, посилання
```

Сайт — це **граф**, обхід — пошук у ширину. Асинхронність міняє лише те, що кілька вершин обробляють водночас.

Рішення наперед:

- мережу передаємо параметром: `fetch(url) -> (status, html)`. Обхід про HTTP не знає, тож у тесті сайт — словник;
- «бачені» адреси позначаємо, **коли кладемо в чергу**, а не коли обробили: інакше та сама сторінка потрапить туди десять разів;
- помилка однієї сторінки — це **результат**, а не кінець програми.

## 2. Адреси

`urls.py`

```python
from urllib.parse import urldefrag, urljoin, urlsplit, urlunsplit

def normalize(base: str, link: str) -> str | None:
    url = urldefrag(urljoin(base, link.strip())).url
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return None
    host = parts.hostname
    if parts.port and parts.port != {"http": 80, "https": 443}[parts.scheme]:
        host += f":{parts.port}"
    return urlunsplit((parts.scheme, host, parts.path or "/", parts.query, ""))

def same_site(a: str, b: str) -> bool:
    return urlsplit(a)[:2] == urlsplit(b)[:2]
```

```python
from urls import normalize, same_site

base = "http://site.test/docs/a"
for link in ["b", "../c#part", "/x?q=1", "HTTP://Site.TEST:80", "mailto:me@site.test", "//other.test/y"]:
    print(link, "->", normalize(base, link))
print(same_site(base, "http://site.test/z"), same_site(base, "http://other.test/"))
```

```text
▶ b -> http://site.test/docs/b
▶ ../c#part -> http://site.test/c
▶ /x?q=1 -> http://site.test/x?q=1
▶ HTTP://Site.TEST:80 -> http://site.test/
▶ mailto:me@site.test -> None
▶ //other.test/y -> http://other.test/y
▶ True False
```

Та сама сторінка має кілька записів. Без зведення до одного вигляду обхід ходив би колами.

## 3. Посилання зі сторінки

`page.py`

```python
from html.parser import HTMLParser

class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.links: list[str] = []
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        if tag == "a" and (href := dict(attrs).get("href")):
            self.links.append(href)
        self._in_title = tag == "title"

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data

def parse(html: str) -> tuple[str, list[str]]:
    parser = PageParser()
    parser.feed(html)
    return parser.title.strip(), parser.links
```

```python
from page import parse

print(parse('<title>Home &amp; more</title><p>1 < 2<a href="/a">A</a><a>no href</a><A HREF=b>B</A>'))
```

```text
▶ ('Home & more', ['/a', 'b'])
```

Розбирач бібліотеки терпить неохайний HTML і сам розкриває `&amp;`. Регулярний вираз тут зламався б.

## 4. Обхід

`crawler.py`

```python
import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from page import parse
from urls import normalize, same_site

type Fetch = Callable[[str], Awaitable[tuple[int, str]]]

@dataclass(slots=True)
class Page:
    url: str
    status: int | None = None
    title: str = ""
    links: list[str] = field(default_factory=list)
    error: str = ""

    @property
    def broken(self) -> bool:
        return self.status is None or self.status >= 400

async def crawl(start: str, fetch: Fetch, *, workers: int = 5, max_pages: int = 100, timeout: float = 5) -> dict[str, Page]:
    first = normalize(start, "")
    if first is None:
        raise ValueError(f"bad start url: {start!r}")
    queue: asyncio.Queue[str] = asyncio.Queue()
    pages = {first: Page(first)}
    queue.put_nowait(first)

    async def visit(page: Page) -> None:
        try:
            async with asyncio.timeout(timeout):
                page.status, html = await fetch(page.url)
        except (OSError, TimeoutError) as error:
            page.error = type(error).__name__
            return
        if page.broken:
            return
        page.title, links = parse(html)
        found = (normalize(page.url, link) for link in links)
        page.links = list(dict.fromkeys(u for u in found if u and same_site(first, u)))
        for url in page.links:
            if url not in pages and len(pages) < max_pages:
                pages[url] = Page(url)
                queue.put_nowait(url)

    async def worker() -> None:
        while True:
            url = await queue.get()
            try:
                await visit(pages[url])
            finally:
                queue.task_done()

    async with asyncio.TaskGroup() as group:
        running = [group.create_task(worker()) for _ in range(workers)]
        await queue.join()
        for task in running:
            task.cancel()
    return pages
```

Найтонше — **коли кінець**. Порожня черга нічого не означає: інший робітник саме зараз може знайти нові посилання. `queue.join()` чекає, доки на кожен `put` буде `task_done`, а `visit` кладе нове **до** `task_done`, тож лічильник не впаде до нуля завчасно.

`url not in pages` і `pages[url] = …` стоять без `await` між ними, тому замок не потрібен.

## 5. Перевірити без мережі

`test_crawler.py`

```python
import asyncio

import pytest

from crawler import crawl

SITE = {
    "http://s.test/": '<title>Home</title><a href="/a">A</a><a href="/b#x">B</a><a href="http://other.test/">O</a>',
    "http://s.test/a": '<a href="/">home</a><a href="/missing">M</a>',
    "http://s.test/b": '<a href="/a">A</a><a href="b">self</a>',
}

class FakeSite:
    def __init__(self, site=SITE):
        self.site, self.calls, self.now, self.peak = site, [], 0, 0

    async def __call__(self, url):
        self.calls.append(url)
        self.now += 1
        self.peak = max(self.peak, self.now)
        await asyncio.sleep(0.001)
        self.now -= 1
        return (200, self.site[url]) if url in self.site else (404, "")

def run(fetch, **options):
    return asyncio.run(crawl("http://s.test", fetch, **options))

def test_visits_each_page_once():
    site = FakeSite()
    pages = run(site)
    assert sorted(site.calls) == sorted(pages) == ["http://s.test/", "http://s.test/a", "http://s.test/b", "http://s.test/missing"]

def test_finds_broken_links():
    assert [p.url for p in run(FakeSite()).values() if p.broken] == ["http://s.test/missing"]

def test_respects_worker_limit():
    many = {"http://s.test/": "".join(f'<a href="/{i}">x</a>' for i in range(30))}
    site = FakeSite(many)
    assert len(run(site, workers=4)) == 31
    assert site.peak == 4

def test_page_limit():
    assert len(run(FakeSite(), max_pages=2)) == 2

@pytest.mark.parametrize("error", [ConnectionError, TimeoutError])
def test_one_failure_does_not_stop_the_rest(error):
    site = FakeSite()

    async def fetch(url):
        if url.endswith("/a"):
            raise error
        return await site(url)

    pages = run(fetch)
    assert pages["http://s.test/a"].error == error.__name__
    assert pages["http://s.test/b"].status == 200

def test_slow_page_is_cut_off():
    async def fetch(url):
        await asyncio.sleep(10)

    assert run(fetch, timeout=0.01)["http://s.test/"].error == "TimeoutError"

def test_bug_in_fetch_is_not_hidden():
    async def fetch(url):
        raise KeyError("bug")

    with pytest.raises(ExceptionGroup):
        run(fetch)
```

```sh
pytest -q --no-header test_crawler.py 2>&1 | grep -oE "[0-9]+ (passed|failed)"
```

```text
8 passed
```

Останній тест важливий: мережеві помилки — очікувані, а помилка в коді має **зупинити** програму.

## 6. Справжня мережа

`main.py`

```python
import argparse
import asyncio
import random
import sys

import httpx

from crawler import crawl

def make_fetch(client: httpx.AsyncClient, retries: int = 2, pause: float = 0.05):
    async def fetch(url: str) -> tuple[int, str]:
        for attempt in range(retries + 1):
            try:
                response = await client.get(url)
                if response.status_code < 500 or attempt == retries:
                    is_html = "html" in response.headers.get("content-type", "")
                    return response.status_code, response.text if is_html else ""
            except httpx.TransportError as error:
                if attempt == retries:
                    raise ConnectionError(str(error)) from error
            await asyncio.sleep(pause * 2**attempt * random.uniform(0.5, 1.5))
        raise AssertionError("unreachable")

    return fetch

async def run(args: argparse.Namespace) -> int:
    limits = httpx.Limits(max_connections=args.workers)
    async with httpx.AsyncClient(limits=limits, timeout=5, headers={"User-Agent": "study-crawler"}) as client:
        pages = await crawl(args.url, make_fetch(client), workers=args.workers, max_pages=args.max_pages)
    for page in sorted(pages.values(), key=lambda p: p.url):
        print(page.status or page.error, page.url, page.title)
    broken = [p for p in pages.values() if p.broken]
    for page in broken:
        sources = [p.url for p in pages.values() if page.url in p.links]
        print("broken:", page.url, "linked from", ", ".join(sorted(sources)), file=sys.stderr)
    return 1 if broken else 0

def main() -> int:
    parser = argparse.ArgumentParser(description="Find broken links of one site.")
    parser.add_argument("url")
    parser.add_argument("--workers", type=int, default=5)
    parser.add_argument("--max-pages", type=int, default=100)
    return asyncio.run(run(parser.parse_args()))

if __name__ == "__main__":
    sys.exit(main())
```

Навчальний сайт має чотири сторінки, одне бите посилання і сторінку, що перші двічі відповідає 503. Команда `python3 main.py http://localhost:8000` дає:

```sh
python3 demo_site.py
```

```text
200 http://localhost:8000/ Home
200 http://localhost:8000/docs Docs
200 http://localhost:8000/flaky Flaky
404 http://localhost:8000/old 
200 http://localhost:8000/shop Shop
broken: http://localhost:8000/old linked from http://localhost:8000/docs
exit 1 | requests to /flaky: 3
```

Код виходу 1 дає змогу поставити програму в CI: зламане посилання зупинить збірку.

## 7. Чемність

Для чужого сайту цього мало:

- `robots.txt` (`urllib.robotparser`) і умови користування;
- пауза між запитами до одного сервера, повага до `Retry-After`;
- чесний `User-Agent`;
- спершу спитати, чи немає API або вивантаження.

## Ключовий приклад: скільки кліків від головної

**Спосіб 1 — рекурсія вглиб.** Знайде **якийсь** шлях, не найкоротший.

**Спосіб 2 — записувати глибину під час обходу.** Кілька робітників працюють водночас, і повільна сторінка рівня 1 може відповісти після швидкої рівня 2: глибина вийде завеликою.

**Спосіб 3 — спершу зібрати граф, потім пошук у ширину** по готових даних.

```python
import asyncio
from collections import deque

from crawler import crawl

SITE = {"/": "slow fast", "/slow": "deep", "/fast": "x", "/x": "deep", "/deep": ""}

async def fetch(url):
    path = url.removeprefix("http://s.test")
    await asyncio.sleep(0.03 if path == "/slow" else 0.001)
    return 200, "".join(f'<a href="/{name}">' for name in SITE[path].split())

def depths(pages, start):
    result, queue = {start: 0}, deque([start])
    while queue:
        url = queue.popleft()
        for link in pages[url].links:
            if link in pages and link not in result:
                result[link] = result[url] + 1
                queue.append(link)
    return result

pages = asyncio.run(crawl("http://s.test", fetch))
print({url.removeprefix("http://s.test"): d for url, d in depths(pages, "http://s.test/").items()})
```

```text
▶ {'/': 0, '/slow': 1, '/fast': 1, '/deep': 2, '/x': 2}
```

До `/deep` два кліки через `/slow`, хоча обхід уперше побачив її з `/x`, на рівні три.

**Урок:** відділіть **збирання** (безладне, паралельне) від **аналізу** (простого й точного).

## Кілька способів зрозуміти

- **Поштарі.** Черга — стос листів, робітники — поштарі. Кожен приносить нові адреси, і день закінчено, коли стос порожній **і** всі повернулися.
- **Хвиля.** Пошук у ширину — кола на воді від каменя.
- **Розетка.** `fetch` — отвір: туди вставляють і справжню мережу, і словник.

## Передбачте

1. Позначати сторінку баченою лише після завантаження. Що буде?

*Міркування:* поки `/a` вантажиться, її знайдуть ще троє і покладуть знову: зайві запити.

2. `task_done()` не у `finally`, а `visit` упала?

*Міркування:* `join` чекав би вічно, якби не `TaskGroup`: вона скасує все через помилку. Без неї програма зависла б.

3. `workers=1000` на малий сайт?

*Міркування:* ви самі перевантажите сервер. Межа захищає його, а не вас.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Кінець, коли черга порожня | обхід обривається | `queue.join()` |
| Мережа всередині обходу | не перевірити | `fetch` параметром |
| Не зводити адреси | вічні кола | `normalize` |
| Повторювати 404 | даремно | лише 5xx і збої мережі |
| Без `max_pages` | календар на сайті має нескінченно сторінок | межа |

## Шпаргалка

- `put` → `pages[url]` → `task_done` → `join`.
- Очікувані помилки — в `Page.error`, решта — летять.
- `urljoin`, `urldefrag`, `HTMLParser`.
- Зібрати граф, тоді аналізувати.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Куди веде `<a href="?page=2">` на `http://s.test/list?page=1#top`?

```python
from urls import normalize

print(normalize("http://s.test/list?page=1#top", "?page=2"))
```

### Рівень 2. Пояснити

**2.** Чому `running` скасовують після `join`, а не дають робітникам завершитися?

### Рівень 3. Дописати

**3.** Дотримуйтеся паузи між запитами до сервера: не частіше, ніж раз на `delay` секунд, хоч би скільки було робітників.

**4.** Додайте повагу до `robots.txt`.

**5.** Виведіть граф у форматі Mermaid.

### Рівень 4. Глибше

**6.** Як продовжити обхід після зупинки?

**7.** А якщо сторінок мільярд?

### Відповіді

1. `http://s.test/list?page=2`. Запит замінюється цілком, шлях лишається.

2. Вони стоять на `await queue.get()` і чекатимуть вічно. Інший шлях — `queue.shutdown()` і вихід за `QueueShutDown`.

3. Один з розв'язків:

   ```python
   import asyncio
   import time

   def polite(fetch, delay):
       lock, ready_at = asyncio.Lock(), 0.0

       async def wrapper(url):
           nonlocal ready_at
           async with lock:
               await asyncio.sleep(max(0, ready_at - time.monotonic()))
               ready_at = time.monotonic() + delay
           return await fetch(url)

       return wrapper

   async def main():
       times = []

       async def fetch(url):
           times.append(time.monotonic())
           await asyncio.sleep(0.05)
           return 200, ""

       slow = polite(fetch, 0.02)
       await asyncio.gather(*(slow(str(i)) for i in range(5)))
       print(all(b - a >= 0.019 for a, b in zip(times, times[1:])))

   asyncio.run(main())
   ```

   ```text
   ▶ True
   ```
   Замок тримають лише на час паузи; самі запити накладаються. Обхід не змінився: ми обгорнули `fetch`.

4. Один з розв'язків:

   ```python
   import asyncio
   from urllib.robotparser import RobotFileParser

   from crawler import crawl

   robots = RobotFileParser()
   robots.parse(["User-agent: *", "Disallow: /private"])
   asked = []

   async def fetch(url):
       asked.append(url)
       return 200, '<a href="/private/x">P</a><a href="/open">O</a>'

   async def allowed(url):
       if not robots.can_fetch("study-crawler", url):
           raise PermissionError(url)
       return await fetch(url)

   pages = asyncio.run(crawl("http://s.test", allowed))
   print(sorted(asked), pages["http://s.test/private/x"].error)
   ```

   ```text
   ▶ ['http://s.test/', 'http://s.test/open'] PermissionError
   ```
   `PermissionError` — нащадок `OSError`, тож обхід записав його як помилку сторінки.

5. Один з розв'язків:

   ```python
   import asyncio

   from crawler import crawl

   SITE = {"http://s.test/": '<a href="/a">', "http://s.test/a": '<a href="/"><a href="/gone">'}

   async def fetch(url):
       return (200, SITE[url]) if url in SITE else (404, "")

   def mermaid(pages):
       ids = {url: f"n{i}" for i, url in enumerate(sorted(pages))}
       yield "graph LR"
       for url, i in ids.items():
           yield f'  {i}["{url}"]' + (":::broken" if pages[url].broken else "")
       for url, i in ids.items():
           for link in pages[url].links:
               if link in ids:
                   yield f"  {i} --> {ids[link]}"

   print("\n".join(mermaid(asyncio.run(crawl("http://s.test", fetch)))))
   ```

   ```text
   ▶ graph LR
   ▶   n0["http://s.test/"]
   ▶   n1["http://s.test/a"]
   ▶   n2["http://s.test/gone"]:::broken
   ▶   n0 --> n1
   ▶   n1 --> n0
   ▶   n1 --> n2
   ```

6. Зберігати стан у SQLite: адреса, стан (`new`, `done`), результат. Узяти роботу — позначити; після запуску все, що «в роботі», повернути в `new`. Черга в пам'яті стає таблицею, а кілька процесів зможуть працювати разом.

7. «бачені» не влізуть у пам'ять: фільтр Блума. Одна машина не встигне: поділити сайти між машинами за хешем домену, щоб чемність (пауза на сервер) лишилася справою однієї.
