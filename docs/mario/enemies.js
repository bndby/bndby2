// Рисуем каждый кадр один раз в четырёхкратном разрешении.
// Координаты рисунка и размеры столкновений остаются в пикселях мира.
const RESOLUTION = 4;
const frames = new Map();
const ink = '#231832';
const cream = '#fff4cb';
const white = '#fffef5';

function paint(ctx, kind, red, phase) {
	const wave = Math.sin((phase * Math.PI) / 4);
	const path = (d, fill, width = 1) => {
		const p = new Path2D(d);
		if (fill) {
			ctx.fillStyle = fill;
			ctx.fill(p);
		}
		if (width) {
			ctx.strokeStyle = ink;
			ctx.lineWidth = width;
			ctx.stroke(p);
		}
	};
	const oval = (x, y, rx, ry, fill, width = 0) => {
		ctx.beginPath();
		ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
		ctx.fillStyle = fill;
		ctx.fill();
		if (width) {
			ctx.lineWidth = width;
			ctx.strokeStyle = ink;
			ctx.stroke();
		}
	};
	const shade = (top, bottom, from, to) => {
		const fill = ctx.createLinearGradient(0, from, 0, to);
		fill.addColorStop(0, top);
		fill.addColorStop(1, bottom);
		return fill;
	};
	const gold = shade('#fff18a', '#ed7b19', 3, 19);
	const scarlet = shade('#ff7463', '#bd103e', 1, 13);
	const green = shade('#92e852', '#05826c', 5, 18);
	const steel = shade('#7789ae', '#222241', 1, 12);
	const frosty = shade(white, '#8dc6ef', 5, 15);
	const eye = (x, y, r = 1) => {
		oval(x, y, r * 1.55, r * 2.15, white, 0.48);
		oval(x + r * 0.35, y + 0.12, r * 0.82, r * 1.5, ink);
		oval(x + r * 0.6, y - 0.58, r * 0.3, r * 0.4, white);
	};
	const feet = (y, fill) => {
		for (const side of [-1, 1]) {
			const x = 8 + side * (4 + wave);
			const bottom = y - 2 - Math.max(0, side * wave) * 1.6;
			oval(x, bottom, 3.55, 1.9, fill, 0.9);
			oval(x + 0.6, bottom - 0.65, 1.4, 0.38, '#ffffff77');
		}
	};
	const shell = (fill) => {
		path('M1 11 Q0 1 8 1 Q16 1 15 11 Z', fill, 1.2);
		path('M1 7L5 6L8 9L11 6L15 7M5 6L6 2M8 9V11M11 6L10 2', null, 0.68);
		path('M0 10 Q8 12 16 10 L15 13 Q8 14 1 13 Z', cream, 0.9);
		oval(5, 3.8, 1.8, 0.7, '#ffffff8c');
	};
	if (kind === 'goomba') {
		feet(16, '#71323b');
		oval(8, 11, 5, 3.5, cream, 1);
		path(
			'M1 8 Q3 0 8 0.6 Q13 0 15 8 Q17 12 12 11.5 L4 11.5 Q-1 12 1 8Z',
			shade('#ffaf50', '#a63c26', 0, 11),
			1.1,
		);
		oval(6, 2.4, 2, 0.65, '#ffd191');
		eye(5.5, 7.3, 1.06);
		eye(10.5, 7.3, 1.06);
		path('M3 4L7 6M13 4L9 6M5 11Q8 9.2 11 11', null, 1.2);
		path('M3.3 10.5L4 8.7L5.5 10.9M10.5 10.9L12 8.7L12.7 10.5', white, 0);
	} else if (kind === 'piranha') {
		path('M6.7 25V10H9.4V25', green, 1);
		path('M8 22Q1 23 0 16Q6 16 8 22Q9 15 16 15Q15 21 8 22', green, 0.85);
		path('M2.5 18L7 21M9 21L14 17', null, 0.42);
		// Челюсти раскрываются относительно шейки стебля.
		for (const side of [-1, 1]) {
			ctx.save();
			ctx.translate(8, 12.3 - wave * 0.24);
			ctx.scale(side, 1);
			ctx.rotate(-0.2 - wave * 0.18);
			path('M0 0Q-10 -1 -6 -9 Q-4 -12 0 -12Z', scarlet, 0.95);
			oval(-4.8, -7.3, 1.3, 1.45, white);
			oval(-3.2, -3.3, 1, 1, cream);
			path('M0 -11 L2 -9.5 L0 -8 L2 -6 L0 -4Z', white, 0.5);
			path('M-1.6 -11Q-2 -5 0 0L1 -1Q0 -6 0 -12Z', cream, 0.65);
			ctx.restore();
		}
	} else if (kind === 'buzzy') {
		feet(16, '#5664a1');
		oval(10, 10, 5.7, 4.2, '#b5cdf5', 1);
		eye(13, 9);
		path('M0 10 Q0 0 8 1 Q15 1 16 7 Q9 6 9 12 L1 12Z', steel, 1);
		path('M2 7 Q3 2 9 3 Q5 4 4 7Z', '#b3defc', 0);
		path('M0 10 L9 10 L9 12 H1Z', '#849fe1', 0.75);
	} else if (kind === 'shell') {
		shell(red ? scarlet : green);
	} else if (
		kind === 'koopa' ||
		kind === 'paratroopa' ||
		kind === 'hammerbro'
	) {
		const armor = red ? scarlet : green;
		feet(24, '#d85527');
		oval(8, 15, 6, 6, gold, 1);
		oval(10.2, 15, 3.7, 5.2, cream, 0.7);
		path('M8 14L13.5 14M8 17L13 17', null, 0.5);
		ctx.save();
		ctx.translate(-0.2, 8);
		ctx.scale(0.68, 1);
		shell(armor);
		ctx.restore();
		oval(10, 6, 5.2, 5.4, gold, 1.1);
		eye(11, 5.3, 1.2);
		oval(12.8, 8.5, 3.7, 2.4, gold, 0.85);
		oval(14.5, 8, 0.5, 0.5, ink);
		oval(10, 15 + wave, 2.7, 2.1, gold, 0.85);
		if (kind === 'paratroopa') {
			ctx.save();
			ctx.translate(4, 13);
			ctx.rotate(wave * 0.45);
			path(
				'M0 1 Q-7 1 -8 -7 L-5 -5 L-5 -9 L-1 -5 Q2 -2 0 1Z',
				frosty,
				0.85,
			);
			ctx.restore();
		}
		if (kind === 'hammerbro') {
			path('M3 5Q3 -1 10 0Q16 0 16 5L12 4L7 5L7 7H3Z', armor, 1);
			path('M4 3L6 1.5H11L6 3.5Z', white, 0);
			ctx.save();
			ctx.translate(9, 15);
			ctx.rotate(wave * 0.14);
			ctx.translate(-9, -15);
			path('M9 15L1 5', null, 2.3);
			path('M-3 6L3 1L6 4L-1 9Z', steel, 1);
			ctx.restore();
		}
	} else if (kind === 'cheep' || kind === 'jumpcheep') {
		path('M5 7L0 2L1 7L0 12Z', gold, 0.9);
		oval(9, 7, 6.6, 6.2, kind === 'cheep' ? scarlet : green, 1.1);
		path('M4 9Q9 15 15 8Q13 14 8 13Q5 13 4 9', cream, 0);
		eye(11, 5.7, 1.15);
		oval(15, 8.2, 1.6, 1.4, gold, 0.75);
		path(
			`M7 6 Q1 ${3 + wave * 3} 2 ${7 + wave * 3} Q4 12 7 9Z`,
			frosty,
			0.7,
		);
	} else if (kind === 'blooper') {
		for (let i = 0; i < 4; i++) {
			const x = 3 + i * 3.3;
			oval(x + wave, 11, 1.25, 2.6, frosty, 0.8);
		}
		path('M1 9Q2 1 8 0Q14 1 15 9L13 11H3Z', frosty, 1);
		oval(8, 7.5, 5.3, 2.65, ink);
		eye(5.6, 7.4, 0.85);
		eye(10.4, 7.4, 0.85);
	} else if (kind === 'bullet') {
		path('M2 1H10Q16 1 16 6Q16 11 10 11H2Z', steel, 1.1);
		path('M0 1H3V11H0Z', frosty, 0.8);
		eye(11, 5.8, 1);
		path('M8 3L13 5', null, 1);
		oval(6, 8, 2.4, 1.75, white, 0.8);
	} else if (kind === 'spiny' || kind === 'spinyfly') {
		if (kind === 'spiny') feet(16, gold);
		oval(8, 9, 7.4, 5.2, scarlet, 1);
		for (let i = 0; i < 4; i++) {
			const x = i * 4;
			const y = i === 0 || i === 3 ? 7 : 5;
			path(`M${x} ${y}l2 -5 2 5Z`, cream, 0.75);
		}
		eye(9, 10, 0.87);
		eye(13, 10, 0.87);
	} else if (kind === 'lakitu') {
		ctx.save();
		ctx.translate(0, wave);
		oval(10, 7, 6, 6, gold, 1);
		eye(7.7, 6, 1.4);
		eye(12.3, 6, 1.4);
		ctx.restore();
		path(
			'M0 17Q-1 11 5 12Q10 7 15 12Q21 11 20 17Q20 21 10 21Q0 21 0 17Z',
			frosty,
			1,
		);
		path('M7 16Q10 20 13 16', null, 1);
	} else if (kind === 'bowser') {
		ctx.scale(2, 2);
		feet(16, '#dc5924');
		oval(7, 9, 6.8, 5.5, green, 0.7);
		for (const x of [0, 3, 6]) path(`M${x} 6l0 -3 3 2Z`, cream, 0.55);
		oval(9, 10, 4.6, 4.4, gold, 0.7);
		path('M7 9H12M6 11H13', null, 0.55);
		path('M6 6L4 1L7 2L9 -0.5L11 2L15 1L13 6Z', scarlet, 0.65);
		oval(10.5, 5, 4.5, 3.4, green, 0.7);
		eye(12, 4.9, 0.72);
		path('M10 3L14 4', null, 0.9);
		oval(13, 7.3, 3.1, 2.1, gold, 0.7);
		path('M11 8H16L15 10L14 8.5L12.5 10Z', white, 0.45);
		oval(7, 10 + wave * 0.5, 2.75, 2.2, green, 0.65);
	}
}

function frameFor(kind, red, phase, w, h) {
	const key = [kind, red, phase, w, h].join(':');
	if (!frames.has(key)) {
		const canvas = document.createElement('canvas');
		canvas.width = (w + 10) * RESOLUTION;
		canvas.height = (h + 6) * RESOLUTION;
		const ctx = canvas.getContext('2d');
		ctx.scale(RESOLUTION, RESOLUTION);
		ctx.translate(5, 3);
		ctx.lineJoin = 'round';
		ctx.lineCap = 'round';
		paint(ctx, kind, red, phase);
		frames.set(key, canvas);
	}
	return frames.get(key);
}

export function drawEnemy(ctx, enemy, tick) {
	const { kind, x, y, red } = enemy;
	const plant = kind === 'piranha';
	if (plant && y >= enemy.top) return;
	const w = enemy.w;
	const h = enemy.fullHeight ?? enemy.h;
	const phase =
		kind === 'shell' || kind === 'bullet' || kind === 'spinyfly'
			? 0
			: Math.floor(tick / 4) % 8;
	const frame = frameFor(kind, red, phase, w, h);
	ctx.save();
	if (plant) {
		ctx.beginPath();
		ctx.rect(x - 5, enemy.top - h - 3, w + 10, h + 3);
		ctx.clip();
	}
	const flip = (enemy.dir ?? enemy.vx) < 0;
	ctx.translate(x + (flip ? w : 0), y + h);
	ctx.scale(flip ? -1 : 1, enemy.squish ? 0.33 : 1);
	ctx.drawImage(frame, -5, -h - 3, w + 10, h + 6);
	ctx.restore();
}
