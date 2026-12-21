# Етап 16. Перший місяць 2027: доступи, порядок дій, стик із бухгалтером

Підготовлено 2026-12-21 до етапу 16 ROADMAP. Правила, терміни й назви екранів узято з офіційних джерел (список наприкінці). Усе, що не вдалося підтвердити офіційним текстом, позначено ⚠ і зібрано в розділі «Непідтверджене». Репозиторій публічний, тож тут немає імен, NIP, сум і ідентифікаторів проєкту.

Нічого з цього документа не подавалося й не надсилалося.

## 1. Чекліст доступів (перевірити до 31.01.2027)

| Що | Де | Як перевірити | Успіх |
|---|---|---|---|
| Вхід в e-Urząd Skarbowy | urzadskarbowy.gov.pl → вхід через login.gov.pl (profil zaufany, e-dowód, банк або mObywatel) | Увійти | Видно своє «konto osoby fizycznej» ⚠ (чи JDG працює з особистого акаунта, а не з «Konto organizacji», офіційно не підтверджено) |
| Сальдо в e-US | e-US → бічне меню «Rozliczenia» (або плитка «Rozliczenia», віджет «Do zapłaty») | Відкрити PIT і VAT | Видно сальдо за податками, немає заборгованості |
| Mikrorachunek | e-US, дані акаунта (генерується там же або генератором на podatki.gov.pl) | Порівняти з шаблоном переказу в банку | Номер у банку збігається з e-US |
| Повноваження бухгалтера (UPL-1) | e-US → вкладка «Pełnomocnictwa» ⚠ | Знайти активне UPL-1 бухгалтера | Видно, і відомо, як його відкликати (OPL-1, див. розділ 3) |
| e-mikrofirma | Усередині e-US (лише для фізичних осіб з JDG, лише продукційна версія) | Відкрити, «Profil użytkownika» → вкладка «Rozliczenia» | Обрано JPK_V7M (місячне). Розділ «e-Faktury zakupu w KSeF» показує фактури грудня 2026 |
| Дані авторизації для JPK | Потрібні, якщо XML подається не з e-mikrofirma | Мати під рукою przychód із zeznania за 2025 (у 2027 — рік «на два роки раніше») | Сума знайдена; яку саме брати при korekcie PIT-36L — питання 9 до бухгалтера |
| Вхід в eZUS | zus.pl → eZUS ⚠ (способи входу офіційно не перевірено) | Увійти, обрати роль «Płatnik» | Роль «Płatnik» доступна |
| Сальдо в eZUS | eZUS → бічне меню «Składki i salda» → вкладки «Salda», «Deklaracje składek (ZUS DRA)», «Należne składki i wpłaty» | Подивитися «Saldo bieżące» і список DRA | Saldo bieżące без заборгованості; DRA бухгалтера видно в «Deklaracje zaksięgowane» |
| DRA і RWS у eZUS | «Dokumenty i wiadomości» → «Dokumenty robocze» → «Utwórz nowy» | Знайти у списку ZUS DRA і RWS (фільтр) | Обидва є в списку (сам документ не створювати, див. розділ 4) |
| Повноваження бухгалтера (PEL, колишній ZUS-PEL) | eZUS ⚠ (де видно чинні pełnomocnictwa, не перевірено) | Знайти pełnomocnictwo бухгалтера | Видно; відкликання — PEL-O |
| Номер рахунку składek (NRS) | eZUS ⚠ / лист ZUS | Порівняти з шаблоном переказу | Збігається |
| KSeF: вхід власника | Aplikacja Podatnika KSeF 2.0 (ksef.podatki.gov.pl) | Увійти своїми засобами ⚠ | Видно фактури грудня 2026 |
| KSeF: повноваження бухгалтера | Там же → «Zarządzaj uprawnieniami» | Знайти запис для бухгалтера | Видно; відбирається позначкою в цьому ж списку |
| KSeF: сервер | `ksef-sync` на сервері | `systemctl list-timers ksef-sync.timer`, `journalctl -u ksef-sync`, `lastRun` у Firestore, помилок у Telegram немає | Щоденний запуск без помилок; сертифікат дійсний до 21.12.2028 |
| Перекази в банку | Банк | Підготувати шаблони: ZUS (NRS, один переказ), PIT (mikrorachunek, «przelew podatkowy», символ PIT-36L), VAT (mikrorachunek, символ ⚠ VAT-7) | Шаблони збережені, нічого не надіслано |

## 2. Порядок дій

### Щомісяця (для місяця M, усе за M−1)

Термін, що випадає на суботу, неділю чи свято, переноситься на наступний робочий день. Для ZUS днем сплати вважається день списання з рахунку, а не дата доручення.

| До | Що | Де подається | Куди сплачується |
|---|---|---|---|
| протягом місяця | Документи в додаток; вхідні з KSeF розібрано; закордонні рахунки (Anthropic, Cursor тощо) внесено вручну: їх у KSeF немає | — | — |
| 20-го | DRA за M−1 (społeczne, FP, zdrowotna від доходу за M−2) | eZUS: «Dokumenty robocze» → ZUS DRA → «Sprawdź» → «Szczegóły/wyślij» | Один переказ на NRS (індивідуальний рахунок składek) |
| 20-го | Zaliczka PIT за M−1 (декларації немає) | — | Mikrorachunek, «przelew podatkowy», символ PIT-36L, період ⚠ (формат на кшталт `27M01` не підтверджено) |
| 25-го | JPK_V7M за M−1 (ewidencja + deklaracja) | Поки немає етапів 11–12: e-mikrofirma («Generuj i wyślij JPK_VAT»). Після етапу 11: XML з додатка через офіційний інструмент або «Wyślij plik spoza aplikacji» в e-mikrofirma ⚠ | VAT на mikrorachunek, символ ⚠ VAT-7 |
| після 25-го | Сальдо e-US («Rozliczenia») і eZUS («Składki i salda» → «Salda») без заборгованості; виписка банку проти документів місяця | — | — |
| потім | Закрити місяць у додатку | — | — |

Фактичні терміни січня–травня 2027 — у ROADMAP, «Терміни перших місяців 2027» (перераховано, збігаються).

### Щороку

| Коли | Що | Хто | Де / куди |
|---|---|---|---|
| 20.01.2027 | DRA і składki за грудень 2026, zaliczka PIT за грудень 2026 | бухгалтер рахує й подає DRA, власник сплачує | eZUS; NRS; mikrorachunek |
| 25.01.2027 | JPK_V7M і VAT за грудень 2026 | бухгалтер | — |
| після 25.01.2027 | Внести цифри грудня (P_62, DRA, KPiR) у «Налаштування» 2027, зберегти | власник | додаток |
| у місяці перед обраним місяцем wakacji | RWS (wakacje składkowe) | власник | Лише eZUS. ZUS розглядає лише заяву, подану в місяці, що передує місяцю звільнення |
| 15.02–30.04.2027 | PIT-36L з PIT/IP і JPK_PKPIR за 2026 | бухгалтер | — |
| 20.05.2027 | DRA за квітень 2027 з річним розрахуванням zdrowotnej за 2026; доплата разом зі składkami за квітень | власник подає, цифри бухгалтера | eZUS; NRS |
| ⚠ 01.06.2027 | RZS-R, якщо є nadpłata. ZUS створює заяву сам на профілі (наступного дня після DRA з розрахуванням або за кілька днів); власник доповнює номер рахунку й надсилає. Без заяви nadpłata лишається на рахунку в ZUS | власник | eZUS, «Dokumenty robocze», група «Płatnik składek» |
| ⚠ до подання RZS-R або до 01.07.2027 | Останній день для корекцій місячних DRA за 2026 (у циклі 2025 — 1 липня) | бухгалтер | — |
| після останньої подачі бухгалтера й корекцій | Відкликати повноваження: OPL-1 (e-US), PEL-O (eZUS), KSeF («Zarządzaj uprawnieniami») | власник | див. розділ 3, питання 8 |
| грудень 2027 | `TAX_CONFIG[2028]`, нові структури JPK і формуляри ZUS, місяць wakacji 2028 | власник | додаток |
| 20.01 / 25.01.2028 | DRA, PIT, JPK за грудень 2027 | власник | як щомісяця |
| 02.05.2028 | PIT-36L з PIT/IP і JPK_PKPIR за 2027 (30.04 — неділя, 1.05 — свято) | власник | e-US |
| 22.05.2028 | DRA за квітень 2028 з річним розрахуванням zdrowotnej за 2027 (20.05 — субота) | власник | eZUS |
| листопад 2028 | Замінити сертифікат KSeF на сервері (дійсний до 21.12.2028) | власник | KSeF, сервер |

Wakacje składkowe: звільняють від społecznych і FP за обраний місяць, zdrowotna сплачується як завжди, DRA за цей місяць подається. Умови: не більше 10 застрахованих (разом із власником) у місяці перед заявою, przychód не більше 2 млн євро хоча б в одному з двох попередніх років, вільний ліміт de minimis. RWS тепер у версії 3.0 з полем «Wersja PKD»; після 31.12.2026 обов'язкова PKD2025.

## 3. Лист бухгалтеру

Готовий до копіювання. Підставити ім'я і підпис.

---

**Temat: Przejście na samodzielne prowadzenie księgowości od 01.2027 — uzgodnienia na przełom 2026/2027**

Dzień dobry,

zgodnie z ustaleniami od stycznia 2027 r. prowadzę księgowość samodzielnie, a Pan/Pani zamyka wszystkie miesiące 2026 r. i rozliczenie roczne za 2026 r. Żeby uniknąć podwójnych lub brakujących pozycji na przełomie lat, proszę o potwierdzenie kilku kwestii.

**1. Składki ZUS za grudzień 2026 r.** (płatne do 20.01.2027 r.)
Ujmuję je w kosztach i odliczeniach w miesiącu zapłaty, czyli w 2027 r. Proszę o potwierdzenie, że nie zostaną odliczone ani ujęte w KPiR za 2026 r. ani w PIT-36L za 2026 r.
W tej samej sprawie: czy składki za grudzień 2025 r., zapłacone 14.01.2026 r., zostały odliczone w 2025 r., czy w 2026 r.?

**2. Faktury kosztowe z datą wystawienia w grudniu 2026 r. i numerem KSeF nadanym w styczniu 2027 r.**
Rozumiem, że koszt trafia do KPiR za 2026 r., a VAT naliczony mogę odliczyć najwcześniej w JPK_V7M za styczeń 2027 r. (art. 86 ust. 10b pkt 1 ustawy o VAT, data otrzymania faktury w KSeF). Proszę o:
- potwierdzenie, że VAT z takich faktur nie zostanie odliczony w JPK_V7M za grudzień 2026 r.;
- listę tych faktur (numer KSeF, kontrahent, netto, VAT), żebym ujął/ujęła je w styczniu.

**3. Dane z grudnia 2026 r. do przeniesienia na 2027 r.**
Po złożeniu dokumentów za grudzień proszę o przesłanie:
- JPK_V7M za grudzień 2026 r. (XML i UPO), w tym kwoty nadwyżki VAT do przeniesienia (P_62);
- ZUS DRA za grudzień 2026 r. (składki społeczne, FP, zdrowotna);
- KPiR za grudzień 2026 r. i podsumowanie roku (przychód, koszty);
- dochodu za grudzień 2026 r. przyjętego do podstawy składki zdrowotnej za styczeń 2027 r.;
- wyliczenia zaliczki PIT za grudzień 2026 r. (płatnej do 20.01.2027 r.) albo informacji, że PIT-36L za 2026 r. zostanie złożony przed tym terminem.

**4. Roczne rozliczenie składki zdrowotnej za 2026 r.**
Składam DRA za kwiecień 2027 r. (termin 20.05.2027 r.) i w niej rozliczenie roczne za 2026 r. Proszę o:
- wyliczenie rocznej podstawy i kwoty do dopłaty albo nadpłaty, z rozbiciem na pola DRA za kwiecień;
- informację, czy i jak dochód opodatkowany IP Box (5%) wchodzi do rocznej podstawy;
- przesłanie wyliczenia do 10.05.2027 r.
Jeśli wyjdzie nadpłata, sam/sama podpiszę wniosek RZS-R w eZUS.

**5. Korekty za 2026 r.**
Czy przewiduje Pan/Pani korekty JPK_V7M, DRA albo KPiR za któryś miesiąc 2026 r.? Jeśli tak, to za które miesiące i do kiedy?

**6. Otwarte sprawy z 2026 r.**
- Faktury Anthropic za lipiec–wrzesień 2026 r.: w którym miesiącu KPiR zostaną ujęte?
- Składka zdrowotna za luty 2026 r.: skąd kwota w DRA wyższa niż 4,9% dochodu za styczeń i czy dopłata z kwietnia trafia do kosztów kwietnia?

**7. Rozliczenie roczne za 2026 r.**
Po złożeniu proszę o kopie (XML i UPO): PIT-36L z PIT/IP oraz JPK_PKPIR za 2026 r.

**8. Pełnomocnictwa**
Proponuję zostawić pełnomocnictwa (UPL-1, PEL w ZUS, uprawnienia w KSeF) do czasu złożenia ostatnich dokumentów za 2026 r. i ewentualnych korekt, a potem je odwołać (OPL-1, PEL-O, odebranie uprawnień w KSeF). Do jakiej daty będą Panu/Pani potrzebne? Proszę też o potwierdzenie, że za okresy od stycznia 2027 r. nie będzie składane nic w moim imieniu.

**9. Dane autoryzujące do JPK_V7M w 2027 r.**
Do podpisu w 2027 r. potrzebuję kwoty przychodu z zeznania za 2025 r. Którą kwotę podać, jeśli PIT-36L za 2025 r. był korygowany?

Z góry dziękuję. Jeśli wygodniej, mogę przesłać te pytania także w formie tabeli.

Pozdrawiam,
[imię i nazwisko]

---

## 4. Пробний прохід запасних шляхів (без подання)

Мета — пройти шлях до кнопки відправки й зупинитися перед нею. Жодна дія нижче нічого не подає, якщо не натискати названі кнопки відправки.

### e-mikrofirma (JPK_V7M)

Коли: перша половина січня 2027 на документах січня. Чернетка тоді ж стане справжнім запасним шляхом для 25.02.

1. urzadskarbowy.gov.pl → увійти через login.gov.pl → відкрити e-mikrofirma.
2. «Profil użytkownika» → вкладка «Rozliczenia»: обрано JPK_V7M. Перевірити дані платника.
3. Бічне меню «e-Faktury zakupu w KSeF»: список фактур, отриманих через KSeF. Застосунок підтягує лише фактури з податком більше 0.
4. Обрати одну фактуру січня → у міні-перегляді «Importuj» (або «Przenieś do listy dokumentów» під таблицею) → перевірити суму відліку → «Data księgowania»: січень 2027 → «Zapisz i przenieś». Фактура з'явиться в «Lista dokumentów» → «Faktury zakupu». Порівняти netto й VAT з тією ж фактурою у вхідних додатку.
5. Закордонна послуга (import usług): додати документ зі ставкою OO_23% (reverse charge). Перевірити, що netto й VAT потрапили і в реєстр продажу, і в реєстр закупівлі.
6. Фактура продажу, виставлена поза e-mikrofirma: додати вручну ⚠ (функцію заявлено MF, назву екрана не перевірено) і перевірити, чи підтягується номер KSeF.
7. Знайти перегляд ewidencji й deklaracji за січень ⚠ (чи є перегляд без генерації, не перевірено). Перевірити поле надвишки з попереднього місяця (P_39): має бути P_62 з грудневої JPK бухгалтера, а не значення e-mikrofirma.
8. **Зупинитися.** Не натискати «Generuj i wyślij JPK_VAT»: вона блокує період і надсилає файл (корекцію потім можна подати лише після скасування поданого). Не натискати «Wyślij plik spoza aplikacji» у «Lista JPK».
9. Записати, чого бракувало (екран, поле, документ) і скільки часу пішло.
10. Пробні документи, які не мають лишитися: «Lista dokumentów» → рядок → «Usuń z rozliczenia».

### Чернетка DRA в eZUS

Коли: з 1 лютого 2027 (січень закінчився, суми відомі), не пізніше 15.02.

1. Увійти в eZUS, роль «Płatnik».
2. «Składki i salda» → «Salda»: записати «Saldo bieżące». Вкладка «Deklaracje składek (ZUS DRA)»: відкрити DRA бухгалтера за грудень 2026 як зразок полів.
3. «Dokumenty i wiadomości» → «Dokumenty robocze» → «Utwórz nowy» → фільтр «DRA» → позначити ZUS DRA → «Utwórz dokument».
4. Заповнити за екраном «Місяць» додатка: ідентифікатор 01, період 01/2027, społeczne, FP, zdrowotna (від доходу за грудень 2026 з даних бухгалтера). Якщо працівників немає, RCA не потрібна: подається лише DRA.
5. «Edytuj» → «Sprawdź»: виправити помилки, які покаже eZUS.
6. Зберегти й закрити. **Не натискати «Szczegóły/wyślij»** і не підписувати.
7. Перевірити, що документ лежить у «Dokumenty robocze», а не у відправлених.
8. Ніколи не створювати чернетку за 12/2026 і раніше: це період бухгалтера, а випадково надіслана DRA задублює його.
9. Записати, яких полів не дав додаток (це вхід для частини 1 етапу 13).

## 5. Пункти контролю в чеклісті закриття місяця

Чекліст (`closingChecklist` у `packages/core/src/closing.ts`, екран «Закриття»):

| Пункт | Є в коді | Примітка |
|---|---|---|
| Усі документи внесено | ✅ ручний | |
| Вхідні з KSeF розібрано | ✅ ручний | Підтвердження власника, доки немає етапу 10 |
| Місяць пораховано, налаштування року, курси NBP, попередній місяць закрито | ✅ автоматичні | |
| Звірку з бухгалтером пройдено | ✅ автоматичний | Лише для місяців до `2027-01`: з січня 2027 еталона бухгалтера немає, пункт не показується |
| Сальдо e-US (PIT, VAT) без заборгованості | ✅ ручний з `2027-01` | |
| Сальдо eZUS без заборгованості | ✅ ручний з `2027-01` | |
| Виписка банку: платежі місяця списано, суми збігаються | ✅ ручний з `2027-01` | |
| DRA і JPK_V7M подано, UPO збережено | ✅ ручний з `2027-01` | Лише позначка; дати, номери й UPO — колекція `filings` (етап 12) |
| Składki, PIT, VAT сплачено | ✅ ручний з `2027-01` | Лише позначка, без дати й суми |
| Підсумки KPiR проти реєстрів VAT | ❌ | Можна рахувати автоматично |
| Валідація JPK за XSD | ❌ | Етап 11 |
| Межа періодів бухгалтера `2027-01` як константа в `packages/core` | ✅ | `OWN_BOOKS_FROM` у `closing.ts`; продукційної відправки поки немає, тож блокувати нічого не треба |

Зроблено 2026-12-21: константа `OWN_BOOKS_FROM = '2027-01'` у `packages/core/src/closing.ts`; для місяців від неї пункт звірки з бухгалтером замінено ручними пунктами «подано», «сплачено», «сальдо e-US», «сальдо eZUS», «виписка банку» (`OWN_BOOKS_CHECKS`), до неї чекліст без змін. Повторне відкриття місяця скидає ці позначки: після корекції їх треба підтвердити заново. `firestore.rules` ключі `confirmations` не перевіряють, тож правила не змінювалися. Лишаються без коду: дати й суми подань і платежів, підсумки KPiR проти реєстрів VAT, валідація XSD.

## 6. Стан деплою (перевірено 2026-12-21)

- **Вебдодаток.** `main` — це каркас з PR #2 (12.10.2026): у бандлі на GitHub Pages лише дві порожні сторінки («Рік», «Налаштування»), без Firebase, ставок 2027 і всіх екранів етапів 3–9. У `dev` 44 коміти, яких немає в `main`. Секрети `VITE_FIREBASE_*` у репозиторії є, домен github.io є серед дозволених у Firebase Auth. Реліз `dev` → `main` потрібен, якщо додатком користуватися з сайту (телефон, інший комп'ютер). Для роботи лише з локального `npm run dev` він не блокує. Робочий процес Deploy запускає всі перевірки, зокрема тести на емуляторі, а для коду з `dev` у CI вони ще не запускалися: краще зробити реліз на початку січня, а не перед 22.02.
- **`firestore.rules`.** Задеплоєна версія від 27.10.2026: блокування закритих місяців і `ksefInbox` є, правила `ksefSync` (читання власником) немає. Сервісам це не заважає. Екрану етапу 10 знадобиться `firebase deploy --only firestore:rules`.
- **Service account.** Обліковий запис сервісів (`jdg-notify`) має лише роль Cloud Datastore User, ключ створено 21.12.2026. Окремо активний ключ стандартного `firebase-adminsdk` (створено 06.11.2026, ролі ширші: Firebase Auth admin, Token Creator). Перевірити на сервері, який акаунт у `/etc/jdg-ledger/firebase-service-account.json` (`sudo jq -r .client_email …`, виводить лише адресу). Якщо там `jdg-notify`, ключ `firebase-adminsdk` від 06.11 видалити, якщо він ніде більше не потрібен.

## 7. Непідтверджене

Не знайдено в офіційному тексті або джерело старе. Перевірити на місці, перш ніж покладатися:

1. Чи JDG у e-US працює з особистого акаунта («konto osoby fizycznej»), а не з «Konto organizacji».
2. Де в e-US видно чинні UPL-1 (вкладка «Pełnomocnictwa» описана лише для подання OPL-1).
3. Способи входу в eZUS і де там видно чинні pełnomocnictwa та NRS.
4. Символ форми для VAT у «przelewie podatkowym» (VAT-7 — з документа старшого за 6 років) і формат періоду (`27M01`).
5. Чи має e-mikrofirma перегляд ewidencji/deklaracji без генерації файла; як вона підписує JPK (дані авторизації чи вхід в e-US); як зв'язується з KSeF 2.0 у 2027.
6. Кнопки «Wyślij plik spoza aplikacji» і ставка OO_23% — з архівних Q&A MF; актуальний посібник e-mikrofirma (квітень 2026) не вдалося прочитати автоматично (файл понад 10 МБ).
7. Терміни RZS-R (1 червня) і корекцій (1 липня) для розрахування за 2026: сторінка ZUS дає «1 червня» без року, решта — за циклом 2025. ZUS публікує комунікат щороку навесні.
8. Чи дозволяє eZUS створити чернетку DRA за 01/2027 до кінця січня.
9. Як дохід з IP Box входить у річну базу zdrowotnej (питання 4 до бухгалтера).

## Джерела

- e-mikrofirma і KSeF: [MF, «Środy z KSeF», moduł VIII](https://ksef.podatki.gov.pl/media/k5fhegbz/srody-z-ksef_-modul-viii-e-mikrofirma-powiazana-z-ksef-oraz-dodatkowe-funkcjonalnosci-ksef.pdf) (слайди 7–9, 26–30); [посібник e-mikrofirma, квітень 2026](https://podatki.gov.pl/media/kvdfxrjt/podr%C4%99cznik-u%C5%BCytkownika-aplikacji-e-mikrofirma-kwiecie%C5%84-2026.pdf); [архівні Q&A MF про e-mikrofirma](https://podatki-arch.mf.gov.pl/jednolity-plik-kontrolny/pytania-i-odpowiedzi/e-mikrofirma/); [брошура JPK_VAT з 1.02.2026](https://podatki.gov.pl/media/wgbkrejs/broszura-jpk_vat-z-deklaracj%C4%85-od-1-lutego-2026-r.pdf).
- Підпис JPK даними авторизації: [MF, «Jak podpisywać JPK_VAT?»](https://podatki-arch.mf.gov.pl/jednolity-plik-kontrolny/pytania-i-odpowiedzi/wysylanie-jpk-vat/jak-podpisywac-jpk_vat/).
- e-US: [Rozliczenia, Q&A](https://podatki.gov.pl/e-urzad-skarbowy/pytania-i-odpowiedzi/platnosci-i-rozliczenia); [konto osoby fizycznej](https://podatki.gov.pl/eurzad-skarbowy-zalatw-sprawy-podatkowe-online/konto-osoby-fizycznej-w-eurzedzie-skarbowym); [OPL-1](https://www.gov.pl/web/gov/odwolaj-lub-zmien-pelnomocnictwo-do-podpisywania-elektronicznej-deklaracji-podatkowej).
- Mikrorachunek і PIT: [biznes.gov.pl, mikrorachunek](https://www.biznes.gov.pl/pl/portal/00247); [podatki.gov.pl, podatek liniowy](https://podatki.gov.pl/podatki-firmowe/pit/informacje-podstawowe/co-jest-opodatkowane/opodatkowanie-podatkiem-liniowym).
- ZUS: [терміни сплати](https://www.biznes.gov.pl/pl/portal/00277); [«Składki i salda»](https://www.zus.pl/portal/pomoc/kpl0009.html); [створення документа в eZUS](https://www.zus.pl/portal/pomoc/tworzenie_dokumentu.html); [RZS-R](https://www.zus.pl/portal/pomoc/wniosek_RZS_R.html); [річне розрахування за 2025](https://www.zus.pl/en/-/roczne-rozliczenie-sk%C5%82adki-zdrowotnej-za-2025-r.); [wakacje składkowe](https://www.zus.pl/en/-/zwolnienie-z-op%C5%82acania-sk%C5%82adek-zus-wakacje-sk%C5%82adkowe); [RWS наприкінці 2026](https://psz.zus.pl/pl/web/guest/-/zus-ostatnie-dni-na-z%C5%82o%C5%BCenie-wniosku-o-wakacje-sk%C5%82adkowe-w-2026-r.); [відкликання pełnomocnictwa, PEL-O](https://www.zus.pl/en/baza-wiedzy/katalog-uslug/odwolanie-pelnomocnictwa).
- KSeF: [Q&A KSeF 2.0, uprawnienia](https://ksef.podatki.gov.pl/pytania-i-odpowiedzi-ksef-20/?category=Uprawnienia+i+autoryzacja); [посібник Aplikacji Podatnika KSeF 2.0](https://ksef.podatki.gov.pl/media/qocjn3ai/podrecznik-uzytkownika-aplikacji-podatnika-ksef-20_06082026.pdf).
