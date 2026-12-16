using Akari.Core;

namespace Akari.Setup;

/// Демо-данные из артефакта: страны, типы локаций, партнёры, мероприятия, тесты, новости и факты.
public static class Seed
{
    public static async Task SeedDemoAsync(Sql sql)
    {
        // code, name_ru, name_en
        var regions = new (string Code, string Ru, string En)[]
        {
            ("japan", "Япония", "Japan"), ("south-korea", "Южная Корея", "South Korea"), ("china", "Китай", "China"),
            ("india", "Индия", "India"), ("thailand", "Таиланд", "Thailand"), ("vietnam", "Вьетнам", "Vietnam"),
            ("indonesia", "Индонезия", "Indonesia"), ("malaysia", "Малайзия", "Malaysia"), ("singapore", "Сингапур", "Singapore"),
            ("philippines", "Филиппины", "Philippines"), ("kazakhstan", "Казахстан", "Kazakhstan"), ("uzbekistan", "Узбекистан", "Uzbekistan"),
            ("mongolia", "Монголия", "Mongolia"), ("nepal", "Непал", "Nepal"), ("sri-lanka", "Шри-Ланка", "Sri Lanka"), ("taiwan", "Тайвань", "Taiwan"),
        };
        for (var i = 0; i < regions.Length; i++)
        {
            var r = regions[i];
            await sql.Exec("INSERT INTO regions (code, name_ru, name_en, sort_order) VALUES (?, ?, ?, ?)", r.Code, r.Ru, r.En, i);
        }

        // code, label_ru, label_en, is_online, sort_order
        var types = new (string Code, string Ru, string En, int Online, int Sort)[]
        {
            ("online", "Онлайн", "Online", 1, 0),
            ("cafe", "Кафе / Кофейня", "Café", 0, 1),
            ("exhibition", "Выставка", "Exhibition", 0, 2),
            ("antikafe", "Антикафе / Лофт", "Coworking café / Loft", 0, 3),
        };
        foreach (var t in types)
        {
            await sql.Exec("INSERT INTO venue_types (code, label_ru, label_en, is_online, sort_order) VALUES (?, ?, ?, ?, ?)",
                t.Code, t.Ru, t.En, t.Online, t.Sort);
        }

        // id, venue_type, name, address, perk, site_url
        var partners = new (int Id, string Type, string Name, string Addr, string Perk, string Site)[]
        {
            (1, "cafe", "Кофейня «Сакура»", "Москва, ул. Тверская, 12, м. Пушкинская", "Скидка 15% для групп Akari", "https://example.com/sakura"),
            (2, "cafe", "Кафе «Токио-Хаус»", "Москва, Арбат, 4, м. Арбатская", "Бесплатная бронь стола для групп от 3 человек", "https://example.com/tokyo-house"),
            (3, "cafe", "Кофейня «Ханаби»", "Москва, Малый Патриарший пер., 2, м. Маяковская", "Чай в подарок при записи через Akari", "https://example.com/hanabi"),
            (4, "exhibition", "Галерея «Стрит-Арт Пространство»", "Москва, Гоголевский бульвар, 10, м. Арбатская", "Групповой вход со скидкой 20%", "https://example.com/street-gallery"),
            (5, "exhibition", "Выставочный зал «Кадр»", "Москва, ул. Покровка, 27, м. Чистые пруды", "Бесплатный гид для групп Akari", "https://example.com/kadr"),
            (6, "antikafe", "Антикафе «Плюс-Минус»", "Москва, ул. Сретенка, 8, м. Сретенский бульвар", "Первый час бесплатно для участников Akari", "https://example.com/plus-minus"),
            (7, "antikafe", "Лофт «Мастерская 9»", "Москва, Большая Почтовая ул., 9, м. Бауманская", "Скидка 10% на аренду зала", "https://example.com/masterskaya9"),
        };
        foreach (var p in partners)
        {
            await sql.Exec("INSERT INTO partners (id, venue_type, name, address, perk, site_url) VALUES (?, ?, ?, ?, ?, ?)",
                p.Id, p.Type, p.Name, p.Addr, p.Perk, p.Site);
        }

        var desc = new Dictionary<int, string>
        {
            [1] = "Встречаемся в кафе, болтаем о к-поп и смотрим арт-фестиваль. Приходите с своим любимым альбомом.",
            [2] = "Вечер премьер сезона с обсуждением: смотрим первые серии и делимся впечатлениями.",
            [3] = "Вводный урок по пекинской опере онлайн: разбираем маски, жесты и первые арии. Нужен только интерес.",
            [5] = "Вечер корейской кухни: готовим простое блюдо вместе и играем в настольные игры. Ингредиенты включены в бюджет.",
            [7] = "Мастер-класс по тайской кухне к празднику Сонгкран: готовим тайское блюдо и обсуждаем традиции Нового года.",
            [8] = "Вечер монгольской культуры: слушаем горловое пение, смотрим фильм о степи и разбираем устройство гэра.",
            [9] = "Вечер узбекской музыки в духе чайханы: инструменты, чай и разговоры о Ташкенте и Самарканде.",
        };

        // id, title, region, color, date, from, to, venue, place, platform, link, partnerId, price, seats, demoTaken, tags, organizer
        var events = new (int Id, string Title, string Region, string Color, string Date, string From, string To, string Venue,
            string Place, string? Platform, string? Link, int? Partner, int Price, int Seats, int Taken, string Tags, string Organizer)[]
        {
            (1, "Идем болтать о к-поп и на арт-фестиваль", "south-korea", "amber", "2026-12-16", "16:00", "18:00", "cafe", "Москва, ул. Тверская, 12, м. Пушкинская", null, null, 1, 2000, 5, 2, "к-поп,арт", "Мика"),
            (2, "Ночь сезонных премьер", "japan", "pink", "2026-12-17", "19:00", "21:00", "cafe", "Москва, Арбат, 4, м. Арбатская", null, null, 2, 0, 4, 1, "кино", "Ято"),
            (3, "Пекинская опера для новичков", "china", "bubblegum", "2026-12-18", "15:00", "17:00", "online", "Онлайн", "Discord", "https://discord.gg/example-akari", null, 0, 4, 1, "арт", "Лэй"),
            (5, "Корейская кухня и настольные игры", "south-korea", "aqua", "2026-12-19", "18:00", "21:00", "cafe", "Москва, Малый Патриарший пер., 2, м. Маяковская", null, null, 3, 500, 6, 2, "кухня,настолки", "Джи"),
            (7, "Сонгкран: мастер-класс по тайской кухне", "thailand", "lime", "2026-12-20", "17:00", "19:30", "cafe", "Москва, Арбат, 4, м. Арбатская", null, null, 2, 800, 6, 3, "кухня", "Нат"),
            (8, "Монгольский вечер: горловое пение и юрта", "mongolia", "mint", "2026-12-22", "18:00", "20:00", "cafe", "Москва, ул. Покровка, 27, м. Чистые пруды", null, null, 5, 0, 4, 1, "арт,кино", "Аюша"),
            (9, "Чайхана: вечер узбекской музыки", "uzbekistan", "aqua", "2026-12-25", "19:00", "21:00", "cafe", "Москва, ул. Сретенка, 8, м. Сретенский бульвар", null, null, 6, 300, 5, 2, "арт", "Лола"),
        };
        foreach (var e in events)
        {
            // Код доступа детерминированный, как в PHP-версии: 1000 + (id*3719) % 9000.
            var code = (1000 + (e.Id * 3719) % 9000).ToString();
            await sql.Exec(
                @"INSERT INTO events (id, title, region, color, event_date, start_time, end_time, venue_type, place,
                    online_platform, online_link, partner_id, price, seats, demo_taken, tags, description, organizer_label, access_code)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                e.Id, e.Title, e.Region, e.Color, e.Date, e.From, e.To, e.Venue, e.Place, e.Platform, e.Link,
                e.Partner, e.Price, e.Seats, e.Taken, e.Tags, desc.GetValueOrDefault(e.Id, ""), e.Organizer, code);
        }

        // kind, tag, title, body, color, cover_key
        var content = new (string Kind, string Tag, string Title, string Body, string Color, string Cover)[]
        {
            ("partner", "Закреплено · Пятница", "Пятничный бонус в кофейнях-партнёрах", "По пятницам в кофейнях-партнёрах Akari действует скидка 20% по купону из письма-приглашения.", "aqua", "japan"),
            ("partner", "Закреплено · Организаторам", "Бонусы для организаторов встреч", "Проводите встречи на партнёрских площадках Akari и получайте бесплатную бронь столов и промокоды для участников.", "lime", "china"),
            ("partner", "Закреплено · Локации", "Новые партнёрские локации в Москве", "К платформе подключились новые антикафе и арт-пространства в Москве. Они уже доступны при выборе типа локации.", "bubblegum", "singapore"),
            ("partner", "Закреплено · Обновление", "Обновление платформы Akari", "Запустили систему подтверждения встреч по 4-значному коду и мгновенные купоны партнёров за 24 часа до старта.", "mint", "indonesia"),
            ("partner", "Партнёр", "Лофт «Мастерская 9»", "Скидка 10% на аренду зала для участников Akari.", "mint", "uzbekistan"),
            ("partner", "Партнёр", "Галерея «Стрит-Арт Пространство»", "Групповой вход со скидкой 20% для участников Akari.", "pink", "south-korea"),
            ("partner", "Партнёр", "Выставочный зал «Кадр»", "Бесплатный гид для групп Akari.", "amber", "india"),
            ("culture", "Культура · Весна", "Ханами-вечера в парках Москвы", "Весенние встречи под цветущими деревьями: как подготовиться к пикнику и что взять с собой.", "pink", "japan"),
            ("culture", "Культура · Выставки", "Корейская мода и поп-арт в одном зале", "Выставка обложек и костюмов к-поп групп откроется у партнёров Akari в центре города.", "aqua", "south-korea"),
            ("culture", "Культура · Онлайн", "Пекинская опера для новичков", "Вводные занятия по жестам и маскам проходят онлайн: нужен только интерес.", "bubblegum", "china"),
            ("culture", "Культура · Фестивали", "Холи в Москве: праздник красок", "Весенний праздник Индии соберёт участников в парке. Одежду лучше выбрать такую, которую не жалко.", "amber", "india"),
            ("culture", "Культура · Регионы", "Новые страны в каталоге", "Теперь на Akari можно найти встречи по 16 странам Азии: от Таиланда и Вьетнама до Монголии и Казахстана.", "lime", "thailand"),
            ("fact", "Япония · Чайная церемония", "", "Вход в чайный домик (нидзирагути) очень низкий: гостям приходится наклониться, и в этом есть символ равенства.", "pink", "japan"),
            ("fact", "Япония · Ханами", "", "Слово «ханами» буквально означает «любование цветами». Так называют весенние прогулки под цветущей сакурой.", "lime", "japan"),
            ("fact", "Корея · Чусок", "", "Чусок — осенний праздник урожая в Корее. Его отмечают в 15-й день восьмого лунного месяца.", "aqua", "south-korea"),
            ("fact", "Китай · Праздник середины осени", "", "К празднику середины осени в Китае традиционно готовят лунные пряники юэбин, а семьи собираются под полной луной.", "bubblegum", "china"),
            ("fact", "Индия · Холи", "", "Холи — весенний праздник красок. Участники обсыпают друг друга цветным порошком, отмечая приход весны.", "amber", "india"),
            ("fact", "Таиланд · Сонгкран", "", "Сонгкран — тайский Новый год, который отмечают в апреле. Это водный фестиваль: поливать водой друг друга здесь в традиции.", "lime", "thailand"),
            ("fact", "Монголия · Гэр", "", "Гэр — переносное круглое жилище монгольских кочевников. Его легко перевозить на новое место.", "mint", "mongolia"),
        };
        for (var pos = 0; pos < content.Length; pos++)
        {
            var c = content[pos];
            var title = c.Kind == "fact" ? "" : c.Title;
            await sql.Exec("INSERT INTO content_items (kind, tag, title, body, color, cover_key, position) VALUES (?, ?, ?, ?, ?, ?, ?)",
                c.Kind, c.Tag, title, c.Body, c.Color, c.Cover, pos);
        }

        await SeedQuizzes(sql);
    }

    private static async Task SeedQuizzes(Sql sql)
    {
        // Исходы: код, заголовок, текст, бейдж, обложка, цвет.
        var quizzes = new (string Title, string Desc, string Cover, string Color,
            (string Code, string Title, string Text, string Badge, string Cover, string Color)[] Outcomes,
            (string Text, (string OptText, string Code)[] Options)[] Questions)[]
        {
            (
                "Какой ты напиток из азиатской кофейни?",
                "Три вопроса о вкусах и настроении. Узнайте свой напиток.",
                "japan", "lime",
                new[]
                {
                    ("matcha", "Матча-латте", "Вы цените тишину и детали. Вам ближе чайная церемония, чем шумная очередь: приходите на встречи первым и любите разговоры вполголоса.", "Тихий эстет", "japan", "lime"),
                    ("boba", "Бабл-ти", "Вы легко знакомитесь и любите яркие вкусы. Ваш стиль — весёлые компании, мемы и шумные вечера за общими столами.", "Душа компании", "south-korea", "bubblegum"),
                    ("chai", "Масала-чай", "Вы любите пряное и тёплое. Вам подойдут долгие разговоры, новые блюда и вечера с ароматами, которые вы ещё не пробовали.", "Искатель специй", "india", "amber"),
                },
                new[]
                {
                    ("Какое утро тебе ближе?", new[] { ("Тихое, с чашкой и книгой", "matcha"), ("Шумное, с друзьями в очереди", "boba"), ("Солнечное, с пряным ароматом", "chai") }),
                    ("Какой вкус ты любишь?", new[] { ("Травяной и спокойный", "matcha"), ("Сладкий и игривый", "boba"), ("Пряный и тёплый", "chai") }),
                    ("В кафе ты выбираешь…", new[] { ("Место у окна", "matcha"), ("Самое весёлое в меню", "boba"), ("Что-то необычное из специй", "chai") }),
                }
            ),
            (
                "Насколько хорошо ты знаешь культуру Японии и Кореи?",
                "Четыре вопроса о традициях и праздниках. Без подсказок.",
                "south-korea", "aqua",
                new[]
                {
                    ("expert", "Знаток культуры Японии и Кореи", "Вы различаете традиции и не путаете праздники. С вами интересно обсуждать фестивали, кино и кухню: вы легко поможете новичкам на встрече.", "Знаток", "japan", "aqua"),
                    ("fan", "Фанат с блокнотом", "Вы много знаете и любите разбираться глубже. Осталось немного деталей, и вы станете экспертом. Запишите новые факты и приходите на лекции-встречи.", "Фанат", "south-korea", "pink"),
                    ("newbie", "Любопытный новичок", "Вы только начинаете путешествие по культуре Азии, и это отличное начало. На встречах Akari вы быстро найдёте тех, кто любит объяснять.", "Новичок", "china", "mint"),
                },
                new[]
                {
                    ("Какой праздник в Японии связан с цветущей сакурой?", new[] { ("Ханами", "expert"), ("Чусок", "fan"), ("Холи", "newbie") }),
                    ("Что такое ханбок?", new[] { ("Традиционная корейская одежда", "expert"), ("Японский чайный домик", "newbie"), ("Блюдо из риса", "fan") }),
                    ("Что означает слово «ханами»?", new[] { ("Любование цветами", "expert"), ("Поклон", "newbie"), ("Фестиваль фонарей", "fan") }),
                    ("Какой осенний праздник отмечают в Корее по лунному календарю?", new[] { ("Чусок", "expert"), ("Сонгкран", "newbie"), ("Холи", "fan") }),
                }
            ),
            (
                "Какой формат встреч Akari тебе подходит?",
                "Три вопроса о компании, занятиях и вечерах. Подберём формат.",
                "thailand", "bubblegum",
                new[]
                {
                    ("cafe", "Кофейный клуб", "Вам нравятся небольшие компании и совместные занятия за столом. Ищите встречи в кафе-партнёрах: там удобно пробовать блюда и говорить по душам.", "Уютный круг", "japan", "amber"),
                    ("online", "Онлайн-беседа", "Вы цените спокойные вечера и разговоры из дома. Онлайн-встречи Akari дают живое общение и ссылку на созвон после записи.", "Домашний гость", "china", "aqua"),
                    ("exhibit", "Выставочный гид", "Вы любите смотреть, слушать и обсуждать увиденное. Прогулки по выставкам с гидом станут для вас лучшим форматом.", "Любитель галерей", "south-korea", "lime"),
                    ("loft", "Антикафе-марафон", "Вам нужны шум, игры и большие компании. Встречи в антикафе и лофтах с настольными играми будут как раз для вас.", "Заводила", "thailand", "bubblegum"),
                },
                new[]
                {
                    ("Сколько людей ты хочешь видеть рядом?", new[] { ("Небольшую компанию до 4", "cafe"), ("Большую, чтобы было шумно", "loft"), ("Мне удобнее из дома", "online") }),
                    ("Что ты любишь делать руками?", new[] { ("Ничего, я лучше смотрю", "exhibit"), ("Готовить и пробовать", "cafe"), ("Играть в настолки", "loft") }),
                    ("Какой вечер тебе идеален?", new[] { ("Тихий вечер с разговорами", "online"), ("Прогулка по выставке", "exhibit"), ("Вечер с чаем и собеседником", "cafe") }),
                }
            ),
        };

        foreach (var quiz in quizzes)
        {
            await sql.Exec("INSERT INTO quizzes (title, description, cover_key, color, is_custom) VALUES (?, ?, ?, ?, 0)",
                quiz.Title, quiz.Desc, quiz.Cover, quiz.Color);
            var quizId = sql.LastId;

            var outcomeIds = new Dictionary<string, long>();
            for (var pos = 0; pos < quiz.Outcomes.Length; pos++)
            {
                var o = quiz.Outcomes[pos];
                await sql.Exec("INSERT INTO quiz_outcomes (quiz_id, position, title, text, badge, cover_key, color) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    quizId, pos, o.Title, o.Text, o.Badge, o.Cover, o.Color);
                outcomeIds[o.Code] = sql.LastId;
            }

            for (var pos = 0; pos < quiz.Questions.Length; pos++)
            {
                var q = quiz.Questions[pos];
                await sql.Exec("INSERT INTO quiz_questions (quiz_id, position, text) VALUES (?, ?, ?)", quizId, pos, q.Text);
                var questionId = sql.LastId;
                for (var optPos = 0; optPos < q.Options.Length; optPos++)
                {
                    var opt = q.Options[optPos];
                    await sql.Exec("INSERT INTO quiz_options (question_id, position, text, outcome_id) VALUES (?, ?, ?, ?)",
                        questionId, optPos, opt.OptText, outcomeIds[opt.Code]);
                }
            }
        }
    }
}
