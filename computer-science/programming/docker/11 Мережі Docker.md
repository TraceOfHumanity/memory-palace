# Мережі Docker

Кожен контейнер має власну мережу: свою адресу, свої порти, свій `localhost`. Docker з'єднує їх віртуальним комутатором, дає імена через вбудований DNS і відкриває назовні лише те, що ви попросили. Більшість запитань «чому не з'єднується» зводиться до одного: чий це `localhost`?

Пов'язані нотатки: [[04 Керування контейнерами з консолі]], [[14 Docker Compose — основи]], [[17 Контейнер зсередини]], [[06 Домашня мережа — DHCP і NAT]], [[04 IP-адреси й підмережі]], [[Docker — зміст]].

---

## 1. Картина

```text
хост
 ├─ eth0 203.0.113.7                      зовнішній світ
 │     │ -p 8080:80  (NAT)
 ├─ br-shop 172.18.0.1  (міст = комутатор)
 │     ├── veth ── eth0 172.18.0.2  web    :80
 │     ├── veth ── eth0 172.18.0.3  api    :3000
 │     └── veth ── eth0 172.18.0.4  db     :5432
 └─ docker0 172.17.0.1  (типова мережа)
```

- **Міст** (*bridge*) — віртуальний комутатор на хості.
- **veth** — віртуальний кабель: один кінець у контейнері, другий у мосту.
- **NAT** — підміна адрес: назовні контейнери виходять з адресою хоста, а `-p` пускає всередину.
- **Вбудований DNS** 127.0.0.11 — перетворює імена контейнерів на адреси.

Це ті самі комутатор, роутер і NAT, що й удома, лише програмні. Як вони працюють: [[03 Канал — біти, Ethernet і Wi-Fi|канал]], [[05 Шлях пакета між роутерами|шлях пакета]], [[06 Домашня мережа — DHCP і NAT|NAT]].

## 2. Кілька способів зрозуміти

### Офіс із внутрішніми телефонами

Співробітники дзвонять одне одному за іменем. Зовнішній клієнт набирає міський номер, і секретар з'єднує лише з тими, для кого є правило. `-p` — рядок у списку секретаря.

### Окремі комп'ютери

Уявіть, що кожен контейнер — окремий ноутбук у локальній мережі. `localhost` на кожному — він сам.

### Модулі й експорт

Мережа — модуль: усередині всі бачать усіх. Опублікований порт — `export`.

### Ключовий приклад: api не бачить redis

```bash
docker network create shop >/dev/null
docker run -d --name cache --network shop redis:8-alpine >/dev/null
echo "== localhost";     docker run --rm --network shop redis:8-alpine redis-cli -h localhost ping
echo "== by name";       docker run --rm --network shop redis:8-alpine redis-cli -h cache ping
echo "== other network"; docker run --rm redis:8-alpine redis-cli -h cache ping
```

```text
== localhost
Could not connect to Redis at localhost:6379: Connection refused
== by name
PONG
== other network
Could not connect to Redis at cache:6379: Name does not resolve
```

1. **Телефони**: `localhost` — подзвонити самому собі.
2. **Комп'ютери**: Redis працює на іншому «ноутбуці», тож потрібне його ім'я.
3. **Модулі**: з іншої мережі навіть ім'я невідоме.

**Урок:** між контейнерами — ім'я сервісу і **внутрішній** порт. `-p` для цього не потрібен. `localhost` хоста, контейнера `api` і контейнера `cache` — три різні адреси.

## 3. Драйвери мереж

| Драйвер | Що робить | Коли |
|---|---|---|
| `bridge` | приватна мережа на одному хості | типовий вибір |
| `host` | без ізоляції, порти хоста напряму | найвища швидкість, багато портів |
| `none` | лише `lo` | обробка недовірених файлів без мережі |
| `overlay` | мережа між кількома хостами | Swarm |
| `macvlan` | контейнер має власну MAC-адресу в локальній мережі | старі системи, яким потрібен «справжній» хост |
| `ipvlan` | те саме зі спільною MAC | коли комутатор обмежує кількість MAC |

```bash
docker run --rm --network none alpine ip -o addr | awk '{print $2, $4}'
echo ---
docker run --rm alpine ip -o addr | awk '{print $2, $4}'
echo ---
docker run --rm --network host alpine hostname
docker run --rm --network container:cache alpine sh -c 'nc -z localhost 6379 && echo "same localhost as cache"'
```

```text
lo 127.0.0.1/8
lo ::1/128
---
lo 127.0.0.1/8
lo ::1/128
eth0 172.17.0.2/16
---
docker-host
same localhost as cache
```

Останній рядок — під'єднання до мережі **іншого контейнера**: у них спільний `localhost`. На цьому стоїть Pod у Kubernetes, і так само налагоджують образи без оболонки.

У режимі `host` прапорець `-p` не діє. На macOS «хост» — це Linux-машина Docker Desktop, тож режим працює лише з увімкненою відповідною опцією.

## 4. Типова мережа проти власної

Контейнер без `--network` потрапляє в мережу `bridge`. Вона лишилася для сумісності й гірша за створену вами:

| | Типова `bridge` | Створена користувачем |
|---|---|---|
| Пошук за іменем | **ні**, лише IP | так |
| Ізоляція | усі разом | окрема для кожного проєкту |
| Під'єднати на ходу | обмежено | `docker network connect` |

```bash
docker run -d --name one alpine sleep 300 >/dev/null
docker run --rm alpine ping -c1 -W1 one
docker network connect shop one
docker run --rm --network shop alpine ping -c1 one | head -2
docker inspect one | jq -c '.[0].NetworkSettings.Networks | map_values(.IPAddress)'
```

```text
ping: bad address 'one'
PING one (172.18.0.3): 56 data bytes
64 bytes from 172.18.0.3: seq=0 ttl=64 time=0.123 ms
{"bridge":"172.17.0.2","shop":"172.18.0.3"}
```

Після `connect` контейнер має дві адреси: по одній у кожній мережі. Стара опція `--link` застаріла саме через появу власних мереж.

Compose завжди створює власну мережу, тому там імена працюють одразу.

## 5. DNS

```bash
docker run --rm --network shop alpine cat /etc/resolv.conf | grep -v '^#'
docker run -d --network shop --network-alias search --name s1 nginx:alpine >/dev/null
docker run -d --network shop --network-alias search --name s2 nginx:alpine >/dev/null
docker run --rm --network shop alpine nslookup search 127.0.0.11 | grep Address | tail -2
```

```text
nameserver 127.0.0.11
options ndots:0

Address: 172.18.0.5
Address: 172.18.0.4
```

Одне ім'я — дві адреси: найпростіше розподілення навантаження. Надійним воно не є: клієнти кешують відповідь і тримають довгі з'єднання.

Звідси ще одна пастка: **nginx запам'ятовує адресу `proxy_pass` під час старту**. Перестворили `api`, у нього нова IP — nginx стукає в стару й віддає 502. Рішення — змусити питати DNS щоразу:

```nginx
location /api/ {
  resolver 127.0.0.11 valid=10s;
  set $upstream http://api:3000;
  proxy_pass $upstream;
}
```

IP-адресу контейнера ніколи не записують у конфіг: після перестворення вона інша.

## 6. Публікація портів

```text
-p 8080:80                усі адреси хоста
-p 127.0.0.1:8080:80      лише з цієї машини
-p 80                     випадковий порт хоста
-p 8000-8010:8000-8010    діапазон
-p 53:53/udp              UDP
```

```bash
docker run -d --name pub -p 8080:80 nginx:alpine >/dev/null
docker run -d --name loc -p 127.0.0.1:8081:80 nginx:alpine >/dev/null
docker run -d --name rnd -p 80 nginx:alpine >/dev/null
for c in pub loc rnd; do echo "$c $(docker port $c | tr '\n' ' ')"; done
```

```text
pub 80/tcp -> 0.0.0.0:8080 80/tcp -> [::]:8080
loc 80/tcp -> 127.0.0.1:8081
rnd 80/tcp -> 0.0.0.0:32768 80/tcp -> [::]:32768
```

### Дві пастки

**Застосунок слухає 127.0.0.1.** Порт опубліковано, а з'єднання обривається: Docker передає пакет на `eth0` контейнера, а програма слухає лише `lo`.

```bash
docker run -d --name bad -p 3001:3000 node:24-alpine node -e "require('http').createServer((q,r)=>r.end('ok')).listen(3000,'127.0.0.1')" >/dev/null
docker run -d --name good -p 3002:3000 node:24-alpine node -e "require('http').createServer((q,r)=>r.end('ok')).listen(3000,'0.0.0.0')" >/dev/null
sleep 1
docker exec bad wget -qO- http://127.0.0.1:3000; echo
curl -sS localhost:3001
curl -sS localhost:3002; echo
```

```text
ok
curl: (56) Recv failure: Connection reset by peer
ok
```

Багато dev-серверів (Vite, Flask, Rails) типово слухають саме `127.0.0.1`. У контейнері їм потрібен `0.0.0.0`: `vite --host`, `flask run --host 0.0.0.0`.

**Docker обходить ufw.** Правила для `-p` потрапляють у ланцюги `iptables` раніше за правила ufw. `ufw deny 5432` не закриє опублікований `-p 5432:5432`, і база опиниться в інтернеті. Правильно: не публікувати або публікувати на `127.0.0.1`, а додаткові фільтри ставити в ланцюг `DOCKER-USER`.

## 7. Доступ до хоста

З контейнера до програми на самому хості:

- Docker Desktop: ім'я `host.docker.internal` працює одразу;
- Linux: `--add-host host.docker.internal:host-gateway`.

```bash
python3 -m http.server 9000 --bind 0.0.0.0 >/dev/null 2>&1 & 
sleep 1
docker run --rm --add-host host.docker.internal:host-gateway alpine wget -qO- http://host.docker.internal:9000 | head -1
kill %1
```

```text
<!DOCTYPE HTML>
```

Програма на хості має слухати не лише `127.0.0.1`.

## 8. Розділення на мережі

Базі даних не потрібен ні інтернет, ні сусідство з веб-сервером:

```bash
docker network create front >/dev/null
docker network create --internal back >/dev/null
docker run -d --name pg --network back redis:8-alpine >/dev/null
docker run -d --name app --network front alpine sleep 300 >/dev/null
docker network connect back app
docker run -d --name proxy --network front nginx:alpine >/dev/null
echo "app -> pg:";    docker exec app nc -zv -w2 pg 6379
echo "proxy -> pg:";  docker exec proxy nc -zv -w2 pg 6379
echo "pg -> out:";    docker exec pg wget -T2 -qO- http://example.com
echo "proxy -> app:"; docker exec proxy ping -c1 -W1 app | head -1
```

```text
app -> pg:
pg (172.21.0.2:6379) open
proxy -> pg:
nc: bad address 'pg'
pg -> out:
wget: bad address 'example.com'
proxy -> app:
PING app (172.20.0.2): 56 data bytes
```

`--internal` — мережа без виходу назовні. `app` стоїть в обох мережах і служить єдиним мостом. Зламавши `proxy`, зловмисник бази не побачить.

## 9. Діагностика

Порядок, що знаходить причину майже завжди:

1. Чи працює контейнер: `docker ps -a`.
2. Чи слухає програма і на якій адресі: `docker exec web ss -ltn` або `netstat -ltn`.
3. Чи в одній мережі: `docker network inspect shop`.
4. Чи знаходиться ім'я: `getent hosts api`.
5. Чи відкритий порт: `nc -zv api 3000`.
6. Чи опубліковано: `docker port web`.

```bash
docker network inspect shop --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{println}}{{end}}'
docker exec good netstat -ltn | tail -1
docker exec bad netstat -ltn | tail -2
```

```text
s2 172.18.0.5/16
s1 172.18.0.4/16
cache 172.18.0.2/16
one 172.18.0.3/16

tcp        0      0 0.0.0.0:3000            0.0.0.0:*               LISTEN
Proto Recv-Q Send-Q Local Address           Foreign Address         State
tcp        0      0 127.0.0.1:3000          0.0.0.0:*               LISTEN
```

Коли в образі немає інструментів, під'єднують контейнер-діагност: `docker run --rm -it --network container:web nicolaka/netshoot`.

| Помилка | Значення |
|---|---|
| `Connection refused` | адреса є, на порту ніхто не слухає: не той порт, програма ще стартує або слухає `127.0.0.1` |
| `Connection timed out` | пакети губляться: інша мережа, фаєрвол |
| `bad address` / `ENOTFOUND` | ім'я невідоме: інша або типова мережа |
| `502` від nginx | nginx не дістався сервісу |

## 10. Підмережі

Docker бере адреси з діапазонів `172.17.0.0/16` і далі, `192.168.0.0/16`. Вони можуть перетнутися з корпоративним VPN: після запуску проєкту «зникає» внутрішній сайт. Тоді задають власні:

```text
docker network create --subnet 10.200.1.0/24 shop
```

або для всіх мереж у `/etc/docker/daemon.json`:

```json
{ "default-address-pools": [{ "base": "10.200.0.0/16", "size": 24 }] }
```

Типових діапазонів вистачає приблизно на тридцять мереж; далі `could not find an available … address pool`. Допомагає `docker network prune` або менший `size`.

## Передбачте

**1.** У Compose `api` звертається до `db:5432`, у файлі `ports: "5433:5432"`. На який порт?

*Міркування:* між контейнерами діє внутрішній порт — 5432. 5433 — для хоста.

**2.** Фронтенд на React у контейнері робить `fetch('http://api:3000')`. Чи спрацює?

*Міркування:* код виконує **браузер** на комп'ютері користувача, а він не в мережі Docker. Ім'я `api` йому невідоме. Потрібна публічна адреса або проксі.

**3.** Два контейнери слухають порт 80 всередині. Конфлікт?

*Міркування:* у кожного своя мережа. Конфлікт можливий лише за порт хоста.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| `localhost` для зв'язку між контейнерами | на ноутбуці працювало | кожен має власний |
| `-p` усім сервісам «щоб бачили одне одного» | «відкрити порт» | усередині мережі порти й так доступні |
| `EXPOSE` замість `-p` | назва | лише документація |
| IP контейнера в конфізі | `inspect` же показав | зміниться |
| ufw захищає опубліковані порти | «фаєрвол же» | правила Docker діють раніше |
| `--network host` для зручності | «усе працює» | зникла ізоляція, конфлікти портів |

## Коротко

- Власна мережа + ім'я сервісу + внутрішній порт.
- `-p` — лише для зовнішнього світу; базу — на `127.0.0.1` або ніяк.
- Програма в контейнері слухає `0.0.0.0`.
- `--internal` і кілька мереж обмежують, хто кого бачить.
- refused — ніхто не слухає; timeout — не доходить; ENOTFOUND — не та мережа.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Чому в типовій мережі не працює пошук за іменем?
2. Для чого потрібен режим `none`?
3. Чим `-p 8080:80` відрізняється від `-p 127.0.0.1:8080:80`?
4. Яка адреса вбудованого DNS?
5. Що станеться з `-p` у режимі `--network host`?

**Рівень 2. Діагноз**

6. `curl localhost:5173` — `Connection reset`, у контейнері Vite. Причина?
7. `getaddrinfo ENOTFOUND db`. Дві можливі причини.
8. nginx віддає 502 після перестворення `api`, перезапуск nginx допомагає. Чому?
9. `ECONNREFUSED 127.0.0.1:5432` в `api`, база працює. Що не так?
10. Після `docker compose up` перестав відкриватися корпоративний сайт через VPN.

**Рівень 3. Побудувати**

11. Команди для схеми: `proxy` (назовні 443) → `api` → `db`; `db` без інтернету, `proxy` не бачить `db`.
12. Під'єднати вже запущений контейнер `debug` до мережі `shop` і від'єднати.
13. З'ясувати, які порти слухає контейнер без `ss` і `netstat`.
14. Дозволити доступ до порту бази лише з власного ноутбука, не публікуючи її в інтернет.
15. Поясніть повний шлях пакета від браузера до nginx у контейнері за `-p 8080:80`.

## Відповіді

**1.** Залишено стару поведінку заради сумісності; вбудований DNS діє лише у створених мережах.

**2.** Код без потреби в мережі: перетворення файлів, перевірка недовірених даних.

**3.** Перший відкритий на всіх адресах хоста, другий — лише для самої машини.

**4.** `127.0.0.11`.

**5.** Його проігноровано з попередженням: програма й так слухає порт хоста.

**6.** Vite слухає `127.0.0.1` контейнера. Запускати з `--host`.

**7.** Контейнери в різних мережах; обидва в типовій `bridge`; або контейнер `db` упав.

**8.** nginx запам'ятав стару IP. `resolver 127.0.0.11` і змінна в `proxy_pass`.

**9.** У рядку підключення `localhost`: це сам `api`. Потрібне ім'я сервісу бази.

**10.** Підмережа Docker перетнулася з мережею VPN. Задати `default-address-pools`.

**11.**

```text
docker network create front
docker network create --internal back
docker run -d --name db --network back postgres:18
docker run -d --name api --network back my/api
docker network connect front api
docker run -d --name proxy --network front -p 443:443 nginx:alpine
```

**12.** `docker network connect shop debug`, `docker network disconnect shop debug`.

**13.** `docker exec web cat /proc/net/tcp /proc/net/tcp6` (порти шістнадцяткові) або `docker run --rm --network container:web alpine netstat -ltn`.

**14.** `-p 127.0.0.1:5432:5432` на сервері й тунель `ssh -L 5432:localhost:5432 user@server`.

**15.** Браузер → адреса хоста:8080 → правило DNAT замінює ціль на `172.18.0.2:80` → міст → veth → `eth0` контейнера → сокет nginx. Відповідь іде назад зі зворотною підміною. Для з'єднань із самого хоста на `localhost` може працювати процес `docker-proxy`.
