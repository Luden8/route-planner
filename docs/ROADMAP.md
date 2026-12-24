# Чего ещё нет в продукте

Составлено 14.12.2026 по оглавлению публичной справки https://support.route4me.com/ (около 330 статей в `post-sitemap.xml`) и по тому, что уже есть в `docs/USE_CASES.md` и `docs/CHECKLIST.md`.

**Как читать.** Названия статей прочитаны, сами статьи нет: статус «нет» поставлен по названию и по нашим сценариям. Знак «?» значит, что часть, возможно, уже есть. Перед началом работы над пунктом прочитать его статьи и записать сценарии в `USE_CASES.md` (по статье на сценарий, у каждого свой номер и e2e-тест).

Около 90 статей не относятся к продукту: установка и подписки мобильных приложений, оплата, Route4Trucks, решение проблем, обучение и онбординг, баг-баунти, ROI-калькулятор. Их здесь нет.

## Уже есть

Список маршрутов, редактор, карта, таймлайн, замок, объединение, копия, массовые действия; раскладка по водителям, перерывы, динамическая вставка; адресная книга (UC-33), заказы (UC-51), территории (UC-52); страница водителя на телефоне, без связи, фото и подпись, отслеживание, Live; общая ссылка, манифест, CSV; команда, экипажи, роли диспетчера и водителя.

## Чего нет

Порядок — по пользе для воспроизведения продукта. В скобках — слова из названий статей справки.

### 1. Ограничения и настройки оптимизации
- ~~Приоритет остановок (priority-constraint)~~ сделан 14.12.2026 (UC-12.10). Не сделано: шкала до 65 535 и включение ограничения отдельной настройкой; у нас число от 0, без верхней границы.
- ~~Зоны объезда (avoidance-zones-constraint)~~ сделаны 15.12.2026 (UC-53). Не сделано: дороги не огибают зону (OSRM этого не умеет), зоны в профиле оптимизации, оповещение в приложении водителя.
- Максимальное расстояние между остановками (maximum-distance-between-destinations): не делаем. Статья (прочитана 17.12.2026) не называет ни настройки, ни единиц, ни что будет с остановкой за пределом; включают через поддержку, а предел на весь маршрут — отдельное платное дополнение.
- ~~Группировка близких адресов (destination-bundling)~~ сделана 17.12.2026 (UC-58): один адрес или одна точка, время первой и остальных остановок пачки, в профиле. Не сделано: группа по ID, слияние в одну остановку, закрытие пачки целиком, значок пачки на карте и в приложении водителя, подряд в оптимизации. Умные зоны (smart-zones-routing) не сделаны.
- ~~Несколько складов (planning-routes-with-multiple-depots)~~ сделаны 16.12.2026 (UC-45.7–45.10), в раскладке по водителям. Не сделано: **Max Routes** у склада (у нас машине назначают склад), склады в профиле оптимизации, колонка **Depot** в файле, отдельный список складов, заезд на склад посреди маршрута.
- ~~Приём и доставка (pick-up-and-drop-off-route-planning)~~ сделан 16.12.2026 (UC-54). Не сделано: совместные пары (**Joint**), забор не последним, проверка окон пары, подсветка парной точки на карте, груз пары на маршруте (загрузка по ходу).
- ~~Маршрут на несколько дней (multiple-day-route-planning)~~ сделан 17.12.2026 (UC-27.7–27.9, UC-34.14, UC-39.8): окна на дни 0–6 от даты маршрута, ночное ожидание, перерыв до 16 часов. В справке нет ничего про разбивку по дням, число дней и лимиты на день, поэтому этого нет. Не сделано: раскладка по водителям (UC-45) считает один рабочий день, окна других дней при ней остаются без водителя; приложение водителя отмечает время суток без дня; автоматическое разнесение остановок по дням.
- ~~Гибкое начало маршрута (flexible-start-time)~~ сделано 16.12.2026 (UC-16.13–16.18). Не сделано: **Dynamic Start Time** без диапазона, гибкое начало в профиле оптимизации и в раскладке по водителям.
- ~~Навыки водителей и атрибуты машин (driver-skills-and-vehicle-attributes-with-mixed-fleet-routing, driver-skills-management, mixed-fleet-route-planning)~~ сделаны 16.12.2026 (UC-55), в раскладке по водителям. Не сделано: режим «хватит любого» (**SKILLS_MATCH_TYPE**), совпадение склада (**Depot Matching**), предупреждение на обычном маршруте, навыки в профиле оптимизации.
- ~~Профили оптимизации (optimization-profiles)~~ сделаны 16.12.2026 (UC-56), выбор профиля в Plan New Route — 17.12.2026 (UC-56.9–56.10); см. «не сделано» там же. Остальные профили: машин (commercial-vehicle-profiles), перерывов (break-profiles), оборудования (equipment-type-profiles), маршрутизации (routing-profiles).
- ~~Правила времени обслуживания (dynamic-service-time-rules, service-time-routing)~~ сделаны 17.12.2026 (UC-57; не сделано: время суток, группы правил, раскладка по водителям, ручное добавление одной остановки), время до и после рейса ~~(pre-and-post-trip-time)~~ сделано 16.12.2026 (UC-16.19–16.20; не сделано: в профиле оптимизации и в раскладке по водителям).
- ~~Пешеходный режим (walking-travel-mode-web)~~ уже есть: **Travel Mode** driving, walking, bicycling (UC-16.7); пешеходные дорожки нужны от маршрутизатора. Остальное: парковка с правой стороны (right-side-routing), междугородние и международные маршруты (cross-border-routing), высокая плотность (high-density-routing).
- Топливо: стратегии, заправки, топливная доставка (fueling-strategies, smart-refueling, fuel-delivery, fueling-locations).
- ~~Часы работы водителя (hours-of-service)~~ не делаем: данные приходят из телематики (Geotab, Samsara, Motive), сам сервис их не ведёт и не проверяет (статья прочитана 17.12.2026). Перерывы по времени у нас есть (UC-39).
- ~~Балансировка по числу остановок (route-balancing-with-route-stops-distribution)~~ сверено 17.12.2026: **Minimize Routes** у нас — раскладка без «Share the work evenly», **Balance Routes** — с ним (UC-45). Не сделано: число маршрутов вместо выбора машин.
- ? Объезд платных дорог и магистралей (avoid-highways-and-toll-roads), замедления из-за погоды (weather-slowdown): в настройках маршрута есть замедления.
- ~~Точная настройка весов расстояния, времени в пути и ожидания (advanced-optimization-fine-tuning)~~ сделана 17.12.2026 (UC-16.21): три ползунка 0–100 % в настройках маршрута и в профиле. Не сделано: в статье нет диапазона и шага, поэтому проценты независимы друг от друга; в расписании и в раскладке по водителям веса не участвуют.
- ~~Reverse Entire Route~~ сделан 17.12.2026 (UC-12.11–12.13).

### 2. Стратегические маршруты и повторы
- Раздел Optimizations и Unlink Routes from Optimization (UC-42, optimizations-guide).
- Стратегическое планирование: наборы адресов, базы локаций, анализ шаблонов заказов, снимки (strategic-*, location-database-strategic-routing, create-strategic-optimizations).
- ~~Повторяющиеся маршруты: шаблоны и расписания~~ сделаны 17.12.2026 (UC-59: правила daily/weekly/monthly/annually, исключения, создание на N дней вперёд; не сделано см. там же). Остались массовые действия над шаблонами и Bulk Address Operations, календарь событий. Исходная строка: мастер-маршруты, расписания, шаблоны, массовое управление, календарь событий (create-recurring-schedules, manage-master-routes, manage-recurring-routes, recurring-route-bulk-management, viewing-scheduled-events-in-the-routing-calendar). У нас только базовые повторы (UC-39).

### 3. Диспетчерская работа
- ~~Панель операций~~ сделана 24.12.2026 (UC-63, без карты, Distance, Total Time и Metrics). Монитор операций для экранов на стену (operations-monitor, прочитан 24.12.2026): лидерборд маршрутов «Routes, Worst Score First» с SLA/ATA/оценкой и экран «SLA & ATA Performance» с полосами, темы Dark/Light, автосмена страниц, обновление раз в секунду, настройки у поддержки. Формулы SLA и ATA в статье не названы. ~~Панель назначений~~ сделана 24.12.2026 (UC-62; не сделано: Filters, Group by, Auto Assign на один день, навыки и вместимость при раздаче).
- Инциденты: центр, отчёты, повтор записи (incident-center, incident-reports, incident-replay).
- ~~Сообщения водителям~~ сделаны 18.12.2026 (UC-60; голосовой ввод владельцу не нужен; не сделано: заготовки, статусы доставки). ~~Оповещения водителю о съезде с порядка и о низком соблюдении порядка~~ сделаны 24.12.2026 (UC-61; не сделано: оповещения диспетчеру на экране и почтой, геозона, фильтр важного клиента).
- Геозоны и оповещения по ним (custom-geofences, geofence-triggered-alerts-forms).
- Рабочие процессы и задачи водителю (workflows, workflow-tasks-driver-mobile-app).
- Загрузка и разгрузка заказов, сканирование штрихкодов, планировщик загрузки (load-unload-orders, scan-order-barcodes, load-planner, upload-scans, sort-by-route-scan-orders).
- Гибридный редактор (planning-routes-with-the-hybrid-editor).
- Карта нескольких маршрутов как отдельная страница (multiple-routes-map, routes-page-interactive-routes-map).
- Слои карты Weather, Locations, Orders, Avoidance Zones (routes-map-layers); Territories у нас есть отдельным разделом.
- Проверка соблюдения навигации и нарушений ограничений для грузовиков (mandatory-navigation-compliance, commercial-road-restriction-violations).

### 4. Аналитика и отчёты
- Панель аналитики (analytics-dashboard) и показатели выполнения маршрутов (route-performance-metrics).
- Снимки по маршрутам, остановкам, заказам, водителям, машинам, складам, командам, пользователям, компании, топливным точкам, инцидентам, телематике (*-snapshot).
- Анализ решения и ИИ-анализ снимков (solution-analysis, route-snapshot-ai-analysis, optimization-snapshot-ai-analysis).
- Подробная выгрузка данных маршрута, выгрузка фото (detailed-route-data-export, photo-attachment-export).
- Лента действий команды (route4me-activity-feed); у нас только события маршрута.
- История уведомлений (notifications-history), расход системы (system-consumption).

### 5. Клиенты
- Уведомления клиентам по SMS и почте, шаблоны и подстановки (customer-notifications-*, sms-notifications-best-practices).
- Портал отслеживания заказа для клиента (route4me-real-time-order-tracking-portal-for-customers).
- Оценка водителя и опрос клиента (customer-satisfaction-survey-and-driver-rating).
- Печать накладных и квитанций доставки (print-invoices-and-delivery-receipts, set-up-invoice-printing).
- Водяной знак со временем на фото (delivery-photo-timestamp-watermarks).

### 6. Администрирование
- Пользователи и роли сверх диспетчера и водителя (add-and-manage-users), участники маршрута (route-members), подразделения (business-units).
- Права на склады (facilities-permissions), парк машин, учёт имущества и инвентарь машин (add-and-manage-fleet-vehicles, assets, vehicle-inventory).
- Свои поля для заказов и платное расширение Custom Data (creating-user-defined-fields-for-orders, custom-data-add-on).
- Двухфакторный вход, SAML (two-factor-authentication, route4me-saml-*).
- Ключ API, вебхуки и обратные вызовы (retrieving-your-route4me-api-key, route-planner-webhooks-and-callbacks).
- Часовые пояса и языки интерфейса (time-zone-management, internationalization-and-language-settings).
- Срок хранения данных (data-retention), отключение отслеживания (disable-tracking).
- Тестовые аккаунты (sandbox-accounts).

### 7. Адресная книга, заказы, территории
- Группы адресов и поиск по группам (address-book-map-search-groups, location-search-groups).
- Загрузка контактов с расписанием повторов (uploading-contacts-with-recurring-schedules).
- Карта заказов, приём заказов, уведомления в браузере (orders-map, accept-orders, order-browser-notifications).
- Перетаскивание заказов и адресов в маршрут (drag-and-drop-orders, drag-drop-locations, insert-orders-into-planned-routes).
- Территории: правка формы, выгрузка в KML, маршруты по территориям (manage-location-territories, location-territories-routing, territory-orders-route-planning).
- Справочник типов зданий, проверка адресов (building-type-database, geocoding-guide-address-verification).
- Заказы: Past Due, SLA, группы, история, часть статусов, фильтры по приоритету и грузу, экспорт (см. UC-51, «не сделано»).

### 8. Приложение водителя
- Отдельное приложение с фоновым отслеживанием (UC-36).
- Голосовая навигация, непрерывная навигация по остановкам (mobile-app-voice-guided-navigation, single-and-continuous-navigation).
- Сканер штрихкодов, распознавание адреса с фото (mobile-app-barcode-scanner, address-ocr-scanner).
- Формы и задачи, доказательство визита (proof-of-visit, proof-of-service): фото и подпись есть, формы нет.
- Режимы просмотра маршрута, адресная книга и планирование на телефоне.

### 9. Общее
- Глобальный поиск, ИИ-помощник, ИИ-чат поддержки (global-search, ai-assistant).
- Автоматические симуляции маршрутов (automated-route-simulations).
- Загрузка файлов не только CSV (upload-a-file, using-spreadsheets).
- Меню и разделы веб-платформы (web-software-navigation-menu).

### 10. Интеграции (дороже всего, нужны внешние сервисы)
- Телематика: Geotab, Samsara, Motive, Webfleet, Verizon Connect, Azuga, Navman, Lytx, FleetComplete и ещё около десяти.
- CRM и бухгалтерия через Zapier: Salesforce, HubSpot, QuickBooks, Xero, Zoho, Pipedrive, Google Contacts; Slack.
- Магазины: Shopify, Magento, WooCommerce, BigCommerce; FedEx, Zebra, Datalogic.
- Для разработчиков: SDK и документация API, сервер MCP.

## Что взять первым

1. Раздел 1: он меняет результат планирования.
2. Аналитика (раздел 4) и пользователи с ролями (раздел 6).
3. Раздел 2 и клиентские уведомления (раздел 5).
4. Разделы 8 и 10 — в последнюю очередь, им нужны внешние сервисы и сторонние приложения.

Мелкие хвосты из первоначального чек-листа: `docs/CHECKLIST.md`, раздел «Осталось».
