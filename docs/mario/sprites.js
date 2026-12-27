// Пиксельные силуэты в духе классической платформенной игры.
// Это собственная сетка, не снятая со спрайт-листа NES.
export const PALETTE = {
	R: '#ff3c3a',
	r: '#b42018',
	B: '#2072ed',
	b: '#1828a8',
	S: '#ffd2a1',
	H: '#69332a',
	W: '#f8f8f8',
	K: '#1a1a1a',
	Y: '#f8d030',
	G: '#2ec02a',
	g: '#148c18',
	N: '#e09030',
	n: '#a85c18',
	O: '#f87818',
	o: '#d02800',
	C: '#f8e0a8',
	A: '#8a8a8a',
	a: '#3a3a3a',
	P: '#f83880',
	U: '#c8ecff',
};

export const FIRE_SUIT = {
	R: '#f4f4f4',
	r: '#d0d0d0',
	B: '#ff3c3a',
	b: '#b42018',
};

const SPRITES = {
	marioSmall: [
		'.....RRRRR......',
		'....RRRWRRR.....',
		'...rRRRRRRRRRR..',
		'...HHSSSSKSS....',
		'..HHSHSSSKSSS...',
		'..HHSHSSSSSSSS..',
		'...HHSSSHHHHH...',
		'....rRSSSSS.....',
		'...RRRBBRRBR....',
		'..RRRRBBRRBRR...',
		'..WWBBYBBBYWW...',
		'..WWBBBBBBBWW...',
		'....BBBbbBBB....',
		'...HHH...HHH....',
		'..HHHH...HHHH...',
	],
	marioBig: [
		'................',
		'.....RRRRRR.....',
		'....RRRWWRRR....',
		'...RRRRWWRRRR...',
		'...rRRRRRRRRRRR.',
		'...HHHSSSSKSS...',
		'..HHSSHSSSKSS...',
		'..HHSSHSSSKSSS..',
		'..HHSHHSSSSSSSS.',
		'..HHHSSSHHHHHH..',
		'...HHSSSSHHHH...',
		'.....RSSSSSS....',
		'...rRRBBRRBR....',
		'..rRRRBBRRBBR...',
		'..RRRRBBRRBBRR..',
		'.RRRRRBBBBBBRR..',
		'.RRRRBBYBBBYRR..',
		'.WWWWBBBBBBBWW..',
		'.WWWWBBBBBBBWW..',
		'..WWWBBBBBBBWW..',
		'...bBBBBBBBBb...',
		'...bBBBBBBBBb...',
		'...bBBBbbBBBb...',
		'...bBBB..bBBb...',
		'...bBBB..bBBb...',
		'...bBBB..bBBb...',
		'...bbbB..bbbB...',
		'..HHHH...HHHH...',
		'..HHHH...HHHH...',
		'.HHHHH...HHHHH..',
		'.HHHHH...HHHHH..',
	],
	mushroom: [
		'................',
		'.....RRRRRR.....',
		'...RRRRRRRRRR...',
		'..RRWWRRRRWWRR..',
		'..RRRRRRRRRRRR..',
		'...RRRRRRRRRR...',
		'....RRRRRRRR....',
		'......CCCC......',
		'.....CCCCCC.....',
		'.....CCKKCC.....',
		'....CCCCCCC.....',
		'.....CCCCCC.....',
		'......CCCC......',
	],
	flower: [
		'................',
		'......O..O......',
		'.....OOOOOO.....',
		'....OOYWWYOO....',
		'....OOOOOOOO....',
		'......OOOO......',
		'.......GG.......',
		'.......GG.......',
		'......GGGG......',
		'.......GG.......',
	],
	star: [
		'................',
		'.......YY.......',
		'.......YY.......',
		'.....YYYYYY.....',
		'....YYYYYYYY....',
		'...YYYYYYYYYY...',
		'....YYYKKYYY....',
		'.....YYYYYY.....',
		'....YY....YY....',
		'...YY......YY...',
	],
	fireball: [
		'..OOYY..',
		'.OYYYYY.',
		'OYYWWYYO',
		'YYWWWWYY',
		'OYYWWYYO',
		'.OYYYYY.',
		'..OOYY..',
	],
	hammer: [
		'..AAAAAA....',
		'.AAAAAAAA...',
		'..AAAAAA....',
		'....HH......',
		'....HH......',
		'....HH......',
		'....HH......',
		'....HHH.....',
	],
};

export function spriteSize(name) {
	const rows = SPRITES[name];
	return { w: rows[0].length, h: rows.length };
}

// Кэшируем варианты спрайтов с обводкой и светом по верхнему краю.
const frames = new Map();

function makeFrame(name, replace, pose) {
	const rows = SPRITES[name];
	const { w, h } = spriteSize(name);
	const canvas = document.createElement('canvas');
	canvas.width = w + 4;
	canvas.height = h + 4;
	const ctx = canvas.getContext('2d');
	const pixels = [];
	for (let row = 0; row < h; row++) {
		for (let col = 0; col < w; col++) {
			const key = rows[row][col];
			const color = replace?.[key] ?? PALETTE[key];
			if (!color) continue;

			const left = col < w / 2;
			const foot = row >= h - (name === 'marioBig' ? 6 : 3);
			const lift =
				foot &&
				((pose === 'step' && left) || (pose === 'jump' && !left));
			const stride = foot && pose === 'step' ? (left ? 2 : -1) : 0;
			const x = col + 2 + stride;
			const y = row + 2 - (lift ? 2 : 0);
			ctx.fillStyle = '#21172f';
			ctx.fillRect(x - 1, y, 3, 1);
			ctx.fillRect(x, y - 1, 1, 3);
			pixels.push({
				x,
				y,
				color,
				light: rows[row - 1]?.[col] !== key,
				dark: rows[row + 1]?.[col] !== key,
			});
		}
	}
	for (const { x, y, color, light, dark } of pixels) {
		ctx.fillStyle = color;
		ctx.fillRect(x, y, 1, 1);
		if (!light && !dark) continue;
		ctx.fillStyle = light ? '#ffffff30' : '#2c123349';
		ctx.fillRect(x, y, 1, 1);
	}
	return canvas;
}

export function drawSprite(ctx, name, x, y, options = {}) {
	const { flip, flipY, replace, pose } = options;
	const key = name + (pose ?? '') + (replace ? JSON.stringify(replace) : '');
	if (!frames.has(key)) frames.set(key, makeFrame(name, replace, pose));
	const frame = frames.get(key);
	ctx.save();
	ctx.translate(
		x + (flip ? frame.width - 4 : 0),
		y + (flipY ? frame.height - 4 : 0),
	);
	ctx.scale(flip ? -1 : 1, flipY ? -1 : 1);
	ctx.drawImage(frame, -2, -2);
	ctx.restore();
}

export function drawActor(ctx, name, box, options) {
	const size = spriteSize(name);
	const x = box.x + (box.w - size.w) / 2;
	const y = box.y + box.h - size.h;
	drawSprite(ctx, name, x, y, options);
}
