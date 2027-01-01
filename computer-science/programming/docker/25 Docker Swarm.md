# Docker Swarm

Swarm — оркестратор, вбудований у Docker Engine. Кілька машин стають одним кластером, а ви описуєте бажану кількість копій: Swarm сам розкладає їх, замінює загиблі й поступово оновлює. Він простіший за Kubernetes, і на ньому добре видно, чим постійне узгодження відрізняється від разового в Compose.

Пов'язані нотатки: [[02 Імперативний і декларативний підходи]], [[14 Docker Compose — основи]], [[24 Docker у продакшні]], [[26 Kubernetes після Docker]], [[10 Raft — вибори й журнал]], [[Docker — зміст]].

---

## 1. Словник

| Термін | Значення |
|---|---|
| **node** | машина в кластері |
| **manager** | зберігає стан і приймає рішення; узгодження через Raft |
| **worker** | лише виконує |
| **service** | опис: образ, копії, порти |
| **task** | одна копія; виконується контейнером |
| **stack** | набір сервісів з файлу Compose |
| **overlay** | мережа, спільна для всіх вузлів |

Назва плутає: старий «Docker Swarm» (окремий продукт) давно закрито; сьогоднішній — *Swarm mode* у складі Docker Engine.

## 2. Кілька способів зрозуміти

### Compose на багатьох машинах

Той самий YAML, але замість `docker compose up` — `docker stack deploy`.

### Термостат, що не спить

Compose зводить стан, коли ви натиснули кнопку. Swarm порівнює бажане з наявним безперервно.

### Бригадир

Ви кажете «п'ятеро на об'єкті». Захворів один — бригадир шукає заміну, не питаючи.

### Ключовий приклад: убити контейнер

Кластер із трьох вузлів:

```bash
docker swarm init --advertise-addr eth0 | head -1
```

```text
Swarm initialized: current node (q5018px525lmp9ixz28xitzmi) is now a manager.
```

На решті машин виконують команду, яку надрукував `docker swarm join-token worker`:

```text
docker swarm join --token SWMTKN-1-… 10.0.0.1:2377
```

```bash
docker node ls --format 'table {{.Hostname}}\t{{.Status}}\t{{.Availability}}\t{{.ManagerStatus}}'
docker service create -q --name web --replicas 3 -p 8080:80 nginx:1.28-alpine
sleep 8
docker service ps web --format 'table {{.Name}}\t{{.Node}}\t{{.CurrentState}}'
docker rm -f $(docker ps -q --filter label=com.docker.swarm.service.name=web) >/dev/null
sleep 8
docker service ps web --format 'table {{.Name}}\t{{.Node}}\t{{.DesiredState}}\t{{.CurrentState}}'
```

```text
HOSTNAME      STATUS    AVAILABILITY   MANAGER STATUS
docker-host   Ready     Active         Leader
node2         Ready     Active
node3         Ready     Active
rspg1701mq0gsrztz2eutinwr
NAME      NODE          CURRENT STATE
web.1     node2         Running 13 seconds ago
web.2     node3         Running 13 seconds ago
web.3     docker-host   Running 14 seconds ago
NAME        NODE          DESIRED STATE   CURRENT STATE
web.1       node2         Running         Running 21 seconds ago
web.2       node3         Running         Running 21 seconds ago
web.3       docker-host   Running         Running 2 seconds ago
 \_ web.3   docker-host   Shutdown        Failed 7 seconds ago
```

1. **Compose**: він лишив би дірку до наступного `up`.
2. **Термостат**: ніхто нічого не запускав, а копій знову три.
3. **Бригадир**: у списку видно й загиблу, й заміну.

**Урок:** у Swarm ви не керуєте контейнерами. Ви змінюєте **опис сервісу**, а контейнери — наслідок.

## 3. Імперативно: docker service

```bash
docker service scale -d web=5
docker service update -q --env-add COLOR=blue web
docker service inspect web --format '{{.Spec.Mode.Replicated.Replicas}} {{.Spec.TaskTemplate.ContainerSpec.Env}}'
docker service rm web
```

```text
web scaled to 5
web
5 [COLOR=blue]
web
```

`docker service create` — імперативна команда, що створює декларативний об'єкт. Кластер далі сам підтримує описане, але опис зберігається лише в ньому, а не у вашому Git.

## 4. Декларативно: stack

```yaml
services:
  web:
    image: nginx:1.28-alpine
    ports:
      - "8080:80"
    networks: [app]
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1"]
      interval: 2s
    deploy:
      replicas: 3
      update_config:
        parallelism: 1
        delay: 2s
        order: start-first
        failure_action: rollback
        monitor: 5s
      restart_policy:
        condition: any
        delay: 1s
      resources:
        limits: { cpus: "0.5", memory: 64M }
      placement:
        max_replicas_per_node: 2
  who:
    image: traefik/whoami
    networks: [app]
    deploy:
      mode: global

networks:
  app:
```

```bash
docker stack deploy -d=false -c stack.yaml shop 2>&1 | grep -E 'Creating|converged'
docker stack services shop --format 'table {{.Name}}\t{{.Mode}}\t{{.Replicas}}\t{{.Image}}'
docker stack ps shop --filter desired-state=running --format '{{.Name}} {{.Node}}' | sed 's/shop_who\.[a-z0-9]*/shop_who/' | sort
```

```text
Creating network shop_app
Creating service shop_web
Creating service shop_who
verify: Service i5kj922k0rlj0biakc996jt2s converged
verify: Service 0an7qe9f1zoy1t3ma566cwvg8 converged
NAME       MODE         REPLICAS               IMAGE
shop_web   replicated   3/3 (max 2 per node)   nginx:1.28-alpine
shop_who   global       3/3                    traefik/whoami:latest
shop_web.1 node2
shop_web.2 node3
shop_web.3 docker-host
shop_who docker-host
shop_who node2
shop_who node3
```

- `replicated` — задана кількість копій; `global` — по одній на кожному вузлі (збирачі журналів, метрик).
- Розділ `deploy` — головна відмінність від звичайного Compose.
- `build`, `container_name`, `depends_on` з умовами, `restart` Swarm ігнорує або не підтримує. Образи мають лежати в реєстрі, доступному всім вузлам.

## 5. Поступове оновлення й відкат

```bash
sed -i 's/nginx:1.28/nginx:1.29/' stack.yaml
docker stack deploy -d=false -c stack.yaml shop >/dev/null 2>&1
docker service ps shop_web --filter desired-state=running --format '{{.Name}} {{.Image}}' | sort
docker service update -d=false --image nginx:no-such-tag shop_web 2>&1 | grep -E 'rollback|rolled' | tail -1
docker service inspect shop_web --format '{{.UpdateStatus.State}}'
docker service ps shop_web --filter desired-state=running --format '{{.Image}}' | sort | uniq -c
```

```text
shop_web.1 nginx:1.29-alpine
shop_web.2 nginx:1.29-alpine
shop_web.3 nginx:1.29-alpine
rollback: update rolled back due to failure or early termination of task riii9twudt4nfn10gg02njsbk
rollback_completed
      3 nginx:1.29-alpine
```

Неіснуючий образ не поклав сервіс: перша ж невдача запустила автоматичний відкат. `order: start-first` спочатку запускає нову копію, `parallelism` — скільки одночасно. Вручну: `docker service rollback shop_web`.

## 6. Мережа

**Overlay** з'єднує контейнери на різних машинах через VXLAN (UDP 4789). Ім'я сервісу веде на одну **віртуальну IP**, а ядро ділить з'єднання між копіями.

```bash
docker service create -q --name probe --network shop_app alpine sleep 600 >/dev/null; sleep 6
P=$(docker ps -q --filter name=probe)
```

Усередині контейнера `probe`:

```text
nslookup web          → одна віртуальна адреса
nslookup tasks.web    → адреси всіх копій
wget -qO- http://who  → щоразу інша копія
```

**Ingress**: порт 8080 відкрито на **кожному** вузлі, навіть там, де копії немає; кластер передасть запит далі. Для справжньої адреси клієнта порт публікують на вузлі напряму: `mode: host`.

Порти між вузлами: 2377/tcp (керування), 7946/tcp+udp (обмін), 4789/udp (overlay).

## 7. Секрети й конфіги

```bash
printf 'not-a-real-password' | docker secret create db_password - >/dev/null
docker service create -q --name reader --secret db_password alpine sh -c 'wc -c < /run/secrets/db_password; mount | grep secrets | cut -d" " -f1,5; sleep 300' >/dev/null
sleep 6; docker service logs --raw reader
docker secret inspect db_password --format '{{.Spec.Name}}: {{.Spec.Data}}'
```

```text
19
tmpfs tmpfs
db_password: []
```

Секрет зашифровано в журналі Raft, він потрапляє лише на вузли, де є відповідна копія, і лежить у пам'яті. Прочитати його назад командою не можна. Секрети незмінні: ротація — це новий секрет `db_password_v2` і оновлення сервісу.

## 8. Керування вузлами

```bash
docker node update --availability drain node2
sleep 6
docker service ps shop_web --filter desired-state=running --format '{{.Node}}' | sort | uniq -c
docker node update --availability active node2
docker node update --label-add disk=ssd node3
```

```text
node2
      1 docker-host
      2 node3
node2
node3
```

- `drain` — звільнити вузол перед обслуговуванням. Після `active` копії **не повертаються** самі: перерозподіл станеться під час наступного оновлення або `--force`.
- Мітки й `placement.constraints: ["node.labels.disk == ssd"]` прив'язують сервіс до вузла: базі з локальним томом інакше не можна.

### Скільки менеджерів

Raft потребує більшості: N менеджерів переживуть втрату (N−1)/2.

| Менеджерів | Більшість | Можна втратити |
|---|---|---|
| 1 | 1 | 0 |
| 2 | 2 | 0 |
| 3 | 2 | 1 |
| 5 | 3 | 2 |

Два менеджери **гірші** за один: вихід будь-якого зупиняє керування. Без більшості контейнери працюють, але змінити нічого не можна.

## 9. Swarm, Compose, Kubernetes

| | Compose | Swarm | Kubernetes |
|---|---|---|---|
| Машин | одна | багато | багато |
| Узгодження | на команду | постійне | постійне |
| Опис | `compose.yaml` | той самий + `deploy` | власні маніфести |
| Поступове оновлення | ні | так | так, гнучкіше |
| Автомасштабування | ні | ні | так |
| Екосистема | — | мала | величезна |
| Складність | низька | помірна | висока |

Swarm підтримують, але розвивається він повільно, а вакансії й хмари зосереджені на Kubernetes. Доречний для невеликого кластера без окремої команди платформи.

## Передбачте

**1.** `docker service create --replicas 3 -p 80:80` у кластері з одного вузла. Чи не буде конфлікту порту?

*Міркування:* порт публікує не контейнер, а ingress, один раз на вузол. Ні.

**2.** Три менеджери, два впали. Чи працюють сервіси?

*Міркування:* наявні контейнери живуть, але більшості немає: ні масштабувати, ні замінити загиблий.

**3.** Копія postgres з локальним томом переїхала на інший вузол. Що з даними?

*Міркування:* том лишився на старому. База почне порожньою. Потрібна прив'язка до вузла або мережеве сховище.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| `docker rm` копії, щоб «зупинити» | так у Docker | кластер створить нову; `service scale` або `rm` |
| `build:` у stack-файлі | працювало в Compose | потрібен готовий образ у реєстрі |
| два менеджери «для надійності» | більше — краще | жодної втрати не переживе |
| приватний образ без `--with-registry-auth` | «я ж увійшов» | інші вузли не мають доступу |
| `restart:` замість `deploy.restart_policy` | той самий файл | ігнорується |

## Шпаргалка

```text
docker swarm init --advertise-addr IP
docker swarm join-token worker
docker node ls | update --availability drain NODE
docker stack deploy -c stack.yaml --with-registry-auth --prune shop
docker stack services shop | ps shop | rm shop
docker service ls | ps | logs | scale web=5 | update --image X web | rollback web
docker secret create NAME FILE
```

## Задачі для закріплення

**Рівень 1. Поняття**

1. Чим task відрізняється від контейнера?
2. Що таке `global`-сервіс?
3. Скільки менеджерів потрібно, щоб пережити втрату двох?
4. Навіщо `tasks.web`?
5. Чим `docker stack deploy` відрізняється від `docker compose up`?

**Рівень 2. Діагноз**

6. Копія в стані `Pending`, `no suitable node (insufficient resources)`.
7. На одному вузлі образ працює, на інших `No such image`.
8. Після `drain` і `active` вузол порожній.
9. Контейнери на різних машинах не бачать одне одного, імена знаходяться.
10. `docker stack deploy` видає `Ignoring unsupported options: build`.

**Рівень 3. Зробити**

11. Опишіть у stack-файлі: 4 копії, по дві одночасно, новий раніше за старий, відкат при невдачі.
12. Ротація секрету бази без простою.
13. Сервіс лише на вузлах із міткою `zone=eu`.
14. Резервна копія стану кластера.
15. Перенести проєкт із Compose у Swarm: що змінити у файлі?

## Відповіді

**1.** Task — одиниця планування з бажаним станом; контейнер — її втілення. Загинув контейнер — створюється новий task.

**2.** По одній копії на кожному вузлі.

**3.** П'ять.

**4.** Повертає адреси всіх копій замість віртуальної IP: для баз і власного балансування.

**5.** Передає опис кластеру, який підтримує його постійно й на багатьох машинах; `up` один раз зводить стан на одній.

**6.** Резервування більші за вільне на вузлах: зменшити або додати вузол.

**7.** Образ зібрано локально. Надіслати в реєстр і розгортати з `--with-registry-auth`.

**8.** Копії не переміщуються назад автоматично: `docker service update --force web`.

**9.** Закрито UDP 4789 між машинами (або 7946).

**10.** Swarm не збирає образів: зібрати й надіслати заздалегідь.

**11.** `deploy: { replicas: 4, update_config: { parallelism: 2, order: start-first, failure_action: rollback } }`.

**12.** Створити `db_password_v2`; додати в базу другий пароль або користувача; `docker service update --secret-rm db_password --secret-add source=db_password_v2,target=db_password api`; прибрати старий.

**13.** `placement: { constraints: ["node.labels.zone == eu"] }`.

**14.** Зупинити Docker на одному з менеджерів і скопіювати `/var/lib/docker/swarm`; ключ розблокування зберегти окремо.

**15.** `build` → `image` з реєстру; `restart` → `deploy.restart_policy`; прибрати `container_name` і умови `depends_on` (застосунок має чекати сам); секрети зробити `external`; томи прив'язати до вузла; додати `update_config`.
