// Часы местного времени. Последняя точка замыкает палитру в полночь.
// Зенит, небо, горизонт, свет и тень облаков, горы, дальний и ближний лес.
const night = '#08102f #1d3273 #6260a0 #859dd5 #263568 #343a74 #222d57 #141f42';
const colors = [
	[0, night],
	[4, night],
	[5.5, '#29255e #866aa8 #ffad9a #f7b3b0 #655793 #735c96 #514880 #342c66'],
	[6.5, '#614faf #ff9985 #ffdf8d #fff4ba #db7795 #b67999 #865a88 #52386b'],
	[8.5, '#3589e8 #89def7 #ffecb8 #fffbe7 #8fbfe9 #81c4df #5899bf #327c88'],
	[12, '#1669d8 #56cdfc #fff4c9 #fffef6 #8ac4ee #72bada #418fba #237c87'],
	[16, '#307ce7 #77d8ee #ffedb4 #fffbe2 #94b9ed #82c1d5 #5196b4 #377e87'],
	[18, '#5552bb #ff9377 #ffdc7f #fff2ab #db6b84 #ba7187 #844870 #582e5d'],
	[19.25, '#252469 #a75597 #ff945b #ffa879 #744376 #793e74 #4b3168 #27224c'],
	[20.5, '#101646 #36418c #b879ae #bba5db #43447f #4d4687 #303269 #191c49'],
	[22, night],
	[24, night],
].map(([time, palette]) => [time, palette.split(' ')]);
const sunrise = 5.5;
const sunset = 19.5;
const tau = Math.PI * 2;

function blend(left, right, t) {
	const a = parseInt(left.slice(1), 16);
	const b = parseInt(right.slice(1), 16);
	const channel = (shift) =>
		Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
	return (
		'#' +
		[16, 8, 0]
			.map((shift) => channel(shift).toString(16).padStart(2, '0'))
			.join('')
	);
}

function smooth(value) {
	const t = Math.max(0, Math.min(1, value));
	return t * t * (3 - 2 * t);
}

export function daylight(hour, theme) {
	hour %= 24;
	const next = colors.findIndex(([time]) => time > hour);
	const [start, a] = colors[next - 1];
	const [end, b] = colors[next];
	const t = smooth((hour - start) / (end - start));
	const [top, mid, light, lit, shade, far, near, trees] = a.map((c, i) =>
		blend(c, b[i], t),
	);
	const sun = hour >= sunrise && hour < sunset;
	const progress = sun
		? (hour - sunrise) / (sunset - sunrise)
		: ((hour + 24 - sunset) % 24) / (24 - sunset + sunrise);
	const stars = smooth(Math.max((7 - hour) / 2.5, (hour - 18) / 2.5));
	const tint = { athletic: '#a259f3', bridge: '#f97089', sky: '#5650f8' }[
		theme
	];
	const accent = tint ? 0.26 * (1 - stars) : 0;
	return {
		top: blend(top, tint ?? top, accent),
		mid: blend(mid, tint ?? mid, accent * 0.52),
		light,
		lit,
		shade,
		far,
		near,
		trees,
		stars,
		sun,
		progress,
	};
}

function circle(ctx, x, y, r, color) {
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.arc(x, y, r, 0, tau);
	ctx.fill();
}

function bloom(ctx, x, y, r, color) {
	const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
	fill.addColorStop(0, color);
	fill.addColorStop(0.38, color + '85');
	fill.addColorStop(1, color + '00');
	circle(ctx, x, y, r, fill);
}

function starlight(ctx, width, opacity) {
	// Положение звёзд фиксировано, генератор автопрохождения не используется.
	for (let i = 1; i <= 116; i++) {
		const x = (i * 89.73) % width;
		const y = (i * i * 31.37) % 135;
		ctx.globalAlpha = opacity * (1 - y / 158) * (0.4 + 0.12 * (i % 6));
		if (i % 11 === 0) {
			bloom(ctx, x, y, 5, '#adcfff');
			ctx.fillStyle = '#fffded';
			ctx.fillRect(x - 0.31, y - 2, 0.62, 4);
			ctx.fillRect(x - 1.6, y - 0.31, 3.2, 0.62);
		}
		circle(ctx, x, y, 0.32 + (i % 5) * 0.1, '#fffdec');
	}
	ctx.globalAlpha = 1;
}

function sunlight(ctx, altitude) {
	const warmth = blend('#ff762f', '#ffdf72', altitude);
	bloom(ctx, 0, 0, 106, warmth);
	// Полупрозрачные лучи растворяются в ореоле.
	for (let i = 0; i < 18; i++) {
		ctx.rotate(tau / 18);
		const length = 60 + 14 * Math.sin(i * 7) + 12 * (i % 2);
		const rays = ctx.createLinearGradient(0, 18, 0, length);
		rays.addColorStop(0, '#fffaaf73');
		rays.addColorStop(0.52, '#fff6b422');
		rays.addColorStop(1, '#fff6b400');
		ctx.fillStyle = rays;
		ctx.beginPath();
		ctx.moveTo(-2, 17);
		ctx.lineTo(-5, length);
		ctx.lineTo(5, length);
		ctx.lineTo(1, 17);
		ctx.fill();
	}
	bloom(ctx, 0, 0, 44, '#fff2a3');
	const disk = ctx.createLinearGradient(0, -20, 0, 20);
	disk.addColorStop(0, '#ffffff');
	disk.addColorStop(0.55, '#fffedf');
	disk.addColorStop(1, blend('#ffbd56', '#fff8b6', altitude));
	circle(ctx, 0, 0, 21.5, '#ffffe766');
	circle(ctx, 0, 0, 20, disk);
}

function moonlight(ctx) {
	bloom(ctx, 0, 0, 78, '#729fff');
	bloom(ctx, 0, 0, 36, '#b3dcff');
	const disk = ctx.createRadialGradient(-7, -8, 3, 0, 0, 17);
	disk.addColorStop(0, '#ffffee');
	disk.addColorStop(0.8, '#def4ff');
	disk.addColorStop(1, '#9cc8ff');
	circle(ctx, 0, 0, 17.5, '#c7e9ff60');
	circle(ctx, 0, 0, 16, disk);
	for (const [x, y, r] of [
		[-8, 4, 3.1],
		[-3, 8, 1.3],
		[6, -8, 2.4],
		[10, -3, 1.1],
		[5, 6, 3.7],
		[1, -10, 0.9],
		[-8, -5, 1.5],
	]) {
		circle(ctx, x, y + 0.55, r, '#ffffff75');
		circle(ctx, x, y, r, '#7798cf43');
	}
}

export function paintSky(ctx, width, height, light) {
	const { top, mid, light: horizon, sun, stars, progress } = light;
	const air = ctx.createLinearGradient(0, 0, 0, 175);
	air.addColorStop(0, top);
	air.addColorStop(0.57, mid);
	air.addColorStop(1, horizon);
	ctx.fillStyle = air;
	ctx.fillRect(0, 0, width, height);
	if (stars > 0) starlight(ctx, width, stars);
	ctx.save();
	const altitude = Math.sin(progress * Math.PI);
	ctx.translate(43 + (width - 86) * progress, 136 - 95 * altitude);
	// За горизонтом оба светила полностью гаснут до начала следующей дуги.
	ctx.globalAlpha = smooth(altitude * 4);
	if (sun) sunlight(ctx, altitude);
	else moonlight(ctx);
	ctx.restore();
}

function cumulus(ctx, x, y, scale, flip, { lit, shade }, shape) {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(flip ? -scale : scale, scale);
	if (shape === 'wisp') {
		const streak = ctx.createLinearGradient(0, -6, 0, 6);
		streak.addColorStop(0, lit);
		streak.addColorStop(1, shade);
		ctx.fillStyle = streak;
		ctx.fill(
			new Path2D(
				'M-42 2Q-34 0 -18 -1Q-9 -9 2 -5Q10 -13 21 -3Q27 -4 33 0L45 2Q13 7 -4 4Q-23 6 -42 2ZM-30 8Q-15 6 1 8Q-10 10 -30 8Z',
			),
		);
		ctx.restore();
		return;
	}
	if (shape === 'tower') {
		ctx.scale(0.86, 1.22);
		ctx.fillStyle = lit;
		ctx.fill(
			new Path2D(
				'M-26 -3Q-27 -16 -18 -15Q-18 -26 -7 -28Q3 -29 6 -21Q12 -23 15 -18Q24 -17 22 -6Z',
			),
		);
		ctx.fillStyle = blend(lit, shade, 0.22);
		ctx.fill(
			new Path2D(
				'M-23 -7Q-24 -14 -15 -13Q-16 -23 -6 -24Q0 -24 3 -18Q11 -20 11 -14Q18 -13 19 -6Z',
			),
		);
	}
	const cloud = new Path2D(
		'M-42 5 Q-42 1 -36 1 C-35 -5 -31 -7 -25 -6 Q-22 -13 -14 -12 C-10 -25 6 -25 11 -15 Q19 -16 22 -8 C30 -10 34 -5 34 0 Q42 0 43 5 C36 9 23 7 15 9 C4 12 -5 8 -14 9 Q-30 10 -42 5Z',
	);
	const body = ctx.createLinearGradient(0, -17, 0, 10);
	body.addColorStop(0, lit);
	body.addColorStop(0.55, blend(lit, shade, 0.19));
	body.addColorStop(1, shade);
	ctx.fillStyle = body;
	ctx.fill(cloud);
	ctx.clip(cloud);
	ctx.fillStyle = shade + '70';
	ctx.fill(
		new Path2D(
			'M-45 6 Q-42 2 -32 3 Q-29 -2 -22 1 Q-16 -5 -9 0 C-9 -9 3 -14 9 -6 C18 -10 25 -4 24 2 Q28 -2 34 2 L47 5V15H-45Z',
		),
	);
	ctx.fillStyle = lit + 'ac';
	ctx.fill(
		new Path2D(
			'M-43 5 Q-38 2 -34 3 Q-32 -5 -23 -3 Q-21 -10 -12 -9 C-8 -21 5 -20 11 -12 Q17 -13 21 -5 Q31 -7 33 2 Q39 1 43 5 V-25H-43Z',
		),
	);
	ctx.fillStyle = lit + '88';
	ctx.fill(
		new Path2D(
			'M-26 4Q-23 -1 -18 1Q-13 -6 -8 -2Q-4 -1 -3 2Q2 1 4 4Q-10 7 -26 4Z',
		),
	);
	ctx.fillStyle = shade + '66';
	ctx.fill(
		new Path2D(
			'M-46 6Q-36 4 -29 6Q-20 4 -12 7Q-1 6 6 8Q16 3 21 6Q26 3 31 5L45 4V12H-46Z',
		),
	);
	ctx.restore();
}

export function paintClouds(ctx, light, distant) {
	const clouds = distant
		? [
				[31, 84, 0.53, 'wisp'],
				[99, 57, 0.34],
				[169, 94, 0.74, 'wisp'],
				[267, 27, 0.39, 'wisp'],
				[345, 72, 0.52, 'tower'],
			]
		: [
				[58, 38, 1.02],
				[214, 74, 0.71, 'tower'],
				[323, 53, 0.82, 'wisp'],
			];
	ctx.globalAlpha = distant ? 0.57 : 0.93;
	clouds.forEach(([x, y, size, shape], i) =>
		cumulus(ctx, x, y, size, i % 2, light, shape),
	);
}
