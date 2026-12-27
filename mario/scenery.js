import { LEVEL_H, TILE, Tile, VIEW_TILES_X, idx } from './tiles.js';
import { daylight, paintSky, paintClouds } from './sky.js';
import { FRAME } from '../cv/game-frame.js';

const WIDTH = TILE * VIEW_TILES_X;
const HEIGHT = TILE * LEVEL_H;
const PERIOD = 384;

function box(ctx, color, x, y, w, h) {
	ctx.fillStyle = color;
	ctx.fillRect(x, y, w, h);
}

function gradient(ctx, top, bottom, ...colors) {
	const fill = ctx.createLinearGradient(0, top, 0, bottom);
	colors.forEach((color, i) =>
		fill.addColorStop(i / (colors.length - 1), color),
	);
	return fill;
}

function disc(ctx, color, x, y, r) {
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.arc(x, y, r, 0, Math.PI * 2);
	ctx.fill();
}

function polygon(ctx, color, ...points) {
	ctx.fillStyle = color;
	ctx.beginPath();
	for (let i = 0; i < points.length; i += 2)
		ctx.lineTo(points[i], points[i + 1]);
	ctx.fill();
}

function layer(paint, scale = 1, height = HEIGHT, cached) {
	const canvas = cached ?? document.createElement('canvas');
	if (!cached) {
		canvas.width = PERIOD * scale;
		canvas.height = height * scale;
	}
	const ctx = canvas.getContext('2d');
	ctx.save();
	ctx.scale(scale, scale);
	if (cached) ctx.clearRect(0, 0, PERIOD, height);
	paint(ctx);
	ctx.restore();
	return canvas;
}

const outdoors = new Set(['sky', 'overworld', 'athletic', 'bridge']);

function landscape(theme, hour, previous = []) {
	// При изменении освещения используем те же холсты в порядке отрисовки.
	let index = 0;
	const repaint = (paint, scale, height) =>
		layer(paint, scale, height, previous[index++]?.[0]);
	const lighting = daylight(hour, theme);
	const { light, lit, shade, far, near, trees } = lighting;
	const sky = repaint((ctx) => paintSky(ctx, WIDTH, HEIGHT, lighting), 4);
	const high = repaint((ctx) => paintClouds(ctx, lighting, true), 4, 112);
	const low = repaint((ctx) => paintClouds(ctx, lighting, false), 4, 96);
	const skyLayers = [
		[sky, 0],
		[high, 0.038, 0.021],
		[low, 0.1, 0.055],
	];
	if (theme === 'sky') {
		const banks = repaint((ctx) => {
			for (const [y, color] of [
				[169, shade],
				[198, lit],
			]) {
				const fill = gradient(ctx, y - 42, y + 32, color, shade);
				for (let i = -1; i <= 13; i++)
					disc(
						ctx,
						fill,
						i * 32,
						y + Math.sin(((i + y) * Math.PI) / 3) * 14,
						30,
					);
				box(ctx, fill, 0, y, PERIOD, HEIGHT - y);
			}
		}, 2);
		return [...skyLayers, [banks, 0.32]];
	}
	const peaks = repaint((ctx) => {
		for (const [x, y] of [
			[-18, 108],
			[107, 91],
			[181, 120],
			[260, 101],
			[366, 108],
			[491, 91],
		]) {
			polygon(ctx, far, x - 103, 201, x, y, x + 103, 201);
			polygon(
				ctx,
				lit + '35',
				x - 103,
				201,
				x,
				y,
				x - 9,
				y + 34,
				x - 26,
				y + 53,
				x - 40,
				201,
			);
			polygon(
				ctx,
				lit + 'ba',
				x - 24,
				y + (201 - y) * 0.24,
				x,
				y,
				x + 24,
				y + (201 - y) * 0.24,
				x + 9,
				y + 15,
				x + 5,
				y + 21,
				x - 6,
				y + 12,
			);
		}
		box(
			ctx,
			gradient(ctx, 130, 200, light + '00', light),
			0,
			130,
			PERIOD,
			85,
		);
	}, 2);
	const forest = repaint((ctx) => {
		for (let i = 0; i < 2; i++) {
			for (let x = -12; x < PERIOD + 12; x += 2) {
				const angle = (x * 2 * Math.PI) / PERIOD;
				const y = Math.floor(
					151 +
						i * 30 +
						Math.sin(angle * 2 + i * 4) * 14 +
						Math.cos(angle * 3) * 6,
				);
				const color = i ? trees : near;
				box(ctx, color, x, y, 2, HEIGHT - y);
				if (x % 8) continue;
				const h = 9 + Math.round(6 * Math.sin(angle * 31)) + i * 6;
				for (let j = 0; j < 3; j++) {
					const w = h * 0.22 + j;
					polygon(
						ctx,
						color,
						x - w,
						y + 2 - (j * h) / 4,
						x,
						y - h / 2 - (j * h) / 4,
						x + w,
						y + 2 - (j * h) / 4,
					);
				}
			}
		}
		box(ctx, gradient(ctx, 158, 240, far + '00', far), 0, 158, PERIOD, 82);
		if (theme === 'bridge') {
			box(
				ctx,
				gradient(ctx, 195, 240, light, far, trees),
				0,
				195,
				PERIOD,
				45,
			);
			for (let i = 0; i < 80; i++)
				box(
					ctx,
					lit + '70',
					(i * 89) % PERIOD,
					196 + ((i * 13) % 39),
					4 + (i % 22),
					1,
				);
		}
	}, 2);
	return [...skyLayers, [peaks, 0.21], [forest, 0.48]];
}

function interior(theme) {
	const water = theme === 'underwater';
	const castle = theme === 'castle';
	const sky = layer((ctx) => {
		const colors = water
			? ['#5bedd9', '#167fb4', '#12265f']
			: castle
				? ['#160e29', '#452037', '#cb4740']
				: ['#110f29', '#302365', '#8054ad'];
		box(ctx, gradient(ctx, 0, HEIGHT, ...colors), 0, 0, PERIOD, HEIGHT);
		for (let x = 0; x < PERIOD; x += 96) {
			if (water) {
				polygon(
					ctx,
					'#d7fffa28',
					x + 20,
					0,
					x + 51,
					0,
					x - 30,
					180,
					x - 89,
					180,
				);
				polygon(
					ctx,
					'#d7fffa20',
					x + 56,
					0,
					x + 62,
					0,
					x - 10,
					153,
					x - 25,
					153,
				);
			} else if (castle) {
				const glow = gradient(
					ctx,
					70,
					166,
					'#61243f',
					'#f96832',
					'#ffd580',
				);
				disc(ctx, '#24132d', x + 48, 97, 23);
				box(ctx, '#24132d', x + 25, 97, 46, 74);
				disc(ctx, glow, x + 48, 97, 17);
				box(ctx, glow, x + 31, 97, 34, 68);
				box(ctx, '#36172f', x + 46, 78, 4, 88);
				box(ctx, '#36172f', x + 30, 106, 38, 4);
			} else {
				for (let j = 0; j < 4; j++) {
					const a = x + j * 24;
					polygon(
						ctx,
						'#1d1846',
						a,
						38,
						a + 24,
						38,
						a + 10,
						77 + ((x + j * 27) % 47),
					);
				}
			}
		}
	});
	const foreground = layer((ctx) => {
		for (let x = 0; x < PERIOD; x += 96) {
			if (castle) {
				for (let i = 0; i < 14; i++) {
					box(ctx, '#23152e', x + 4, i * 16, 18, 15);
					box(ctx, '#492139', x + 19, i * 16, 3, 15);
				}
				box(ctx, '#331a32', x, 60, 26, 10);
				box(ctx, '#331a32', x, 180, 26, 26);
			} else if (water) {
				for (let j = 0; j < 7; j++) {
					for (let y = 0; y < 45 + 17 * Math.cos(j * 2 + x); y += 2) {
						box(
							ctx,
							j % 2 ? '#10517b' : '#12668a',
							x + 5 + j * 7 + Math.round(4 * Math.sin(y / 8 + j)),
							210 - y,
							4,
							3,
						);
					}
				}
			} else {
				for (let j = 0; j < 3; j++) {
					const a = x + 18 + j * 16;
					const y = 154 + Math.round(Math.sin(x + j * 5) * 22);
					polygon(
						ctx,
						'#6341a4',
						a - 14,
						211,
						a - 8,
						y + 12,
						a + 3,
						y,
						a + 12,
						y + 15,
						a + 14,
						211,
					);
					polygon(
						ctx,
						'#a374db',
						a - 8,
						y + 12,
						a + 3,
						y,
						a + 2,
						211,
						a - 14,
						211,
					);
					polygon(
						ctx,
						'#dac4ff',
						a - 8,
						y + 12,
						a + 3,
						y,
						a + 1,
						y + 20,
					);
				}
			}
		}
	});
	return [
		[sky, 0.18],
		[foreground, 0.5],
	];
}

let currentTheme;
let currentTime;
let layers;

export function drawBackdrop(ctx, { theme, camX, tick }) {
	const open = outdoors.has(theme);
	// Время устройства независимо от скорости игры и пауз. За пять секунд
	// светило смещается меньше чем на четверть пикселя холста.
	let time;
	if (open) {
		const date = new Date();
		time =
			date.getHours() * 3600 +
			date.getMinutes() * 60 +
			Math.floor(date.getSeconds() / 5) * 5;
	}
	if (currentTheme !== theme || currentTime !== time) {
		layers = open
			? landscape(
					theme,
					time / 3600,
					currentTheme === theme ? layers : undefined,
				)
			: interior(theme);
		currentTheme = theme;
		currentTime = time;
	}
	for (const [canvas, speed, drift = 0] of layers) {
		const offset = (camX * speed + tick * drift) % PERIOD;
		const height = (canvas.height * PERIOD) / canvas.width;
		ctx.drawImage(canvas, -offset, 0, PERIOD, height);
		if (offset + WIDTH > PERIOD)
			ctx.drawImage(canvas, PERIOD - offset, 0, PERIOD, height);
	}
	if (!open) {
		for (let i = 0; i < 22; i++) {
			const x = (((i * 109 - camX * 0.35) % PERIOD) + PERIOD) % PERIOD;
			const y =
				HEIGHT - ((tick * (0.2 + (i % 4) * 0.1) + i * 57) % HEIGHT);
			if (theme === 'underwater') {
				ctx.strokeStyle = '#c0fff999';
				ctx.lineWidth = 0.8;
				ctx.beginPath();
				ctx.arc(
					x + Math.sin(y / 10) * 2,
					y,
					1 + (i % 3),
					0,
					Math.PI * 2,
				);
				ctx.stroke();
			} else
				box(
					ctx,
					theme === 'castle' ? '#ffbb62' : '#eedaff88',
					Math.round(x),
					Math.round(y),
					1,
					2,
				);
		}
	}
}

export function drawCoin(ctx, x, y, spin) {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(0.35 + 0.65 * spin, 1);
	for (const [r, color] of [
		[6, '#a45220'],
		[5, '#fff5a2'],
		[4, '#ffb31e'],
	]) {
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.ellipse(0, 0, r, r + 1, 0, 0, Math.PI * 2);
		ctx.fill();
	}
	box(ctx, '#d47913', -1, -3, 3, 7);
	box(ctx, '#fff799', -2, -4, 2, 7);
	ctx.restore();
}

function pipe(ctx, x, y, lip, exit) {
	const border = exit ? '#253f77' : '#0f4e4b';
	const fill = exit ? '#368bdd' : '#19af74';
	const light = exit ? '#91ebff' : '#a7f676';
	const left = x + (lip ? 0 : 2);
	const width = lip ? 32 : 28;
	box(ctx, border, left, y, width, 16);
	box(ctx, fill, left + 2, y + Number(lip), width - 4, lip ? 13 : 16);
	box(ctx, light, left + 4, y + Number(lip), 4, lip ? 12 : 16);
	box(ctx, light, left + 10, y + Number(lip), 1, lip ? 12 : 16);
	box(ctx, '#0c294d55', left + width - 7, y + Number(lip), 5, lip ? 13 : 16);
	if (lip) {
		box(ctx, '#f3ffd8', left + 2, y + 1, width - 4, 2);
		box(ctx, '#0c294d55', left + 2, y + 12, width - 4, 2);
	}
}

function stone(ctx, x, y, color) {
	box(ctx, '#211d36', x, y, 16, 16);
	box(ctx, color, x + 1, y + 1, 15, 14);
	box(ctx, '#ffffff3b', x + 2, y + 1, 13, 2);
	box(ctx, '#1b183c55', x + 1, y + 12, 15, 3);
}

function turf(ctx, x, y, tx) {
	box(ctx, '#254052', x, y, 16, 7);
	box(ctx, '#179159', x, y + 1, 16, 5);
	box(ctx, '#8bd64f', x, y + 1, 16, 3);
	box(ctx, '#daff84', x, y + 1, 16, 1);
	const offset = (tx * 7) % 10;
	box(ctx, '#179159', x + offset, y + 5, 4, 3);
	box(ctx, '#8bd64f', x + offset + 1, y + 3, 2, 3);
	box(ctx, '#daff84', x + offset + 4, y + 2, 2, 1);
}

function terrain(ctx, theme, x, y, tx, ty, top) {
	if (theme === 'castle' || theme === 'underground') {
		stone(ctx, x, y, theme === 'castle' ? '#573451' : '#444680');
		if (top)
			box(ctx, theme === 'castle' ? '#ff8b67' : '#82cfff', x, y, 16, 2);
		return;
	}
	const sea = theme === 'underwater';
	box(ctx, sea ? '#326882' : '#824738', x, y, 16, 16);
	const offset = (tx * 5 + ty * 7) % 7;
	for (let j = 0; j < 2; j++) {
		const left = x + (j ? 7 - offset : offset);
		box(ctx, sea ? '#46829b' : '#aa5c3d', left, y + j * 8, 8, 6);
		box(ctx, sea ? '#6297aa' : '#cf7c4c', left + 1, y + j * 8, 5, 1);
		box(ctx, '#1b142c44', left + 8, y + j * 8 + 3, 2, 3);
	}
	if (top) {
		if (sea) box(ctx, '#ffd582', x, y, 16, 4);
		else turf(ctx, x, y, tx);
	}
}

export function drawTiles(ctx, state, camX) {
	const start = Math.max(0, Math.floor(camX / TILE) - 1);
	const end = Math.min(state.w, start + VIEW_TILES_X + 3);
	for (let ty = 0; ty < LEVEL_H; ty++) {
		for (let tx = start; tx < end; tx++) {
			const i = idx(tx, ty, state.w);
			const tile = state.tiles[i];
			if (
				!tile ||
				tile === Tile.HiddenCoin ||
				tile === Tile.HiddenOneUp ||
				tile === Tile.Vine
			)
				continue;
			const above = state.tiles[i - state.w];
			const bump = state.fx.find(
				(fx) => fx.kind === 'bump' && fx.tx === tx && fx.ty === ty,
			);
			const x = tx * TILE;
			const y =
				ty * TILE -
				(bump ? Math.round(Math.sin((bump.age * Math.PI) / 8) * 6) : 0);
			switch (tile) {
				case Tile.Solid:
					if (state.theme === 'sky') {
						box(ctx, '#b1ceff', x, y, 16, 16);
						if (above !== tile) drawCloud(ctx, x, y, 16);
						break;
					}
					terrain(
						ctx,
						state.theme,
						x,
						y,
						tx,
						ty,
						ty > 0 && above !== tile && above !== Tile.Platform,
					);
					break;
				case Tile.Brick:
					stone(
						ctx,
						x,
						y,
						state.theme === 'underground' ? '#8a72bc' : '#ce6849',
					);
					box(ctx, '#522b42', x, y + 7, 16, 2);
					box(ctx, '#522b42', x + 7, y, 2, 7);
					box(ctx, '#522b42', x + 3, y + 9, 1, 7);
					box(ctx, '#522b42', x + 11, y + 9, 1, 7);
					box(ctx, '#ffdfaf88', x + 4, y + 9, 7, 1);
					break;
				case Tile.Pipe:
				case Tile.ExitPipe:
					if (state.tiles[i - 1] !== tile)
						pipe(ctx, x, y, above !== tile, tile === Tile.ExitPipe);
					break;
				case Tile.Platform:
					if (state.theme === 'sky') {
						drawCloud(ctx, x, y, 16);
						break;
					}
					box(ctx, '#43294c', x, y + 2, 16, 11);
					box(ctx, '#ae5549', x + 1, y + 4, 14, 7);
					turf(ctx, x, y, tx);
					break;
				case Tile.Bridge:
					stone(ctx, x, y, '#b96940');
					box(ctx, '#ffbd68', x + 1, y + 1, 14, 3);
					box(ctx, '#603046', x + 2, y + 7, 3, 3);
					box(ctx, '#603046', x + 11, y + 7, 3, 3);
					break;
				case Tile.Cannon:
					stone(ctx, x, y, '#50617c');
					box(ctx, '#12182c', x + 4, y + 4, 8, 8);
					break;
				case Tile.Lava:
					box(
						ctx,
						gradient(
							ctx,
							y,
							y + 16,
							'#ff7737',
							'#d82d33',
							'#ab153c',
						),
						x,
						y,
						16,
						16,
					);
					if (above !== tile) {
						box(ctx, '#ffd54b', x, y, 16, 2);
						box(
							ctx,
							'#fff4a8',
							x +
								4 +
								Math.round(Math.sin(state.tick / 10 + tx) * 4),
							y,
							7,
							3,
						);
					}
					break;
				case Tile.Used:
					stone(ctx, x, y, '#745460');
					break;
				default:
					box(ctx, '#753522', x, y, 16, 16);
					box(ctx, '#ffd758', x + 1, y + 1, 14, 13);
					box(ctx, '#ffac21', x + 2, y + 3, 12, 11);
					box(ctx, '#fff8ab', x + 2, y + 1, 12, 2);
					ctx.fillStyle = '#622441';
					ctx.font = '900 13px ' + FRAME.font;
					ctx.textAlign = 'center';
					ctx.textBaseline = 'middle';
					ctx.fillText(tile === Tile.Star ? '★' : '?', x + 8, y + 9);
			}
		}
	}
}

export function drawCloud(ctx, x, y, w) {
	box(ctx, '#6b85d6', x, y, w, 10);
	box(ctx, '#f8ffff', x, y, w, 6);
	for (let i = 8; i < w; i += 16) {
		disc(ctx, '#6b85d6', x + i, y + 7, 7);
		disc(ctx, '#d7f0ff', x + i, y + 6, 6);
		disc(ctx, '#fff', x + i, y + 3, 5);
	}
}

export function drawEntrance(ctx, { secret, tick }, progress) {
	const x = secret.x + secret.w / 2;
	const y = secret.y;
	if (secret.vine) {
		if (!progress) return;
		const length = y * Math.min(1, progress * 2.7);
		box(ctx, '#125e52', x - 2, y - length, 4, length);
		box(ctx, '#86ec57', x - 1, y - length, 1.5, length);
		for (let i = 8; i < length; i += 9) {
			const side = i % 2 ? 1 : -1;
			polygon(
				ctx,
				'#136c52',
				x,
				y - i,
				x + side * 9,
				y - i - 9,
				x + side * 8,
				y - i - 2,
				x,
				y - i + 2,
			);
			polygon(
				ctx,
				'#9ceb46',
				x,
				y - i,
				x + side * 8,
				y - i - 7,
				x + side * 6,
				y - i - 2,
			);
		}
		return;
	}
	if (progress) return;
	for (let i = 0; i < 3; i++) {
		const t = (tick / 90 + i / 3) % 1;
		const r = Math.sin(Math.PI * t) * 2.5;
		const cx = x + (i - 1) * 10;
		const cy = y - 3 - t * 17;
		polygon(
			ctx,
			'#fff3a1',
			cx - r,
			cy,
			cx - 0.6,
			cy - 0.6,
			cx,
			cy - r * 1.6,
			cx + 0.6,
			cy - 0.6,
			cx + r,
			cy,
			cx + 0.6,
			cy + 0.6,
			cx,
			cy + r * 1.6,
			cx - 0.6,
			cy + 0.6,
		);
	}
}
