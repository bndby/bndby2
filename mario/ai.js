import {
	IDLE,
	advanceItem,
	cloneState,
	corridorTrap,
	onSecretPipe,
	step,
} from './game.js';
import { TILE, Tile, idx, isSolid } from './tiles.js';

const RUN = { ...IDLE, dir: 1, run: true };
const WALK = { ...RUN, run: false };
const BACK = { ...RUN, dir: -1 };
const JUMP = { ...RUN, jump: 'full' };
const UP = { ...IDLE, jump: 'full' };
const BACK_JUMP = { ...BACK, jump: 'full' };
const ENTER = { ...IDLE, down: true };
const HORIZON = 120;
const DETOUR_LIMIT = 125;
const STROKES = [
	[RUN, 56],
	[JUMP, 56],
	[IDLE, 56],
	[UP, 56],
	[BACK, 56],
	[JUMP, 14],
	[JUMP, 28],
	[RUN, 14],
	[RUN, 28],
	[RUN, 42],
];

export function createDriver(random = Math.random) {
	return { random, player: null, plan: [], frame: 0 };
}

function startAttempt(memory, state) {
	const { mario, secret } = state;
	const { random } = memory;
	memory.player = mario;
	memory.plan = [];
	memory.frame = 0;
	memory.furthest = mario.x;
	memory.stalled = 0;
	memory.explore = secret && (state.levelId === '1-1' || random() < 0.85);
	// Манера игры сохраняется на протяжении одной попытки.
	memory.style = {
		coins: 240 + random() * 70,
		stomps: 15 + random() * 45,
		pace: 0.6 + random() * 0.8,
		reaction: 9 + Math.floor(random() * 9),
	};
}

function enteringPipe({ exit, mario }) {
	if (exit?.mode !== 'down' || !mario.onGround) return false;
	const center = mario.x + mario.w / 2;
	return (
		center >= exit.x &&
		center <= exit.x + exit.w &&
		mario.y + mario.h >= exit.y - 5 &&
		mario.y <= exit.y + exit.h
	);
}

function rewards(state, sim, style) {
	return (
		(sim.coinTotal - state.coinTotal) * style.coins +
		(sim.kills - state.kills) * style.stomps +
		(sim.powerups - state.powerups) * 1550 +
		(sim.lives - state.lives) * 200
	);
}

const bonusBlocks = new Set([Tile.Mushroom, Tile.Star, Tile.HiddenOneUp]);
const coinBlocks = new Set([Tile.MultiCoin, Tile.HiddenCoin, Tile.Question]);

function nearbyRewards(state) {
	const { mario, tiles, w } = state;
	const center = mario.x + mario.w / 2;
	const targets = [];
	for (const item of state.items) {
		const x = item.x + item.w / 2;
		if (
			x < center - 60 ||
			x > center + 150 ||
			item.y > mario.y + mario.h + 30
		)
			continue;
		targets.push({
			x,
			y: item.y,
			priority: item.kind === 'coin' ? 0 : 70,
		});
	}
	const start = Math.max(0, Math.floor((center - 64) / TILE));
	const end = Math.min(w, start + 14);
	for (let tx = start; tx < end; tx++) {
		for (
			let ty = Math.min(state.h - 1, Math.floor(mario.y / TILE) - 1);
			ty >= 0;
			ty--
		) {
			const tile = tiles[idx(tx, ty, w)];
			if (!tile) continue;
			if (bonusBlocks.has(tile) || coinBlocks.has(tile)) {
				const multi = tile === Tile.MultiCoin;
				// Удар по стыку позволяет достать две награды за один прыжок.
				const next =
					tx + 1 < w ? tiles[idx(tx + 1, ty, w)] : Tile.Empty;
				const pair = multi
					? next === tile
					: coinBlocks.has(next) || bonusBlocks.has(next);
				targets.push({
					x: (tx + (pair ? 1 : 0.5)) * TILE,
					y: ty * TILE,
					tile,
					priority: multi ? 100 : bonusBlocks.has(tile) ? 55 : 15,
				});
			}
			if (isSolid(tile)) break;
		}
	}
	const cost = (target) => Math.abs(target.x - center) - target.priority;
	return targets.sort((a, b) => cost(a) - cost(b)).slice(0, 3);
}

// Учитываем блок заранее, даже пока герой на соседней лестнице выше него.
function nextMultiCoin(state) {
	for (const key of state.blockCoins.keys()) {
		const [tx, ty] = key.split(',').map(Number);
		const x = tx * TILE + TILE / 2;
		if (x > state.mario.x - 56 && x < state.mario.x + 220) {
			return { key, x, y: ty * TILE };
		}
	}
	return null;
}

// Перед ударом по блоку гасим инерцию. Для летящей награды
// корректируем направление во время прыжка.
function aim(mario, target, t, hold, airborne) {
	const dx = target.x - mario.x - mario.w / 2;
	const distance = dx - 4 * mario.vx;
	const move = distance > 2 ? RUN : distance < -2 ? BACK : IDLE;
	if (target.tile) {
		if (!airborne && Math.abs(distance) > 3 && t < 64) return move;
		return UP;
	}
	if (t >= hold) return move;
	return move === RUN ? JUMP : move === BACK ? BACK_JUMP : UP;
}

// Проигрываем на копии мира ровно те команды, которые затем получит игра.
// Порог в 120 кадров покрывает высокий прыжок с отскоком от врага.
function predict(state, memory, move) {
	const { approach, delay = 0, hold, brake = HORIZON, target } = move;
	const sim = cloneState(state);
	const mario = sim.mario;
	const plan = [];
	let airborne = !mario.onGround;
	let damage = 0;
	let hiddenFrames = 0;
	// Открытие блока и последующий подбор усиления могут требовать двух прыжков.
	const powerCount = sim.items.filter((item) => item.kind !== 'coin').length;
	for (let t = 0; t < HORIZON; t++) {
		let input = RUN;
		if (t < delay) input = approach;
		else if (target) input = aim(mario, target, t - delay, hold, airborne);
		else if (t >= brake) input = IDLE;
		else if (t < delay + hold) input = JUMP;
		plan.push(input);
		const form = mario.form;
		step(sim, input);
		if (mario.y + mario.h < 0) hiddenFrames++;
		if (mario.dead) return { plan, score: -10000 + t };
		if (memory.explore && onSecretPipe(sim))
			return { plan, score: 3500 - t };
		if (state.home && (sim.mode === 'secretOut' || enteringPipe(sim)))
			return {
				plan,
				score: 190 + rewards(state, sim, memory.style) - t * 0.25,
			};
		if (sim.mode !== 'play' || enteringPipe(sim))
			return { plan, score: 10000 - t };
		if (form !== 'small' && mario.form === 'small') damage = 850;
		if (!mario.onGround) airborne = true;
		else if (target?.intercept) {
			if (damage) return { plan, score: -9000 };
			if (sim.powerups > state.powerups) break;
			if (t >= target.until) return { plan, score: -9000 };
		} else if (airborne || (!hold && t + 1 >= delay)) break;
	}
	if (
		!mario.onGround ||
		(target?.intercept && sim.powerups === state.powerups)
	)
		return { plan, score: -9000 };

	const { style, stalled, random } = memory;
	const dx = mario.x - state.mario.x;
	const frames = plan.length;
	const speed = dx / frames;
	let score = speed * 52 + dx * 0.24 - damage - hiddenFrames * 2;
	if (!airborne) score += 32 * style.pace;
	if (hold) score -= hold * 0.45;
	if (dx < 1) score -= 45;
	if (sim.powerups > state.powerups) score -= frames * 0.9;
	if (sim.exit && mario.x >= sim.exit.x + sim.exit.w) score -= 350;
	if (corridorTrap(sim)) score -= 300;
	const opened = Math.max(
		0,
		sim.items.filter((item) => item.kind !== 'coin').length -
			powerCount +
			sim.powerups -
			state.powerups,
	);
	if (stalled < DETOUR_LIMIT) {
		score += rewards(state, sim, style) + 500 * opened;
		if (memory.multi) {
			const { key, x, y } = memory.multi;
			if ((sim.blockCoins.get(key) ?? 0) < state.blockCoins.get(key))
				score += 720;
			else if (
				mario.x > x + TILE ||
				(mario.x > x - TILE && mario.y < y + TILE)
			)
				score -= 560;
		}
	}
	if (
		target &&
		sim.coinTotal === state.coinTotal &&
		!opened &&
		sim.powerups === state.powerups
	)
		score -= 200;
	// Не садиться вплотную к противнику или на самый край платформы.
	const feet = mario.y + mario.h;
	if (
		sim.enemies.some(
			(e) =>
				!e.squish &&
				e.h > 0 &&
				Math.abs(e.x - mario.x) < 27 &&
				e.y < feet &&
				e.y + e.h > mario.y,
		)
	)
		score -= 100;
	const col = Math.floor((mario.x + mario.w / 2) / TILE);
	const floor = sim.tiles[idx(col, Math.floor(feet / TILE), sim.w)];
	const onLift = sim.lifts.some(
		(lift) =>
			Math.abs(lift.y - feet) < 1 &&
			mario.x + mario.w > lift.x &&
			mario.x < lift.x + lift.w,
	);
	if (!isSolid(floor) && !onLift) score -= 55;
	// Сохранить место для торможения и повторного разбега на краю обрыва.
	if (state.lifts.length && !onLift && mario.vx > 0) {
		const stop = Math.floor((mario.x + 5 * mario.vx) / TILE);
		if (!isSolid(sim.tiles[idx(stop, Math.floor(feet / TILE), sim.w)]))
			score -= 200;
	}
	// Запас времени для следующего манёвра после приземления.
	for (let i = 0; i < 10 && sim.mode === 'play'; i++) {
		step(sim, RUN);
		if (mario.dead) {
			score -= sim.deathCause === 'enemy' ? 200 : 35;
			break;
		}
	}
	return { plan, score: score + random() * 16 };
}

// Проверяем точки приземления и промежуточные позиции примерно раз
// в полсекунды. Окончательный выбор делает predict с учётом врагов и опор.
function intercepts(state, item) {
	const future = { ...item };
	const options = [];
	const center = state.mario.x + state.mario.w / 2;
	let lastX;
	for (let t = 1; t < HORIZON; t++) {
		const wasGrounded = future.onGround;
		advanceItem(state, future);
		if (future.alive === false || future.y > state.h * TILE) break;
		if (future.emerge > 0) continue;
		const x = future.x + future.w / 2;
		const landing = future.onGround && !wasGrounded;
		if (!landing && t !== 30 && t !== 55 && t !== 82 && t !== 112) continue;
		if (x < state.camX || Math.abs(x - center) > 180) continue;
		if (lastX != null && Math.abs(x - lastX) < 10) continue;
		lastX = x;
		const target = { x, intercept: true, until: t + 10 };
		options.push({ target, hold: 0 });
		if (future.y + future.h <= state.mario.y + 8) {
			options.push({ target, hold: 22 });
			// Из-под ряда кирпичей сначала выходим в сторону,
			// затем прыгаем обратно к движущейся награде.
			if (t >= 30 && t <= 82)
				options.push({
					target,
					approach: future.dir < 0 ? BACK : RUN,
					delay: Math.max(20, Math.floor(t / 2)),
					hold: 24,
				});
		}
	}
	return options;
}

function route(state, memory) {
	const { random, style, stalled } = memory;
	const stride = style.reaction + Math.floor(random() * 6);
	const canDetour = stalled < DETOUR_LIMIT && state.time > 50;
	const targets = canDetour ? nearbyRewards(state) : [];
	memory.multi =
		stalled < 100 && state.time > 60 ? nextMultiCoin(state) : null;
	let best = predict(state, memory, {
		approach: RUN,
		delay: stride,
		hold: 0,
	});
	const consider = (approach, delay, hold, brake) => {
		const option = predict(state, memory, { approach, delay, hold, brake });
		if (option.score > best.score) best = option;
	};
	const delay = 4 + Math.floor(random() * 9);
	const medium = 14 + Math.floor(random() * 12);
	for (const hold of [7, medium, 44]) {
		consider(RUN, 0, hold);
		consider(RUN, delay, hold);
	}
	if (memory.multi) {
		consider(WALK, 24, 0);
		consider(RUN, 0, 5);
		consider(RUN, 0, 5, 14);
		consider(RUN, 0, 10, 22);
		consider(RUN, 0, 16, 32);
	}
	if (state.home) {
		for (const hold of [5, 10, 16, 30]) {
			consider(RUN, 0, hold, hold + 8);
			for (const wait of [0, 5, 12, 20]) consider(RUN, wait, hold);
		}
	}
	const secret = state.secret;
	if (memory.explore && secret && stalled < 90) {
		const x = secret.x + secret.w / 2;
		const dx = x - state.mario.x;
		if (dx > -45 && dx < 165) {
			const target = { x, tile: secret.vine ? Tile.Vine : null };
			for (const hold of secret.vine ? [44] : [12, 22, 44]) {
				const option = predict(state, memory, { target, hold });
				if (option.score > best.score) best = option;
			}
		}
	}
	if (canDetour) {
		const power = state.items.find(
			(item) =>
				item.kind !== 'coin' &&
				item.x > state.mario.x - 115 &&
				item.x < state.mario.x + 155,
		);
		if (power) {
			for (const move of intercepts(state, power)) {
				const option = predict(state, memory, move);
				if (option.score > best.score) best = option;
			}
		}
	}
	const heights = new Set();
	for (const target of targets) {
		const dy = state.mario.y - target.y;
		const hold = target.tile ? 44 : dy < 35 ? 6 : dy < 72 ? 12 : 26;
		const option = predict(state, memory, { target, hold });
		if (option.score > best.score) best = option;
		if (target.tile) continue;
		if (!heights.has(hold)) {
			consider(RUN, 0, hold);
			heights.add(hold);
		}
	}
	if (random() > style.pace * 0.65) {
		const walk = predict(state, memory, {
			approach: WALK,
			delay: stride,
			hold: 0,
		});
		if (walk.score > 85 && walk.score + 62 > best.score) best = walk;
	}
	if (best.score < 100 || stalled > 30) {
		// Разбег, торможение в воздухе или ожидание просвета между ловушками.
		for (const hold of [10, 22, 44]) {
			consider(RUN, stride, hold);
			consider(RUN, 0, hold, hold + 8);
		}
		consider(IDLE, delay, 44);
		consider(IDLE, stride, 0);
		consider(BACK, 14, 0);
		if (best.score < 50) {
			for (let t = 1; t < 24; t += 3) consider(RUN, t, 44);
			consider(RUN, 0, 4);
			consider(RUN, 0, 30);
			consider(BACK, 6, 0);
			consider(RUN, 0, 44, 1);
		}
		if (best.score < 50 && (stalled > 35 || state.lifts.length)) {
			const back = predict(state, memory, {
				approach: BACK,
				delay: 26,
				hold: 0,
			});
			if (back.score > -300) best = back;
		}
	}
	return best.plan;
}

function swimRoute(state, memory) {
	const { style, random } = memory;
	let bestScore = -Infinity;
	let best;
	const target = state.items.find(
		(item) => item.x >= state.mario.x - 4 && item.x < state.mario.x + 185,
	);
	for (const [input, stroke] of STROKES) {
		const sim = cloneState(state);
		const next = input === RUN ? JUMP : RUN;
		let t = 0;
		while (t < 56 && sim.mode === 'play') {
			step(sim, t < stroke ? input : next);
			t++;
		}
		const { mario, exit } = sim;
		const dx = mario.x - state.mario.x;
		const near = exit.x - state.mario.x < 200;
		let score = dx * 2 + rewards(state, sim, style) + random() * 12;
		if (!near && target) score -= Math.abs(mario.y - target.y) * 1.65;
		if (near) score -= Math.hypot(exit.x - mario.x, exit.y - mario.y) * 4;
		if (mario.dead) score = -10000 + t;
		else if (sim.mode !== 'play') score = 10000 - t;
		if (score > bestScore) {
			best = input;
			bestScore = score;
		}
	}
	return Array(Math.min(14, style.reaction)).fill(best);
}

export function drive(state, memory) {
	const mario = state.mario;
	if (state.mode !== 'play' || mario.dead) return IDLE;
	if (memory.player !== mario) startAttempt(memory, state);
	if (enteringPipe(state) || (memory.explore && onSecretPipe(state)))
		return ENTER;
	// Высокий прыжок может пронести героя над датчиком выхода.
	if (state.exit && mario.x >= state.exit.x + state.exit.w) {
		memory.plan = [];
		return BACK;
	}
	if (corridorTrap(state) && mario.x > state.camX + 6) {
		memory.plan = [];
		return BACK;
	}
	if (
		memory.coins !== state.coinTotal ||
		memory.powerups !== state.powerups
	) {
		memory.coins = state.coinTotal;
		memory.powerups = state.powerups;
		memory.stalled = 0;
	}
	if (mario.x > memory.furthest + 1) {
		memory.furthest = mario.x;
		memory.stalled = 0;
	} else memory.stalled++;
	if (memory.frame >= memory.plan.length) {
		memory.plan =
			state.theme === 'underwater'
				? swimRoute(state, memory)
				: route(state, memory);
		memory.frame = 0;
	}
	return memory.plan[memory.frame++];
}
