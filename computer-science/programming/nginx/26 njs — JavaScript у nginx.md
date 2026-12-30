# njs — JavaScript у nginx

Інколи логіки трохи більше, ніж уміють `map` і `rewrite`: порахувати підпис, розібрати токен, змінити JSON у відповіді. Окрема служба для цього завелика. Модуль njs дозволяє написати кілька рядків JavaScript просто в nginx.

Пов'язані нотатки: [[08 Змінні, map і geo в nginx]], [[23 Автентифікація в nginx]], [JavaScript](../js/javascript.md), [[Nginx — зміст]].

---

## 1. Що це і чого не вміє

njs — рушій JavaScript, вбудований у робочий процес nginx. Код викликається на запит і не має власного життя між запитами.

| Є | Немає |
|---|---|
| сучасний синтаксис, `async`/`await`, модулі ES | `npm`, більшість API Node |
| `crypto`, `fs`, `Buffer`, `querystring` | `setTimeout` між запитами, спільні змінні |
| `ngx.fetch`, підзапити | `document`, `window` |

Два рушії: `njs` (типовий, легкий, знає не весь сучасний синтаксис, наприклад не має деструктуризації) і `qjs` (QuickJS, повний стандарт). Перемикає `js_engine qjs;`. Далі скрізь `qjs`.

Є й друга відмінність: `njs` створює чистий контекст на кожен запит, а `qjs` заради швидкості **використовує контексти повторно** (`js_context_reuse`, типово 128). Змінна модуля в ньому може дістатися наступному запиту.

```bash
sudo apt install nginx-module-njs
```

У початок `nginx.conf`: `load_module modules/ngx_http_js_module.so;`

## 2. Перший обробник

`/etc/nginx/njs/main.js`:

```js
function hello(r) {
  const name = r.args.name || 'stranger';
  r.headersOut['Content-Type'] = 'application/json';
  r.return(200, JSON.stringify({ hello: name, method: r.method }) + '\n');
}

function maskedIp(r) {
  return r.remoteAddress.replace(/\.\d+$/, '.0');
}

function tokenUser(r) {
  const [, body] = (r.headersIn.Authorization || '').split('.');
  if (!body) return '';
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString()).sub || '';
  } catch {
    return '';
  }
}

function dropLength(r) {
  delete r.headersOut['Content-Length'];
}

function addServer(r, data, flags) {
  r.sendBuffer(data.replace('</body>', `<!-- ${r.variables.hostname} --></body>`), flags);
}

export default { hello, maskedIp, tokenUser, dropLength, addServer };
```

`/etc/nginx/conf.d/js.conf`:

```nginx
js_engine qjs;
js_path /etc/nginx/njs/;
js_import main.js;
js_set $masked_ip main.maskedIp;
js_set $token_user main.tokenUser;

server {
    listen 80;
    server_name shop.test;

    location = /hello {
        js_content main.hello;
    }

    location = /who {
        return 200 "ip=$masked_ip user=$token_user\n";
    }

    location / {
        root /var/www/shop;
        js_header_filter main.dropLength;
        js_body_filter main.addServer;
    }
}
```

```bash
sed -i '1i load_module modules/ngx_http_js_module.so;' /etc/nginx/nginx.conf
mkdir -p /var/www/shop; echo '<body>Shop</body>' > /var/www/shop/index.html
nginx -t -q && nginx -s reload
curl -s 'http://shop.test/hello?name=Anna'
payload=$(printf '{"sub":"anna","exp":1}' | base64 | tr -d '=\n')
curl -s -H "Authorization: Bearer x.$payload.y" http://shop.test/who
curl -s http://shop.test/
```

```text
{"hello":"Anna","method":"GET"}
ip=127.0.0.0 user=anna
<body>Shop<!-- web --></body>
```

| Директива | Коли викликається |
|---|---|
| `js_content` | функція сама створює відповідь |
| `js_set` | значення змінної, обчислюється на вимогу, лише синхронно |
| `js_header_filter`, `js_body_filter` | зміна відповіді; `Content-Length` треба прибрати |
| `js_access` | дозволити чи відхилити запит, можна `async` |
| `js_periodic` | за розкладом, у робочому процесі |

`tokenUser` лише **читає** токен і не перевіряє підпису. Для журналу цього досить, для доступу — ні.

## 3. Ключовий приклад: перевірка підпису JWT

Токен HS256 — це `заголовок.дані.підпис`, де підпис = HMAC-SHA256 від перших двох частин.

`/etc/nginx/njs/jwt.js`:

```js
import crypto from 'crypto';
import fs from 'fs';

const secret = fs.readFileSync('/etc/nginx/njs/jwt.key');

function verify(token) {
  const [head, body, signature] = token.split('.');
  if (!signature) return null;

  const expected = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  if (expected !== signature) return null;

  const { alg } = JSON.parse(Buffer.from(head, 'base64url').toString());
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (alg !== 'HS256' || claims.exp < Date.now() / 1000) return null;

  return claims;
}

function check(r) {
  const token = (r.headersIn.Authorization || '').replace(/^Bearer /, '');
  const claims = verify(token);
  if (!claims) return r.return(401);
  r.headersOut['X-Auth-User'] = claims.sub;
  r.return(204);
}

export default { check };
```

```nginx
js_import jwt.js;

server {
    listen 81;

    location /api/ {
        auth_request /_jwt;
        auth_request_set $user $sent_http_x_auth_user;
        proxy_set_header X-User $user;
        proxy_set_header Authorization "";
        proxy_pass http://127.0.0.1:3000/;
    }

    location = /_jwt {
        internal;
        js_content jwt.check;
    }
}
```

`token.mjs` створює токени:

```js
import { createHmac } from 'node:crypto';

const [sub, ttl, key = 'demo-key'] = process.argv.slice(2);
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const data = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub, exp: Math.floor(Date.now() / 1000) + Number(ttl) })}`;

console.log(`${data}.${createHmac('sha256', key).update(data).digest('base64url')}`);
```

```bash
printf demo-key > /etc/nginx/njs/jwt.key
node app.mjs 3000 app > /dev/null & sleep .5
nginx -t -q && nginx -s reload
try() { printf '%-9s ' "$1"; curl -s -o out.txt -w '%{http_code} ' -H "Authorization: Bearer $2" http://127.0.0.1:81/api/headers; grep -o '"x-user": "[^"]*"' out.txt || echo; }
try valid "$(node token.mjs anna 60)"
try expired "$(node token.mjs anna -60)"
try forged "$(node token.mjs root 60 wrong-key)"
try none ''
```

```text
valid     200 "x-user": "anna"
expired   401
forged    401
none      401
```

1. **За математикою.** Підпис не підробити без ключа: зміна одного символу в даних дає інший HMAC.
2. **За порядком.** Спершу підпис, потім усе інше. Полю `exp` чи `alg` із неперевіреного токена вірити не можна. Знаменита вразливість `alg: none` виникла саме через віру заголовку токена.
3. **За розподілом.** Nginx відсіяв поганих, застосунок отримав лише `X-User`.

**Урок:** такий код доречний як тонкий фільтр на вході. Щойно з'являються ролі, відкликання сесій, база — це вже служба, викликана через `auth_request`.

Ключ читає головний процес під час завантаження, тож після зміни ключа потрібен `reload`. RS256 з відкритим ключем перевіряють через `crypto.subtle.verify`.

## 4. Запит до іншої служби

```js
async function exchange(r) {
  const reply = await ngx.fetch('http://127.0.0.1:4000/rates', { headers: { Accept: 'application/json' } });
  const rates = await reply.json();
  r.return(200, JSON.stringify({ usd: rates.USD }) + '\n');
}
```

`ngx.fetch` не блокує робочий процес. Для домену потрібен `resolver`, для HTTPS — `js_fetch_trusted_certificate`.

## 5. Спільний стан

Лічильник у змінній модуля ненадійний: у `njs` він завжди починається спочатку, у `qjs` живе в кожному контексті окремо. Для спільних даних є зона:

```nginx
js_shared_dict_zone zone=hits:1M type=number;
js_import count.js;

server {
    listen 82;
    location / { js_content count.hit; }
}
```

`/etc/nginx/njs/count.js`:

```js
let local = 0;

function hit(r) {
  local += 1;
  const shared = ngx.shared.hits.incr(r.uri, 1);
  r.return(200, `local=${local} shared=${shared}\n`);
}

export default { hit };
```

```bash
nginx -t -q && nginx -s reload
for i in $(seq 40); do curl -s http://127.0.0.1:82/a; done | awk -F'[= ]' '{if($2>l)l=$2; if($4>s)s=$4} END{print "requests=" NR, "max local=" l, "shared=" s}'
```

```text
requests=40 max local=17 shared=40
```

**Наслідок для безпеки.** Ніколи не зберігайте у змінних модуля дані користувача: наступний запит може належати іншій людині. Усе особисте — лише в локальних змінних функції.

## 6. Налагодження

```bash
njs -c 'console.log([3,1,2].sort(), Buffer.from("hi").toString("hex"))'
```

```text
[1,2,3]
6869
```

У nginx: `r.log()`, `r.warn()`, `r.error()` пишуть в `error.log`; виняток дає код 500 і рядок `js exception`.

## 7. Кілька способів думати

- **Перехідник.** Маленька деталь між двома розетками. Якщо перехідник став більшим за прилад, потрібен інший прилад.
- **Чиста функція від запиту.** Нічого не має пам'ятати, не чекає довго, не тримає стану.
- **Порівняння.** Директиви — найшвидші й найнадійніші; `map` — таблиці; njs — невеликі обчислення; Lua (OpenResty) — той самий підхід із більшою екосистемою; окрема служба — справжня логіка.

## 8. Передбачте

1. Функція для `js_set` стала `async`.

   *Міркування:* не спрацює: значення змінної потрібне негайно. Асинхронне роблять у `js_access` чи `js_content`.

2. У `js_content` цикл рахує прості числа 2 секунди.

   *Міркування:* увесь робочий процес стоїть, тисячі чужих з'єднань чекають.

3. `import _ from 'lodash'`.

   *Міркування:* `npm` немає. Бібліотеку збирають в один файл через esbuild, якщо вона не потребує API Node.

## 9. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Важкі обчислення | блокування робочого процесу | окрема служба |
| Зміна тіла без видалення `Content-Length` | обрізана відповідь | `js_header_filter` |
| Стан у змінній модуля | губиться або дістається чужому запиту | `js_shared_dict_zone` |
| Читати JWT без перевірки підпису для доступу | вхід під будь-ким | HMAC або `crypto.subtle` |
| Бізнес-логіка в nginx | ніхто не тестує й не знаходить | застосунок |

## 10. Задачі

**Рівень 1**

1. Чим njs відрізняється від Node?
2. Що робить `js_content`?
3. Яка директива створює змінну з функції?
4. Чому лічильник у змінній модуля не показує загальної кількості?
5. Де видно помилки скрипта?

**Рівень 2**

6. Напишіть функцію, що повертає перші 8 символів SHA-256 від `$remote_addr`.
7. Чому `js_body_filter` потребує зміни заголовків?
8. Коли досить `map`, а коли потрібен njs?
9. Як передати секрет у скрипт?
10. Чому довгий цикл небезпечний?

**Рівень 3**

11. Чому перевірку `alg` роблять, хоча підпис уже збігся?
12. Напишіть `js_content`, що об'єднує відповіді `/user` і `/orders` в один JSON.
13. Порівняння `expected !== signature` теоретично вразливе. До чого і чи важливо це тут?
14. Коли замість njs обрати `auth_request` до окремої служби?
15. Рушій `qjs` повторно використовує контексти. Яку помилку це може спричинити?

## Відповіді

1. Інший рушій, без `npm`, без власного циклу подій між запитами; код живе лише під час обробки запиту.
2. Функція формує всю відповідь.
3. `js_set`.
4. Контекстів багато: новий на кожен запит (`njs`) або кілька на кожен робочий процес (`qjs`).
5. В `error.log`.
6. У файлі `import crypto from 'crypto';`, далі `function id(r) { return crypto.createHash('sha256').update(r.remoteAddress).digest('hex').slice(0, 8); }` і `js_set $anon main.id;`.
7. Довжина тіла змінюється, старий `Content-Length` обірве відповідь.
8. `map` — відповідність значень. njs — обчислення: підпис, розбір, об'єднання.
9. Файлом із правами 640, прочитаним під час завантаження; не рядком у коді з Git.
10. Робочий процес однопотоковий.
11. Щоб токен з іншим алгоритмом не пройшов за зміненою логікою; явний перелік дозволеного безпечніший.
12. `async function merge(r) { const [u, o] = await Promise.all([r.subrequest('/user'), r.subrequest('/orders')]); r.return(200, JSON.stringify({ user: JSON.parse(u.responseText), orders: JSON.parse(o.responseText) })); }`
13. До атаки за часом порівняння. Через мережу використати її дуже важко, але порівняння сталого часу надійніше.
14. Коли потрібні база, відкликання, ролі, тести й окрема команда.
15. Дані, збережені у змінній модуля під час запиту Анни, прочитає запит Богдана. Особисте тримають лише в локальних змінних.
