# Безпека Pod і кластера

Кластер «із коробки» дозволяє Pod працювати від root, під'єднати диск вузла й говорити з усіма. Зате майже кожну з цих дверей зачиняють кількома рядками. Нотатка йде від найдешевшого захисту до найдорожчого й показує, як змусити правила виконуватися самі, а не на совісті команд.

Пов'язані нотатки: [[20 Безпека контейнерів]], [[19 RBAC і службові акаунти]], [[12 Мережева модель і NetworkPolicy]], [[09 ConfigMap і Secret]], [[Kubernetes — зміст]].

---

## 1. Чотири шари

| Шар | Що захищати |
|---|---|
| **Хмара / машини** | доступ до вузлів, метадані, диски |
| **Кластер** | API-сервер, etcd, права, оновлення |
| **Контейнер** | образ, права процесу |
| **Код** | вразливості, секрети, залежності |

Слабкий нижній шар зводить нанівець верхні.

## 2. Кілька способів думати

### Радіус вибуху

Один Pod уже зламано. Куди звідти дістатися: до вузла, до бази, до API, до хмари? Кожен захист зменшує радіус.

### Правило замість прохання

«Будь ласка, не запускайте від root» не працює. Працює відмова API-сервера.

### Найменші привілеї

Починати з `restricted` і додавати винятки, а не навпаки.

### Ключовий приклад: Pod, що володіє вузлом

`evil.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: evil }
spec:
  containers:
    - name: c
      image: busybox:1.37
      command: [sleep, "3600"]
      securityContext: { privileged: true }
      volumeMounts: [{ name: host, mountPath: /host }]
  volumes: [{ name: host, hostPath: { path: / } }]
```

```bash
kubectl apply -f evil.yaml; kubectl wait --for=condition=Ready pod/evil --timeout=60s >/dev/null
kubectl exec evil -- sh -c 'ls /host/var/lib/kubelet | head -3; ls /host/etc/kubernetes'
kubectl delete pod evil --grace-period=1 >/dev/null
kubectl label ns default pod-security.kubernetes.io/enforce=restricted >/dev/null
kubectl apply -f evil.yaml
```

```text
pod/evil created
actuated_pods_state
allocated_pods_state
checkpoints
kubelet.conf
manifests
pki
Error from server (Forbidden): error when creating "evil.yaml": pods "evil" is forbidden: violates PodSecurity "restricted:latest": privileged (container "c" must not set securityContext.privileged=true), allowPrivilegeEscalation != false (container "c" must set securityContext.allowPrivilegeEscalation=false), unrestricted capabilities (container "c" must set securityContext.capabilities.drop=["ALL"]), restricted volume types (volume "host" uses restricted volume type "hostPath"), runAsNonRoot != true (pod or container "c" must set securityContext.runAsNonRoot=true), seccompProfile (pod or container "c" must set securityContext.seccompProfile.type to "RuntimeDefault" or "Localhost")
```

1. **Радіус**: `/var/lib/kubelet` містить токени й секрети **всіх** Pod вузла.
2. **Правило**: одна мітка на просторі — і такий Pod не створити.
3. **Привілеї**: повідомлення перелічує рівно те, чого бракує.

**Урок:** `hostPath` і `privileged` роблять Pod рівним вузлу, а вузол — початок захоплення кластера.

## 3. Pod Security Standards

| Рівень | Дозволяє |
|---|---|
| `privileged` | усе |
| `baseline` | типові Pod; забороняє `privileged`, `hostPath`, `hostNetwork` |
| `restricted` | ще вимагає не root, `drop: ALL`, seccomp, без підвищення прав |

Три режими на мітках простору: `enforce` — відхиляти, `warn` — попереджати, `audit` — писати в журнал.

```yaml
metadata:
  labels:
    pod-security.kubernetes.io/enforce: baseline
    pod-security.kubernetes.io/warn: restricted
```

Упроваджують так: спершу `warn`, виправити, потім `enforce`. Важливо: правило перевіряє **Pod**. Deployment зі «забороненим» шаблоном створиться (з попередженням), а Pod не з'являться:

```bash
kubectl create deployment web --image=nginx:1.29-alpine 2>&1 | cut -c1-110; sleep 2
kubectl get deploy web --no-headers | awk '{print $2}'
kubectl get events --field-selector reason=FailedCreate -o jsonpath='{.items[0].message}' | cut -c1-120; echo
kubectl delete deploy web >/dev/null
```

```text
Warning: would violate PodSecurity "restricted:latest": allowPrivilegeEscalation != false (container "nginx" m
deployment.apps/web created
0/1
Error creating: pods "web-587bcb4dcb-5cdkn" is forbidden: violates PodSecurity "restricted:latest": allowPrivilegeEscala
```

## 4. securityContext, що проходить restricted

`safe.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: web }
spec:
  replicas: 1
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 101
        fsGroup: 101
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: nginx
          image: nginxinc/nginx-unprivileged:1.29-alpine
          ports: [{ containerPort: 8080 }]
          readinessProbe: { httpGet: { path: /, port: 8080 }, periodSeconds: 1 }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: [ALL] }
          resources: { requests: { cpu: 10m, memory: 32Mi }, limits: { memory: 64Mi } }
          volumeMounts: [{ name: tmp, mountPath: /tmp }]
      volumes: [{ name: tmp, emptyDir: { sizeLimit: 16Mi } }]
```

```bash
kubectl apply -f safe.yaml; kubectl rollout status deploy/web --timeout=60s | tail -1
kubectl exec deploy/web -- sh -c 'id -u; wget -qO- 127.0.0.1:8080 | grep -c Welcome; touch /x 2>&1; grep -E "CapEff|Seccomp:|NoNewPrivs" /proc/1/status'
```

```text
deployment.apps/web created
deployment "web" successfully rolled out
101
2
touch: /x: Read-only file system
CapEff:	0000000000000000
NoNewPrivs:	1
Seccomp:	2
```

| Поле | Захищає від |
|---|---|
| `runAsNonRoot` | root у контейнері = root на вузлі після втечі |
| `allowPrivilegeEscalation: false` | setuid-програм |
| `capabilities.drop: [ALL]` | зайвих можливостей ядра |
| `readOnlyRootFilesystem` | підкинутих файлів |
| `seccompProfile` | рідкісних системних викликів; у Kubernetes **вимкнено**, доки не вказати |

Додатково `hostUsers: false` вмикає простір користувачів: root у Pod стає ніким на вузлі.

## 5. Власні правила: політики допуску

PSS не скаже «заборонити `latest`» чи «вимагати ліміти». Для цього:

- **ValidatingAdmissionPolicy** — вбудована, вирази CEL, без додаткових програм;
- **Kyverno** — правила на YAML, уміє й **змінювати** об'єкти;
- **OPA Gatekeeper** — мова Rego.

`policy.yaml`:

```yaml
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicy
metadata: { name: no-latest }
spec:
  matchConstraints:
    resourceRules:
      - { apiGroups: [apps], apiVersions: [v1], operations: [CREATE, UPDATE], resources: [deployments] }
  validations:
    - expression: "object.spec.template.spec.containers.all(c, c.image.contains(':') && !c.image.endsWith(':latest'))"
      message: "image must have a tag other than latest"
    - expression: "object.spec.template.spec.containers.all(c, has(c.resources) && has(c.resources.limits) && 'memory' in c.resources.limits)"
      message: "memory limit is required"
---
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicyBinding
metadata: { name: no-latest }
spec:
  policyName: no-latest
  validationActions: [Deny]
  matchResources:
    namespaceSelector: { matchLabels: { policy: strict } }
```

```bash
kubectl apply -f policy.yaml; kubectl label ns default policy=strict >/dev/null; sleep 6
sed 's/nginx-unprivileged:1.29-alpine/nginx-unprivileged:latest/; s/limits: { memory: 64Mi }/limits: {}/; s/name: web/name: bad/' safe.yaml | kubectl apply -f - 2>&1 | grep -oE 'image must.*|memory limit.*' 
kubectl apply -f safe.yaml
kubectl delete -f policy.yaml >/dev/null
```

```text
validatingadmissionpolicy.admissionregistration.k8s.io/no-latest created
validatingadmissionpolicybinding.admissionregistration.k8s.io/no-latest created
image must have a tag other than latest
deployment.apps/web unchanged
```

## 6. Образи й ланцюг постачання

- Сканування в CI та розгорнутого (Trivy Operator).
- Реєстри — лише свої: політика «образ починається з `ghcr.io/org/`».
- Підписи `cosign` і перевірка на допуску (Kyverno, Sigstore policy-controller).
- Дайджест замість тегу для критичного.
- `imagePullPolicy: Always` у спільному кластері, щоб чужий Pod не скористався приватним образом із кешу вузла.

## 7. Кластер

- API-сервер не відкритий усьому інтернету; лише приватна мережа чи список адрес.
- Шифрування Secret в etcd через KMS.
- Журнал аудиту: хто, що, коли.
- Оновлення щокварталу; версія без підтримки — відома діра.
- Доступ Pod до метаданих хмари закрито (NetworkPolicy, IMDSv2 з лімітом 1).
- Перевірка за CIS: `kube-bench`; за практиками: `kubescape`.
- Виявлення під час роботи: Falco, Tetragon («оболонка в контейнері nginx»).

### Кілька клієнтів в одному кластері

Простір імен — **м'яка** межа: ядро спільне. Для недовіреного коду — окремі вузли, пісочниця (gVisor, Kata через `runtimeClassName`) або окремий кластер.

## 8. Порядок упровадження

| Крок | Зусилля | Ефект |
|---|---|---|
| прибрати зайві `cluster-admin` | мало | великий |
| PSS `baseline` усюди | мало | великий |
| ліміти й квоти | мало | середній |
| `automountServiceAccountToken: false` | мало | середній |
| `default-deny` мережі | середньо | великий |
| `restricted` | середньо | великий |
| зовнішні секрети, KMS | середньо | середній |
| підписи, Falco | багато | середній |

## Передбачте

**1.** `runAsNonRoot: true`, в образі `USER node`. Чи стартує?

*Міркування:* kubelet бачить назву, а не число, і не може довести, що це не root. Помилка `container has runAsNonRoot and image has non-numeric user`. Указати `runAsUser: 1000` або числовий `USER`.

**2.** Мітку `enforce: restricted` додали до простору з працюючими Pod-порушниками.

*Міркування:* перевірка — під час створення. Наявні живуть; нові (після перезапуску) не з'являться. Небезпечно виявити це вночі: спершу `--dry-run=server`.

**3.** `readOnlyRootFilesystem: true`, Node.js пише в `/tmp`.

*Міркування:* `/tmp` — частина кореневої ФС. Помилка `EROFS`; потрібен `emptyDir`.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| «контейнери ізольовані» | так кажуть | ядро спільне |
| `privileged: true`, щоб «запрацювало» | швидко | одна capability зазвичай досить |
| PSS лише `warn` назавжди | «уже налаштували» | попереджень ніхто не читає |
| політика перевіряє лише Deployment | «усі так розгортають» | лишаються Pod, Job, StatefulSet |
| панель керування в інтернеті | зручно | класичний вхід для майнерів |

## Коротко

- `restricted` = не root, без підвищення, `drop ALL`, seccomp.
- Мітка простору змушує всіх.
- Власні правила — ValidatingAdmissionPolicy або Kyverno.
- Простір імен — не межа для ворожого коду.
- Починати з прав, PSS і мережі.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Три рівні Pod Security Standards.
2. Чим небезпечний `hostPath: /var/run/containerd`?
3. Чи ввімкнено seccomp у Kubernetes типово?
4. Що таке admission controller?
5. Чим `enforce` відрізняється від `audit`?

**Рівень 2. Оцінити**

6. `hostNetwork: true` для застосунку.
7. `capabilities: { add: [NET_BIND_SERVICE], drop: [ALL] }`.
8. ServiceAccount застосунку з правом `create pods`.
9. Kubernetes Dashboard через `LoadBalancer`.
10. Спільний кластер для коду, який завантажують користувачі.

**Рівень 3. Застосувати**

11. Переведіть простір на `restricted`, не поклавши його.
12. Напишіть правило CEL: заборонити `hostNetwork` у Pod.
13. Образ потребує запису в `/var/cache` і `/run`. Збережіть `readOnlyRootFilesystem`.
14. Знайдіть усі Pod із `privileged: true`.
15. У Pod виявлено майнер. План дій.

## Відповіді

**1.** `privileged`, `baseline`, `restricted`.

**2.** Через сокет керують усіма контейнерами вузла.

**3.** Ні: `Unconfined`, доки не вказано `RuntimeDefault` (або не ввімкнено `seccompDefault` у kubelet).

**4.** Етап API-сервера після авторизації, що змінює або відхиляє об'єкти.

**5.** `enforce` відхиляє, `audit` лише записує.

**6.** Високий ризик: бачить мережу вузла, обходить NetworkPolicy, займає порти.

**7.** Добре: лише право на порти до 1024. Дозволено навіть у `restricted`.

**8.** Високий: створить Pod з будь-яким Secret чи акаунтом простору.

**9.** Критичний, якщо токен слабкий чи відсутній. Доступ через `port-forward`.

**10.** Простору імен мало: gVisor або Kata, окремі вузли, жорсткі мережеві правила, краще окремий кластер.

**11.** `kubectl label --dry-run=server --overwrite ns shop pod-security.kubernetes.io/enforce=restricted` покаже порушників; увімкнути `warn`; виправити; розгорнути; увімкнути `enforce`.

**12.** Ресурс `pods`, `expression: "!has(object.spec.hostNetwork) || object.spec.hostNetwork == false"`.

**13.** Два томи `emptyDir`, змонтовані в `/var/cache` та `/run`.

**14.**

```bash
kubectl get pods -A -o json | jq -r '.items[] | select(any(.spec.containers[]; .securityContext.privileged == true)) | "\(.metadata.namespace)/\(.metadata.name)"' | sed 's/-[a-z0-9]*$//' | sort -u
```

```text
kube-system/kube-proxy
```

**15.** Ізолювати: NetworkPolicy та зняти мітку Service; `cordon` вузла; зберегти журнали, `describe`, копію файлів; змінити всі секрети, доступні Pod і вузлу; знайти вхід; перестворити вузол; закрити шлях: PSS, мережа, оновлення образу.
