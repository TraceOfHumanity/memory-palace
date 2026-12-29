# RBAC і службові акаунти

Кожен запит до API-сервера — від людини, CI чи Pod — проходить два питання: хто ти й чи можна тобі це. На друге відповідає RBAC: перелік дозволених дій над видами об'єктів. Помилка тут тиха: зайве право ніхто не помітить, доки ним не скористаються.

Пов'язані нотатки: [[02 Архітектура кластера]], [[05 Маніфести, мітки і простори імен]], [[20 Безпека Pod і кластера]], [[09 ConfigMap і Secret]], [[Kubernetes — зміст]].

---

## 1. Хто звертається

| | Люди | Програми |
|---|---|---|
| Об'єкт у кластері | немає | **ServiceAccount** |
| Звідки особа | сертифікат, OIDC (Google, Entra, Okta), хмара | токен, змонтований у Pod |
| Групи | з сертифіката чи OIDC | `system:serviceaccounts:<простір>` |

Команди `kubectl create user` не існує: Kubernetes довіряє зовнішньому постачальнику.

```bash
kubectl auth whoami
```

```text
ATTRIBUTE                                           VALUE
Username                                            kubernetes-admin
Groups                                              [kubeadm:cluster-admins system:authenticated]
Extra: authentication.kubernetes.io/credential-id   [X509SHA256=a91c2ea807f65d57918bf18901c8ac7279b6233c418705aff52e2f89988db2cc]
```

`kubeadm:cluster-admins` — група адміністратора. Для щоденної роботи людям таких прав не дають.

## 2. Чотири об'єкти

```text
        ЩО МОЖНА                     КОМУ
Role ────────────────┐
                     ├── RoleBinding ─────────► User / Group / ServiceAccount   (в одному просторі)
ClusterRole ─────────┤
                     └── ClusterRoleBinding ──► …                                (у всьому кластері)
```

- **Role** — дозволи в просторі імен. **ClusterRole** — у кластері або шаблон для багатьох просторів.
- **Binding** — кому видати.
- `ClusterRole` + `RoleBinding` = права з загального шаблону, але лише в **одному** просторі. Найкорисніше поєднання.

## 3. Кілька способів зрозуміти

### Речення

«**Хто** може **що робити** з **чим** і **де**»: `team-a` може `get, list` із `pods` у `shop`.

### Лише дозволи

Заборон немає. Усе, чого не дозволено, заборонено; дозволи з різних ролей додаються.

### Ключі на зв'язці

Role — ключ, Binding — передати ключ людині. Зняли Binding — ключ лишився, у людини його немає.

### Ключовий приклад: CI, що лише оновлює застосунок

`ci.yaml`:

```yaml
apiVersion: v1
kind: ServiceAccount
metadata: { name: ci }
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata: { name: deployer }
rules:
  - apiGroups: [apps]
    resources: [deployments]
    verbs: [get, list, watch, patch]
  - apiGroups: [""]
    resources: [pods, pods/log]
    verbs: [get, list, watch]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata: { name: ci-deployer }
subjects: [{ kind: ServiceAccount, name: ci }]
roleRef: { kind: Role, name: deployer, apiGroup: rbac.authorization.k8s.io }
```

```bash
kubectl apply -f ci.yaml
NS=$(kubectl config view --minify -o jsonpath='{..namespace}')
can() { printf '%-28s %s\n' "$*" "$(kubectl auth can-i "$@" --as=system:serviceaccount:$NS:ci 2>/dev/null)"; }
can patch deployments; can delete deployments; can get secrets; can get pods/log; can create pods/exec; can patch deployments -n kube-system
```

```text
serviceaccount/ci created
role.rbac.authorization.k8s.io/deployer created
rolebinding.rbac.authorization.k8s.io/ci-deployer created
patch deployments            yes
delete deployments           no
get secrets                  no
get pods/log                 yes
create pods/exec             no
patch deployments -n kube-system no
```

1. **Речення**: `ci` може `patch` із `deployments` у своєму просторі.
2. **Лише дозволи**: `delete` не заборонено окремо, його просто не дали.
3. **Зв'язка**: той самий `deployer` можна видати іншому акаунту другим Binding.

**Урок:** `kubectl auth can-i … --as=…` — тест для прав. Перевіряйте не лише те, що має працювати, а й те, що **не** має.

## 4. Правила зблизька

- `apiGroups: [""]` — базова група: Pod, Service, ConfigMap, Secret. `apps` — Deployment. `batch` — Job.
- **Дії**: `get`, `list`, `watch`, `create`, `update`, `patch`, `delete`, `deletecollection`; особливі — `impersonate`, `bind`, `escalate`.
- **Підресурси** окремо: `pods/log`, `pods/exec`, `deployments/scale`.
- `resourceNames: [app-config]` — лише конкретні об'єкти. Не поєднується з `create` і погано — з `list`.
- `list` секретів показує їхній **уміст**, а не лише назви.

Готові ролі:

```bash
kubectl get clusterroles | grep -E '^(cluster-admin|admin|edit|view) '
kubectl create rolebinding dev-view --clusterrole=view --group=developers
kubectl auth can-i get secrets --as=anna --as-group=developers; kubectl auth can-i get pods --as=anna --as-group=developers
```

```text
admin                                                                   2026-12-29T18:21:35Z
cluster-admin                                                           2026-12-29T18:21:35Z
edit                                                                    2026-12-29T18:21:35Z
view                                                                    2026-12-29T18:21:35Z
rolebinding.rbac.authorization.k8s.io/dev-view created
no
yes
```

`view` навмисно не показує секретів. `edit` — може, і ще створює Pod.

### Приховане підвищення прав

| Право | Чому це більше, ніж здається |
|---|---|
| `create pods` | змонтує будь-який Secret простору, візьме будь-який його ServiceAccount |
| `pods/exec` | увійде в Pod і прочитає його секрети й токен |
| `create rolebindings` + `bind` | видасть собі більше |
| `impersonate` | стане ким завгодно |
| `*` | те, що з'явиться завтра, теж |

RBAC не дозволить видати права, яких не маєш сам:

```bash
kubectl create role maker --verb=create,get --resource=roles,rolebindings >/dev/null
kubectl create rolebinding maker --role=maker --serviceaccount=$NS:ci >/dev/null
kubectl create role super --verb='*' --resource=secrets --as=system:serviceaccount:$NS:ci 2>&1 | cut -c1-150
```

```text
Error from server (Forbidden): roles.rbac.authorization.k8s.io "super" is forbidden: user "system:serviceaccount:default:ci" (groups=["system:servicea
{APIGroups:[""], Resources:["secrets"], Verbs:["*"]}
```

## 5. ServiceAccount у Pod

Кожен Pod працює від імені акаунта, типово `default`. Токен монтується файлом:

```bash
kubectl run app --image=busybox:1.37 --overrides='{"spec":{"serviceAccountName":"ci"}}' -- sleep 3600 >/dev/null; kubectl wait --for=condition=Ready pod/app >/dev/null
kubectl exec app -- ls /var/run/secrets/kubernetes.io/serviceaccount
kubectl exec app -- cat /var/run/secrets/kubernetes.io/serviceaccount/token | cut -d. -f2 | tr '_-' '/+' | awk '{l=length($0)%4; while(l&&l++<4) $0=$0"="; print}' | base64 -d | jq -c '{sub, aud, minutes: ((.exp - .iat) / 60 | floor), pod: ."kubernetes.io".pod.name}'
```

```text
ca.crt
namespace
token
{"sub":"system:serviceaccount:default:ci","aud":["https://kubernetes.default.svc.cluster.local"],"minutes":525600,"pod":"app"}
```

Токен прив'язаний до Pod: видалили Pod — API-сервер більше його не приймає. kubelet оновлює файл приблизно щогодини, тому застосунок має перечитувати його, а не запам'ятати на старті. Рік у `minutes` — послаблення для старих бібліотек, які цього не роблять: насправді токен розрахований на годину, а API-сервер позначає в журналі тих, хто користується простроченим.

Застосунку, що не говорить з API, токен не потрібен: `automountServiceAccountToken: false`. Не видавайте прав акаунту `default`: їх отримають усі Pod простору.

Токен для зовнішньої системи — короткий: `kubectl create token ci --duration=1h`. Вічні токени в Secret — застарілий і небезпечний спосіб.

### Права в хмарі без ключів

**Workload Identity** (GKE), **IRSA / Pod Identity** (EKS), **Workload ID** (AKS): хмара довіряє токену ServiceAccount і видає тимчасові права. Жодного ключа в Secret. Так само GitHub Actions заходить у хмару чи кластер через OIDC.

## 6. Доступ людей

1. Вхід через OIDC компанії, групи звідти ж.
2. `RoleBinding` на **групи**, не на осіб.
3. Продакшн: `view` для всіх, зміни — лише через GitOps.
4. Аварійний доступ — тимчасовий, з журналом.
5. Права — в Git, як усе інше.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata: { name: shop-developers, namespace: shop }
subjects: [{ kind: Group, name: shop-devs, apiGroup: rbac.authorization.k8s.io }]
roleRef: { kind: ClusterRole, name: edit, apiGroup: rbac.authorization.k8s.io }
```

## 7. Діагностика

```text
Error from server (Forbidden): pods is forbidden: User "system:serviceaccount:shop:api"
cannot list resource "pods" in API group "" in the namespace "shop"
```

У повідомленні є все для правила: хто, дія, ресурс, група, простір.

```bash
kubectl auth can-i --list --as=system:serviceaccount:$NS:ci | grep -vE 'selfsubject|nonResource|/healthz|/api|/version|/openapi|/livez|/readyz|well-known'
kubectl get rolebindings -o wide | awk '{print $1, $2, $5, $6}' | column -t
```

```text
Resources                                       Non-Resource URLs                      Resource Names   Verbs
rolebindings.rbac.authorization.k8s.io          []                                     []               [create get]
roles.rbac.authorization.k8s.io                 []                                     []               [create get]
deployments.apps                                []                                     []               [get list watch patch]
pods/log                                        []                                     []               [get list watch]
pods                                            []                                     []               [get list watch]
clustertrustbundles.certificates.k8s.io         []                                     []               [get list watch]
                                                [/openid/v1/jwks/]                     []               [get]
                                                [/openid/v1/jwks]                      []               [get]
NAME         ROLE              GROUPS  SERVICEACCOUNTS
ci-deployer  Role/deployer
dev-view     ClusterRole/view
maker        Role/maker
```

`401 Unauthorized` — не впізнали особу; `403 Forbidden` — впізнали, але не дозволено.

## Передбачте

**1.** `ClusterRole` зі `secrets: get`, видана через `RoleBinding` у просторі `shop`. Де діє?

*Міркування:* межу задає Binding. Лише в `shop`.

**2.** Видалили Role, Binding лишився. Що з правами?

*Міркування:* посилання веде в нікуди. Прав немає; створять Role з тією самою назвою — повернуться.

**3.** Зміна `roleRef` у наявному Binding.

*Міркування:* поле незмінне. Помилка: видалити й створити.

## Типові помилки

| Помилка | Чому так роблять | Як правильно |
|---|---|---|
| `cluster-admin` для CI | «щоб не морочитися» | Role з потрібними діями |
| права акаунту `default` | найпростіше | власний акаунт на застосунок |
| `resources: ["*"], verbs: ["*"]` | «потім звузимо» | починати з нуля |
| забули підресурс | `pods` дозволено ж | `pods/log`, `pods/exec` |
| роль на людину | «їх двоє» | групи |

## Коротко

- Role/ClusterRole — що, Binding — кому, простір — де.
- Лише дозволи, вони додаються.
- `create pods` ≈ доступ до секретів простору.
- Свій ServiceAccount кожному застосунку, без токена, якщо не потрібен.
- Перевірка — `kubectl auth can-i --as`.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Чим Role відрізняється від ClusterRole?
2. Чому немає об'єкта User?
3. Від чийого імені працює Pod без `serviceAccountName`?
4. Чим 401 відрізняється від 403?
5. Яка `apiGroup` у Secret?

**Рівень 2. Прочитати**

6. `verbs: [list]`, `resources: [secrets]`. Чи можна прочитати пароль?
7. `resources: [pods]`, `verbs: [get]`. Чи працюватиме `kubectl logs`?
8. `RoleBinding` у `shop` на `kind: Group, name: system:serviceaccounts`.
9. `system:serviceaccounts:ci` як суб'єкт.
10. Людина має `view` у кластері й `edit` у `shop`. Що може в `shop`? У `pay`?

**Рівень 3. Застосувати**

11. Роль для Prometheus: читати Pod, Service та EndpointSlice у всіх просторах.
12. Розробник може читати журнали та робити `port-forward`, але не заходити в Pod.
13. Дозвольте застосунку оновлювати лише ConfigMap `flags`.
14. Знайдіть усіх, хто має `cluster-admin`.
15. Pod зламано. Що зробить зловмисник із токеном і як зменшити шкоду?

## Відповіді

**1.** Role діє в просторі імен; ClusterRole — на рівні кластера, для ресурсів поза просторами або як шаблон.

**2.** Особи приходять від зовнішнього постачальника: сертифікати, OIDC.

**3.** ServiceAccount `default` цього простору.

**4.** 401 — невідомо хто; 403 — відомо, але не дозволено.

**5.** Базова, `""`.

**6.** Так: `kubectl get secrets -o yaml` показує вміст.

**7.** Ні, потрібен `pods/log`.

**8.** Права в `shop` отримають **усі** службові акаунти кластера.

**9.** Усі службові акаунти простору `ci`.

**10.** У `shop` — читати й змінювати; в `pay` — лише читати.

**11.** `ClusterRole` з `pods, services` (група `""`) і `endpointslices` (`discovery.k8s.io`), дії `get, list, watch`; `ClusterRoleBinding` на акаунт Prometheus.

**12.** `pods` — get, list; `pods/log` — get; `pods/portforward` — create; без `pods/exec`.

**13.**

```yaml
rules:
  - apiGroups: [""]
    resources: [configmaps]
    resourceNames: [flags]
    verbs: [get, update, patch]
```

**14.**

```bash
kubectl get clusterrolebindings -o json | jq -r '.items[] | select(.roleRef.name=="cluster-admin") | .subjects[]? | "\(.kind) \(.name)"'
```

```text
Group system:masters
Group kubeadm:cluster-admins
```

**15.** Перелічить дозволене, прочитає секрети, створить Pod із доступом до вузла. Захист: `automountServiceAccountToken: false`, мінімальні права, NetworkPolicy, що закриває API-сервер, Pod Security `restricted`, журнал аудиту.
