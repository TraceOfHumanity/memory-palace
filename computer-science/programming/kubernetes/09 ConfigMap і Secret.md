# ConfigMap і Secret

Образ один для всіх середовищ, а налаштування різні. ConfigMap тримає звичайні, Secret — чутливі. Обидва потрапляють у контейнер змінними або файлами, і від вибору залежить, чи побачить застосунок зміну без перезапуску. І головне непорозуміння розділу: Secret типово **не зашифрований**.

Пов'язані нотатки: [[12 Конфігурація, змінні оточення і секрети]], [[06 Pod зсередини]], [[19 RBAC і службові акаунти]], [[Kubernetes — зміст]].

---

## 1. Створити двома способами

**Імперативно**

```bash
printf 'level=info\nformat=json\n' > log.conf
kubectl create configmap app --from-literal=PORT=3000 --from-literal=MODE=prod --from-file=log.conf
kubectl create secret generic db --from-literal=password='S3cret-demo' --from-literal=user=app
kubectl get cm,secret
```

```text
configmap/app created
secret/db created
NAME                         DATA   AGE
configmap/app                3      0s
configmap/kube-root-ca.crt   1      1s

NAME        TYPE     DATA   AGE
secret/db   Opaque   2      0s
```

**Декларативно**

`config.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata: { name: app }
data:
  PORT: "3000"
  MODE: prod
  log.conf: |
    level=info
    format=json
---
apiVersion: v1
kind: Secret
metadata: { name: db }
type: Opaque
stringData:
  user: app
  password: S3cret-demo
```

```bash
kubectl delete cm/app secret/db >/dev/null
kubectl apply -f config.yaml
kubectl get secret db -o jsonpath='{.data}{"\n"}'
kubectl get secret db -o jsonpath='{.data.password}' | base64 -d; echo
```

```text
configmap/app created
secret/db created
{"password":"UzNjcmV0LWRlbW8=","user":"YXBw"}
S3cret-demo
```

`stringData` приймає звичайний текст, сервер кодує його в `data`. Прочитати назад — одна команда. **Base64 — це запис байтів літерами, а не захист.**

## 2. Кілька способів думати

### Змінна — знімок, файл — вікно

Змінну оточення копіюють у процес під час старту, і вона застигає. Змонтований файл kubelet оновлює, поки Pod живе.

### Хто читає і як часто

Застосунок читає змінні один раз — на старті. Файл він може перечитати, якщо вміє.

### Конфігурація як частина версії

Налаштування ламають продакшн не рідше за код. Тож їхню зміну варто розгортати так само: поступово й з відкатом.

### Ключовий приклад: змінили рівень журналу

`pod.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: reader }
spec:
  volumes:
    - name: conf
      configMap: { name: app }
  containers:
    - name: c
      image: busybox:1.37
      command: ["sleep", "3600"]
      env:
        - name: MODE
          valueFrom: { configMapKeyRef: { name: app, key: MODE } }
        - name: DB_PASSWORD
          valueFrom: { secretKeyRef: { name: db, key: password } }
      volumeMounts:
        - { name: conf, mountPath: /etc/app, readOnly: true }
        - { name: conf, mountPath: /etc/single.conf, subPath: log.conf }
```

```bash
kubectl apply -f pod.yaml >/dev/null; kubectl wait --for=condition=Ready pod/reader --timeout=60s >/dev/null
show() { kubectl exec reader -- sh -c 'echo "env=$MODE file=$(cat /etc/app/MODE) subPath=$(head -1 /etc/single.conf)"'; }
show
kubectl patch cm app -p '{"data":{"MODE":"debug","log.conf":"level=debug\n"}}'
for i in $(seq 45); do [ "$(kubectl exec reader -- cat /etc/app/MODE)" = debug ] && break; sleep 2; done
show
```

```text
env=prod file=prod subPath=level=info
configmap/app patched
env=prod file=debug subPath=level=info
```

1. **Знімок і вікно**: файл змінився сам (за час до хвилини-півтори), змінна — ні.
2. **Хто читає**: навіть оновлений файл нічого не дасть, якщо застосунок прочитав його раз на старті.
3. **Версія**: Pod, що стартував уранці, і Pod, що стартував після зміни, тепер мають різні `MODE` — хоча «версія» та сама.

**Урок:** `subPath` і змінні **не оновлюються** ніколи. А непомітне оновлення файлів під живими Pod часто гірше за явний перезапуск. Надійний шлях — нова назва або хеш, розділ 4.

## 3. Способи під'єднати

```yaml
containers:
  - name: api
    envFrom:
      - configMapRef: { name: app }
      - secretRef: { name: db }
        prefix: DB_
    env:
      - name: PORT
        valueFrom:
          configMapKeyRef: { name: app, key: PORT, optional: true }
    volumeMounts:
      - { name: conf, mountPath: /etc/app }
      - { name: creds, mountPath: /run/secrets/db, readOnly: true }
volumes:
  - name: conf
    configMap:
      name: app
      items:
        - { key: log.conf, path: logging/log.conf }
  - name: creds
    secret:
      secretName: db
      defaultMode: 0400
```

- `envFrom` — усі ключі змінними. Зручно, але неявно: ключ, що не годиться для назви змінної, пропустять.
- `items` — лише вибрані ключі, під власними шляхами.
- Монтування **закриває** вміст теки образу. Один файл поверх наявної теки — `subPath` (ціна: не оновлюється).
- Secret-том лежить у пам'яті (tmpfs), а не на диску вузла.
- Немає ConfigMap — Pod чекає в `CreateContainerConfigError` (змінні) чи `ContainerCreating` (том), доки не з'явиться. `optional: true` дозволяє стартувати без нього.
- Обмеження розміру — 1 МіБ.

## 4. Як розгорнути зміну конфігурації

| Спосіб | Як | Оцінка |
|---|---|---|
| `kubectl rollout restart` | руками після `apply` | просто, легко забути |
| хеш в анотації шаблону | `checksum/config: {{ … \| sha256sum }}` у Helm | автоматично |
| назва з хешем | Kustomize `configMapGenerator` → `app-7f9c2k` | автоматично, і **відкат працює** |
| Reloader | контролер, що стежить за змінами | для чужих застосунків |

Назва з хешем найкраща: старий ReplicaSet посилається на **старий** ConfigMap, тож `rollout undo` повертає і код, і налаштування.

Незмінні об'єкти захищають від випадкової правки й знімають навантаження з API-сервера:

```bash
kubectl create configmap frozen --from-literal=a=1 --dry-run=client -o yaml | sed '$a immutable: true' | kubectl apply -f -
kubectl patch cm frozen -p '{"data":{"a":"2"}}'
```

```text
configmap/frozen created
The ConfigMap "frozen" is invalid: data: Forbidden: field is immutable when `immutable` is set
```

## 5. Чи безпечний Secret

| Загроза | Типово | Захист |
|---|---|---|
| хтось має `get secrets` | прочитає все | RBAC, мінімум прав |
| хтось має `create pods` у просторі | змонтує будь-який Secret простору | розділяти простори |
| копія etcd | відкритий текст | шифрування: `EncryptionConfiguration`, KMS |
| YAML у Git | base64 = відкритий текст | не класти; Sealed Secrets, SOPS |
| змінні оточення | видно в журналах помилок, дочірнім процесам | файл |

Користь від окремого виду все ж є: на нього видають окремі права, він не друкується в `describe`, на вузол потрапляє лише за потреби й лежить у пам'яті.

```bash
kubectl describe secret db | tail -4
```

```text
Data
====
password:  11 bytes
user:      3 bytes
```

### Звідки брати секрети в продакшні

- **External Secrets Operator**: у Git лежить об'єкт «візьми `prod/db` з Vault чи AWS Secrets Manager», оператор створює Secret і оновлює його.
- **Secrets Store CSI Driver**: монтує секрет зі сховища напряму, без об'єкта Secret.
- **Sealed Secrets**: у Git зашифрований об'єкт, розшифрує лише контролер у кластері.
- **SOPS** з Helm, Kustomize або Flux.
- Найкращий секрет — відсутній: Workload Identity дає Pod права в хмарі без ключів.

### Типи Secret

| `type` | Вміст |
|---|---|
| `Opaque` | будь-що |
| `kubernetes.io/tls` | `tls.crt`, `tls.key` |
| `kubernetes.io/dockerconfigjson` | доступ до приватного реєстру |
| `kubernetes.io/basic-auth`, `ssh-auth` | за назвою |

```text
kubectl create secret tls site --cert=tls.crt --key=tls.key
kubectl create secret docker-registry ghcr --docker-server=ghcr.io --docker-username=U --docker-password=TOKEN
```

## 6. Ротація

Застосунок читає пароль на старті → змінили Secret → **нічого** не сталося → база прийняла новий пароль → наступний перезапуск однієї копії працює, решта падає. Порядок:

1. додати в базу другий чинний пароль (або користувача);
2. оновити Secret і розгорнути нову версію конфігурації;
3. дочекатися завершення оновлення;
4. прибрати старий пароль.

## Передбачте

**1.** У ConfigMap `DEBUG: "false"`, у коді `if (process.env.DEBUG)`. Що буде?

*Міркування:* змінна — рядок `"false"`, непорожній, отже істинний. Налагодження ввімкнено. Порівнювати з `"true"`.

**2.** Secret створено командою `echo 'pass' | base64` і вставлено в `data`. База відхиляє пароль. Чому?

*Міркування:* `echo` додав символ нового рядка, і він теж закодований. `printf %s` або `echo -n`, а ще краще `stringData`.

**3.** ConfigMap під'єднано до `/etc/nginx`. Чому nginx не стартує?

*Міркування:* монтування закрило всю теку, зникли `mime.types` та інші файли. Монтувати в `/etc/nginx/conf.d` або `subPath`.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| «Secret зашифровано» | назва й незрозумілий текст | base64 |
| Secret у Git, «бо закодований» | незрозумілі літери | розкодує будь-хто; відкликати |
| змінили ConfigMap і чекають | «Kubernetes оновить» | змінні не оновлюються; `rollout restart` |
| `PORT: 3000` | число ж | значення — лише рядки |
| один величезний ConfigMap на все | зручно | зміна однієї дрібниці зачіпає всіх |

## Коротко

- ConfigMap — звичайне, Secret — чутливе; механіка однакова.
- Змінні та `subPath` застигають; томи оновлюються із затримкою.
- Для надійного розгортання — назва з хешем.
- Захист Secret — права, шифрування etcd, зовнішнє сховище.

## Задачі для закріплення

**Рівень 1. Команди й поняття**

1. Створіть ConfigMap із теки `conf/`.
2. Чим `data` відрізняється від `stringData`?
3. Прочитайте ключ `token` із Secret `api`.
4. Скільки часу до оновлення змінної оточення?
5. Де фізично лежить змонтований Secret?

**Рівень 2. Діагноз**

6. `CreateContainerConfigError`.
7. Файл через `subPath` не оновився, хоча минув день.
8. `envFrom` не передав ключ `my-key.name`.
9. `rollout undo` повернув код, але застосунок падає через новий конфіг.
10. `illegal base64 data at input byte 4`.

**Рівень 3. Спроєктувати**

11. Покладіть `nginx.conf` у ConfigMap і під'єднайте, не зламавши інших файлів `/etc/nginx`.
12. Організуйте налаштування для dev, stage і prod.
13. Команда зберігає Secret у приватному Git. Переконайте й запропонуйте заміну.
14. Обмежте доступ: розробники бачать ConfigMap, але не Secret.
15. Застосунок уміє перечитувати файл за SIGHUP. Як скористатися оновленням тому?

## Відповіді

**1.** `kubectl create configmap app --from-file=conf/`.

**2.** `data` — base64, `stringData` — звичайний текст лише для запису; сервер переносить його в `data`.

**3.** `kubectl get secret api -o jsonpath='{.data.token}' | base64 -d`.

**4.** Ніколи: лише після створення нового Pod.

**5.** У tmpfs вузла, тобто в пам'яті.

**6.** Немає ConfigMap, Secret або потрібного ключа.

**7.** `subPath` не оновлюється; монтувати теку або перезапустити Pod.

**8.** Перевірити фактичну назву через `env` у контейнері: оболонки не вміють звертатися до назв із дефісом і крапкою. Задати явно через `env` з `configMapKeyRef`.

**9.** ConfigMap один на всі ревізії й відкату не підлягає. Назви з хешем.

**10.** У `data` вставили незакодований текст: використати `stringData`.

**11.** `volumeMounts: [{ name: conf, mountPath: /etc/nginx/nginx.conf, subPath: nginx.conf }]`.

**12.** База з типовими значеннями й накладка Kustomize або файл `values-prod.yaml` на середовище; секрети — через External Secrets з різними шляхами.

**13.** Кожен, хто має доступ до сховища чи його копії, має паролі, історію не стерти, відкликати доступ неможливо. Заміна: Sealed Secrets чи SOPS (шифроване в Git) або External Secrets (у Git лише посилання). Наявні паролі змінити.

**14.** Role з `resources: ["configmaps"], verbs: ["get","list"]` без `secrets`; і не давати `create pods` чи `exec`, бо через них секрет теж прочитають.

**15.** Sidecar (або сам застосунок) стежить за зміною символічного посилання `..data` і надсилає SIGHUP; потрібен `shareProcessNamespace: true`. Простіше — новий хеш і поступове оновлення.
