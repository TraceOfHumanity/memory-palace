# Автентифікація в nginx

Інколи доступ треба закрити ще до застосунку: тестовий сайт, адмінка чужої програми без входу, файли для платних користувачів. Nginx уміє спитати пароль, перевірити підпис посилання або запитати дозвіл в окремої служби.

Пов'язані нотатки: [[22 Безпека nginx]], [[17 HTTPS і TLS у nginx]], [[05 Location — вибір блоку]], [[Nginx — зміст]].

---

## 1. Вибір

| Спосіб | Коли | Слабке місце |
|---|---|---|
| Basic | тестовий сайт, внутрішній інструмент | немає виходу, пароль у кожному запиті |
| `allow`/`deny` | офіс, VPN | адреса — не особа |
| mTLS | між сервісами, адмінки | видавати й відкликати сертифікати |
| `auth_request` | єдиний вхід для кількох програм | ще одна служба |
| `secure_link` | тимчасові посилання на файли | посилання можна переслати |
| JWT, OIDC у nginx | NGINX Plus або `njs` | у відкритій версії — через `auth_request` |

## 2. Basic

```bash
printf 'anna:%s\n' "$(openssl passwd -apr1 'correct horse')" > /etc/nginx/.htpasswd
chown root:nginx /etc/nginx/.htpasswd; chmod 640 /etc/nginx/.htpasswd
```

`/etc/nginx/conf.d/staging.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;
    auth_basic "Staging";
    auth_basic_user_file /etc/nginx/.htpasswd;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Authorization "";
        proxy_set_header X-User $remote_user;
    }

    location = /health {
        auth_basic off;
        proxy_pass http://127.0.0.1:3000;
    }
}
```

```bash
node app.mjs 3000 app > /dev/null & sleep .5
nginx -t -q && nginx -s reload
curl -s -D - -o /dev/null http://shop.test/ | tr -d '\r' | grep -E 'HTTP|WWW'
curl -s -o /dev/null -w '%{http_code}\n' -u anna:wrong http://shop.test/
curl -s -u 'anna:correct horse' http://shop.test/headers | grep -E 'user"|authorization'
curl -s http://shop.test/health
```

```text
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="Staging"
401
  "x-user": "anna",
app: GET /health
```

- Пароль іде майже відкритим текстом (Base64), тому **лише через HTTPS**.
- Файл читає робочий процес, а не головний: потрібні права для групи `nginx`.
- `openssl passwd -apr1` дає MD5-варіант Apache. Сильніші bcrypt або `-6` (SHA-512) повільні навмисно: перевірка виконується **на кожен запит** і гальмує робочий процес. Тож беріть довгий випадковий пароль і `limit_req`.
- Заголовок `Authorization` застосунку не передають, якщо він йому не потрібен.

`return` у цьому ж `location` обійде захист: фаза `rewrite` раніша за доступ.

## 3. auth_request

Перед кожним запитом nginx робить внутрішній підзапит до служби входу. 2xx — пустити, 401 чи 403 — відмовити.

```text
браузер ─► nginx ─► GET /auth (cookie) ─► служба входу
                       │ 200 + X-User            │ 401
                       ▼                         ▼
                   застосунок             перенаправлення на вхід
```

### Ключовий приклад: одна адмінка на кілька програм

`auth.mjs`:

```js
import http from 'node:http';

const sessions = new Map([['s1', { user: 'anna', role: 'admin' }], ['s2', { user: 'bohdan', role: 'viewer' }]]);

http.createServer((req, res) => {
  const session = sessions.get(req.headers.cookie?.match(/sid=(\w+)/)?.[1]);
  if (!session) res.statusCode = 401;
  else if (req.headers['x-original-uri'].startsWith('/admin/') && session.role !== 'admin') res.statusCode = 403;
  else res.setHeader('X-Auth-User', session.user);
  res.end();
}).listen(4000);
```

```nginx
server {
    listen 81;

    location / {
        auth_request /_auth;
        auth_request_set $auth_user $upstream_http_x_auth_user;
        error_page 401 = @login;

        proxy_set_header X-User $auth_user;
        proxy_pass http://127.0.0.1:3000;
    }

    location = /_auth {
        internal;
        proxy_pass http://127.0.0.1:4000/check;
        proxy_pass_request_body off;
        proxy_set_header Content-Length "";
        proxy_set_header X-Original-URI $request_uri;
    }

    location @login {
        return 302 https://auth.test/login?next=$request_uri;
    }
}
```

```bash
node auth.mjs & sleep .5
nginx -t -q && nginx -s reload
go() { curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$@"; }
go http://127.0.0.1:81/reports
go -b sid=s2 http://127.0.0.1:81/reports
go -b sid=s2 http://127.0.0.1:81/admin/users
go -b sid=s1 http://127.0.0.1:81/admin/users
curl -s -b sid=s1 -H 'X-User: root' http://127.0.0.1:81/headers | grep x-user
```

```text
302 https://auth.test/login?next=/reports
200
403
200
  "x-user": "anna",
```

1. **За кодами.** 401 — «хто ви?», веде на вхід. 403 — «знаю вас, але не можна», перенаправляти нема куди.
2. **За довірою.** Клієнт надіслав `X-User: root`, а застосунок отримав `anna`: nginx перезаписав заголовок. Без `proxy_set_header X-User` підробка пройшла б.
3. **За ціною.** Кожен запит коштує ще одного. Перевірка має тривати мілісекунди, або її результат кешують на кілька секунд.

**Урок:** nginx виконує рішення, а ухвалює його служба. Застосунок довіряє заголовку лише тому, що до нього не дістатися повз nginx. Відкритий порт застосунку руйнує всю схему.

Готові служби: `oauth2-proxy` (Google, GitHub, Keycloak), Authelia, Authentik.

Тіло підзапиту вимкнено: службі воно не потрібне, а завантаження на 100 МБ надсилалося б двічі.

## 4. Підписані посилання

Застосунок видає посилання з терміном і підписом, nginx перевіряє їх сам:

```nginx
server {
    listen 82;

    location /files/ {
        secure_link $arg_md5,$arg_expires;
        secure_link_md5 "$secure_link_expires$uri demo-secret";

        if ($secure_link = "")  { return 403 "bad signature\n"; }
        if ($secure_link = "0") { return 410 "link expired\n"; }

        alias /srv/files/;
    }
}
```

`link.mjs`:

```js
import { createHash } from 'node:crypto';

const [path, seconds] = process.argv.slice(2);
const expires = Math.floor(Date.now() / 1000) + Number(seconds);
const md5 = createHash('md5').update(`${expires}${path} demo-secret`).digest('base64url');

console.log(`http://127.0.0.1:82${path}?md5=${md5}&expires=${expires}`);
```

```bash
mkdir -p /srv/files; echo 'Lesson 1' > /srv/files/1.txt; echo 'Lesson 2' > /srv/files/2.txt
nginx -t -q && nginx -s reload
url=$(node link.mjs /files/1.txt 60)
curl -s "$url"
curl -s "${url/1.txt/2.txt}"
curl -s "$(node link.mjs /files/1.txt -5)"
```

```text
Lesson 1
bad signature
link expired
```

Застосунок не торкається файлу зовсім. Додавши `$remote_addr` у рядок, посилання прив'язують до адреси, але мобільні користувачі втратять доступ, змінивши мережу. MD5 тут рекомендований модулем формат; для важливих даних краще HMAC-SHA256 через `njs` або сховище з власними підписами.

Секрет у конфігурації — теж секрет: окремий файл `include`, права 640, не в Git.

## 5. Поєднання умов

```nginx
location /admin/ {
    satisfy any;
    allow 10.0.0.0/8;
    deny all;
    auth_basic "Admin";
    auth_basic_user_file /etc/nginx/.htpasswd;
}
```

`satisfy any` — офіс заходить без пароля, решта з паролем. `satisfy all` (типово) — потрібне і те, і те. Діє для `allow/deny`, `auth_basic`, `auth_request`.

```bash
cat > /etc/nginx/conf.d/satisfy.conf <<'X'
server {
    listen 83;
    set_real_ip_from 127.0.0.1; real_ip_header X-Real-IP;
    root /srv;
    location /files/ {
        satisfy any;
        allow 10.0.0.0/8; deny all;
        auth_basic "Admin"; auth_basic_user_file /etc/nginx/.htpasswd;
    }
}
X
nginx -t -q && nginx -s reload
go -H 'X-Real-IP: 10.0.0.9' http://127.0.0.1:83/files/1.txt
go -H 'X-Real-IP: 198.51.100.1' http://127.0.0.1:83/files/1.txt
go -H 'X-Real-IP: 198.51.100.1' -u 'anna:correct horse' http://127.0.0.1:83/files/1.txt
```

```text
200
401
200
```

## 6. Кілька способів думати

- **Охоронець і відділ кадрів.** Охоронець (nginx) не знає людей: він телефонує у відділ (`auth_request`) або дивиться на печатку на перепустці (`secure_link`).
- **Дві різні речі.** Автентифікація — хто ви. Авторизація — що вам можна. Перше легко винести в nginx, друге майже завжди потребує даних застосунку.
- **Перевірка раз чи щоразу.** Пароль і `auth_request` — щоразу, можна відкликати негайно. Підписане посилання чи JWT — без запитів, але до кінця строку не відкликати.

## 7. Передбачте

1. `auth_basic` на `server`, у `location /api/` нічого.

   *Міркування:* успадкується, API теж питатиме пароль.

2. Служба входу впала. Що побачить користувач?

   *Міркування:* 500: будь-який код, крім 2xx, 401 і 403, вважається помилкою. Закрито, а не відкрито, і це правильно.

3. У `auth_request` забули `internal`.

   *Міркування:* `/_auth` можна викликати ззовні й перебирати сесії повз ліміти.

## 8. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Basic через HTTP | пароль видно в мережі | лише HTTPS |
| Застосунок вірить `X-User` від будь-кого | вхід під чужим іменем | перезапис у nginx, порт лише локальний |
| `.htpasswd` у теці сайту | завантаження хешів | поза `root` |
| `error_page 401 = @login` для API | JSON-клієнт отримує HTML | для API лишати 401 |
| `return` поруч із `auth_basic` | доступ без пароля | віддавати файлами або `proxy_pass` |

## 9. Задачі

**Рівень 1**

1. Чому Basic потребує HTTPS?
2. Які коди `auth_request` вважає дозволом?
3. Чим 401 відрізняється від 403?
4. Як відкрити одну адресу в закритому `server`?
5. Для чого `satisfy any`?

**Рівень 2**

6. Створіть файл паролів без `htpasswd`.
7. Чому `proxy_pass_request_body off` у блоці перевірки?
8. Передайте застосунку роль зі служби входу.
9. Чому `/_auth` позначено `internal`?
10. Посилання на 10 хвилин: що входить у підпис і чому?

**Рівень 3**

11. Bcrypt із вартістю 12 рахується 250 мс. Що станеться з nginx за 20 запитів на секунду з паролем?
12. Як кешувати відповідь `auth_request` і чим це загрожує?
13. Порівняйте JWT і сесію за можливістю негайно закрити доступ.
14. Адмінка чужої програми не має входу. Опишіть захист трьома шарами.
15. Чому відкритий порт застосунку скасовує `auth_request`?

## Відповіді

1. Пароль лише закодовано, його прочитає будь-хто на шляху.
2. Усі 2xx.
3. 401 — особу не встановлено, 403 — встановлено, але прав немає.
4. `auth_basic off;` або `auth_request off;` у `location`.
5. Досить виконати одну з умов.
6. `printf 'anna:%s\n' "$(openssl passwd -apr1)" >> .htpasswd`.
7. Службі потрібні лише заголовки; тіло йшло б двічі.
8. `auth_request_set $role $upstream_http_x_auth_role;` і `proxy_set_header X-Role $role;`.
9. Щоб перевірку не викликали ззовні.
10. Шлях (щоб не відкрити інший файл), час (щоб не продовжити строк) і секрет (щоб не підробити).
11. 20 × 0,25 = 5 секунд процесора на секунду: п'ять ядер повністю зайнято, решта запитів чекає.
12. `proxy_cache` у блоці `/_auth` з ключем за cookie на 5–10 с. Відкликана сесія діятиме ще стільки ж.
13. Сесію видаляють на сервері, і вона не діє одразу. JWT діє до кінця строку, тому його роблять коротким.
14. Слухає лише `127.0.0.1`; nginx з `auth_request` або mTLS; доступ лише з VPN.
15. Заголовок `X-User` можна надіслати просто застосунку, минувши перевірку.
