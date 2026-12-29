# Томи, PV, PVC і StorageClass

Файлова система контейнера зникає разом із ним. Для даних, що мають пережити Pod, Kubernetes розділяє дві ролі: застосунок **просить** місце (PVC), а кластер **надає** його (PV через StorageClass). Тут — як це влаштовано, чому Pod із диском буває прикутий до вузла і що насправді станеться з даними після `delete`.

Пов'язані нотатки: [[10 Томи і збереження даних]], [[14 StatefulSet і бази в кластері]], [[17 Планування Pod]], [[Kubernetes — зміст]].

---

## 1. Види томів

| Том | Живе | Для чого |
|---|---|---|
| `emptyDir` | поки живе Pod | обмін між контейнерами, тимчасові файли, кеш |
| `emptyDir: { medium: Memory }` | так само, у пам'яті | секретне, швидке; рахується в ліміт пам'яті |
| `configMap`, `secret`, `downwardAPI`, `projected` | поки живе Pod | конфігурація |
| `hostPath` | поки живе вузол | системні агенти; для застосунків небезпечно |
| `persistentVolumeClaim` | незалежно від Pod | дані |
| `image` | поки живе Pod | умонтувати вміст образу як файли |
| `ephemeral` | поки живе Pod | великий тимчасовий диск за StorageClass |

`emptyDir` переживає перезапуск контейнера, але не видалення Pod. Йому варто ставити `sizeLimit`, інакше він заповнить диск вузла й спричинить виселення.

## 2. Кілька способів зрозуміти PV і PVC

### Оренда квартири

PVC — оголошення «потрібна двокімнатна». StorageClass — агенція. PV — конкретна квартира. Мешканець (Pod) показує договір (PVC), а не адресу.

### Інтерфейс і реалізація

Застосунок знає лише «10 Гі, один записувач». Під ним AWS EBS, Ceph чи тека на вузлі.

### Процесор і пам'ять — для дисків

Pod просить ресурси вузла, PVC — ресурси сховища. Обом планувальник шукає відповідне.

### Ключовий приклад: дані переживають Pod

`app.yaml`:

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata: { name: data }
spec:
  accessModes: [ReadWriteOnce]
  resources: { requests: { storage: 1Gi } }
---
apiVersion: v1
kind: Pod
metadata: { name: app }
spec:
  volumes: [{ name: d, persistentVolumeClaim: { claimName: data } }]
  containers:
    - name: c
      image: busybox:1.37
      command: ["sh", "-c", "echo started $(date +%T) >> /data/log; sleep 3600"]
      volumeMounts: [{ name: d, mountPath: /data }]
```

```bash
kubectl apply -f app.yaml; kubectl wait --for=condition=Ready pod/app --timeout=60s >/dev/null
kubectl get pvc data; kubectl get pv $(kubectl get pvc data -o jsonpath='{.spec.volumeName}') -o custom-columns=PV:.kind,SIZE:.spec.capacity.storage,RECLAIM:.spec.persistentVolumeReclaimPolicy,CLASS:.spec.storageClassName
kubectl delete pod app --grace-period=1 >/dev/null; kubectl apply -f app.yaml >/dev/null; kubectl wait --for=condition=Ready pod/app --timeout=60s >/dev/null
kubectl exec app -- cat /data/log
```

```text
persistentvolumeclaim/data created
pod/app created
NAME   STATUS   VOLUME                                     CAPACITY   ACCESS MODES   STORAGECLASS   VOLUMEATTRIBUTESCLASS   AGE
data   Bound    pvc-0e37deb5-5583-44f4-9bf7-32a73a730fbd   1Gi        RWO            standard       <unset>                 4s
PV                 SIZE   RECLAIM   CLASS
PersistentVolume   1Gi    Delete    standard
started 19:06:11
started 19:06:15
```

1. **Оренда**: мешканець змінився, договір і квартира ті самі.
2. **Інтерфейс**: у маніфесті немає жодного слова про те, де лежать дані.
3. **Ресурси**: диск створили саме тоді, коли з'явився Pod, і на його вузлі.

**Урок:** життя даних прив'язане до **PVC**, а не до Pod. Небезпечна команда — `kubectl delete pvc` (або простору імен), а не `delete pod`.

## 3. StorageClass і динамічне створення

```bash
kubectl get storageclass
```

```text
NAME                 PROVISIONER             RECLAIMPOLICY   VOLUMEBINDINGMODE      ALLOWVOLUMEEXPANSION   AGE
standard (default)   rancher.io/local-path   Delete          WaitForFirstConsumer   false                  44m
```

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: fast
provisioner: ebs.csi.aws.com
parameters: { type: gp3, iops: "6000" }
reclaimPolicy: Retain
allowVolumeExpansion: true
volumeBindingMode: WaitForFirstConsumer
```

- **provisioner** — драйвер **CSI**, що вміє створювати диски конкретного сховища.
- `storageClassName` у PVC: немає поля — клас за замовчуванням; `""` — без динамічного створення, лише готові PV.
- **volumeBindingMode**: `Immediate` створить диск одразу, можливо, не в тій зоні, де потім опиниться Pod. `WaitForFirstConsumer` чекає Pod — майже завжди правильно. Тому PVC без Pod висить у `Pending`, і це нормально:

```bash
cat <<'YAML' | kubectl apply -f - >/dev/null
apiVersion: v1
kind: PersistentVolumeClaim
metadata: { name: lonely }
spec: { accessModes: [ReadWriteOnce], resources: { requests: { storage: 1Gi } } }
YAML
sleep 2; kubectl get pvc lonely --no-headers | awk '{print $1, $2}'
kubectl events --for pvc/lonely 2>/dev/null | tail -1 | awk '{$1="";print}'
```

```text
lonely Pending
 Normal WaitForFirstConsumer PersistentVolumeClaim/lonely waiting for first consumer to be created before binding
```

## 4. Режими доступу

| Режим | Скорочення | Значення |
|---|---|---|
| `ReadWriteOnce` | RWO | запис з одного **вузла** (кількох Pod на ньому) |
| `ReadWriteOncePod` | RWOP | запис з одного **Pod** |
| `ReadOnlyMany` | ROX | читання з багатьох вузлів |
| `ReadWriteMany` | RWX | запис із багатьох вузлів |

Блокові диски хмар (EBS, Persistent Disk) уміють RWO. RWX потребує мережевої файлової системи: NFS, EFS, CephFS. Режим не вмикає в сховищі нової здатності, а лише просить наявну.

Наслідок для Deployment із PVC RWO і двома копіями: на різних вузлах друга застрягне в `ContainerCreating` з `Multi-Attach error`. І поступове оновлення навіть однієї копії може застрягти: новий Pod чекає диска, який тримає старий. Рішення — `strategy: Recreate` або StatefulSet.

## 5. Що буде після видалення

`reclaimPolicy` вирішує долю PV, коли зник PVC:

| Політика | PV і дані |
|---|---|
| `Delete` (типово для динамічних) | **видаляються** |
| `Retain` | лишаються; PV у стані `Released` |

```bash
PV=$(kubectl get pvc data -o jsonpath='{.spec.volumeName}')
kubectl patch pv $PV -p '{"spec":{"persistentVolumeReclaimPolicy":"Retain"}}' >/dev/null
kubectl delete pvc data --wait=false; sleep 1; kubectl get pvc data --no-headers | awk '{print $1, $2}'
kubectl delete pod app --grace-period=1 >/dev/null; sleep 3
kubectl get pvc data 2>&1; kubectl get pv $PV --no-headers | awk '{print $2, $4, $5}'
```

```text
persistentvolumeclaim "data" deleted from default namespace
data Terminating
Error from server (NotFound): persistentvolumeclaims "data" not found
1Gi Retain Released
```

Спершу PVC лише «засинає» в `Terminating`: його тримає finalizer `pvc-protection`, доки існує Pod. Після видалення Pod зник і він, а PV лишився в стані `Released`.

`Released` не прив'яжеться до нового PVC сам: у ньому записано старого власника. Щоб повернути дані:

```bash
kubectl patch pv $PV --type=json -p '[{"op":"remove","path":"/spec/claimRef"}]' >/dev/null
sed "s/accessModes: \[ReadWriteOnce\]/accessModes: [ReadWriteOnce]\n  volumeName: $PV/" app.yaml | kubectl apply -f - >/dev/null
kubectl wait --for=condition=Ready pod/app --timeout=60s >/dev/null; kubectl exec app -- cat /data/log
```

```text
started 19:06:11
started 19:06:15
started 19:06:25
```

Для важливих даних `Retain` ставлять заздалегідь у StorageClass.

## 6. Збільшення й знімки

- Збільшити: `kubectl patch pvc data -p '{"spec":{"resources":{"requests":{"storage":"20Gi"}}}}'`, якщо `allowVolumeExpansion: true`. **Зменшити не можна.**
- Знімок і відновлення (CSI):

```yaml
apiVersion: snapshot.storage.k8s.io/v1
kind: VolumeSnapshot
metadata: { name: data-2026-12-29 }
spec:
  volumeSnapshotClassName: csi
  source: { persistentVolumeClaimName: data }
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata: { name: data-restored }
spec:
  dataSource: { name: data-2026-12-29, kind: VolumeSnapshot, apiGroup: snapshot.storage.k8s.io }
  accessModes: [ReadWriteOnce]
  resources: { requests: { storage: 10Gi } }
```

Знімок диска працюючої бази — як вимкнення живлення: база відновиться з журналу, але дамп надійніший. **Velero** зберігає об'єкти кластера разом із томами.

## 7. Права на файли

Процес не root, а диск належить root — `permission denied`. Замість `chown` в init-контейнері:

```yaml
spec:
  securityContext:
    runAsUser: 10001
    fsGroup: 10001
    fsGroupChangePolicy: OnRootMismatch
```

`fsGroup` робить групу власником тому. `OnRootMismatch` не дає перебирати мільйони файлів на кожному старті.

## 8. Прив'язка до вузла

Локальний диск і диск у зоні хмари доступні не звідусіль. PV має `nodeAffinity`, і планувальник її враховує:

```bash
kubectl get pv $PV -o json | jq -c '.spec.nodeAffinity.required.nodeSelectorTerms[0].matchExpressions[0]'
kubectl get pod app -o jsonpath='{.spec.nodeName}{"\n"}'
```

```text
{"key":"kubernetes.io/hostname","operator":"In","values":["lab-worker2"]}
lab-worker2
```

Упав цей вузол — Pod чекатиме в `Pending`, бо деінде його даних немає. Локальний диск — швидкий, але надійність тоді забезпечує реплікація самої бази.

## Передбачте

**1.** Pod видалено силоміць на недоступному вузлі, новий створено на іншому, диск RWO. Що станеться?

*Міркування:* диск ще приєднано до старого вузла. Новий Pod чекатиме в `ContainerCreating` (`Multi-Attach`), доки диск не від'єднають — близько 6 хвилин.

**2.** `kubectl delete namespace shop`, у ньому PVC з типовим класом. Чи можна повернути дані?

*Міркування:* PVC видалено → `reclaimPolicy: Delete` → диск знищено. Лише з копії.

**3.** PVC просить 5 Гі, наявний PV — 100 Гі, відповідний за класом. Чи прив'яжеться?

*Міркування:* PV має бути **не менший**. Так, і займе всі 100: PV ділити не можна.

## Типові помилки

| Помилка | Чому так буває | Як правильно |
|---|---|---|
| Deployment з 3 копіями на одному RWO PVC | працювало з однією | StatefulSet або RWX |
| `hostPath` для даних | просто | дані на одному вузлі, діра в безпеці |
| `Delete` для бази в продакшні | типове значення | `Retain` + копії |
| «PV — це й є резервна копія» | дані ж збережено | це єдиний примірник |
| PVC `Pending` — «зламалося» | червоний стан | спершу глянути `WaitForFirstConsumer` |

## Коротко

- PVC — прохання, PV — диск, StorageClass — спосіб створити.
- Дані живуть з PVC; `reclaimPolicy` вирішує кінець.
- RWO — один вузол, RWOP — один Pod, RWX — мережева ФС.
- Диск може прикути Pod до вузла чи зони.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Чим PV відрізняється від PVC?
2. Скільки живе `emptyDir`?
3. Що робить `WaitForFirstConsumer`?
4. Чи можуть два Pod на одному вузлі писати в RWO-том?
5. Що таке CSI?

**Рівень 2. Діагноз**

6. PVC `Pending`: `no persistent volumes available for this claim and no storage class is set`.
7. `Multi-Attach error for volume`.
8. Pod `Pending`: `node(s) had volume node affinity conflict`.
9. `permission denied` у `/var/lib/app`.
10. PVC вічно в `Terminating`.

**Рівень 3. Застосувати**

11. Застосунок зберігає завантажені файли, потрібно три копії. Два варіанти.
12. Перенесіть дані з PVC `old` у PVC `new` іншого класу.
13. Налаштуйте клас для продакшн-баз.
14. Диск заповнено на 95 %. Дії.
15. Оцініть ідею: SQLite на RWX-томі для трьох копій.

## Відповіді

**1.** PV — конкретний диск у кластері (поза просторами імен), PVC — запит застосунку в його просторі.

**2.** Доки існує Pod на вузлі.

**3.** Відкладає створення диска, доки не з'явиться Pod, щоб узяти правильну зону чи вузол.

**4.** Так: обмеження — вузол, а не Pod. Для одного Pod є RWOP.

**5.** Стандартний інтерфейс драйверів сховища.

**6.** Немає StorageClass за замовчуванням: указати клас або позначити один типовим.

**7.** Диск приєднано до іншого вузла: інша копія або старий Pod ще не зник.

**8.** Диск в іншій зоні чи на вузлі, де Pod не може працювати (немає місця, taint).

**9.** UID процесу не має прав: `fsGroup`.

**10.** Його ще використовує Pod: `kubectl describe pvc` покаже `Used By`.

**11.** Об'єктне сховище (S3) — найкраще: копії без стану. Або RWX-том (EFS, NFS).

**12.** Зупинити застосунок; Pod із двома томами й `cp -a /old/. /new/`; звірити; змінити `claimName`; старий лишити на якийсь час.

**13.** `reclaimPolicy: Retain`, `allowVolumeExpansion: true`, `WaitForFirstConsumer`, швидкий тип диска, шифрування.

**14.** Збільшити PVC; з'ясувати, що росте; сповіщення на 80 % за метрикою `kubelet_volume_stats_used_bytes`.

**15.** Погана: блокування файлів через мережеві ФС ненадійні, можливе пошкодження. Одна копія з RWOP або клієнт-серверна база.
