# C++: пам'ять і розміщення

Швидкість сучасної програми — це здебільшого те, як лежать дані. Процесор рахує швидше, ніж пам'ять подає. C++ дає керувати розміщенням повністю: порядок полів, пули, контейнери в чужому буфері.

Пов'язані нотатки: [27-cpp-performance.md](27-cpp-performance.md), [07-vector-and-sequence-containers.md](07-vector-and-sequence-containers.md), [15-inheritance-and-virtual-functions.md](15-inheritance-and-virtual-functions.md), [[C++ — зміст]].

---

## 1. Вирівнювання

```cpp
#include <cstddef>
#include <print>

struct Loose {
    char a;
    double b;
    char c;
    int d;
};
struct Tight {
    double b;
    int d;
    char a;
    char c;
};
struct Empty {};
struct WithEmpty {
    Empty e;
    int x;
};
struct Better {
    [[no_unique_address]] Empty e;
    int x;
};

int main() {
    std::println("{} {} | offsets {} {} {}", sizeof(Loose), sizeof(Tight), offsetof(Loose, b), offsetof(Loose, c),
                 offsetof(Loose, d));
    std::println("{} {} {}", alignof(Loose), sizeof(WithEmpty), sizeof(Better));
}
```

```text
▶ 24 16 | offsets 8 16 20
▶ 8 8 4
```

Кожне поле стоїть на адресі, кратній його вирівнюванню; порожнечі — «підкладки». Поля від більшого до меншого — найпростіше ущільнення. Компілятор сам їх не переставляє.

`[[no_unique_address]]` дозволяє порожньому об'єктові не займати місця: порівнювачі, видаляльники.

## 2. Масив структур чи структура масивів

`soa.cpp`

```cpp
#include <chrono>
#include <print>
#include <vector>

struct Particle {
    float x, y, z, vx, vy, vz;
    char name[40];
};
struct Particles {
    std::vector<float> x, vx;
};

template <class F>
double ms(F f) {
    double best = 1e9;
    for (int i = 0; i < 7; ++i) {
        auto start = std::chrono::steady_clock::now();
        f();
        best = std::min(best, std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count());
    }
    return best;
}

int main() {
    constexpr std::size_t n = 2'000'000;
    std::vector<Particle> a(n);
    Particles b{std::vector<float>(n), std::vector<float>(n, 1)};
    double one = ms([&] {
        for (auto& p : a) p.x += p.vx;
    });
    double two = ms([&] {
        for (std::size_t i = 0; i < n; ++i) b.x[i] += b.vx[i];
    });
    std::println("arrays are at least 3 times faster: {}", one > 3 * two);
}
```

```sh
./soa
```

```text
arrays are at least 3 times faster: true
```

У першому варіанті з кожних 64 байтів потрібні 8. Другий ще й рахує по кілька чисел за інструкцію. Але якщо завжди потрібен увесь об'єкт, перший зручніший і не гірший.

## 3. `new` зсередини

`new T(x)` = виділити пам'ять + створити об'єкт. Їх можна розділити:

```cpp
#include <memory>
#include <new>
#include <print>
#include <string>

int main() {
    alignas(std::string) std::byte place[sizeof(std::string)];
    auto* s = std::construct_at(reinterpret_cast<std::string*>(place), "created in place, long enough for heap");
    std::println("{}", s->size());
    std::destroy_at(s);

    std::allocator<int> a;
    int* p = a.allocate(3);
    std::uninitialized_fill_n(p, 3, 7);
    std::println("{}", p[2]);
    std::destroy_n(p, 3);
    a.deallocate(p, 3);
}
```

```text
▶ 38
▶ 7
```

Так влаштовано `vector`: `reserve` — перша половина, `push_back` — друга.

## 4. `std::pmr`: контейнер у вашій пам'яті

```cpp
#include <array>
#include <cstddef>
#include <memory_resource>
#include <print>
#include <string>
#include <vector>

class Counting : public std::pmr::memory_resource {
public:
    int calls = 0;

private:
    void* do_allocate(std::size_t n, std::size_t align) override {
        ++calls;
        return std::pmr::new_delete_resource()->allocate(n, align);
    }
    void do_deallocate(void* p, std::size_t n, std::size_t align) override {
        std::pmr::new_delete_resource()->deallocate(p, n, align);
    }
    bool do_is_equal(const memory_resource& o) const noexcept override { return this == &o; }
};

int fill(std::pmr::memory_resource* memory) {
    std::pmr::vector<std::pmr::string> v(memory);
    for (int i = 0; i < 100; ++i) v.emplace_back("a string that does not fit inside the object");
    return static_cast<int>(v.size());
}

int main() {
    Counting heap;
    fill(&heap);
    std::print("{} ", heap.calls);

    heap.calls = 0;
    std::array<std::byte, 64 * 1024> buffer;
    std::pmr::monotonic_buffer_resource arena(buffer.data(), buffer.size(), &heap);
    fill(&arena);
    std::println("{}", heap.calls);
}
```

```text
▶ 108 0
```

`monotonic_buffer_resource` лише посуває вказівник, а звільняє все разом. Ідеально для роботи «запит — кадр — розбір файлу». Другий тест не звернувся до купи жодного разу.

| Ресурс | Для чого |
|---|---|
| `monotonic_buffer_resource` | багато дрібного, спільний кінець |
| `unsynchronized_pool_resource` | однакові розміри, багато звільнень, один потік |
| `synchronized_pool_resource` | те саме, кілька потоків |

Важливо: ресурс мусить **пережити** контейнер.

## 5. Скільки виділень

```cpp
#include <cstdlib>
#include <new>
#include <print>
#include <string>
#include <vector>

int allocations = 0;

void* operator new(std::size_t n) {
    ++allocations;
    if (void* p = std::malloc(n)) return p;
    throw std::bad_alloc{};
}
void operator delete(void* p) noexcept { std::free(p); }
void operator delete(void* p, std::size_t) noexcept { std::free(p); }

template <class F>
int count(F f) {
    int before = allocations;
    f();
    return allocations - before;
}

int main() {
    int a = count([] { std::vector<int> v; for (int i = 0; i < 1000; ++i) v.push_back(i); });
    int b = count([] { std::vector<int> v; v.reserve(1000); for (int i = 0; i < 1000; ++i) v.push_back(i); });
    int c = count([] { std::string s = "short"; });
    int d = count([] { std::string s = "a string that is definitely too long"; });
    std::println("{} {} {} {}", a, b, c, d);
}
```

```text
▶ 11 1 0 1
```

Заміна глобального `new` — простий лічильник для тестів: «ця функція не виділяє».

## 6. Хибне спільне використання

Два потоки пишуть у **різні** змінні одного рядка кешу — і заважають один одному. Розведіть їх: `alignas(128) std::atomic<int> a;` (на Apple Silicon рядок — 128 байтів, на x86 — 64).

## Ключовий приклад: багато дрібних вузлів

**Спосіб 1 — `make_unique` на кожен.** Просто; мільйон звернень до купи.

**Спосіб 2 — арена.** Вузли в одному буфері, звільняються разом.

**Спосіб 3 — `vector` вузлів з індексами.** Стандартні засоби, дані підряд.

```cpp
#include <cstdint>
#include <deque>
#include <memory>
#include <print>
#include <vector>

struct A {
    int value;
    std::unique_ptr<A> next;
};
struct B {
    int value;
    B* next;
};
struct C {
    int value;
    std::int32_t next;
};

int main() {
    std::unique_ptr<A> a;
    std::deque<B> arena;
    B* b = nullptr;
    std::vector<C> c;
    std::int32_t head = -1;
    for (int i = 1; i <= 100; ++i) {
        a = std::make_unique<A>(i, std::move(a));
        b = &arena.emplace_back(i, b);
        c.push_back({i, head});
        head = static_cast<std::int32_t>(c.size() - 1);
    }
    int x = 0, y = 0, z = 0;
    for (A* p = a.get(); p; p = p->next.get()) x += p->value;
    for (B* p = b; p; p = p->next) y += p->value;
    for (auto i = head; i >= 0; i = c[static_cast<std::size_t>(i)].next) z += c[static_cast<std::size_t>(i)].value;
    std::println("{} {} {} | {} {}", x, y, z, sizeof(B), sizeof(C));
}
```

```text
▶ 5050 5050 5050 | 16 8
```

`deque` — проста арена: не переміщує елементів, коли росте. А індекси ще й удвічі менші.

**Урок:** спершу спитайте, **коли** все це звільнять. Якщо разом — арена.

## Кілька способів зрозуміти

- **Валіза.** Великі речі спершу, дрібні — у щілини.
- **Блокнот.** Арена — пишемо сторінка за сторінкою й викидаємо весь блокнот.
- **Склад і магазин.** Кеш — прилавок: зручно, коли потрібне лежить поруч.

## Передбачте

1. `sizeof(struct { char c; int i; char d; })`?

*Міркування:* 12: 1 + 3 + 4 + 1 + 3.

2. `vector<unique_ptr<T>>` і `vector<T>` — що швидше обходити?

*Міркування:* друге: елементи підряд, без стрибків.

3. `pmr::vector<std::string>` на арені. Де рядки?

*Міркування:* у купі: `std::string` не знає про арену. Потрібен `pmr::string`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Свій розподільник «для швидкості» без замірів | складність | `reserve`, `pmr` |
| Арена зникла раніше за контейнер | висяче | арену оголосити вище |
| `memcpy` для `std::string` | зіпсовані вказівники | лише `is_trivially_copyable` |
| `#pragma pack` заради розміру | повільно або збій | переставити поля |
| Записувати структуру байтами у файл | підкладки, порядок байтів | поле за полем |

## Шпаргалка

- Поля — від більшого до меншого.
- Гарячі поля разом, холодні окремо.
- `pmr::monotonic_buffer_resource` — спільний кінець.
- `construct_at`, `destroy_at`, `allocator`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Переставте поля: `bool a; long b; short c; long d; char e;`. Скільки було й стало?

### Рівень 2. Прокрутіть у голові

**2.** Скільки разів `reserve`-ний вектор із 10 довгих рядків звернеться до купи? А без `reserve`?

### Рівень 3. Написати

**3.** Вектор, перші N елементів якого лежать без купи (`SmallVector`).

**4.** Пул однакових об'єктів зі списком вільних місць.

### Рівень 4. Глибше

**5.** Навіщо `std::launder` і чому `reinterpret_cast` на буфер — слизький?

### Відповіді

1. Один з розв'язків:

   ```cpp
   #include <print>

   struct Before {
       bool a;
       long b;
       short c;
       long d;
       char e;
   };
   struct After {
       long b, d;
       short c;
       bool a;
       char e;
   };

   int main() { std::println("{} {}", sizeof(Before), sizeof(After)); }
   ```

   ```text
   ▶ 40 24
   ```

2. 1 + 10 = 11. Без нього вектор росте 1, 2, 4, 8, 16: п'ять блоків + 10 рядків = 15. Рядки під час росту переміщуються, а не копіюються.

3. Один з розв'язків:

   ```cpp
   #include <cstddef>
   #include <memory>
   #include <print>
   #include <string>
   #include <utility>

   template <class T, std::size_t N>
   class SmallVector {
   public:
       SmallVector() = default;
       SmallVector(const SmallVector&) = delete;
       SmallVector& operator=(const SmallVector&) = delete;
       ~SmallVector() {
           std::destroy_n(data_, size_);
           release();
       }
       void push_back(T value) {
           if (size_ == capacity_) grow();
           std::construct_at(data_ + size_, std::move(value));
           ++size_;
       }
       T& operator[](std::size_t i) { return data_[i]; }
       std::size_t size() const { return size_; }
       bool on_heap() const { return capacity_ > N; }

   private:
       void grow() {
           std::size_t next = capacity_ * 2;
           T* fresh = std::allocator<T>{}.allocate(next);
           std::uninitialized_move_n(data_, size_, fresh);
           std::destroy_n(data_, size_);
           release();
           data_ = fresh;
           capacity_ = next;
       }
       void release() {
           if (on_heap()) std::allocator<T>{}.deallocate(data_, capacity_);
       }

       alignas(T) std::byte buffer_[N * sizeof(T)];
       T* data_ = reinterpret_cast<T*>(buffer_);
       std::size_t size_ = 0;
       std::size_t capacity_ = N;
   };

   int main() {
       SmallVector<std::string, 2> v;
       v.push_back("one");
       v.push_back("two");
       std::print("{} ", v.on_heap());
       v.push_back("three, long enough to be allocated separately");
       std::println("{} {} {}", v.on_heap(), v.size(), v[0] + v[1]);
   }
   ```

   ```text
   ▶ false true 3 onetwo
   ```
   Копіювання заборонено: вказівник на власний буфер не можна просто скопіювати.

4. Один з розв'язків:

   ```cpp
   #include <cstddef>
   #include <memory>
   #include <print>
   #include <utility>
   #include <vector>

   template <class T, std::size_t Block = 64>
   class Pool {
       union Slot {
           Slot* next;
           alignas(T) std::byte data[sizeof(T)];
       };

   public:
       template <class... Args>
       T* create(Args&&... args) {
           if (!free_) add_block();
           Slot* slot = free_;
           free_ = slot->next;
           return std::construct_at(reinterpret_cast<T*>(slot->data), std::forward<Args>(args)...);
       }
       void destroy(T* p) {
           std::destroy_at(p);
           auto* slot = reinterpret_cast<Slot*>(p);
           slot->next = free_;
           free_ = slot;
       }
       std::size_t blocks() const { return blocks_.size(); }

   private:
       void add_block() {
           blocks_.push_back(std::make_unique<Slot[]>(Block));
           for (std::size_t i = 0; i < Block; ++i) {
               blocks_.back()[i].next = free_;
               free_ = &blocks_.back()[i];
           }
       }
       std::vector<std::unique_ptr<Slot[]>> blocks_;
       Slot* free_ = nullptr;
   };

   struct Point {
       double x, y;
   };

   int main() {
       Pool<Point> pool;
       for (int i = 0; i < 1000; ++i) {
           Point* a = pool.create(1.0, 2.0);
           Point* b = pool.create(3.0, 4.0);
           pool.destroy(a);
           pool.destroy(b);
       }
       std::println("{}", pool.blocks());
   }
   ```

   ```text
   ▶ 1
   ```
   Вільне місце саме зберігає посилання на наступне: додаткової пам'яті не треба.

5. Компілятор стежить за об'єктами, а не за байтами. Вказівник, отриманий до створення об'єкта, формально на нього не вказує, і оптимізатор може вважати старе значення незмінним. Надійно — вживати вказівник, який повернув `construct_at`. Якщо його немає під рукою, `std::launder(reinterpret_cast<T*>(buf))` каже: «тут живе новий об'єкт, забудь попереднє».
