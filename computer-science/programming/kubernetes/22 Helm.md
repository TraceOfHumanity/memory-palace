# Helm

Helm — пакетний менеджер Kubernetes: пакунок (*chart*) містить шаблони маніфестів і типові значення, а встановлений примірник (*release*) має назву, історію та відкат. Ним ставлять чужі системи однією командою й поширюють власні. Тут — як читати чужий chart, написати свій і не загубитися у фігурних дужках.

Пов'язані нотатки: [[21 Kustomize]], [[23 GitOps і Argo CD]], [[05 Маніфести, мітки і простори імен]], [[Kubernetes — зміст]].

---

## 1. Словник

| Термін | Аналог у npm |
|---|---|
| **chart** | пакунок |
| **release** | встановлений примірник (один chart — скільки завгодно) |
| **values** | налаштування |
| **repository** / OCI-реєстр | npm registry |
| **revision** | номер версії release |

Старий Helm 2 мав у кластері програму Tiller з повними правами. Тепер Helm — лише клієнт із вашими правами, а стан release лежить у Secret простору імен.

## 2. Користуватися чужим

```text
helm repo add traefik https://traefik.github.io/charts
helm search repo traefik --versions
helm show values traefik/traefik > values-default.yaml
helm upgrade --install traefik traefik/traefik -n traefik --create-namespace \
  --version 43.4.0 -f values.yaml --wait --rollback-on-failure
```

- `upgrade --install` — ідемпотентно: встановить або оновить.
- `--version` — завжди. Без неї завтра прийде інша версія.
- `-f values.yaml` у Git, а не довгі `--set`.
- Charts в OCI-реєстрі: `helm install x oci://ghcr.io/org/charts/x --version 1.2.0`.

## 3. Кілька способів зрозуміти

### Шаблон листа

«Шановний {{ ім'я }}». Values — таблиця імен, Helm — поштова програма.

### Функція з історією

`render(templates, values) → yaml`, потім `apply`, а результат записано як ревізію.

### Рівні значень

Типові (`values.yaml` у chart) ← ваш файл ← ще один файл ← `--set`. Правіше перемагає.

### Ключовий приклад: свій chart з нуля

`web/Chart.yaml`:

```yaml
apiVersion: v2
name: web
version: 0.1.0
appVersion: "1.28-alpine"
```

`web/values.yaml`:

```yaml
replicas: 2
image:
  repository: nginx
  tag: ""
service:
  enabled: true
  port: 80
env: {}
resources:
  requests: { cpu: 10m, memory: 32Mi }
  limits: { memory: 64Mi }
```

`web/templates/_helpers.tpl`:

```text
{{- define "web.labels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}
```

`web/templates/deployment.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}
  labels: {{- include "web.labels" . | nindent 4 }}
spec:
  replicas: {{ .Values.replicas }}
  selector:
    matchLabels: {{- include "web.labels" . | nindent 6 }}
  template:
    metadata:
      labels: {{- include "web.labels" . | nindent 8 }}
      annotations:
        checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml") . | sha256sum }}
    spec:
      containers:
        - name: web
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
          envFrom: [{ configMapRef: { name: {{ .Release.Name }} } }]
          resources: {{- toYaml .Values.resources | nindent 12 }}
```

`web/templates/configmap.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ .Release.Name }}
data:
  {{- range $key, $value := .Values.env }}
  {{ $key }}: {{ $value | quote }}
  {{- end }}
```

`web/templates/service.yaml`:

```yaml
{{- if .Values.service.enabled }}
apiVersion: v1
kind: Service
metadata:
  name: {{ .Release.Name }}
spec:
  selector: {{- include "web.labels" . | nindent 4 }}
  ports:
    - port: {{ .Values.service.port }}
{{- end }}
```

```bash
helm lint web | tail -2
helm template shop web --set env.PORT=80 | sed -n '/kind: ConfigMap/,/^---/p' | grep -v '^#'
helm upgrade --install shop web --set env.PORT=80 --wait | grep -E 'STATUS|REVISION'
helm upgrade shop web --reuse-values --set image.tag=1.29-alpine,replicas=3 --wait | grep REVISION
helm history shop
helm rollback shop 1 --wait; kubectl get deploy shop -o jsonpath='{.spec.replicas} {.spec.template.spec.containers[0].image}{"\n"}'
```

```text
1 chart(s) linted, 0 chart(s) failed
kind: ConfigMap
metadata:
  name: shop
data:
  PORT: "80"

---
STATUS: deployed
REVISION: 1
REVISION: 2
REVISION	UPDATED                 	STATUS    	CHART    	APP VERSION	DESCRIPTION
1       	Tue Dec 29 19:09:06 2026	superseded	web-0.1.0	1.28-alpine	Install complete
2       	Tue Dec 29 19:09:07 2026	deployed  	web-0.1.0	1.28-alpine	Upgrade complete
Rollback was a success! Happy Helming!
2 nginx:1.28-alpine
```

1. **Лист**: `| quote` перетворив число 80 на рядок, якого вимагає ConfigMap.
2. **Функція з історією**: кожна зміна — ревізія, відкат повернув образ, копії **та** конфіг.
3. **Рівні**: `--set` переміг типові значення.

**Урок:** `helm template` — перше, до чого звертаються, коли щось незрозуміло. Шаблони складні, результат — звичайний YAML.

## 4. Мова шаблонів

| Запис | Значення |
|---|---|
| `{{ .Values.x }}`, `.Release.Name`, `.Chart.Name`, `.Capabilities` | дані |
| `{{- … }}`, `{{ … -}}` | прибрати пробіли зліва, справа |
| `default "x"`, `quote`, `upper`, `b64enc`, `sha256sum` | функції через `\|` |
| `toYaml … \| nindent 8` | вставити шматок YAML з відступом |
| `if`, `else`, `with`, `range` | умова, контекст, цикл |
| `required "msg" .Values.x` | обов'язкове значення |
| `include "name" .` | вставити іменований шаблон |
| `lookup` | прочитати з кластера (порожньо в `helm template`) |

Типові пастки: усередині `range` і `with` крапка **змінюється**, корінь — `$`. `default` вважає `0` і `false` порожніми.

`values.schema.json` перевіряє значення до застосування: друкарську помилку `replica: 3` знайдуть одразу. Без схеми Helm зайвий ключ мовчки проігнорує:

```bash
helm template shop web --set replica=9 | grep replicas
printf '{ "type": "object", "additionalProperties": false, "properties": { "replicas": { "type": "integer" }, "image": {}, "service": {}, "env": {}, "resources": {} } }' > web/values.schema.json
helm template shop web --set replica=9 2>&1 | tail -2
```

```text
  replicas: 2
- at '': additional properties 'replica' not allowed
```

## 5. Оновлення і стан

- `--wait` чекає готовності ресурсів; `--rollback-on-failure` (раніше `--atomic`) сам відкотить невдале.
- `--reuse-values` бере попередні значення; небезпечно після оновлення chart з новими типовими. Краще завжди передавати повний файл `-f`.
- Плагін `helm diff upgrade shop web -f values.yaml` — план перед застосуванням.
- Ручні зміни: оновлення порівнює попередній маніфест, новий і наявний стан.
- Застряг у `pending-upgrade`: попередній запуск обірвали. `helm rollback`.

```bash
helm list
helm get values shop; helm get manifest shop | grep -c '^kind:'
kubectl get secret -l owner=helm -o name
```

```text
NAME	NAMESPACE	REVISION	UPDATED                                	STATUS  	CHART    	APP VERSION
shop	default  	3       	2026-12-29 19:09:09.701698968 +0000 UTC	deployed	web-0.1.0	1.28-alpine
USER-SUPPLIED VALUES:
env:
  PORT: 80
3
secret/sh.helm.release.v1.shop.v1
secret/sh.helm.release.v1.shop.v2
secret/sh.helm.release.v1.shop.v3
```

Історія лежить у Secret — разом із **усіма** значеннями, зокрема паролями, переданими через `--set`.

## 6. Hooks і залежності

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: {{ .Release.Name }}-migrate
  annotations:
    helm.sh/hook: pre-upgrade,pre-install
    helm.sh/hook-weight: "0"
    helm.sh/hook-delete-policy: before-hook-creation,hook-succeeded
```

Міграція до оновлення; невдача зупинить його. Залежності — в `Chart.yaml`:

```yaml
dependencies:
  - name: postgresql
    version: 18.x.x
    repository: oci://registry.example.com/charts
    condition: postgresql.enabled
```

`helm dependency update` завантажить їх у `charts/`. **CRD** з теки `crds/` Helm встановлює, але **ніколи не оновлює**: перед великим оновленням читайте інструкції chart.

## 7. Як писати добрий chart

- Розумні типові значення: встановлюється без параметрів.
- `values.yaml` — документація: назви зрозумілі, структура пласка.
- Не робити параметром усе. Сотні `if` — ознака, що досить Kustomize.
- Мітки `app.kubernetes.io/*`, версія в селектор не входить.
- `helm create web` дає готовий каркас, `helm test` — перевірку після встановлення, `chart-testing` — для CI.
- `version` — версія chart, `appVersion` — версія застосунку. Це різні числа.

## Передбачте

**1.** `helm uninstall db`, chart має StatefulSet із PVC. Що з даними?

*Міркування:* PVC створив контролер StatefulSet, а не Helm. Лишаться. А PVC, описаний у шаблонах, зник би, якщо немає `helm.sh/resource-policy: keep`.

**2.** `--set tag=1.10`. Який тег?

*Міркування:* `--set` намагається вгадати тип. `1.10` лишається рядком, але `1` чи `true` стануть числом і логічним. Надійно — `--set-string` і `| quote`.

**3.** Два release одного chart в одному просторі, а в шаблоні `name: web` без `.Release.Name`.

*Міркування:* друге встановлення знайде чужий об'єкт і відмовиться: `invalid ownership metadata`.

## Типові помилки

| Помилка | Чому так буває | Як правильно |
|---|---|---|
| без `--version` | «свіже» | невідтворювано |
| паролі в `values.yaml` | зручно | External Secrets, SOPS |
| `indent` замість `nindent` | схожі | `nindent` починає з нового рядка |
| `kubectl edit` ресурсу Helm | швидко | зміниться наступним `upgrade` |
| chart на 2000 рядків для одного сервісу | «на майбутнє» | Kustomize або простий chart |

## Шпаргалка

```text
helm upgrade --install NAME CHART -n NS --create-namespace -f values.yaml --version X --wait
helm template NAME CHART -f values.yaml | less
helm get values|manifest|notes NAME
helm history NAME; helm rollback NAME REV
helm uninstall NAME
helm show values CHART
helm package web; helm push web-0.1.0.tgz oci://ghcr.io/org/charts
```

## Задачі для закріплення

**Рівень 1. Поняття**

1. Чим chart відрізняється від release?
2. Де Helm зберігає стан?
3. Що важливіше: `-f` чи `--set`?
4. Як побачити YAML без встановлення?
5. Чим `version` відрізняється від `appVersion`?

**Рівень 2. Прочитати шаблон**

6. `{{ .Values.port | default 8080 }}` за `port: 0`.
7. `{{- range .Values.hosts }}{{ .Release.Name }}{{ end }}`.
8. `{{ required "db.host is required" .Values.db.host }}`.
9. `{{- if and .Values.ingress.enabled .Values.host }}`.
10. `env: {{ .Values.env }}`, де `env` — об'єкт.

**Рівень 3. Застосувати**

11. Додайте в chart необов'язковий Ingress зі списком доменів.
12. `helm upgrade` каже `another operation is in progress`.
13. Встановіть той самий chart для stage і prod з різними значеннями.
14. Змінити в чужому chart те, для чого немає параметра.
15. Chart роздає пароль, згенерований `randAlphaNum`. Чому після кожного `upgrade` база недоступна?

## Відповіді

**1.** Chart — пакунок, release — його встановлений примірник із назвою та історією.

**2.** У Secret типу `helm.sh/release.v1` у просторі release.

**3.** `--set`: застосовується останнім.

**4.** `helm template` або `helm install --dry-run=server`.

**5.** Версія самого chart і версія застосунку, який він ставить.

**6.** 8080: `0` вважається порожнім.

**7.** Помилка: усередині `range` крапка — елемент списку. `$.Release.Name`.

**8.** Зупинить рендеринг з повідомленням, якщо значення немає.

**9.** Лише коли ввімкнено й задано домен.

**10.** Отримаєте `map[A:1]`, а не YAML: `{{- toYaml .Values.env | nindent 2 }}`.

**11.**

```yaml
{{- if .Values.ingress.enabled }}
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: { name: {{ .Release.Name }} }
spec:
  rules:
    {{- range .Values.ingress.hosts }}
    - host: {{ . | quote }}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend: { service: { name: {{ $.Release.Name }}, port: { number: {{ $.Values.service.port }} } } }
    {{- end }}
{{- end }}
```

**12.** Попередній запуск обірвано: `helm history`, потім `helm rollback NAME REV` до останньої `deployed`.

**13.** `helm upgrade --install web ./web -n stage -f values.yaml -f values-stage.yaml` і те саме для prod з іншим файлом.

**14.** `--post-renderer` з Kustomize, накладка Kustomize поверх `helm template`, або запропонувати зміну авторам. Копіювати chart — крайній засіб.

**15.** Кожен рендеринг дає новий пароль, а база пам'ятає перший. Використати `lookup`, щоб узяти наявний Secret, або зовнішній секрет.
