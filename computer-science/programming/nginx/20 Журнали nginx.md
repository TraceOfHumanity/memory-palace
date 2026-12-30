# Журнали nginx

Журнал доступу відповідає на питання «що відбувалося», журнал помилок — «чому». Типовий формат майже не допомагає знайти повільну сторінку чи зламаний сервер, але кількох додаткових полів досить, щоб відповідь була за хвилину.

Пов'язані нотатки: [[08 Змінні, map і geo в nginx]], [[28 Налагодження nginx]], [[13 sed і awk у скриптах]], [[Nginx — зміст]].

---

## 1. Журнал доступу

```text
203.0.113.7 - anna [29/Dec/2026:10:15:32 +0000] "GET /a HTTP/1.1" 200 512 "https://ref.test/" "Mozilla/5.0"
адреса        користувач  час                    запит            код байти звідки           браузер
```

Запис з'являється **після** завершення запиту. Година завантаження — рядок через годину. Запит, що висить зараз, у журналі ще не видно.

## 2. Корисний формат

`/etc/nginx/conf.d/00-log.conf`:

```nginx
log_format json escape=json
    '{"time":"$time_iso8601","id":"$request_id","ip":"$remote_addr",'
    '"method":"$request_method","host":"$host","uri":"$request_uri","status":$status,'
    '"bytes":$body_bytes_sent,"rt":$request_time,'
    '"upstream":"$upstream_addr","us":"$upstream_status","urt":"$upstream_response_time",'
    '"cache":"$upstream_cache_status","ua":"$http_user_agent"}';

map $uri $loggable {
    default 1;
    /health 0;
}
```

```nginx
server {
    listen 80;
    server_name shop.test;
    access_log /var/log/nginx/shop.json json if=$loggable;
    error_log  /var/log/nginx/shop.error.log warn;

    location = /health { return 200 "ok\n"; }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header X-Request-ID $request_id;
        add_header X-Request-ID $request_id always;
    }
}
```

```bash
node app.mjs 3000 app > /dev/null & sleep .5
nginx -t -q && nginx -s reload
curl -s -o /dev/null http://shop.test/health
curl -s -o /dev/null http://shop.test/slow/300
curl -s -o /dev/null -A 'bad"agent' http://shop.test/status/500
jq -c '{uri,status,rt,urt,ua}' /var/log/nginx/shop.json
```

```text
{"uri":"/slow/300","status":200,"rt":0.315,"urt":"0.315","ua":"curl/8.14.1"}
{"uri":"/status/500","status":500,"rt":0.003,"urt":"0.003","ua":"bad\"agent"}
```

`escape=json` екранує лапки. Без нього запит із `"` в User-Agent зламав би рядок або підробив поля.

### Ключовий приклад: де саме повільно

| `$request_time` | `$upstream_response_time` | Висновок |
|---|---|---|
| 0.31 | 0.30 | повільний застосунок |
| 4.80 | 0.05 | повільний **клієнт** або велика відповідь |
| 0.01 | `-` | віддав nginx: файл, кеш, перенаправлення |
| 60.0 | 60.0, статус 504 | тайм-аут |
| 2.01 | `2.00, 0.01` | перший сервер не відповів, другий врятував |

Скарга: «сторінка вантажиться 5 секунд». Три шляхи до відповіді:

1. **За різницею.** `rt − urt` — час між nginx і клієнтом. Велика різниця знімає підозру із застосунку.
2. **За розкладом.** `$upstream_connect_time` (з'єднатися), `$upstream_header_time` (почати відповідати), `$upstream_response_time` (закінчити). Довгий перший — мережа, другий — обчислення, третій мінус другий — великий обсяг.
3. **За одним номером.** `X-Request-ID` є у відповіді, журналі nginx і журналі застосунку. За ним знаходять усі сліди саме цього запиту.

**Урок:** два поля, `rt` та `urt`, відповідають на головне питання — чия це проблема. Додайте їх до того, як вони знадобляться.

## 3. Аналіз командами


```bash
cd /var/log/nginx
echo '--- by status'; jq -r .status shop.json | sort | uniq -c | sort -rn
echo '--- top addresses'; jq -r '.uri' shop.json | sort | uniq -c | sort -rn | head -3
echo '--- slowest'; jq -r '[.rt,.uri]|@tsv' shop.json | sort -rn | head -3
echo '--- p50 p95'; jq .rt shop.json | sort -n | awk '{a[NR]=$1} END{print a[int(NR*.5)], a[int(NR*.95)]}'
echo '--- share of 5xx'; jq -r .status shop.json | awk '/^5/{e++} END{printf "%.1f%%\n", 100*e/NR}'
cd /root/lab
```

```text
--- by status
     44 200
      3 502
      1 500
--- top addresses
     10 /page3
     10 /page2
     10 /page1
--- slowest
0.315	/slow/300
0.123	/slow/120
0.121	/slow/120
--- p50 p95
0.001 0.121
--- share of 5xx
8.3%
```

Для звичайного формату: `awk '{print $9}' access.log | sort | uniq -c`. Наочний звіт у терміналі дає `goaccess access.log --log-format=COMBINED`.

**Середнє бреше.** 99 запитів по 10 мс і один на 10 с дають середнє 110 мс, якого не бачив ніхто. Дивляться на перцентилі: p95 і p99.

## 4. Журнал помилок

```nginx
error_log /var/log/nginx/error.log warn;
```

| Рівень | Що потрапляє |
|---|---|
| `debug` | кожен крок; потрібна збірка `--with-debug` |
| `info`, `notice` | перезавантаження, закриті з'єднання |
| `warn` | тимчасові файли, дивна конфігурація |
| `error` | немає файлу, застосунок не відповів |
| `crit`, `alert`, `emerg` | диск, пам'ять, неможливо запуститися |

Рівень означає «цей і важливіші». Типовий — `error`.

Офіційний пакет містить готову збірку для налагодження: `/usr/sbin/nginx-debug`. Налагодження лише для однієї адреси, щоб не втопити диск:

```nginx
events {
    debug_connection 203.0.113.7;
}
```

`log_not_found off;` прибирає з журналу відсутні файли на зразок `favicon.ico`.

`error_log off;` **не вимикає** журналу, а пише у файл з ім'ям `off`. Вимкнути можна через `error_log /dev/null crit;`, але не варто.

## 5. Ротація

Журнал росте, доки не закінчиться диск. А видалений файл місця не звільняє, поки його тримає відкритим процес:

```bash
mv /var/log/nginx/shop.json /var/log/nginx/shop.json.1
curl -s -o /dev/null http://shop.test/after-move
ls /var/log/nginx/shop.json 2>&1; tail -n 1 /var/log/nginx/shop.json.1 | jq -r .uri
nginx -s reopen
curl -s -o /dev/null http://shop.test/after-reopen
jq -r .uri /var/log/nginx/shop.json
```

```text
ls: cannot access '/var/log/nginx/shop.json': No such file or directory
/after-move
/after-reopen
```

Після `mv` nginx і далі писав у перейменований файл: він тримає дескриптор, а не ім'я. `reopen` відкриває нові. Саме це робить `logrotate`:

`/etc/logrotate.d/nginx`:

```text
/var/log/nginx/*.log /var/log/nginx/*.json {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    sharedscripts
    postrotate
        [ -f /run/nginx.pid ] && kill -USR1 $(cat /run/nginx.pid)
    endscript
}
```

`delaycompress` лишає вчорашній файл нестисненим: процес може ще дописувати в нього.

## 6. Навантаження від журналу

```nginx
access_log /var/log/nginx/shop.json json buffer=64k flush=5s;
access_log off;
```

- `buffer` збирає рядки й пише рідше. Аварія втратить останні секунди.
- Для статики журнал часто вимикають.
- Вибірка: `split_clients $request_id $sample { 1% 1; * 0; }` і `if=$sample`, але помилки пишуть усі.

## 7. Куди далі

- **Контейнер:** у `/dev/stdout` і `/dev/stderr`, як в офіційному образі. Збирає їх Docker чи Kubernetes.
- **syslog:** `access_log syslog:server=10.0.0.9:514,tag=nginx json;` іде через UDP, під навантаженням рядки губляться.
- **Збирач** (Vector, Fluent Bit, Promtail) читає файл і надсилає в Loki чи Elasticsearch.

**Метрики.** Вбудований `stub_status` дає лише лічильники з'єднань:

```nginx
server {
    listen 127.0.0.1:8081;
    location = /status { stub_status; }
}
```

```bash
nginx -s reload; curl -s http://127.0.0.1:8081/status
```

```text
Active connections: 1
server accepts handled requests
 52 52 52
Reading: 0 Writing: 1 Waiting: 0
```

`accepts` більше за `handled` — бракує `worker_connections`. Для Prometheus є `nginx-prometheus-exporter`; коди й тривалості беруть із журналу. Трасування OpenTelemetry додає модуль `nginx-module-otel`.

## 8. Приватність

IP-адреса й адреси сторінок — персональні дані. Параметри адреси часто містять токени й пошту.

- пишіть `$uri` замість `$request_uri`, якщо в параметрах бувають секрети;
- скорочуйте IP: `map $remote_addr $ip_short { ~(?<net>\d+\.\d+\.\d+)\. $net.0; }`;
- не додавайте `$http_authorization`, `$http_cookie`, `$request_body`;
- зберігайте стільки, скільки справді потрібно.

## 9. Кілька способів думати

- **Чорна скринька.** Цінність журналу визначається до аварії: чого в ньому немає, того вже не дізнатися.
- **Два свідки.** `access.log` каже «код 502 о 10:15», `error.log` — «відмова з'єднання з 10.0.0.5:3000». Поодинці кожен марний.
- **Таблиця бази.** JSON-рядок — запис, `jq` і `awk` — SQL для бідних: `GROUP BY status`, `ORDER BY rt DESC LIMIT 3`.

## 10. Передбачте

1. Клієнт завантажує файл годину і зараз на середині. Чи є він в `access.log`?

   *Міркування:* ні, рядок з'явиться наприкінці.

2. `rt=0.000` і статус 499?

   *Міркування:* клієнт пішов одразу; часто це перевірка балансувальника, яка лише відкриває з'єднання.

3. Видалили файл журналу на 40 ГБ, а `df` не змінився.

   *Міркування:* процес тримає файл. `nginx -s reopen` звільнить місце.

## 11. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Лише типовий формат | невідомо, хто повільний | `rt`, `urt`, `upstream_status` |
| JSON без `escape=json` | зламані рядки | `escape=json` |
| `rm` замість ротації | місце не звільняється | `reopen` |
| Рівень `debug` назавжди | гігабайти за годину | `debug_connection`, тимчасово |
| Токени в журналі | витік | `$uri`, маскування |

## 12. Задачі

**Рівень 1**

1. Коли рядок потрапляє в `access.log`?
2. Чим `$request_time` відрізняється від `$upstream_response_time`?
3. Що означає `-` в `upstream`?
4. Який типовий рівень `error_log`?
5. Навіщо `nginx -s reopen`?

**Рівень 2**

6. Порахуйте кількість кодів 404 за адресами у звичайному форматі.
7. Не пишіть у журнал запити від моніторингу `UptimeBot`.
8. Навіщо `delaycompress`?
9. Як знайти всі сліди одного запиту?
10. `rt=8.2`, `urt=0.04`, 30 МБ. Хто винен?

**Рівень 3**

11. `urt` = `5.000, 0.020`, `us` = `504, 200`. Розкажіть історію запиту.
12. Чому p99 важливіший за середнє для сторінки, що робить 50 запитів до API?
13. Запишіть 1 % успішних запитів і всі помилки.
14. Чому `error_log off` небезпечний?
15. Диск заповнюється за добу. План на сьогодні й на майбутнє?

## Відповіді

1. Після завершення запиту.
2. Перше — від першого байта клієнта до останнього байта йому; друге — лише розмова із застосунком.
3. До застосунку не зверталися.
4. `error`.
5. Щоб nginx відкрив нові файли після перейменування старих.
6. `awk '$9==404{print $7}' access.log | sort | uniq -c | sort -rn`.
7. `map $http_user_agent $log { default 1; ~UptimeBot 0; }` і `access_log … if=$log;`.
8. Старий процес може ще писати в щойно перейменований файл.
9. За `$request_id`, переданим застосунку в `X-Request-ID`.
10. Повільний канал клієнта, застосунок відповів за 40 мс.
11. Перший сервер не відповів за 5 с (`proxy_read_timeout 5s`), nginx спробував другий, той відповів за 20 мс. Клієнт чекав 5,02 с і отримав 200.
12. Імовірність, що хоча б один із 50 запитів потрапить у найповільніший відсоток: 1 − 0,99⁵⁰ ≈ 39 %.
13. `split_clients $request_id $s { 1% 1; * 0; } map "$status:$s" $log { ~^[45] 1; ~:1$ 1; default 0; }`
14. Створює файл `off`, і ви не бачите помилок там, де шукаєте.
15. Сьогодні: стиснути старі, `reopen`, перевірити рівень `debug`. Далі: `logrotate` з розміром, `access_log off` для статики, збирач журналів, сповіщення про диск.
