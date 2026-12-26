# Создание MCP‑сервера

URL: https://bnd.by/docs/ai/build-mcp-server/
Описание: Начните создавать собственный сервер для использования в Claude for Desktop и других клиентах.


Начните создавать собственный сервер для использования в Claude for Desktop и других клиентах.

<!-- more -->


Перевод Юрия Бондаренко. Оригинал: [https://modelcontextprotocol.io/docs/develop/build-server](https://modelcontextprotocol.io/docs/develop/build-server). Дата публикации: 2025-10-16.

!!! info "обновление от 26 декабря 2026"

    Туториал TypeScript переведён на текущий SDK: пакет `@modelcontextprotocol/server`, `serveStdio` и `registerTool`, Node.js 20+, URL предупреждений `/alerts/active?area=` и проверка через Inspector в современной и legacy-эпохах протокола. Claude for Desktop поддерживает Linux, а в статью добавлены разделы об устранении неполадок и дальнейших шагах.

В этом руководстве мы создадим простой погодный MCP‑сервер и подключим его к хосту — Claude for Desktop. [Полный код того, что мы будем строить, доступен здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-typescript)

## Что мы будем делать

Мы создадим сервер, который предоставляет два инструмента: `get_alerts` и `get_forecast`. Затем подключим сервер к MCP‑хосту (в нашем случае — Claude for Desktop):

![Что будем строить](./build-mcp-server-1.png)

!!!note ""

    Серверы могут подключаться к любому клиенту. Для простоты мы выбрали Claude for Desktop, но у нас также есть гайд по [созданию собственного клиента](https://modelcontextprotocol.io/docs/develop/build-client).

## Базовые концепции MCP

Серверы MCP могут предоставлять три основных типа возможностей:

1.  [Resources](https://modelcontextprotocol.io/docs/learn/server-concepts#resources): данные, похожие на файлы, которые клиент может читать (например, ответы API или содержимое файлов)
2.  [Tools](https://modelcontextprotocol.io/docs/learn/server-concepts#tools): функции, которые LLM может вызывать (с одобрения пользователя)
3.  [Prompts](https://modelcontextprotocol.io/docs/learn/server-concepts#prompts): заготовленные шаблоны, помогающие пользователям решать конкретные задачи

В этом туториале мы сосредоточимся на инструментах.

### Что нужно знать заранее

Этот гайд предполагает, что вы знакомы с:

- TypeScript
- LLM, такими как Claude

### Логирование в MCP‑серверах

При реализации MCP‑серверов важно аккуратно обращаться с логированием:

**Для серверов на STDIO**: никогда не используйте `console.log()`, потому что по умолчанию он пишет в стандартный вывод (stdout). Запись в stdout повредит сообщения JSON‑RPC и сломает ваш сервер.

**Для серверов на HTTP**: логирование в стандартный вывод допустимо, так как оно не мешает HTTP‑ответам.

### Рекомендации

- Используйте `console.error()`, который пишет в stderr, или библиотеку логирования, которая пишет в stderr или файлы.

### Короткие примеры

```js
// ❌ Плохо (STDIO)
console.log('Server started');

// ✅ Хорошо (STDIO)
console.error('Server started'); // писать в stderr безопасно
```

### Системные требования

Для TypeScript убедитесь, что у вас установлена актуальная версия Node.

### Настройка окружения

Сначала установите Node.js и npm, если они ещё не установлены. Их можно скачать с сайта [nodejs.org](https://nodejs.org/). Проверьте установку Node.js:

```sh
node --version
npm --version
```

Для этого руководства потребуется Node.js версии 20 или выше.

Теперь создадим и настроим проект.

=== "macOS/Linux"

    ```sh
    # Создаём новую директорию для проекта
    mkdir weather
    cd weather

    # Инициализируем новый npm‑проект
    npm init -y

    # Устанавливаем зависимости
    npm install @modelcontextprotocol/server zod
    npm install -D @types/node typescript

    # Создаём файлы
    mkdir src
    touch src/index.ts
    ```

=== "Windows"

    ```powershell
    # Создаём новую директорию для проекта
    md weather
    cd weather

    # Инициализируем новый npm‑проект
    npm init -y

    # Устанавливаем зависимости
    npm install @modelcontextprotocol/server zod
    npm install -D @types/node typescript

    # Создаём файлы
    md src
    new-item src\index.ts
    ```

Обновите `package.json`, добавив type: "module" и скрипт сборки:

```json title="package.json"
{
    "type": "module",
    "bin": {
        "weather": "./build/index.js"
    },
    "scripts": {
        "build": "tsc && node -e \"require('fs').chmodSync('build/index.js', '755')\""
    },
    "files": ["build"]
}
```

Создайте `tsconfig.json` в корне проекта:

```json title="tsconfig.json"
{
    "compilerOptions": {
        "target": "ES2022",
        "module": "Node16",
        "moduleResolution": "Node16",
        "types": ["node"],
        "outDir": "./build",
        "rootDir": "./src",
        "strict": true,
        "esModuleInterop": true,
        "skipLibCheck": true,
        "forceConsistentCasingInFileNames": true
    },
    "include": ["src/**/*"],
    "exclude": ["node_modules"]
}
```

Теперь перейдём к созданию сервера.

## Создание сервера

### Импорт пакетов и настройка констант

Добавьте это в начало файла `src/index.ts`:

```ts title="src/index.ts"
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';

const NWS_API_BASE = 'https://api.weather.gov';
const USER_AGENT = 'weather-app/1.0';
```

### Вспомогательные функции

Далее добавим вспомогательные функции для запросов и форматирования данных из API Национальной метеослужбы США (NWS):

```ts
// Вспомогательная функция для запросов к NWS API
async function makeNWSRequest<T>(url: string): Promise<T | null> {
    const headers = {
        'User-Agent': USER_AGENT,
        Accept: 'application/geo+json',
    };

    try {
        const response = await fetch(url, { headers });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        return (await response.json()) as T;
    } catch (error) {
        console.error('Error making NWS request:', error);
        return null;
    }
}

interface AlertFeature {
    properties: {
        event?: string;
        areaDesc?: string;
        severity?: string;
        status?: string;
        headline?: string;
    };
}

// Форматирование данных предупреждения
function formatAlert(feature: AlertFeature): string {
    const props = feature.properties;
    return [
        `Event: ${props.event || 'Unknown'}`,
        `Area: ${props.areaDesc || 'Unknown'}`,
        `Severity: ${props.severity || 'Unknown'}`,
        `Status: ${props.status || 'Unknown'}`,
        `Headline: ${props.headline || 'No headline'}`,
        '---',
    ].join('\n');
}

interface ForecastPeriod {
    name?: string;
    temperature?: number;
    temperatureUnit?: string;
    windSpeed?: string;
    windDirection?: string;
    shortForecast?: string;
}

interface AlertsResponse {
    features: AlertFeature[];
}

interface PointsResponse {
    properties: {
        forecast?: string;
    };
}

interface ForecastResponse {
    properties: {
        periods: ForecastPeriod[];
    };
}
```

### Реализация выполнения инструментов

Обработчик выполнения инструмента отвечает за непосредственную логику каждого инструмента. Добавим его внутрь функции `createServer()`, которая собирает экземпляр сервера и регистрирует на нём оба инструмента:

```ts
// Собираем экземпляр сервера и регистрируем его инструменты. serveStdio вызывает
// эту функцию всякий раз, когда ему нужен экземпляр, поэтому каждый вызов должен
// возвращать новый сервер.
function createServer() {
    const server = new McpServer({
        name: 'weather',
        version: '1.0.0',
    });

    server.registerTool(
        'get_alerts',
        {
            description: 'Get weather alerts for a state',
            inputSchema: z.object({
                state: z
                    .string()
                    .length(2)
                    .describe('Two-letter state code (e.g. CA, NY)'),
            }),
        },
        async ({ state }) => {
            const stateCode = state.toUpperCase();
            const alertsUrl = `${NWS_API_BASE}/alerts/active?area=${stateCode}`;
            const alertsData = await makeNWSRequest<AlertsResponse>(alertsUrl);

            if (!alertsData) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: 'Failed to retrieve alerts data',
                        },
                    ],
                    isError: true,
                };
            }

            const features = alertsData.features || [];
            if (!features.length) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: `No active alerts for ${stateCode}`,
                        },
                    ],
                };
            }

            const formattedAlerts = features.map(formatAlert);
            const alertsText = `Active alerts for ${stateCode}:\n\n${formattedAlerts.join('\n')}`;

            return {
                content: [
                    {
                        type: 'text',
                        text: alertsText,
                    },
                ],
            };
        },
    );

    server.registerTool(
        'get_forecast',
        {
            description: 'Get weather forecast for a location',
            inputSchema: z.object({
                latitude: z
                    .number()
                    .min(-90)
                    .max(90)
                    .describe('Latitude of the location'),
                longitude: z
                    .number()
                    .min(-180)
                    .max(180)
                    .describe('Longitude of the location'),
            }),
        },
        async ({ latitude, longitude }) => {
            // Получаем данные точки сетки
            const pointsUrl = `${NWS_API_BASE}/points/${latitude.toFixed(4)},${longitude.toFixed(4)}`;
            const pointsData = await makeNWSRequest<PointsResponse>(pointsUrl);

            if (!pointsData) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: `Failed to retrieve grid point data for coordinates: ${latitude}, ${longitude}. This location may not be supported by the NWS API (only US locations are supported).`,
                        },
                    ],
                    isError: true,
                };
            }

            const forecastUrl = pointsData.properties?.forecast;
            if (!forecastUrl) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: 'Failed to get forecast URL from grid point data',
                        },
                    ],
                    isError: true,
                };
            }

            // Получаем данные прогноза
            const forecastData = await makeNWSRequest<ForecastResponse>(forecastUrl);
            if (!forecastData) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: 'Failed to retrieve forecast data',
                        },
                    ],
                    isError: true,
                };
            }

            const periods = forecastData.properties?.periods || [];
            if (periods.length === 0) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: 'No forecast periods available',
                        },
                    ],
                    isError: true,
                };
            }

            // Форматируем периоды прогноза
            const formattedForecast = periods.map((period: ForecastPeriod) =>
                [
                    `${period.name || 'Unknown'}:`,
                    `Temperature: ${period.temperature ?? 'Unknown'}°${period.temperatureUnit || 'F'}`,
                    `Wind: ${period.windSpeed || 'Unknown'} ${period.windDirection || ''}`,
                    `${period.shortForecast || 'No forecast available'}`,
                    '---',
                ].join('\n'),
            );

            const forecastText = `Forecast for ${latitude}, ${longitude}:\n\n${formattedForecast.join('\n')}`;

            return {
                content: [
                    {
                        type: 'text',
                        text: forecastText,
                    },
                ],
            };
        },
    );

    return server;
}
```

### Запуск сервера

Наконец, обслужим сервер через stdio:

```ts
serveStdio(createServer, {
    onerror: (error) => console.error('Weather MCP Server error:', error),
});
console.error('Weather MCP Server running on stdio');
```

`serveStdio` согласует ревизию протокола с каждым клиентом, поэтому один и тот же сервер отвечает и клиентам 2026-07-28, и клиентам, которые по-прежнему начинают с рукопожатия `initialize` эпохи 2025. Он вызывает `createServer()` всякий раз, когда нужен экземпляр, в том числе один раз для пробы `server/discover`, которая отбрасывается, если клиент откатывается к `initialize`. Поэтому фабрика каждый раз возвращает новый `McpServer`. Ручная связка через `server.connect(new StdioServerTransport())` по-прежнему компилируется, но сервер, запущенный так, обслуживает только клиентов эпохи 2025.

Не забудьте выполнить `npm run build`, чтобы собрать сервер. Это важный шаг для успешного подключения сервера.

Чтобы проверить, что сервер отвечает клиентам 2026-07-28, перечислите его инструменты через [Inspector CLI](https://modelcontextprotocol.io/docs/tools/inspector/cli) в [эпохе протокола](https://modelcontextprotocol.io/docs/tools/inspector/protocol-eras) `modern`:

```bash
npx @modelcontextprotocol/inspector --cli node build/index.js --protocol-era modern --method tools/list
```

По умолчанию Inspector использует эпоху `legacy`, которая проверяет только рукопожатие эпохи 2025, поэтому выполните ту же команду ещё раз с `--protocol-era legacy`. Оба запуска должны перечислить `get_alerts` и `get_forecast`.

Теперь протестируем сервер из существующего MCP‑хоста — Claude for Desktop.

## Тестирование сервера в Claude for Desktop

Сначала убедитесь, что у вас установлен Claude for Desktop. [Скачать последнюю версию можно здесь](https://claude.ai/download). Если он уже установлен, **убедитесь, что приложение обновлено до последней версии**.

Нам нужно сконфигурировать Claude for Desktop для MCP‑серверов, которые вы хотите использовать. Для этого откройте конфигурацию приложения по пути `~/Library/Application Support/Claude/claude_desktop_config.json` в текстовом редакторе. Если файла нет — создайте его.

Например, если у вас установлен [VS Code](https://code.visualstudio.com/):

=== "Linux"

    ```sh
    code ~/.config/Claude/claude_desktop_config.json
    ```

=== "macOS"

    ```sh
    code ~/Library/Application\ Support/Claude/claude_desktop_config.json
    ```

=== "Windows"

    ```powershell
    code $env:AppData\Claude\claude_desktop_config.json
    ```

Затем добавьте ваши серверы в ключ `mcpServers`. Элементы UI для MCP появятся в Claude for Desktop только если настроен хотя бы один сервер.

В нашем случае добавим единственный сервер погоды следующим образом:

=== "macOS/Linux"

    ```json
    {
        "mcpServers": {
            "weather": {
                "command": "node",
                "args": ["/ABSOLUTE/PATH/TO/PARENT/FOLDER/weather/build/index.js"]
            }
        }
    }
    ```

=== "Windows"

    ```json
    {
        "mcpServers": {
            "weather": {
                "command": "node",
                "args": ["C:\\PATH\\TO\\PARENT\\FOLDER\\weather\\build\\index.js"]
            }
        }
    }
    ```

Это сообщает Claude for Desktop:

1.  Есть MCP‑сервер с именем «weather»
2.  Запускать его командой `node /ABSOLUTE/PATH/TO/PARENT/FOLDER/weather/build/index.js`

Сохраните файл и перезапустите **Claude for Desktop**.

### Тест с командами

Задайте Claude for Desktop такие вопросы. Он должен вызвать инструменты вашего сервера `weather`:

- What’s the weather in Sacramento?
- What are the active weather alerts in Texas?

![What’s the weather in Sacramento?](./build-mcp-server-1.png)

![What are the active weather alerts in Texas?](./build-mcp-server-4.png)

Если этого не произошло, см. раздел [Устранение неполадок](#troubleshooting).

!!!info ""

    Поскольку используется Национальная метеослужба США, запросы будут работать только для локаций в США.

## Что происходит «под капотом»

Когда вы задаёте вопрос:

1.  Клиент отправляет ваш вопрос Claude
2.  Claude анализирует доступные инструменты и решает, какие использовать
3.  Клиент выполняет выбранные инструменты через MCP‑сервер
4.  Результаты отправляются обратно Claude
5.  Claude формирует ответ на естественном языке
6.  Ответ показывается вам

## Устранение неполадок {#troubleshooting}

### Проблемы интеграции с Claude for Desktop

**Получение логов Claude for Desktop**

Логи Claude.app, связанные с MCP, пишутся в файлы в `~/Library/Logs/Claude` (macOS) или `~/.config/Claude/logs/` (Linux):

- `mcp.log` содержит общие логи о подключениях MCP и ошибках подключения.
- Файлы с именами `mcp-server-SERVERNAME.log` содержат вывод stderr указанного сервера. Серверы stdio могут использовать stderr для всего логирования, поэтому эти файлы не ограничиваются ошибками.

Следующей командой можно показать последние логи и следить за новыми:

=== "macOS"

    ```bash
    # Проверяем логи Claude на ошибки
    tail -n 20 -f ~/Library/Logs/Claude/mcp*.log
    ```

=== "Linux"

    ```bash
    # Проверяем логи Claude на ошибки
    tail -n 20 -f ~/.config/Claude/logs/mcp*.log
    ```

**Сервер не появляется в Claude**

1.  Проверьте синтаксис файла `claude_desktop_config.json`
2.  Убедитесь, что путь к проекту абсолютный, а не относительный
3.  Полностью перезапустите Claude for Desktop

!!! warning "Важно"

    Чтобы правильно перезапустить Claude for Desktop, приложение нужно полностью закрыть:

    - **Windows**: щёлкните правой кнопкой по значку Claude в системном трее (он может быть скрыт в меню скрытых значков) и выберите «Quit» или «Exit».
    - **macOS**: используйте Cmd+Q или выберите «Quit Claude» в строке меню.
    - **Linux**: щёлкните правой кнопкой по значку Claude в системном трее и выберите «Quit» либо выполните в терминале `pkill -f claude-desktop`.

    Простое закрытие окна не завершает приложение полностью, и изменения конфигурации MCP‑сервера не вступят в силу.

**Вызовы инструментов молча завершаются ошибкой**

Если Claude пытается использовать инструменты, но они завершаются ошибкой:

1.  Проверьте логи Claude на ошибки
2.  Убедитесь, что сервер собирается и запускается без ошибок
3.  Попробуйте перезапустить Claude for Desktop

**Ничего из этого не помогает. Что делать?**

Обратитесь к [руководству по отладке](https://modelcontextprotocol.io/docs/tools/debugging): там есть более удобные инструменты и более подробные указания.

### Проблемы Weather API

**Ошибка: Failed to retrieve grid point data**

Обычно это значит одно из следующего:

1.  Координаты находятся за пределами США
2.  У NWS API есть неполадки
3.  Вас ограничивают по частоте запросов

Исправление:

- Проверьте, что используете координаты в США
- Добавьте небольшую задержку между запросами
- Проверьте страницу статуса NWS API

**Ошибка: No active alerts for \[STATE]**

Это не ошибка: просто сейчас нет активных погодных предупреждений для этого штата. Попробуйте другой штат или проверьте во время суровой погоды.

!!! note "Примечание"

    Для более продвинутого устранения неполадок см. руководство [Debugging MCP](https://modelcontextprotocol.io/docs/tools/debugging).

## Дальнейшие шаги

- [Создание клиента](https://modelcontextprotocol.io/docs/develop/build-client) — как написать собственный MCP‑клиент, который подключается к вашему серверу
- [Примеры серверов](https://modelcontextprotocol.io/examples) — галерея официальных MCP‑серверов и реализаций
- [Руководство по отладке](https://modelcontextprotocol.io/docs/tools/debugging) — как эффективно отлаживать MCP‑серверы и интеграции
- [Сборка с Agent Skills](https://modelcontextprotocol.io/docs/develop/build-with-agent-skills) — навыки агента, которые проводят AI‑ассистентов через проектирование сервера

<small>Источник — <https://modelcontextprotocol.io/docs/develop/build-server></small>
