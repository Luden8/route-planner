# Handoff: планировщик маршрутов (16.12.2026)

Новую сессию начните так: «Прочитай docs/HANDOFF.md и продолжай».

## Состояние

- Приоритет остановки влияет на **Re-Optimize** (UC-12.10, `domain/math.go`, `domain/optimize.go`; тест в `optimize_test.go`, e2e в `stops.e2e.ts`). Заодно исправлена дата создания в фильтре периода: она бралась по UTC, а «Today» по часам диспетчера (между 00:00 и 01:00 по Риму тест UC-03.11 падал).
- **Reverse Entire Route (UC-12.11–12.13)**: `Route.ReverseEntire` (`domain/rules.go`) = `MakeStart(последняя)` + разворот хвоста; у кругового маршрута это обычный `Reverse`; `POST /routes/{id}/reverse-entire`; пункт в меню Route (`reverseEntireBlocker` в `entities/route/model/rules.ts`). Массового варианта нет.
- **Правила времени обслуживания (UC-57)**: `domain/servicetime.go` (`ServiceRule`, `QuantityRange`, `Directory.ServiceSeconds`, `Route.ApplyServiceRules`, `Directory.ServiceSecondsFor`), правила лежат в документе справочника; в `usecase.arrive` (файл; адресная книга и заказы не трогаются) время считается там, где оно не указано; `Tx.Directory()` — чтение справочника внутри транзакции (мимо неё `memory` зависает на замке). `POST/PUT/DELETE /service-rules`, `POST /routes/{id}/service-rules`; страница `#/service-rules` (`pages/service-rules`), пункт Route → Apply Service Time Rules; в импорте колонка Service Type. e2e `service-rules.e2e.ts` после каждого теста удаляет все правила.
- **Шаблоны маршрутов (UC-59)**: шаблон — обычный маршрут с `Route.Recurrence` (правила, исключения, `AdvanceDays`, `Generated`); `domain/template.go` (`Runs`, `Upcoming`, `Due`, `Made`, `Validate`), `usecase/templates.go` (`CreateTemplate`, `SetRecurrence`, `MakeFromTemplate`, `MakeScheduled`), фон в `cmd/api/main.go` каждые 10 минут. `Repository.List` теперь НЕ отдаёт шаблоны, они в `Templates` (postgres `doc->'recurrence' IS NULL`); созданный маршрут несёт `TemplateID`. Фронт: `store.routes` без шаблонов, `store.templates`, `store.find(id)` для редактора; страница `#/templates`, `features/manage-templates/ScheduleDialog`, пункт «Create Route Template». Тесты `template_test.go`, `api_test.go` (`templates`), e2e `templates.e2e.ts`. `Upcoming` в ответе считается по `time.Now()` в `mapping.go`. Правка шаблона (UC-59.8): `save` в `usecase/routes.go` вызывает `followTemplate` (`usecase/templates.go`), если у шаблона изменилась работа (`Route.SameWork`); обновляются маршруты из `Tx.MadeFrom`, которые `Route.Follows` (дата не раньше сегодня, Planned, без замка, отправки и отметок); `Route.TakeFrom` копирует остановки (новые id), настройки, назначения.
- **Сообщения водителю (UC-60)**: `domain/messages.go` (`Message`, `Route.SendMessage`: нет водителя, шаблон, пусто, больше 1000 знаков — отказ; хранится 50; событие вида `voice`), `usecase.SendMessage`, `POST /routes/{id}/messages`, `Route.Messages` (в postgres часть документа; `Copy` очищает). Фронт: `features/message-driver` (окно «Message the Driver», кнопка в `RouteHeader`), фильтр в `ActivityFeed`, блок `pages/driver/ui/Messages.tsx` (отметка прочитанного в `localStorage` `heard:<routeId>`, чтение вслух через `speechSynthesis`). Тесты `messages_test.go`, `api_test.go` (`messages`), e2e `messages.e2e.ts`.
- **Порядок посещений и оповещения (UC-61)**: `domain/sequence.go` (`Route.CheckSequence`, `Route.Adherence`, `DriverAlerts`, `Directory.SetAlerts`, `Route.Alerts`, `Destination.OutOfSequence`); вызывается только из `usecase.DriverVisit` (отметка диспетчера ничего не говорит). Событие вида `sequence` пишется всегда, оповещение водителю (`Route.Alerts`, не чаще раза в час для низкой доли, `AdherenceAlertAt`) только при `Directory.Alerts.Voice`. `PUT /directory/alerts`; фронт: `pages/team/ui/DriverAlerts.tsx`, блок `Alerts` в `pages/driver/ui/Messages.tsx` (общий `Notices`), метка «Out of sequence» в `StopList`. Тесты `sequence_test.go`, `auth_test.go` (`TestDriverAlertsAboutTheOrderOfVisits`), e2e `alerts.e2e.ts`.
- **Панель назначений (UC-62)**: только фронт. `entities/route/model/assignment.ts` (`daysOf`, `assignBlocker` поверх `editBlocker`, `routesOfDay`, `proposeAssignments`; тест `assignment.test.ts`), страница `pages/assignments` (`#/assignments`, ссылка «Assignments» в списке), меню маршрута из `features/manage-routes/useRouteMenu`. Назначение — `store.update(id, {driver|vehicle|facility})`. e2e `assignments.e2e.ts` (UC-62.6 работает на днях через 400 дней вперёд и удаляет свои маршруты, чтобы Auto Assign не тронул чужие).
- **Геозоны (UC-64)**: `domain/geofence.go` (`Geofence` клиента, `Geofences` команды в `Directory`, `Route.DetectVisits`: первое достаточно долгое пребывание в геозоне даёт приезд, выезд — отъезд; время, отмеченное водителем, не меняется, статус визита не трогается); `usecase/geofences.go` (`detectVisits` после каждого `AddTrack` и `DriverTrack`; ошибки не возвращаются: положения уже записаны); `PUT /directory/geofences`; у `Contact` поле `geofence`; фронт: блок «Geofences» на `#/team`, `features/draw-areas/ui/GeofenceEditor.tsx` через слот `geofence` в `ContactDrawer` (сущность не может брать фичу). e2e `geofences.e2e.ts`. Если порт 5183 занят чужой программой, `E2E_WEB_PORT=5193 pnpm exec playwright test`.
- **Панель аналитики (UC-65)**: считается на странице по `GET /routes`, сервер не менялся. Модель `entities/route/model/insights.ts` (отрезки времени, `figuresOf` — все числа группы маршрутов, столбцы `INSIGHT_SECTIONS` с подсказками и цветом отклонения, `rowsOf`, `insightRoutes`, `slaOf` через оценку из UC-63); страница `pages/insights` (`InsightsPage`, виртуальная таблица `InsightsTable`); окно выбора столбцов `features/choose-metrics` стало общим (`sections`, ключ памяти `insights-layout`). `drivenTime` в `metrics.ts` даёт план и факт пройденной части. Формулы выбраны нами (в статье их почти нет), список в USE_CASES. e2e `insights.e2e.ts`.
- **Центр инцидентов (UC-66)**: сервер не менялся. Модель `entities/route/model/incidents.ts` (`incidentsOf` — превышение скорости, резкое торможение и разгон, простой вдали от остановок по положениям водителя; правила `IncidentRules` и их границы; `filterIncidents`, `groupIncidents`, `positionAt`, `replayWindow`, `replayRate`); `useTrackSet.ts` читает положения многих маршрутов по 8 за раз. Страница `pages/incidents` (`IncidentsPage`, `Replay` — окно повтора с картой, `RulesDialog`, правила в памяти браузера `incident-rules`). Ссылка повтора `#/incidents?replay=<маршрут>:<тип>:<секунда>` (разбирает `Dispatcher`); `MapHandle.center` добавлен для камеры Follow. Пороги наши (статья их не называет). e2e `incidents.e2e.ts`.
- **Уведомления клиентам (UC-67)**: сервер менялся. Домен `server/internal/domain/notify.go`: `Notifications` (шаблоны и часы) в `Directory`, `Route.Notifications` (история, до 200), `Route.triggers` находит по разнице двух состояний маршрута, какие сообщения вызваны (`Notify`, `HasNotifications`), `Directory.SetNotifications` проверяет сообщения; в `usecase.save` вызывается до `Record`, справочник читается через `tx.Directory()` (через `repo.Directory` адаптер памяти зависает на своём замке). Хранение: `notificationsDoc` в `postgres/directory.go`, `notificationDoc` в `postgres/doc.go`. API: `PUT /directory/notifications`, `GET /notifications`. Отправки наружу нет: `Route.Notify` — единственное место, куда подключать провайдера. Клиент: `entities/route/model/notifications.ts` (названия, переменные), `pages/notifications` (`Templates`, `History`). e2e `notifications.e2e.ts`, Go-тесты `notify_test.go` и `notifications` в `api_test.go`.
- **Страница заказа для клиента (UC-68)**: сервер менялся. Домен `server/internal/domain/portal.go`: `TrackingPage` (настройки, `Directory.SetTrackingPage` проверяет), `Route.FindStop` (номер без учёта регистра), `Route.TrackStatus`, `Route.Portal` (что видно о остановке: прячет адрес и детали по часам, водитель на карте по близости, плановое или предсказанное время). Поиск маршрута по номеру — `Repository.Tracked` (postgres: `jsonb_array_elements`, самый новый по дате), `usecase/portal.go` (`Tracked`, `TrackedPhoto`). API без входа: `GET /track/{number}`, `GET /track/{number}/photos/{id}` (в `auth.go` `open` и в `auth_test.go` список открытых путей); `PUT /directory/tracking-page`. Клиент: `pages/tracking` (открыта в `app/main.tsx` до входа), `entities/route/model/tracking.ts`, вкладка **Tracking Page** в `pages/notifications/ui/TrackingSettings.tsx`, ссылка в `DestinationPanel`. e2e `order-tracking.e2e.ts`, Go-тесты `portal_test.go` и `TestTheTrackingPageIsOpenAndGivesOnlyWhatIsChosen`.
- **Оценка доставки (UC-69)**: сервер менялся. `domain/survey.go`: `Rating` на `Destination.Rating` (одна на остановку, новая заменяет, только у `Done`), `Survey` в `Directory` (вопрос, логотип, цвет), `Route.Rate`, функция `link`. `TrackingPage.BaseURL` нужен ссылкам: `Route.Notify` теперь получает `base` отдельным параметром, переменные `tracking_link` и `driver_rating_short_link`. `usecase/survey.go` (`RatingPage`, `Rate` через `change`, `Ratings`). API: `GET, PUT /track/{number}/survey` без входа, `PUT /directory/survey`, `GET /ratings`. Клиент: `pages/rating` (открыта в `app/main.tsx` до входа), `pages/ratings` (дашборд и `SurveyDialog`), `entities/route/model/ratings.ts`. e2e `ratings.e2e.ts`, Go-тесты `survey_test.go` и `TestACustomerRatesTheDeliveryAndTheOfficeReadsIt`.
- **Панель операций (UC-63)**: сервер отдаёт только `GET /activity` (`usecase.Activity`, `Event.Priority()` в `domain/events.go`); цифры считает фронт в `entities/route/model/operations.ts` (`healthOf`, `dueStops`, `unhealthy`, `countStops`; тест `operations.test.ts`), страница `pages/operations` (`#/operations`, опрос раз в 10 с). «Положено» определено в `dueStops` (отмечено, прошлый день или по плану уже доехали). Оценка: 50/25/25, цифра без данных отдаёт вес остальным (у маршрута со всеми неудавшимися остановками оценка 33). e2e `operations.e2e.ts` берёт свой склад на каждый тест, чтобы цифры были только его.
- **Веса оптимизации (UC-16.21)**: `Settings.PriorityDistance/Travel/Wait` (0–100), `domain/priorities.go` (`tuned`, `weigh`); без окон они задают цену отрезка в `shortest`, с окнами `score.weighted` сравнивается после `delay` и перед длительностью; все три 0 — как раньше (по `DirectionsBias`). Поля обязательные в openapi `Settings`, в `settingsDoc`; три ползунка в `SettingsDrawer`. Тесты `priorities_test.go`, e2e UC-16.21.
- **Группировка адресов (UC-58)**: `Settings.BundleBy` (`none|address|coordinates`), `BundleFirstSeconds`, `BundleNextSeconds`; `domain/bundle.go` (`BundleGroups`, `bundleRoles`: первая остановка пачки по порядку маршрута — «первая», остальные — «следующие»), `serviceMin(stop, role)` в `math.go`, тот же расчёт в `search.score` (`optimize.go`) и в `buildSchedule` (`math.ts`, `bundleGroups`); поля в openapi `Settings` (обязательные), `settingsDoc`, `mapping.go` (`none` ↔ пустая строка); значок «Bundle of N» в `StopList`, блок **Bundling** в `SettingsDrawer`. Тесты `bundle_test.go`, `math.test.ts`, e2e `bundling.e2e.ts`.
- **Многодневные маршруты (UC-27.7–27.9, 34.14, 39.8)**: окно `TimeWindow{From,To}` — минуты от полуночи даты маршрута, теперь до `MaxWindowDays`=7 дней (`domain/visits.go`); расписание и оптимизация уже считали в абсолютных минутах, поэтому ночное ожидание получилось само. Паузы до `MaxBreakMinutes`=16 ч. Фронт: `formatDayTime`/`dayOf` (`shared/lib/format.ts`), выбор дня в `TimeWindows.tsx` (подписи `Day of window N start|end`, чтобы не пересекаться с `Window N from`), `Day 1 9am` в файле (`parseDayTime`).
- **Профили оптимизации (UC-56)**: `Directory.Profiles` и `DefaultProfile` (`domain/profile.go`, хранятся в документе справочника); `POST /profiles`, `PUT /profiles/{name}`, `PUT …/default`, `DELETE`; `profile` в `POST /routes` и `POST /plans`; маршрут получает копию настроек (`Profile.Start`). Страница `#/profiles` (`pages/profiles`) правит профиль теми же настройками, что маршрут: `SettingsDrawer` с `prefix` показывает профиль как маршрут без остановок (`profileAsRoute`). Поле Optimization Profile есть в импорте и в **Plan New Route** (`RouteDialog`, UC-56.9–56.10). В e2e профили общие на всю базу, поэтому `profiles.e2e.ts` после каждого теста удаляет все.
- **Навыки и атрибуты (UC-55)**: у остановки `skills`; у водителя навыки в `Directory.Skills` (`PUT /directory/drivers/{name}/skills`), у машины `Vehicle.Attributes` (тот же вызов для `vehicles`); `domain/skills.go`. Раскладка: `Job.Skills` и `Cart.Skills` (навыки водителя плюс атрибуты машины), VROOM получает `skills` целыми числами (`adapter/vroom`), причина «No driver and vehicle together have: …» в `Problem.WhyLeft`. Файл: колонка Required Skills; страница Team: поля навыков и колонка Attributes. Проверено: e2e 387 из 387.
- **Время до и после рейса (UC-16.19–16.20)**: `settings.preTripMinutes`, `postTripMinutes` (0–720); `BuildSchedule` (Go) и `buildSchedule` (TS) сдвигают отъезд со старта и удлиняют маршрут, `search.score` считает так же.
- **Гибкое начало (UC-16.13–16.18)**: в настройках маршрута `flexibleStart`, `startEarliest`, `startLatest`; `Route.optimize()` (`domain/flexible.go`) пробует время выезда с шагом 5 минут (не больше 100 вариантов), для каждого оптимизирует порядок и берёт лучший по тому же счёту (опоздавших, минут опоздания, приоритет, длительность, путь); при равенстве — раньше. Без окон — самое раннее. Тесты `flexible_test.go`, e2e в `route.e2e.ts`.
- **Приём и доставка (UC-54)**: у остановки `pair`; оптимизатор ставит забор перед доставкой (`domain/pairs.go`), раскладка отдаёт пары VROOM как shipments, импорт понимает колонки Pickup и Dropoff. Проверено: e2e 350 из 350, Go на PostgreSQL и VROOM, 79 тестов фронта.
- **Несколько складов (UC-45.7–45.10)**: в раскладке по водителям `POST /plans` принимает `depots` и у машины `depot`; у `Problem` теперь `Depots`, у `Cart` — `Depot`; маршрут начинается со своего склада. Проверено: e2e 344 из 344, Go на PostgreSQL и VROOM, 76 тестов фронта.
- **Зоны объезда (UC-53)**: территория с признаком `avoid`, `settings.avoidZones` у маршрута; **Re-Optimize** (один и массовый) выносит остановки из зон в маршрут «<имя> Unrouted»; ответ `POST /routes/{id}/optimize` теперь массив. Общее рисование областей вынесено в `features/draw-areas`. Проверено: e2e 340 из 340, Go на PostgreSQL и VROOM, 76 тестов фронта.
- В локальном репозитории есть ветка `backup/before-scrub`: копия истории до удаления подписей. Никогда не отправлялась, в ней старые подписи. Удалить можно, когда владелец скажет; отправлять нельзя.
Свой планировщик маршрутов по образцу Route4Me. Работает весь цикл: CSV с адресами → поиск адресов → раскладка по водителям → отправка → водитель на телефоне отмечает визиты → диспетчер видит это на карте.

- Ветка `route-planner` отправлена в https://github.com/Luden8/route-planner, репозиторий **публичный** с 09.12.2026 (в `main` этой работы нет). В сообщения коммитов не добавлять строки `Co-Authored-By` и подобные подписи. Ходить туда под `Luden8`: это настроено в `.git/config`.
- **Отправлять только ветку по имени, не `git push --mirror`**: в `refs/orca/checkpoints` лежат снимки с `references/` и `frontend-dump/`.
- На 25.12.2026 прошли: e2e 486 из 486, 147 тестов фронта, Go с PostgreSQL и настоящим VROOM, сборка.
- Есть экран **Live** (UC-48): все водители в пути на одной карте.
- Откуда начинаются новые маршруты, задаётся в **Team** (UC-49); владелец свой адрес ещё не задал.
- Новый адрес в панели остановки переносит точку, если место одно; иначе предлагает варианты (UC-14.11–14.13).
- Водитель прикладывает фото и подпись, без связи они ждут на телефоне; в офисе они в панели остановки (UC-50). Остановку со снимками нельзя удалить или перенести, пока они не удалены.
- Есть **Address Book** (UC-33): список и карта клиентов, загрузка из CSV, маршрут из выбранных, вставка в лучший маршрут, выбор клиента в **Insert Address**. Остановка — копия клиента с `contactId`.
- Есть **Orders** (UC-51, `#/orders`): список заказов по состояниям и дням, создание, правка, загрузка из CSV, **Plan New Route**, вставка в лучший маршрут, перенос на другой день, отмена, удаление. Статус заказа не хранится, а считается по маршрутам (`domain/order.go`); остановка — копия заказа с `orderId`. Нет: карты заказов, территорий, групп заказов, истории, части статусов.
- Есть **Territories** (UC-52, `#/territories`): области на карте (многоугольник, прямоугольник, круг, или из KML), у каждой видно, сколько в ней заказов под планирование и клиентов; маршрут из заказов или клиентов территории, общий или по маршруту на территорию; фильтр по территории в заказах и адресной книге. Территория хранит имя, цвет и форму; что в ней лежит, считается по координатам в браузере (`entities/route/model/territories.ts`). Форма не правится. Нет: трёх видов территорий, выгрузки KML, профилей оптимизации, зон объезда, регионов.
- Контейнеры базы, дорог, поиска адресов и решателя запущены; API и фронт остановлены.
- Приложение на демо-базе запускалось, пароль `admin` — в `data/admin-password.txt`. На настоящем телефоне ничего не проверялось.
- 08.12.2026 проверено в Safari симулятора (iOS 26.4) через `phone.sh` на `127.0.0.1` и отдельной базе: сертификат из хранилища iOS, вход водителя, старт, открытие и отметки без сервера, их отправка после. Там же прогнан CSV из 20 настоящих адресов Хьюстона; три найденных дефекта поиска исправлены (UC-34.13, квартиры и дороги `FM`).
- Там же фото и подпись: сжатие и отправка; снимок без сервера пережил перезагрузку страницы и ушёл после. Снимок и росчерк подставлялись скриптом: камеру и рисование пальцем не проверяли.

## Что дальше

**Упаковка для сервера готова** (инструкция — `docs/SERVER.md`), на настоящий сервер не выкладывалась.

1. Владелец сам проверяет телефон: `./scripts/phone.sh`, особенно iPhone, установку сертификата и местоположение.
2. Выкладка: от владельца нужны сервер и домен; на сервер — только после явного «да».
3. Репозиторий есть; следующие коммиты и отправка — по просьбе.

Что в упаковке: `Dockerfile`, `compose.prod.yaml`, `deploy/` (Caddy, копии базы), `scripts/server.sh`, `scripts/restore.sh`. За Caddy API работает с `BEHIND_PROXY=1`: cookie с `Secure`, адрес посетителя из `X-Forwarded-For`. Проверено на этом компьютере с `DOMAIN=localhost`: запуск, повторный запуск, пустая база в браузере, восстановление из копии. Не проверено: настоящий домен и сертификат, Linux, импорт адресов в серверном compose, память 4 ГБ.

`server.sh` на компьютере разработчика не запускать: его `.env` перенаправил бы `dev.sh` на серверный compose (на macOS скрипт сам отказывается).

Сейчас цель — воспроизвести продукт. Хранение снимков на диске отложено (`docs/SERVER.md`, «Копии базы»).

Полный список того, чего нет, по разделам справки: `docs/ROADMAP.md` (14.12.2026). Дальше по желанию: аналитика; фоновое отслеживание водителя; фильтры и метрики на сервере (`GET /routes` отдаёт всё: 1,1 МБ в gzip, 9 МБ без сжатия). Мелочи из чек-листа и справки — в конце `docs/CHECKLIST.md`.

## Запуск и проверка

```sh
./scripts/dev.sh        # всё сразу: http://localhost:5173 (не 127.0.0.1)
./scripts/drive.sh      # эмулятор водителей (-route r5 -speed 300 -fail 0.1)
./scripts/phone.sh      # телефонам в той же Wi-Fi: https, порт 8765
```

- Вход: `admin`, пароль в `data/admin-password.txt` (пишется, когда в базе нет учётных записей). Забыт — `docker compose exec db psql -U routes -c 'DELETE FROM users'` и перезапуск API. Водителям вход заводят в **Team → Accounts**.
- Дороги и поиск адресов ставятся один раз: `./scripts/roads.sh` (730 МБ, около 20 минут), `./scripts/geocoder.sh` (1,9 ГБ, около 40 минут, 1,8 ГБ в томе Docker). Здесь уже установлены.
- Проверка: `cd web && pnpm test && pnpm build && pnpm e2e`; `cd server && go vet ./... && go test ./...`.
- Go на настоящих PostgreSQL и VROOM: `SOLVER_URL=http://127.0.0.1:54382 TEST_DATABASE_URL='postgres://routes:routes@127.0.0.1:54329/routes_test?sslmode=disable' go test ./...`.
- `pnpm e2e` (5–10 минут) нужен только Docker: сам поднимает API на 8181 с чистой базой `routes_e2e` и Vite на 5183, демо-базу не трогает.
- Демо-база `routes` — владельца, не стирать без просьбы. Пересоздать: `docker compose exec db psql -U routes -d postgres -c 'DROP DATABASE routes WITH (FORCE)' -c 'CREATE DATABASE routes'` (API остановить). `docker compose down -v` сотрёт и базу поиска адресов. Другое число маршрутов: `SEED_ROUTES=N` на пустой базе.

**Порты чужих проектов на этой машине.** 8080, 8081 и 8443 заняты контейнерами других проектов; их не останавливать. Наш API всё равно может встать на `127.0.0.1:8080`, но если он не запущен, запросы фронта и `drive.sh` (вместе с паролем) уйдут в чужой контейнер. Надёжнее: `ADDR=127.0.0.1:8099 API_URL=http://127.0.0.1:8099 ./scripts/dev.sh`, `./scripts/drive.sh -api http://127.0.0.1:8099`. Набор чужих контейнеров меняется: перед запуском проверить `docker ps`.

## Требования владельца

- Tailwind CSS везде (исключение: штатный CSS MapLibre).
- Виртуальный скролл на 1010 записей, с группировкой и без; хедер и футер группы прилипают и **не дёргаются**.
- Свой API, backend на **Go**, **чистая архитектура**.
- Фронт по **Feature-Sliced Design**.
- Строгие правила (замок, отправка, удаление остановок). Позже он попросил следовать их справке, и замок стал мягче, а отправка перестала блокировать — об этом ему сказано.
- Выдуманное там, где не видно поведения, допустимо; подтверждать это он не обязан.
- Отчёты и вид не «душные»: коротко и по делу, по-русски, без двусмысленностей.
- Каждый сценарий `docs/USE_CASES.md` пронумерован и покрыт e2e с тем же номером.

## Границы

- Коммит — только по просьбе; автор и подпись — как в прежних коммитах.
- `references/` и `frontend-dump/` содержат материалы Route4Me: не коммитить и не публиковать. В `web/` не брать их название, логотип и иконки.
- Не перебирать их серверы и не обходить Cloudflare Access. Читать публичную справку можно.
- Ничего не выкладывать наружу и не открывать в сеть без явного «да».
- `data/` (не в git): карта, адресные данные, пароль admin, ключи `data/tls/`.

## Как добавлять поведение

Сценарий в `USE_CASES.md`, тест `test('UC-XX.N …')` в `web/e2e/`; соответствие проверяет `web/src/app/useCases.test.ts`. Занятые будущие даты в тестах: UC-25 и UC-39 считают открытые маршруты своей даты. e2e уже вошли под `admin` (`e2e/auth.ts`, `login.ts`).

## Устройство

Контракт — `api/openapi.yaml`, префикс `/api/v1`. После правки: `cd server && go tool oapi-codegen -config oapi-codegen.yaml ../api/openapi.yaml`.

### Backend (`server/`), зависимости только внутрь

| Слой | Что | Может импортировать |
|------|-----|---------------------|
| `internal/domain` | модель, правила, расписание, оптимизация | только стандартную библиотеку |
| `internal/usecase` | сценарии и порты (`Repository`, `AccountStore`, `Router`, `Geocoder`, `Solver`) | `domain` |
| `internal/adapter/httpapi` | HTTP, права, проверка по OpenAPI, DTO | внутренние слои |
| `internal/adapter/postgres`, `memory` | хранилище | внутренние слои |
| `internal/adapter/osrm`, `nominatim`, `vroom` | дороги, поиск адресов, раскладка | внутренние слои |
| `internal/demo`, `cmd/api`, `cmd/drive` | демо-данные, сборка приложения, эмулятор | всё |

Границы `domain` и `usecase` проверяет `internal/architecture_test.go`. Маршрут хранится одним JSON-документом, изменение блокирует его строку.

- **Права** (`httpapi/auth.go`, по шаблону пути): `/auth` и `/shared` открыты, `/driver` для водителей, всё остальное только диспетчеру — новый эндпоинт закрыт сам. `auth_test.go` перебирает все операции контракта.
- Водитель получает `Route.ForDriver()` (без денег и контракта); чужой или неотправленный маршрут для него — 404. Публичная ссылка отдаёт `Route.Public()`.
- Пароли — PBKDF2-SHA256, в базе только хеш токена сессии; пять ошибок — пауза пять минут (счётчик в памяти).
- Снимки — таблица `pictures` (JPEG/PNG до 2 МБ), в документе маршрута только ссылки (`domain/proof.go`). На телефоне очередь в `localStorage`, сами картинки в IndexedDB.
- История — 100 событий в документе маршрута (разница «было — стало», `domain/events.go`); GPS — таблица `tracks`.
- Дороги (`ROUTER_URL`): участки хранятся в маршруте, спрашиваются только новые. Точка дальше 1 км от дороги — вне карты, там оценка по прямой.
- Поиск адресов (`GEOCODER_URL`): почтовый «Houston» часто не совпадает с картой, поэтому адаптер переспрашивает с индексом и без города. «Приблизительно» — точка на улице, может быть в километрах от дома. На 19 настоящих адресах: 13 точных, 6 приблизительных.
- Раскладка (`SOLVER_URL`): расстояния считает API и отдаёт VROOM матрицей. «Поровну» не оставляет за бортом больше, чем без него. Перерывы не учитываются.
- Оптимизация 200 остановок с окнами — около 5 секунд.
- `GET /live` — начатые и приостановленные маршруты со вчерашнего дня и последняя позиция каждого; «когда видели» считается по времени приёма (`tracks.received`, у старых строк пусто).
- Эмулятор ходит в обычный API.

### Frontend (`web/src/`), Feature-Sliced Design

`app → pages → widgets → features → entities → shared`: импорт только вниз, чужой срез только через `index.ts`. Проверяет `app/architecture.test.ts`.

- Состояние, правила, метрики и вызовы API маршрутов — `entities/route`; вход и учётные записи — `entities/session`. Карта общая: `shared/map`.
- `app/main.tsx` выбирает по роли: форма входа, страница водителя (`pages/driver`, без карты, лёгкая) или офис (`app/Dispatcher.tsx`, грузится отдельно).
- Диспетчер: изменение видно сразу, запросы идут по очереди; при отказе сервера причина и перечитывание. Водитель: отметки ждут в очереди на телефоне (`model/outbox.ts`).

### Дважды одно и то же

Правила и расчёты есть в Go и в TypeScript. Менять вместе: `domain/rules.go` и `model/rules.ts`, `domain/math.go` и `model/math.ts`. Только в Go: учёт окон при оптимизации.

`server/internal/demo/testdata/parity.json` снят с TypeScript и проверяет Go. После правки расчётов или тестовых данных переснять: создать `web/src/entities/route/model/zz_dump.test.ts`, выполнить `pnpm exec vitest run zz_dump`, удалить файл.

```ts
import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { createMockRoutes } from '../testing'
import { buildSchedule } from './math'
it('dumps the parity fixture', () => {
  const cases = [25, 60].map((total) => {
    const routes = createMockRoutes('2026-12-07', total)
    return { today: '2026-12-07', total, routes, schedules: routes.map(buildSchedule) }
  })
  writeFileSync(new URL('../../../../../server/internal/demo/testdata/parity.json', import.meta.url), JSON.stringify(cases))
})
```

## Грабли

- Тип-чек только `pnpm exec tsc --noEmit`: `tsc -b` складывает `.js` рядом с исходниками.
- Прилипание групп — только CSS (из JavaScript дёргается). Внутри `<table>` одна группа не выталкивает другую, поэтому таблица на `div` с ARIA-ролями. Высоты строк точные (40, 36, 44). Контейнеру нужен `relative`.
- Колонки по умолчанию должны помещаться в 1390 px. Подписи группы и итогов прилипают вбок, только если ячейка шире подписи.
- В стиле карты есть свой спрайт `arrow`: наш — `route-arrow`. MapLibre 6 требует `setWorkerUrl` с `?worker&url`.
- Класс `inputClass` растягивается на всю ширину: ширину задавать обёрткой.
- macOS `tar` кладёт в архив служебные файлы `._*`: нужен `COPYFILE_DISABLE=1`.

Проверки в браузере (Playwright):
- `page.goto` на тот же адрес с `#` не перезагружает: есть `visit()` в `fixtures.ts`.
- Меню закрывается при прокрутке, поэтому строку сначала ставят в середину (`rowMenu`).
- Не редактировать `web/src` во время `pnpm e2e`.
- Service worker (`web/public/sw.js`) включается только в боевой сборке; e2e открывают её на порту API (8181), `api.sh` сам собирает `web/dist`.
- `request` в тестах ходит в API напрямую: прокси Vite придерживал примерно один запрос из двухсот этого клиента (браузера это не касается).
- Не запускать `tsc -b`: кладёт `.js` рядом с исходниками, и Vite берёт их вместо `.ts`. Типы — `pnpm exec tsc --noEmit`.
- Safari симулятора управляется через `safaridriver` (`platformName: iOS`): клик и ввод WebDriver не доходят, нужен JS; каждая сессия — с пустым хранилищем.
- Отдельная база для проверок: задать `ADMIN_PASSWORD`, иначе перезапишется `data/admin-password.txt`.
- `networkidle` на редакторе не наступает. После прогонов удалять `.playwright-mcp/`.
- При большой нагрузке на машину (соседние проекты) отдельные тесты не укладываются в 5 секунд: сначала проверить `uptime`.

## Не проверено

- Настоящий телефон: установка сертификата через настройки, отправка местоположения из Safari (в симуляторе не нажать запрос iOS для сайта), настоящая потеря сети, погашенный экран. Android.
- Настоящий файл адресов владельца.
- Фото с камеры и подпись пальцем на настоящем телефоне.
- Маленькие окна офиса (проверялось 1440×900), Firefox.
- Перетаскивание настоящей мышью, печать манифеста.

## Откуда проект

Задача началась с попытки восстановить фронт по бандлам `go.route4me.com/login`. Исходников там нет, бандлы кабинета в скачанном не упоминаются. Поэтому пишем **свою реализацию** по скриншотам публичной справки, документации API (https://route4me.io/docs/) и JSON-схемам (`references/schemas/`, коммит `af8c169`, файла лицензии нет). Что сверено со справкой и что придумано — в конце `docs/USE_CASES.md`.
