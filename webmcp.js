(() => {
	const EMPTY_SCHEMA = { type: 'object', properties: {} };
	const READ_ANNOTATIONS = {
		effectHint: 'none',
		outputTrustHint: 'trusted',
		audienceHint: 'user',
	};
	const NAV_ANNOTATIONS = {
		effectHint: 'modifies',
		outputTrustHint: 'trusted',
		audienceHint: 'user',
	};
	const CATEGORY_ALIASES = {
		ai: 'ai',
		js: 'js',
		javascript: 'js',
		typescript: 'js',
		react: 'react',
		css: 'css',
		pwa: 'pwa',
		tools: 'tools',
		quantum: 'quantum',
		квант: 'quantum',
	};
	const MAX_RESULTS = 8;
	const MAX_MARKDOWN_CHARS = 12000;

	const catalogState = {
		promise: null,
	};

	function manager() {
		if (
			window.toolManager &&
			typeof window.toolManager.registerTool === 'function'
		) {
			return { kind: 'specified', api: window.toolManager };
		}
		const trial = document.modelContext || navigator.modelContext;
		if (trial && typeof trial.registerTool === 'function') {
			return { kind: 'trial', api: trial };
		}
		return null;
	}

	function trialAnnotations(annotations) {
		if (!annotations) return undefined;
		return {
			readOnlyHint: annotations.effectHint === 'none',
			consequentialHint: annotations.effectHint === 'consequential',
			untrustedContentHint: annotations.outputTrustHint === 'untrusted',
			debugging: annotations.audienceHint === 'developer',
		};
	}

	function catalogUrl() {
		return new URL('/webmcp-catalog.json', window.location.origin).href;
	}

	function loadCatalog() {
		if (!catalogState.promise) {
			catalogState.promise = fetch(catalogUrl())
				.then((response) => {
					if (!response.ok) {
						throw new Error('Не удалось загрузить каталог сайта.');
					}
					return response.json();
				})
				.catch((error) => {
					catalogState.promise = null;
					throw error;
				});
		}
		return catalogState.promise;
	}

	function normalize(text) {
		return String(text || '')
			.toLowerCase()
			.replace(/ё/g, 'е');
	}

	function tokens(query) {
		return normalize(query)
			.split(/[^\p{L}\p{N}]+/u)
			.filter(Boolean);
	}

	function resolveCategory(value) {
		if (!value) return null;
		const key = normalize(value).trim();
		return CATEGORY_ALIASES[key] || null;
	}

	function scoreEntry(entry, queryTokens) {
		if (!queryTokens.length) return 1;
		const title = normalize(entry.title);
		const description = normalize(entry.description);
		const category = normalize(entry.category);
		let score = 0;
		for (const token of queryTokens) {
			if (title.includes(token)) score += 5;
			else if (description.includes(token)) score += 3;
			else if (category.includes(token)) score += 1;
			else return 0;
		}
		return score;
	}

	function pageHeadings() {
		const root =
			document.querySelector('article') ||
			document.querySelector('.md-content') ||
			document.body;
		return [...root.querySelectorAll('h1, h2, h3')]
			.map((node) => ({
				level: Number(node.tagName.slice(1)),
				text: (node.textContent || '').replace(/\s+/g, ' ').trim(),
				id: node.id || null,
			}))
			.filter((item) => item.text);
	}

	function markdownAlternate() {
		const link = document.querySelector(
			'link[rel="alternate"][type="text/markdown"]',
		);
		return link ? link.href : null;
	}

	function sameOriginUrl(value) {
		const url = new URL(String(value || ''), window.location.href);
		if (url.origin !== window.location.origin) {
			throw new Error('Можно открывать только страницы этого сайта.');
		}
		if (url.protocol !== 'http:' && url.protocol !== 'https:') {
			throw new Error('Поддерживаются только http и https.');
		}
		return url;
	}

	function tools() {
		return [
			{
				name: 'search_posts',
				title: 'Поиск по переводам',
				description:
					'Ищет переводы и заметки на bnd.by по фразе и необязательной категории. Пустой запрос возвращает свежие материалы.',
				inputSchema: {
					type: 'object',
					properties: {
						query: {
							type: 'string',
							description:
								'Поисковая фраза. Можно оставить пустой, чтобы получить свежие материалы.',
						},
						category: {
							type: 'string',
							description:
								'Категория: ai, js, react, css, pwa, tools или quantum.',
						},
						limit: {
							type: 'integer',
							minimum: 1,
							maximum: MAX_RESULTS,
							description: 'Сколько результатов вернуть.',
						},
					},
				},
				outputSchema: {
					type: 'object',
					properties: {
						query: { type: 'string' },
						category: { type: ['string', 'null'] },
						results: {
							type: 'array',
							items: {
								type: 'object',
								properties: {
									title: { type: 'string' },
									url: { type: 'string' },
									markdown_url: { type: 'string' },
									description: { type: 'string' },
									category: { type: ['string', 'null'] },
									date: { type: ['string', 'null'] },
								},
								required: ['title', 'url', 'markdown_url'],
							},
						},
					},
					required: ['query', 'category', 'results'],
				},
				annotations: READ_ANNOTATIONS,
				async execute(input, options) {
					const catalog = await loadCatalog();
					const query = String(input.query || '').trim();
					const category = resolveCategory(input.category);
					if (input.category && !category) {
						throw new Error(
							'Неизвестная категория. Используйте ai, js, react, css, pwa, tools или quantum.',
						);
					}
					const limit = Math.min(
						MAX_RESULTS,
						Math.max(1, Number(input.limit) || 5),
					);
					const queryTokens = tokens(query);
					const results = catalog.posts
						.filter(
							(post) => !category || post.category === category,
						)
						.map((post) => ({
							post,
							score: scoreEntry(post, queryTokens),
						}))
						.filter((item) => item.score > 0)
						.sort(
							(a, b) =>
								b.score - a.score ||
								String(b.post.date || '').localeCompare(
									String(a.post.date || ''),
								),
						)
						.slice(0, limit)
						.map((item) => ({
							title: item.post.title,
							url: item.post.url,
							markdown_url: item.post.markdown_url,
							description: item.post.description,
							category: item.post.category,
							date: item.post.date,
						}));
					return { query, category, results };
				},
			},
			{
				name: 'get_profile',
				title: 'Профиль автора',
				description:
					'Возвращает краткий профиль Юрия Бондаренко: роль, опыт, навыки, контакты и ссылку на резюме.',
				inputSchema: EMPTY_SCHEMA,
				outputSchema: {
					type: 'object',
					properties: {
						name: { type: 'string' },
						title: { type: 'string' },
						summary: { type: 'string' },
						skills: { type: 'array', items: { type: 'string' } },
						experience: { type: 'array' },
						contact: { type: 'object' },
						cv_url: { type: 'string' },
						home_url: { type: 'string' },
					},
					required: ['name', 'title', 'summary', 'contact', 'cv_url'],
				},
				annotations: READ_ANNOTATIONS,
				async execute(_input, options) {
					const catalog = await loadCatalog();
					return catalog.profile;
				},
			},
			{
				name: 'list_projects',
				title: 'Проекты',
				description:
					'Возвращает проекты с главной страницы bnd.by и ссылки на них.',
				inputSchema: EMPTY_SCHEMA,
				outputSchema: {
					type: 'object',
					properties: {
						projects: {
							type: 'array',
							items: {
								type: 'object',
								properties: {
									name: { type: 'string' },
									description: { type: 'string' },
									links: { type: 'array' },
								},
								required: ['name', 'description', 'links'],
							},
						},
					},
					required: ['projects'],
				},
				annotations: READ_ANNOTATIONS,
				async execute(_input, options) {
					const catalog = await loadCatalog();
					return { projects: catalog.projects };
				},
			},
			{
				name: 'get_current_article',
				title: 'Текущая страница',
				description:
					'Возвращает заголовок, адрес, оглавление и markdown открытой страницы bnd.by.',
				inputSchema: EMPTY_SCHEMA,
				outputSchema: {
					type: 'object',
					properties: {
						title: { type: 'string' },
						url: { type: 'string' },
						description: { type: 'string' },
						markdown_url: { type: ['string', 'null'] },
						headings: { type: 'array' },
						markdown: { type: 'string' },
						truncated: { type: 'boolean' },
					},
					required: [
						'title',
						'url',
						'headings',
						'markdown',
						'truncated',
					],
				},
				annotations: READ_ANNOTATIONS,
				async execute(_input, options) {
					const signal = options && options.signal;
					const markdownUrl = markdownAlternate();
					let markdown = '';
					if (markdownUrl) {
						const response = await fetch(markdownUrl, { signal });
						if (response.ok) markdown = await response.text();
					}
					const truncated = markdown.length > MAX_MARKDOWN_CHARS;
					return {
						title: document.title,
						url: window.location.href,
						description:
							document.querySelector('meta[name="description"]')
								?.content || '',
						markdown_url: markdownUrl,
						headings: pageHeadings(),
						markdown: truncated
							? markdown.slice(0, MAX_MARKDOWN_CHARS)
							: markdown,
						truncated,
					};
				},
			},
			{
				name: 'open_page',
				title: 'Открыть страницу',
				description:
					'Открывает страницу bnd.by по абсолютному или относительному адресу того же сайта.',
				inputSchema: {
					type: 'object',
					properties: {
						url: {
							type: 'string',
							description:
								'Адрес страницы на bnd.by, например /cv/ или полный URL.',
						},
					},
					required: ['url'],
				},
				outputSchema: {
					type: 'object',
					properties: {
						url: { type: 'string' },
						navigated: { type: 'boolean' },
					},
					required: ['url', 'navigated'],
				},
				annotations: NAV_ANNOTATIONS,
				async execute(input) {
					const url = sameOriginUrl(input.url);
					window.location.assign(url.href);
					return { url: url.href, navigated: true };
				},
			},
		];
	}

	async function registerTool(target, tool) {
		if (target.kind === 'specified') {
			await target.api.registerTool({
				name: tool.name,
				naturalLanguageProperties: {
					title: tool.title,
					description: tool.description,
					inputSchema: tool.inputSchema,
					outputSchema: tool.outputSchema,
					annotations: tool.annotations,
				},
				execute: tool.execute,
			});
			return;
		}
		await target.api.registerTool({
			name: tool.name,
			title: tool.title,
			description: tool.description,
			inputSchema: tool.inputSchema,
			outputSchema: tool.outputSchema,
			annotations: trialAnnotations(tool.annotations),
			execute: tool.execute,
		});
	}

	async function registerAll() {
		const target = manager();
		if (!target) return;
		const results = await Promise.allSettled(
			tools().map((tool) => registerTool(target, tool)),
		);
		for (const result of results) {
			if (result.status === 'rejected') {
				console.warn(
					'WebMCP: инструмент не зарегистрирован:',
					result.reason,
				);
			}
		}
	}

	const ready = registerAll();
	const target = manager();
	if (target && typeof target.api.waitForToolsUntil === 'function') {
		target.api.waitForToolsUntil(ready);
	}
})();
