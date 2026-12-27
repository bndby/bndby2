import { mock } from 'node:test';
import { daylight } from '../docs/mario/sky.js';
import { createGame, step, LEVELS, IDLE } from '../docs/mario/game.js';
import { createDriver, drive } from '../docs/mario/ai.js';
import { TILE, Tile, idx } from '../docs/mario/tiles.js';

function assert(cond, message) {
	if (!cond) throw new Error(message);
}

function seededRandom(seed) {
	return () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return seed / 2 ** 32;
	};
}

function lightingCycle() {
	for (const theme of ['overworld', 'athletic', 'bridge', 'sky']) {
		const midnight = daylight(0, theme);
		const noon = daylight(12, theme);
		assert(
			midnight.stars === 1 &&
				!midnight.sun &&
				noon.sun &&
				noon.stars === 0,
			theme + ' перепутаны день и ночь',
		);
		assert(
			daylight(6.5, theme).mid !== daylight(18, theme).mid,
			theme + ' утро и вечер совпадают',
		);
		let previous = midnight;
		for (let minute = 1; minute <= 1440; minute++) {
			const current = daylight(minute / 60, theme);
			for (const key of [
				'top',
				'mid',
				'light',
				'lit',
				'shade',
				'far',
				'near',
				'trees',
			]) {
				const diff = [1, 3, 5].map((i) =>
					Math.abs(
						parseInt(previous[key].slice(i, i + 2), 16) -
							parseInt(current[key].slice(i, i + 2), 16),
					),
				);
				assert(
					Math.max(...diff) <= 5,
					theme + ' скачок освещения на минуте ' + minute,
				);
			}
			assert(
				Math.abs(previous.stars - current.stars) < 0.02,
				theme + ' звёзды появились резко',
			);
			if (current.sun === previous.sun)
				assert(
					Math.abs(previous.progress - current.progress) < 0.002,
					theme + ' скачок светила',
				);
			previous = current;
		}
	}
}

lightingCycle();
console.log('lighting cycle ok');

function physics() {
	const state = createGame({ skipCard: true });
	const y0 = state.mario.y;
	for (let i = 0; i < 40; i += 1) step(state, IDLE);
	assert(
		Math.abs(state.mario.y - y0) < 1.2,
		`стоит на земле: ${state.mario.y} vs ${y0}`,
	);
	assert(state.mode === 'play', 'режим play');

	for (let i = 0; i < 24; i += 1) {
		step(state, { dir: 1, run: true, jump: 'none', down: false });
	}
	const before = state.mario.y;
	for (let i = 0; i < 18; i += 1) {
		step(state, { dir: 1, run: true, jump: 'full', down: false });
	}
	assert(
		state.mario.y < before - 40,
		`прыжок недостаточно высокий: ${before - state.mario.y}`,
	);
}

function simulate(index, maxFrames) {
	const state = createGame({ levelIndex: index, skipCard: true });
	const driver = createDriver();
	let deaths = 0;
	let lastCause = '';
	for (let frame = 0; frame < maxFrames; frame += 1) {
		const action = drive(state, driver);
		const before = state.mode;
		step(state, state.mode === 'play' ? action : IDLE);
		if (state.mode === 'dead' && before !== 'dead') {
			deaths += 1;
			lastCause = state.deathCause;
		}
		const finishing =
			state.mode === 'victory' ||
			state.mode === 'pole' ||
			state.mode === 'tally' ||
			state.mode === 'walkoff' ||
			state.mode === 'clear' ||
			state.mode === 'collapse';
		if (finishing && state.levelIndex === index) {
			return report(state, index, deaths, lastCause, true);
		}
		if (
			state.mode === 'gameover' ||
			(state.levelIndex !== index && state.mode === 'card')
		) {
			return report(state, index, deaths, lastCause, false);
		}
	}
	return report(state, index, deaths, lastCause, false);
}

function report(state, index, deaths, cause, cleared) {
	const level = LEVELS[index];
	// После потери жизни монеты в игре сохраняются. Оцениваем только текущую попытку.
	const coins = state.coinTotal - state.coinsAtStart - state.bonusCoins;
	return {
		id: level.id,
		cleared,
		coins,
		budget: level.coinBudget,
		bonus: state.bonusCoins,
		kills: state.kills,
		enemies: level.enemyBudget,
		powerups: state.powerups,
		powerBudget: level.powerups,
		deaths,
		cause,
		x: Math.round(state.mario.x),
		mode: state.mode,
	};
}

const ids = new Set();
assert(LEVELS.length === 32, `уровней ${LEVELS.length}, ожидалось 32`);
for (const level of LEVELS) {
	assert(!ids.has(level.id), `дубль ${level.id}`);
	ids.add(level.id);
	assert(level.exit, `${level.id} без выхода`);
	assert(level.coinBudget > 0, `${level.id} без монет`);
	assert(level.powerups > 0, `${level.id} без гриба/звезды`);
	assert(level.w > 24, `${level.id} слишком короткий`);
}

physics();
powerChain();
console.log('physics ok, levels', LEVELS.length);

function giveMushroom(state) {
	const mario = state.mario;
	state.items.push({
		kind: 'mushroom',
		x: mario.x,
		y: mario.y + mario.h - 16,
		w: 16,
		h: 16,
		vx: 0,
		vy: 0,
		emerge: 0,
		dir: 1,
		alive: true,
	});
}

function powerChain() {
	const state = createGame({ skipCard: true });
	const lives = state.lives;
	assert(state.mario.form === 'small', 'старт маленький');
	giveMushroom(state);
	step(state, IDLE);
	assert(
		state.mario.form === 'big',
		`первый гриб растит, сейчас ${state.mario.form}`,
	);
	assert(state.mario.h === 32, `высокий рост ${state.mario.h}`);
	assert(state.lives === lives, 'жизнь после гриба');
	step(state, { dir: 1, run: true, jump: 'none', down: false });
	assert(state.shots.length === 0, 'большой ещё не стреляет');

	giveMushroom(state);
	step(state, IDLE);
	assert(
		state.mario.form === 'fire',
		`второй гриб даёт огонь, сейчас ${state.mario.form}`,
	);
	assert(state.mario.h === 32, 'огонь остаётся высоким');
	const beforeShots = state.shots.length;
	step(state, { dir: 1, run: true, jump: 'none', down: false });
	assert(state.shots.length > beforeShots, 'огненный стреляет');

	state.mario.vy = 0;
	state.mario.vx = 0;
	state.mario.onGround = true;
	state.shots = [];
	state.enemies.push({
		kind: 'goomba',
		x: state.mario.x + 2,
		y: state.mario.y + state.mario.h - 16,
		w: 16,
		h: 16,
		vx: 0,
		vy: 0,
		alive: true,
		dir: 1,
		speed: 0.2,
	});
	step(state, IDLE);
	assert(
		state.mario.form === 'small',
		`первый удар уменьшает, сейчас ${state.mario.form}`,
	);
	assert(state.mario.h === 16, `после удара рост ${state.mario.h}`);
	assert(state.lives === lives, 'первый удар не забирает жизнь');
	assert(state.mode === 'play', `после удара режим ${state.mode}`);

	state.mario.invuln = 1;
	const enemy = state.enemies.find(
		(actor) => actor.alive && actor.kind === 'goomba',
	);
	assert(enemy, 'гумба на месте');
	enemy.x = state.mario.x;
	enemy.y = state.mario.y;
	step(state, IDLE);
	assert(
		state.lives === lives - 1,
		`второй удар забирает жизнь: ${state.lives}`,
	);
	assert(
		state.mario.dead || state.mode === 'dead',
		`второй удар смертелен: ${state.mode}`,
	);
}

function placeBeforePit(state, tileX) {
	const mario = state.mario;
	mario.x = tileX * 16 - mario.w - 1;
	mario.y = 13 * 16 - mario.h;
	mario.vx = 0;
	mario.vy = 0;
	mario.onGround = true;
	mario.dead = false;
	state.mode = 'play';
	state.camX = Math.max(0, mario.x - 80);
}

function pitAndStairs() {
	const index = LEVELS.findIndex((level) => level.id === '1-2');
	const dropped = createGame({ levelIndex: index, skipCard: true });
	placeBeforePit(dropped, 48);
	let cause = '';
	for (let i = 0; i < 80; i += 1) {
		step(dropped, { dir: 1, run: true, jump: 'none', down: false });
		if (dropped.mario.dead || dropped.mode === 'dead') {
			cause = dropped.deathCause;
			break;
		}
	}
	assert(
		cause === 'lava' || cause === 'pit',
		`узкая пропасть убивает, сейчас ${cause || dropped.mode} y=${dropped.mario.y.toFixed(1)}`,
	);

	const wide = createGame({ levelIndex: index, skipCard: true });
	placeBeforePit(wide, 96);
	cause = '';
	for (let i = 0; i < 80; i += 1) {
		step(wide, { dir: 1, run: true, jump: 'none', down: false });
		if (wide.mario.dead || wide.mode === 'dead') {
			cause = wide.deathCause;
			break;
		}
	}
	assert(
		cause === 'lava' || cause === 'pit',
		`широкая пропасть убивает, сейчас ${cause || wide.mode}`,
	);

	const jumped = createGame({ levelIndex: index, skipCard: true });
	placeBeforePit(jumped, 48);
	for (let i = 0; i < 70; i += 1) {
		step(jumped, { dir: 1, run: true, jump: 'full', down: false });
	}
	assert(
		!jumped.mario.dead && jumped.mode === 'play',
		`прыжок через пропасть выживает, сейчас ${jumped.deathCause || jumped.mode}`,
	);
	assert(
		jumped.mario.x > 50 * 16,
		`прыжок переносит за пропасть, x=${jumped.mario.x.toFixed(1)}`,
	);

	const lip = createGame({ levelIndex: index, skipCard: true });
	placeBeforePit(lip, 48);
	for (let i = 0; i < 8; i += 1) step(lip, IDLE);
	assert(!lip.mario.dead, 'стояние у края пропасти безопасно');

	const stairs = createGame({ skipCard: true });
	stairs.mario.x = 72 * 16 - stairs.mario.w - 2;
	stairs.mario.y = 13 * 16 - stairs.mario.h;
	stairs.mario.onGround = true;
	stairs.mario.vx = 0;
	stairs.mario.vy = 0;
	const ground = stairs.mario.y;
	for (let i = 0; i < 40; i += 1) {
		step(stairs, { dir: 1, run: true, jump: 'none', down: false });
	}
	assert(
		stairs.mario.y < ground - 10,
		`ступенька поднимает, y=${stairs.mario.y.toFixed(1)} vs ${ground}`,
	);
	assert(!stairs.mario.dead, 'ступенька не убивает');
}

pitAndStairs();
console.log('pits ok');

function hitOverhead(tileX, tile, form) {
	const state = createGame({ skipCard: true });
	state.tiles[idx(tileX, 9, state.w)] = tile;
	state.mario.form = form;
	state.mario.h = form === 'small' ? 16 : 32;
	state.mario.x = tileX * TILE;
	state.mario.y = 10 * TILE;
	state.mario.vy = -4;
	state.mario.vx = 0;
	state.mario.onGround = false;
	step(state, { dir: 0, run: false, jump: 'full', down: false });
	return state;
}

function blockFx() {
	const coin = hitOverhead(16, Tile.Question, 'small');
	assert(
		coin.fx.some((fx) => fx.kind === 'coin'),
		'из вопросика вылетает монетка',
	);
	assert(
		coin.tiles[idx(16, 9, coin.w)] === Tile.Used,
		'вопросик становится пустым',
	);
	const brick = hitOverhead(20, Tile.Brick, 'big');
	const shards = brick.fx.filter((fx) => fx.kind === 'shard');
	assert(shards.length >= 4, `осколков кирпича ${shards.length}`);
	assert(brick.tiles[idx(20, 9, brick.w)] === Tile.Empty, 'кирпич исчезает');
}

blockFx();
console.log('blocks ok');

function catchBonuses() {
	// Над героем длинный ряд блоков, предмету нужно время, чтобы скатиться.
	for (const [tile, dir] of [
		[Tile.Mushroom, 1],
		[Tile.Mushroom, -1],
		[Tile.HiddenOneUp, 1],
		[Tile.Star, 1],
	]) {
		const state = hitOverhead(21, tile, 'small');
		const item = state.items.find((i) => i.emerge > 0);
		state.items = [item];
		state.enemies = [];
		item.dir = dir;
		if (dir < 0) state.mario.x += 33;
		const driver = createDriver(() => 0.5);
		let waited = 0;
		for (let t = 0; t < 160 && !state.powerups; t++) {
			const action = drive(state, driver);
			if (
				!action.dir &&
				state.mario.onGround &&
				Math.abs(state.mario.vx) < 0.1
			)
				waited++;
			step(state, action);
		}
		assert(
			state.powerups === 1 && !item.alive,
			'Пропущен бонус из блока ' + tile,
		);
		if (dir < 0)
			assert(
				waited > 5 && state.mario.x < 21 * TILE,
				'Герой не вернулся за грибом',
			);
		for (let t = 0; t < 160; t++) step(state, drive(state, driver));
		assert(
			state.mode === 'play' && state.mario.x > 30 * TILE,
			'После подбора герой не продолжил путь',
		);
	}
	const state = createGame({ skipCard: true });
	const driver = createDriver(seededRandom(123));
	state.mario.x = 66 * TILE;
	state.items = [];
	state.enemies = [];
	giveMushroom(state);
	Object.assign(state.items[0], { x: 70 * TILE, y: 204 });
	for (let t = 0; t < 180; t++) step(state, drive(state, driver));
	assert(
		!state.powerups && state.mode === 'play' && state.mario.x > 72 * TILE,
		'Герой увлёкся упавшим в яму грибом',
	);
}

catchBonuses();
console.log('bonus interception ok');

function escapeBricks() {
	const index = LEVELS.findIndex((level) => level.id === '2-1');
	const state = createGame({ levelIndex: index, skipCard: true });
	state.mario.form = 'small';
	state.mario.h = 16;
	state.mario.x = 884;
	state.mario.y = 160;
	state.mario.vx = 0;
	state.mario.vy = 0;
	state.mario.onGround = true;
	state.camX = 750;
	state.camMax = 750;
	for (const enemy of state.enemies) {
		if (enemy.x > 640 && enemy.x < 960) enemy.alive = false;
	}
	const driver = createDriver(seededRandom(28));
	let mounted = false;
	let minX = state.mario.x;
	for (let frame = 0; frame < 700; frame += 1) {
		const action = drive(state, driver);
		step(state, state.mode === 'play' ? action : IDLE);
		if (state.mario.x < minX) minX = state.mario.x;
		const feet = state.mario.y + state.mario.h;
		if (
			state.mario.onGround &&
			feet <= 9 * TILE + 1 &&
			state.mario.x >= 49 * TILE
		) {
			mounted = true;
			break;
		}
		if (state.mode !== 'play') break;
	}
	assert(
		mounted,
		`2-1 не забрался на кирпичи x=${Math.round(state.mario.x)} y=${Math.round(state.mario.y)} mode=${state.mode}`,
	);
	assert(
		minX > 38 * TILE,
		`2-1 отступил слишком далеко: ${Math.round(minX)}`,
	);
}

escapeBricks();
console.log('escape ok');

function crossGap() {
	const index = LEVELS.findIndex((level) => level.id === '1-3');
	const state = createGame({ levelIndex: index, skipCard: true });
	for (const enemy of state.enemies) {
		if (enemy.x > 400 && enemy.x < 900) enemy.alive = false;
	}
	state.mario.form = 'big';
	state.mario.h = 32;
	state.mario.x = 552;
	state.mario.y = 160;
	state.mario.vx = 0;
	state.mario.vy = 0;
	state.mario.onGround = true;
	state.camX = 418;
	state.camMax = 418;
	const driver = createDriver(seededRandom(17));
	for (let frame = 0; frame < 500; frame += 1) {
		const action = drive(state, driver);
		step(state, state.mode === 'play' ? action : IDLE);
		if (state.mario.x > 700 && state.mode === 'play') return;
	}
	assert(
		false,
		`1-3 не перепрыгнул разрыв x=${Math.round(state.mario.x)} y=${Math.round(state.mario.y)} mode=${state.mode}`,
	);
}

crossGap();
console.log('gap ok');

function pipePlants() {
	let count = 0;
	for (const level of LEVELS) {
		for (const e of level.enemies) {
			if (e.kind !== 'piranha') continue;
			count++;
			const left = (e.x + e.w / 2) / TILE - 1;
			const row = e.top / TILE;
			for (const col of [left, left + 1]) {
				const lip = idx(col, row, level.w);
				assert(
					level.tiles[lip] === Tile.Pipe &&
						level.tiles[lip - level.w] !== Tile.Pipe,
					level.id + ' растение вне горловины',
				);
			}
		}
	}
	const state = createGame({ levelIndex: 1, skipCard: true });
	const plant = state.enemies.find((e) => e.kind === 'piranha');
	state.enemies = [plant];
	const heights = [];
	for (let i = 0; i < 190; i++) {
		heights.push(plant.h);
		assert(
			plant.y + plant.h === plant.top && plant.exposed === plant.h > 0,
			'рассинхронизация растения и трубы',
		);
		step(state, IDLE);
	}
	for (let i = 0; i <= 30; i++) {
		assert(
			Math.abs(heights[60 + i] - heights[170 - i]) < 0.001,
			'несимметричный ход растения',
		);
		if (i)
			assert(
				heights[60 + i] > heights[59 + i] &&
					heights[60 + i] - heights[59 + i] < 1.3,
				'скачок растения',
			);
	}
	assert(
		heights[60] === 0 &&
			heights[90] === plant.fullHeight &&
			heights[140] === plant.fullHeight &&
			heights[170] === 0,
		'неполный ход растения',
	);
	const m = state.mario;
	m.x = plant.x;
	m.y = plant.top - m.h;
	for (let i = 0; i < 200; i++) step(state, IDLE);
	assert(!plant.exposed && !m.dead, 'растение вылезло под героем');
	m.x -= 70;
	for (let i = 0; i < 75; i++) step(state, IDLE);
	assert(
		plant.h === plant.fullHeight / 2,
		'растение не возобновило движение',
	);
	m.x = plant.x;
	m.y = plant.top - m.h;
	step(state, IDLE);
	assert(m.dead, 'видимая часть растения не наносит урон');
	console.log('pipe plants ok', count);
}

function secretRooms() {
	let rooms = 0,
		shortcuts = 0;
	for (const [levelIndex, level] of LEVELS.entries()) {
		for (const warp of level.warps) {
			const state = createGame({ levelIndex, skipCard: true });
			state.mario.x = warp.x + 8;
			state.mario.y = warp.y - state.mario.h;
			step(state, { ...IDLE, down: true });
			assert(
				state.levelIndex === levelIndex && state.mode === 'play',
				level.id + ' переход вперёд',
			);
			shortcuts++;
		}
		const gate = level.secret;
		if (!gate) continue;
		rooms++;
		const state = createGame({ levelIndex, skipCard: true });
		const map = state.tiles;
		state.mario.x = gate.x + (gate.w - state.mario.w) / 2;
		if (gate.vine) {
			state.mario.y = gate.y + TILE;
			state.mario.onGround = false;
			state.mario.vy = -4;
			step(state, { ...IDLE, jump: 'full' });
		} else {
			state.mario.y = gate.y - state.mario.h;
			step(state, { ...IDLE, down: true });
		}
		assert(state.mode === 'secretIn', level.id + ' вход не сработал');
		const driver = createDriver(seededRandom(123 + levelIndex * 300));
		let entered = false;
		for (let i = 0; i < 1200; i++) {
			step(state, drive(state, driver));
			if (state.home) entered = true;
			if (entered && !state.home) break;
		}
		assert(
			entered &&
				state.mode === 'play' &&
				state.tiles === map &&
				!state.secret &&
				state.levelIndex === levelIndex,
			level.id + ' ошибка возврата',
		);
		assert(
			state.mario.x + state.mario.w / 2 === gate.x + gate.w / 2 &&
				state.mario.y + state.mario.h === gate.y,
			level.id + ' сместился выход',
		);
		assert(
			state.bonusCoins > 0 &&
				state.coinTotal === state.bonusCoins &&
				state.score > 0,
			level.id + ' потеря монет',
		);
	}
	assert(
		rooms === 13 && shortcuts === 6,
		'изменилось количество секретов или переходов',
	);
	console.log('secret rooms ok', rooms, 'disabled shortcuts', shortcuts);
}

pipePlants();
secretRooms();

function attemptTrace(seed) {
	const state = createGame({ skipCard: true });
	const driver = createDriver(seededRandom(seed));
	const jumps = [];
	for (let frame = 0; frame < 600; frame++) {
		step(state, drive(state, driver));
		if (state.events.some((event) => event.type === 'jump')) {
			jumps.push(Math.round(state.mario.x));
		}
	}
	return jumps.join(',');
}

const traces = [1, 2, 3, 4].map(attemptTrace);
assert(new Set(traces).size === traces.length, 'Повторяются точки прыжков');
assert(traces[0] === attemptTrace(1), 'Не удалось воспроизвести забег');

function missedExit() {
	const levelIndex = LEVELS.findIndex((level) => level.id === '5-4');
	const state = createGame({ levelIndex, skipCard: true });
	const driver = createDriver(seededRandom(42));
	state.mario.x = state.exit.x + 80;
	state.mario.vx = 2.55;
	for (let i = 0; i < 100 && state.mode === 'play'; i++)
		step(state, drive(state, driver));
	assert(
		state.mode === 'collapse',
		'5-4 не вернулся к топору после перелёта',
	);
}

missedExit();
console.log('routes ok');

let coins = 0;
let powerups = 0;
for (const [index, level] of LEVELS.entries()) {
	// Помимо выбора маршрута, при загрузке замка случайны таймеры босса.
	const random = mock.method(Math, 'random', seededRandom(123 + index * 300));
	const started = Date.now();
	const result = simulate(index, 9000);
	random.mock.restore();
	coins += result.coins;
	powerups += result.powerups;
	const ms = Date.now() - started;
	const coinPct = Math.round((result.coins / result.budget) * 100);
	console.log(
		`${result.id} cleared=${result.cleared} coins=${result.coins}/${result.budget} (${coinPct}%) bonus=${result.bonus} kills=${result.kills}/${result.enemies} power=${result.powerups}/${result.powerBudget} deaths=${result.deaths} cause=${result.cause} x=${result.x} mode=${result.mode} ${ms}ms`,
	);
	assert(
		result.cleared,
		`${level.id} не пройден: ${result.mode} ${result.cause}`,
	);
}

const availableCoins = LEVELS.reduce((n, level) => n + level.coinBudget, 0);
const availablePowerups = LEVELS.reduce((n, level) => n + level.powerups, 0);
assert(
	coins > availableCoins / 2,
	`Собрано только ${coins}/${availableCoins} монет`,
);
assert(
	powerups > availablePowerups / 2,
	`Собрано только ${powerups}/${availablePowerups} усилений`,
);
console.log(
	`rewards ok: coins=${coins}/${availableCoins} power=${powerups}/${availablePowerups}`,
);
