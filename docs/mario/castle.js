import { GROUND_Y, TILE } from './tiles.js';

// Начало координат — порог ворот. Неподвижные детали рисуем один раз.
const stone = '#423053';
const brass = '#ffc65a';
let facade;

function buildCastle() {
	const canvas = document.createElement('canvas');
	canvas.width = 128 * 4;
	canvas.height = 176 * 4;
	const ctx = canvas.getContext('2d');
	ctx.scale(4, 4);
	ctx.translate(64, 176);
	ctx.lineJoin = 'round';
	const shape = (d, fill, width = 0.95) => {
		const path = new Path2D(d);
		if (fill) {
			ctx.fillStyle = fill;
			ctx.fill(path);
		}
		if (width) {
			ctx.strokeStyle = stone;
			ctx.lineWidth = width;
			ctx.stroke(path);
		}
	};
	const rect = (x, y, w, h, fill) => {
		ctx.fillStyle = fill;
		ctx.fillRect(x, y, w, h);
	};
	const disc = (x, y, r, fill) => {
		ctx.fillStyle = fill;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();
	};
	function around(x, y, paint) {
		ctx.save();
		ctx.translate(x, y);
		paint();
		ctx.restore();
	}
	const light = (half, colors) => {
		const fill = ctx.createLinearGradient(-half, 0, half, 0);
		colors.forEach((c, i) => fill.addColorStop(i / (colors.length - 1), c));
		return fill;
	};
	function trim(r, y) {
		shape(
			`M${-r} ${y}h${r * 2}v3h${-r * 2}Z`,
			light(r, ['#ffedb9', '#ffeac6', '#d5907f', '#927599']),
		);
		rect(-r + 0.5, y + 0.3, r * 1.35, 0.8, '#fffada');
	}
	function wall(r, y, bottom = 0) {
		const block = light(r, [
			'#df9f8c',
			'#fff0cb',
			'#ffdfb4',
			'#d29b98',
			'#8d7299',
		]);
		rect(-r - 1, y, 2 * r + 2, bottom - y, stone);
		rect(-r, y, r * 2, bottom - y, block);
		for (let row = 0; row * 5 < bottom - y - 1; row++) {
			const top = y + row * 5;
			rect(-r, top, r * 2, 0.48, '#60254938');
			for (let x = -r + (row % 2 ? 4 : 9); x < r - 1; x += 10) {
				rect(x, top, 0.52, Math.min(5, bottom - top), '#60254938');
				if ((row * 7 + x) % 4 === 0)
					rect(x - 4, top + 0.6, 4, 3.8, '#fffbe942');
			}
		}
		rect(-r, y, r * 2, 4, '#53285555');
	}
	function windowAt(x, y) {
		around(x, y, () => {
			shape(
				'M-3.5 0V-8Q-3.5 -12 0 -13Q3.5 -12 3.5 -8V0Z',
				'#74465f',
				0.75,
			);
			shape('M-2 0V-8Q-2 -10 0 -11Q2 -10 2 -8V0Z', '#ffa044', 0);
			rect(-2, -6, 4, 6, '#fff492');
			rect(-0.45, -11, 0.9, 11, stone);
			rect(-2, -6.8, 4, 0.8, stone);
			trim(4.5, 0);
		});
	}
	function roof(x, y, r, h) {
		around(x, y, () => {
			const slope = `M${-r} 0 Q${-r * 0.48} ${-h * 0.32} 0 ${-h} Q${r * 0.48} ${-h * 0.32} ${r} 0 Z`;
			shape(
				slope,
				light(r, ['#3dcfff', '#437cea', '#4946b1', '#232557']),
				1.3,
			);
			ctx.save();
			ctx.clip(new Path2D(slope));
			shape(`M0 ${-h}L-4 0H${-r + 3}Z`, '#8becff66', 0);
			shape(`M0 ${-h}L4 0H${r}Z`, '#17175866', 0);
			for (let i = 5; i < h; i += 5) {
				rect(-r, -i, r * 2, 0.9, '#17154b99');
				rect(-r, -i + 1, r, 0.5, '#c4f6ff99');
			}
			ctx.restore();
			shape(`M${-r} -1h${2 * r}l-1 3h${2 - 2 * r}Z`, brass, 0.85);
			disc(0, -h, 2.4, stone);
			disc(0, -h, 1.8, brass);
			disc(-0.5, -h - 0.6, 0.8, '#fffadd');
		});
	}
	// Задние башенки и высокий центральный шпиль.
	for (const side of [-1, 1]) {
		around(21 * side, 0, () => {
			wall(7, -88, -36);
			windowAt(0, -70);
			roof(0, -88, 11, 27);
		});
	}
	wall(14, -111, -43);
	for (const x of [-6, 6]) windowAt(x, -91);
	trim(16, -85);
	trim(16, -110);
	roof(0, -112, 21, 36);
	// Боковые стены и две круглые башни у ворот.
	wall(45, -42);
	for (const side of [-1, 1]) {
		around(43 * side, 0, () => {
			wall(11, -65);
			trim(12, -5);
			trim(13, -63);
			trim(12, -40);
			windowAt(0, -46);
			windowAt(0, -17);
			roof(0, -67, 16, 33);
		});
	}
	// Зубцы и резной пояс над входом.
	wall(27, -71);
	trim(29, -69);
	for (let x = -24; x <= 24; x += 12)
		around(x, 0, () => {
			wall(4, -78, -70);
			trim(5, -79);
			shape('M-2 -65H2V-62L0 -60L-2 -62Z', '#fbd4a8', 0.7);
		});
	for (const side of [-1, 1]) {
		around(side * 21, 0, () => {
			shape('M-4 -57H4V-34L0 -30L-4 -34Z', '#b61e56');
			shape('M-3 -57H0V-32L-3 -35Z', '#ff5764', 0);
			shape('M0 -51L2 -46L0 -41L-2 -46Z', '#ffe680', 0);
			trim(5, -59);
		});
	}
	disc(0, -52, 9, stone);
	disc(0, -52, 8, brass);
	disc(0, -52, 6.6, '#323574');
	shape(
		'M0 -58L1.7 -54L6 -54L2.7 -51L3.7 -47L0 -49L-3.7 -47L-2.7 -51L-6 -54L-1.7 -54Z',
		'#fff2ab',
		0,
	);
	// Каменные клинья арки, замковый камень и тёмный проход.
	trim(28, -5);
	shape('M-18 1V-22A18 18 0 0 1 18 -22V1Z', '#ffe1b3', 1.25);
	for (let i = 0; i <= 10; i++) {
		const a = (Math.PI * i) / 10;
		shape(
			`M${18 * Math.cos(a)} ${-22 - 18 * Math.sin(a)}L0 -22`,
			null,
			0.6,
		);
	}
	for (const y of [-16, -10, -4]) rect(-18, y, 36, 0.8, '#8d5968');
	shape('M-13 1V-22A13 13 0 0 1 13 -22V1Z', '#673855');
	shape('M-11 1V-21A11 11 0 0 1 11 -21V1Z', '#1b1637');
	shape('M-4 -42H4L2 -34H-2Z', brass);
	for (const side of [-1, 1]) around(side * 16, -23, () => trim(4, 0));
	return canvas;
}

export function drawCastle(ctx, x, tick) {
	if (!facade) facade = buildCastle();
	ctx.save();
	ctx.translate(x, GROUND_Y * TILE);
	ctx.drawImage(facade, -64, -176, 128, 176);
	const wave = Math.sin(tick / 10) * 1.6;
	ctx.fillStyle = '#452b4b';
	ctx.fillRect(-0.8, -171, 1.6, 22);
	const flag = new Path2D(
		`M0 -170Q5 -173 12 ${-170 + wave}T25 ${-170 - wave}L19 -164L25 ${-159 - wave}Q20 -156 12 ${-159 + wave}T0 -159Z`,
	);
	ctx.fillStyle = '#ff3654';
	ctx.strokeStyle = '#84224c';
	ctx.lineWidth = 1;
	ctx.fill(flag);
	ctx.stroke(flag);
	ctx.fillStyle = '#fff4c9';
	ctx.fill(new Path2D('M6 -168L9 -165L6 -162L3 -165Z'));
	ctx.restore();
}
