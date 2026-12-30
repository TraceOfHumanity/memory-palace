# Процеси й сигнали nginx

Конфігурацію міняють щодня, а сайт не має зупинятися ні на секунду. Nginx уміє це сам: старі процеси дообслуговують своїх клієнтів, нові вже працюють за новими правилами. Щоб користуватися цим упевнено, треба знати, що відбувається всередині `reload`.

Пов'язані нотатки: [[01 Що таке nginx]], [[02 Структура конфігурації nginx]], [[24 Продуктивність nginx]], [[08 Процеси і ресурси системи]], [[Nginx — зміст]].

---

## 1. Хто є хто

```bash
pstree -p $(cat /run/nginx.pid)
```

```text
nginx(16)-+-nginx(18)
          |-nginx(19)
          |-nginx(20)
          |-nginx(21)
          |-nginx(22)
          |-nginx(23)
          |-nginx(24)
          `-nginx(25)
```

| Процес | Кількість | Робота |
|---|---|---|
| master | 1 | конфігурація, порти, керування дітьми |
| worker | `worker_processes` | запити |
| cache manager | 0 або 1 | стежить за розміром кешу |
| cache loader | тимчасово | після запуску читає список файлів кешу |

Робочі процеси незалежні. Дані між ними спільні лише там, де оголошено **зону спільної пам'яті**: `zone` в `upstream`, `limit_req_zone`, `keys_zone` кешу, `ssl_session_cache shared`.

Якщо робочий процес падає, головний одразу запускає новий:

```bash
nginx -s reload; sleep 1
old=$(pgrep -P $(cat /run/nginx.pid) | head -1)
kill -9 $old; sleep .3
grep -E 'exited on signal' /var/log/nginx/error.log | sed 's/.*alert/alert/'
echo "workers: $(pgrep -c -P $(cat /run/nginx.pid))"
```

```text
alert] 16#16: worker process 30 exited on signal 9
workers: 8
```

З'єднання вбитого процесу обірвалися, решта сервера працює.

## 2. Сигнали

| Команда | Сигнал | Дія |
|---|---|---|
| `nginx -s reload` | HUP | нова конфігурація без розриву |
| `nginx -s quit` | QUIT | зупинка після завершення поточних запитів |
| `nginx -s stop` | TERM, INT | негайна зупинка |
| `nginx -s reopen` | USR1 | заново відкрити файли журналів |
| — | USR2 | запустити новий виконуваний файл поруч |
| — | WINCH | м'яко зупинити робочі процеси, лишити головний |

`nginx -s` читає номер із `/run/nginx.pid` і надсилає сигнал. Те саме: `kill -HUP $(cat /run/nginx.pid)`.

## 3. Що робить reload

```text
1. головний читає й перевіряє нову конфігурацію
2. помилка? → пише в error.log, працює стара
3. відкриває нові порти та журнали
4. запускає нові робочі процеси
5. старим каже завершитися м'яко: нових з'єднань не брати, поточні закінчити
```

### Ключовий приклад: повільне завантаження під час reload

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;
    root /var/www/shop;

    location = /version {
        return 200 "v1\n";
    }

    location /files/ {
        limit_rate 200k;
    }
}
```

```bash
mkdir -p /var/www/shop/files
head -c 600k /dev/zero > /var/www/shop/files/big.bin
nginx -t -q && nginx -s reload
curl -s -o /dev/null -w 'download: %{http_code}, %{size_download} bytes, %{time_total}s\n' http://shop.test/files/big.bin &
sleep .5
sed -i 's/"v1/"v2/' /etc/nginx/conf.d/shop.conf
nginx -s reload
curl -s http://shop.test/version
ps -eo cmd | grep '[n]ginx: worker' | sort | uniq -c
wait %1
sleep .3
ps -eo cmd | grep '[n]ginx: worker' | sort | uniq -c
```

```text
v2
      8 nginx: worker process
      1 nginx: worker process is shutting down
download: 200, 614400 bytes, 2.007965s
      8 nginx: worker process
```

1. **Очима клієнта, що завантажує.** Файл прийшов повністю, код 200: його обслужив старий процес.
2. **Очима нового клієнта.** Відразу `v2`: з'єднання прийняв новий процес.
3. **Очима системи.** Якийсь час живуть обидва покоління. Старий позначено `is shutting down`, після завантаження він зникає.

**Урок:** `reload` — не перезапуск, а зміна поколінь. Тому він безпечний удень, а помилка в конфігурації залишає працювати стару версію.

### Помилка в конфігурації

```bash
echo 'server { listen 80 }' > /etc/nginx/conf.d/bad.conf
nginx -s reload; echo "exit $?"
curl -s http://shop.test/version
kill $(cat /run/nginx.pid); sleep .5
nginx; echo "exit $?"
rm /etc/nginx/conf.d/bad.conf; nginx; echo "exit $?"
```

```text
nginx: [emerg] unexpected "}" in /etc/nginx/conf.d/bad.conf:1
exit 1
v2
nginx: [emerg] unexpected "}" in /etc/nginx/conf.d/bad.conf:1
exit 1
exit 0
```

Поганий `reload` нікому не зашкодив: сайт і далі відповідав `v2`. А от зупинка й запуск із тим самим файлом лишили сервер лежати, доки файл не прибрали.

Зупиняти довелося через `kill`: команда `nginx -s …` спершу сама читає конфігурацію, тож із поганим файлом не спрацює жоден її варіант. Звідси правило: `nginx -t && nginx -s reload`, а `restart` — лише коли справді потрібен.

**Коли `reload` замало:** оновлення самого nginx чи OpenSSL, зміна змінних оточення служби, зміна розміру вже створеної зони спільної пам'яті.

## 4. Старі процеси, що не зникають

Старий робочий процес чекає, доки закриються його з'єднання. WebSocket може жити добу. Якщо конфігурацію міняють щогодини, накопичуються десятки поколінь і займають пам'ять.

```nginx
worker_shutdown_timeout 60s;
```

Директива рівня `main`: через хвилину після початку завершення решту з'єднань закриють примусово. Клієнт WebSocket мусить уміти перепід'єднатися.

## 5. Кілька способів зрозуміти

- **Зміна в магазині.** Нова зміна стає до кас, стара закінчує з тими, хто вже в черзі, і йде. Двері не зачиняються.
- **Незмінна конфігурація.** Кожне покоління процесів народжується зі своєю копією правил і ніколи її не міняє. Не буває запиту, половину якого оброблено за старими правилами.
- **Дві фази.** Спершу перевірка всього, потім перемикання. Так само працює транзакція в базі: або все нове, або нічого.

## 6. systemd

```bash
sudo systemctl reload nginx
sudo systemctl status nginx
sudo systemctl enable --now nginx
journalctl -u nginx -n 50
```

`systemctl reload` надсилає той самий HUP. `enable` запускає nginx після перезавантаження машини. Ліміт відкритих файлів задають у доповненні до служби (`systemctl edit nginx`):

```ini
[Service]
LimitNOFILE=65535
Restart=on-failure
```

Не змішуйте способи: якщо nginx запущено командою `nginx`, systemd про нього не знає, і `systemctl start` скаже, що порт зайнято.

## 7. Передній план

Типово nginx від'єднується від термінала (`daemon on`). Контейнер і наглядачі процесів чекають, що програма лишиться на передньому плані:

```bash
nginx -g 'daemon off;'
```

У контейнері `docker stop` надсилає сигнал. Офіційний образ оголошує `STOPSIGNAL SIGQUIT`, тож nginx завершується м'яко. Деталі сигналів і PID 1 — у [[07 CMD, ENTRYPOINT і сигнали]].

## 8. Оновлення програми без простою

Новий виконуваний файл запускають поруч зі старим, і вони разом слухають ті самі порти:

```bash
old=$(cat /run/nginx.pid)
kill -USR2 $old; sleep 1
ls /run/nginx.pid*
kill -WINCH $old; sleep .5
curl -s http://shop.test/version
kill -QUIT $old; sleep .5
ls /run/nginx.pid*
echo "master changed: $([ $old != $(cat /run/nginx.pid) ] && echo yes)"
```

```text
/run/nginx.pid
/run/nginx.pid.oldbin
v2
/run/nginx.pid
master changed: yes
```

| Крок | Сигнал старому головному | Стан |
|---|---|---|
| 1 | USR2 | працюють обидва |
| 2 | WINCH | старі робочі йдуть, старий головний чекає |
| 3а | QUIT | усе добре, старий зникає |
| 3б | HUP, а новому QUIT | відкат: старий знову запускає робочих |

Працює лише тоді, коли nginx запущено за повним шляхом (`/usr/sbin/nginx`): новий процес стартує тим самим рядком, без пошуку в `PATH`. Служба systemd так і робить.

Пакетні менеджери виконують ці кроки самі. У Docker і Kubernetes замість цього замінюють контейнери ([[27 Стратегії розгортання]]).

## 9. API керування

З версії 1.31.5 відкритий nginx має вбудований інтерфейс керування. Його вмикають лише під час запуску:

```bash
nginx -s quit; sleep .5
nginx -l unix:/run/nginx-control.sock; sleep .5
api() { curl -s --unix-socket /run/nginx-control.sock "$@"; echo; }
ls -l /run/nginx-control.sock | cut -c1-10
api http://x/1/nginx
api http://x/1/control
api http://x/1/control/processes | head -c 160; echo
api http://x/1/control/config | head -c 160; echo
```

```text
srw-------
{"version":"1.31.11","build":""}
["processes","config"]
[{"name":"worker process","pid":144,"exiting":false},{"name":"worker process","pid":145,"exiting":false},{"name":"worker process","pid":146,"exiting":false},{"n
[{"name":"/etc/nginx/nginx.conf","content":"\nuser  nginx;\nworker_processes  auto;\n\nerror_log  /var/log/nginx/error.log notice;\npid        /run/nginx.pid;\n
```

```bash
api -X PATCH -w ' code=%{http_code}' http://x/1/control/config
echo 'server { listen 80 }' > /etc/nginx/conf.d/bad.conf
api -X PATCH -w ' code=%{http_code}' http://x/1/control/config
rm /etc/nginx/conf.d/bad.conf
```

```text
{"logs":[]} code=200
{"logs":["2026/12/29 21:40:30 [emerg] 142#142: unexpected \"}\" in /etc/nginx/conf.d/bad.conf:1\n"]} code=422
```

`GET` на `/1/control/config` віддає конфігурацію, яка **діє зараз**, а `PATCH` перечитує файли. Перевага над `nginx -s reload`: відповідь каже, чи застосовано конфігурацію, і її можна прочитати з пам'яті, а не з файлу. Перевірки доступу немає, тому лише Unix-сокет із правами root, ніколи не відкритий порт.

## 10. Передбачте

1. `nginx -s reload` повернув код 0. Чи точно діє нова конфігурація?

   *Міркування:* ні. Команда перевірила файл і надіслала сигнал. Далі головний процес може натрапити на помилку під час застосування, наприклад зайнятий порт. Остаточна відповідь — в `error.log`.

2. Виконали `rm access.log`. Чи звільниться місце?

   *Міркування:* ні. Процеси тримають файл відкритим. Потрібен `nginx -s reopen` ([[20 Журнали nginx]]).

3. Через `reload` змінили `listen 80` на `listen 8080`. Що станеться з клієнтом, який уже завантажує файл з порту 80?

   *Міркування:* дозавантажить: його з'єднання належить старому процесу. Нові на порт 80 вже не приймуться.

## 11. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `restart` після кожної зміни | розриви з'єднань, ризик не піднятися | `nginx -t && nginx -s reload` |
| `kill -9` головного процесу | робочі лишаються без керування й тримають порти | `nginx -s quit` або `stop` |
| Часті `reload` за наявності WebSocket | десятки старих процесів | `worker_shutdown_timeout` |
| `nginx` у Dockerfile без `daemon off` | контейнер одразу завершується | `CMD ["nginx","-g","daemon off;"]` |
| API керування на відкритому порту | будь-хто бачить конфігурацію | `unix:` і права 600 |

## 12. Задачі

**Рівень 1**

1. Який сигнал надсилає `nginx -s reload`?
2. Чим `quit` відрізняється від `stop`?
3. Де лежить номер головного процесу?
4. Що означає `worker process is shutting down`?
5. Навіщо `daemon off;`?

**Рівень 2**

6. Що станеться, якщо в новій конфігурації помилка й виконали `reload`? А `restart`?
7. Чому після `reload` можна побачити подвійну кількість робочих процесів?
8. Як обмежити час життя старих процесів?
9. Як знайти, що старі покоління накопичилися?
10. Чому лічильник `limit_req` спільний для всіх робочих процесів, хоча вони незалежні?

**Рівень 3**

11. Опишіть оновлення програми з відкатом за допомогою сигналів.
12. Скрипт розгортання виконує `cp new.conf /etc/nginx/conf.d/ && nginx -s reload`. Поліпште його так, щоб поганий файл не лишився на диску.
13. Чому поганий файл на диску небезпечний, навіть якщо `reload` його відхилив?
14. Чому змінену змінну оточення не видно після `reload`?
15. Nginx запущено вручну, а `systemctl start nginx` каже `Address already in use`. Поясніть і виправте.

## Відповіді

1. HUP.
2. `quit` чекає завершення поточних запитів, `stop` обриває їх.
3. `/run/nginx.pid`.
4. Старе покоління дообслуговує свої з'єднання й нових не бере.
5. Щоб процес лишався на передньому плані; цього чекають Docker і systemd (тип `simple`).
6. `reload`: працює стара конфігурація. `restart`: сервер зупиниться й не підніметься.
7. Старі ще завершують з'єднання, нові вже працюють.
8. `worker_shutdown_timeout 60s;`.
9. `ps -eo pid,etime,cmd | grep 'shutting down'`.
10. Він лежить у зоні спільної пам'яті, яку оголошує `limit_req_zone`.
11. USR2 старому → перевірити новий → WINCH старому → або QUIT старому, або HUP старому та QUIT новому.
12. Зберегти копію, скопіювати нове, `nginx -t`; якщо помилка — повернути копію й вийти з кодом 1; якщо добре — `reload`.
13. Після перезавантаження машини nginx не запуститься. Поломка проявиться пізніше, коли про зміну вже забули.
14. Середовище процесу задається під час його запуску, а головний процес лишається той самий.
15. Порт тримає процес, якого systemd не запускав. `nginx -s quit`, потім `systemctl start nginx`.
