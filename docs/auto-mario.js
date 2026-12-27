import { createDriver, drive } from './mario/ai.js';
import { MarioAudio } from './mario/audio.js';
import { createGame, step, transitionDuration } from './mario/game.js';
import { FIRE_SUIT, PALETTE, drawActor } from './mario/sprites.js';
import { GROUND_Y, TILE, VIEW_TILES_X, VIEW_TILES_Y } from './mario/tiles.js';
import { drawCastle } from './mario/castle.js';
import { drawEnemy } from './mario/enemies.js';
import {
	drawBackdrop,
	drawTiles,
	drawCoin,
	drawCloud,
	drawEntrance,
} from './mario/scenery.js';
import { FRAME, paintBlock, paintOrb, shade } from './cv/game-frame.js';

const SCALE = 4;
const FRAME_MS = 1000 / 60;
const WIDTH = VIEW_TILES_X * TILE;
const HEIGHT = VIEW_TILES_Y * TILE;

function clampWidth(raw) {
	const parsed = Number.parseInt(raw ?? '', 10);
	const value = Number.isFinite(parsed) ? parsed : 507;
	return Math.min(960, Math.max(360, value));
}

class AutoMario extends HTMLElement {
	static get observedAttributes() {
		return ['size', 'background'];
	}

	constructor() {
		super();
		this.attachShadow({ mode: 'open' });
		this.paused = false;
		this.soundOn = false;
		this.rafId = null;
		this.lastTime = 0;
		this.acc = 0;
		this.cameraLift = 0;
		this.previousCamX = 0;
		this.previousLift = 0;
		this.positions = new WeakMap();
		this.driver = createDriver();
		this.popups = [];
		this.audio = new MarioAudio();
		this.background = this.getAttribute('background');
		this.state = createGame();
	}

	connectedCallback() {
		this.renderRoot();
		if (!this.paused) this.startLoop();
	}

	disconnectedCallback() {
		this.soundOn = false;
		if (this.rafId) cancelAnimationFrame(this.rafId);
		this.rafId = null;
		this.audio.dispose();
	}

	attributeChangedCallback(name, oldValue, newValue) {
		if (oldValue === newValue) return;
		if (name === 'background') {
			this.background = newValue;
			this.draw();
		} else if (this.isConnected && this.ctx) this.renderRoot();
	}

	getWidth() {
		return clampWidth(this.getAttribute('size'));
	}

	renderRoot() {
		const root = this.shadowRoot;
		root.innerHTML = `
		<style>
			:host {
				display: block;
				width: min(100%, ${this.getWidth()}px);
				margin: 0.35rem 0 0.85rem;
				border-radius: 14px;
				overflow: hidden;
				background: #121b31;
				color: #f8fafc;
				box-shadow: 0 0 0 1px #94a3b847, 0 9px 24px #02061733;
				container-type: inline-size;
			}
			canvas { display: block; width: 100%; }
			header, span, button {
				display: flex;
				align-items: center;
				gap: 5px;
			}
			header {
				height: 40px;
				padding: 0 7px 0 13px;
				gap: clamp(8px, 3.4cqw, 24px);
				font: 700 13px ${FRAME.font};
			}
			strong { letter-spacing: 1.5px; color: #a4efff; }
			span { white-space: nowrap; }
			.score { margin-left: auto; }
			button {
				background: #26334b;
				color: inherit;
				border: 0;
				border-radius: 8px;
				width: 32px;
				height: 30px;
				padding: 0;
				justify-content: center;
				cursor: pointer;
			}
			button + button { margin-left: calc(5px - clamp(8px, 3.4cqw, 24px)); }
			button:hover, button:focus-visible { background: #394b67; }
			button:focus-visible { outline: 2px solid #a4efff; }
			button[aria-pressed=true] { color: #7de8ff; }
			svg { width: 16px; height: 16px; fill: currentColor; }
			.sound svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
			@container (max-width: 475px) { .score { display: none; } .pause { margin-left: auto; } }
			@container (max-width: 395px) { strong { display: none; } }
			@container (max-width: 295px) { .timer { display: none; } }
		</style>
		<header>
			<strong>MARIO</strong>
			<span title="Уровень"><svg viewBox="0 0 16 16" style="color:#75dfff"><path d="M2 1h2v1h10l-3 4 3 4H4v5H2z"/></svg><b></b></span>
			<span title="Монеты"><svg viewBox="0 0 16 16"><ellipse cx="8" cy="8" rx="6" ry="7" fill="#ffb434"/><ellipse cx="8" cy="8" rx="4" ry="5" stroke="#fff197" fill="none"/><path fill="#fff197" d="M7 5h2v6H7z"/></svg><b></b></span>
			<span title="Жизни"><svg viewBox="0 0 16 16" style="color:#ff677e"><path d="M1 4h2V2h4v2h2V2h4v2h2v5h-2v2h-2v2H9v2H7v-2H5v-2H3V9H1z"/></svg><b></b></span>
			<span title="Время" class="timer"><svg viewBox="0 0 16 16" fill="none" stroke="#b3c5e1" stroke-width="1.6"><circle cx="8" cy="8" r="6" fill="none"/><path d="M8 4v4l3 2" fill="none"/></svg><b></b></span>
			<span title="Очки" class="score"><b></b></span>
			<button type="button" class="pause"></button>
			<button type="button" class="sound"></button>
		</header>
		<canvas width="${WIDTH * SCALE}" height="${HEIGHT * SCALE}" aria-label="Автопрохождение игры Марио"></canvas>`;
		this.ctx = root.querySelector('canvas').getContext('2d');
		this.ctx.imageSmoothingEnabled = false;
		this.counters = root.querySelectorAll('b');
		this.pause = root.querySelector('.pause');
		this.sound = root.querySelector('.sound');
		this.pause.addEventListener('click', () => {
			this.paused = !this.paused;
			if (this.paused) cancelAnimationFrame(this.rafId);
			else this.startLoop();
			this.updateControls();
		});
		this.sound.addEventListener('click', () => {
			this.soundOn = !this.soundOn;
			this.updateControls();
		});
		this.updateControls();
		this.draw();
	}

	updateControls() {
		const { paused, soundOn } = this;
		const audible = soundOn && !paused;
		if (audible !== this.audio.enabled) this.audio.setEnabled(audible);
		this.pause.title = paused ? 'Продолжить игру' : 'Пауза';
		this.pause.setAttribute('aria-label', this.pause.title);
		this.pause.innerHTML = `<svg viewBox="0 0 16 16"><path d="${paused ? 'M4 2l10 6-10 6z' : 'M3 2h4v12H3zm6 0h4v12H9z'}"/></svg>`;
		this.sound.title = soundOn ? 'Выключить звук' : 'Включить звук';
		this.sound.setAttribute('aria-label', this.sound.title);
		this.sound.setAttribute('aria-pressed', String(soundOn));
		this.sound.innerHTML = speakerIcon(soundOn);
	}

	startLoop() {
		this.lastTime = performance.now();
		this.rafId = requestAnimationFrame((time) => this.loop(time));
	}

	loop(time) {
		if (this.paused || !this.isConnected) return;
		const dt = Math.max(0, Math.min(48, time - this.lastTime));
		this.lastTime = time;
		this.acc += dt;
		let guard = 0;
		while (this.acc >= FRAME_MS && guard < 3) {
			this.acc -= FRAME_MS;
			this.fixedStep();
			guard += 1;
		}
		this.draw(this.acc / FRAME_MS);
		this.audio.update(this.state);
		this.rafId = requestAnimationFrame((next) => this.loop(next));
	}

	fixedStep() {
		const state = this.state;
		// Предыдущие координаты нужны только для отрисовки между тактами физики.
		this.previousCamX = state.camX;
		this.previousLift = this.cameraLift;
		this.remember(state.mario);
		for (const group of [
			state.enemies,
			state.items,
			state.lifts,
			state.shots,
			state.hazards,
		]) {
			for (const actor of group) this.remember(actor);
		}
		const action = drive(state, this.driver);
		step(state, action);
		// Сдвигаем только игровой слой. Запас сверху сглаживает начало подъёма.
		const target = Math.max(0, 38 - state.mario.y);
		if (state.mode === 'card' || !this.positions.has(state.mario)) {
			this.cameraLift = 0;
			this.popups = [];
		} else if (!state.mario.dead)
			this.cameraLift += (target - this.cameraLift) * 0.16;
		this.popups = this.popups.filter((popup) => --popup.life > 0);
		for (const popup of this.popups) popup.y -= 0.35;
		this.consume(state.events);
	}

	consume(events) {
		for (const event of events) {
			this.audio.play(event.type);
			const text =
				event.text ??
				(event.type === 'coin'
					? '200'
					: event.type === 'oneup'
						? '1UP'
						: '');
			if (!text || event.x == null) continue;
			this.popups.push({ x: event.x, y: event.y, text, life: 42 });
		}
	}

	remember(actor) {
		let position = this.positions.get(actor);
		if (!position) {
			position = {};
			this.positions.set(actor, position);
		}
		position.x = actor.x;
		position.y = actor.y;
		position.h = actor.h;
	}

	interpolate(actor, alpha) {
		const prev = this.positions.get(actor);
		if (!prev || alpha === 1) return actor;
		// При смене роста сохраняем точку опоры.
		const startY =
			actor.kind === 'piranha' || prev.h === actor.h
				? prev.y
				: prev.y + prev.h - actor.h;
		return {
			...actor,
			x: prev.x + (actor.x - prev.x) * alpha,
			y: startY + (actor.y - startY) * alpha,
		};
	}

	draw(alpha = 1) {
		const ctx = this.ctx;
		const state = this.state;
		if (!ctx) return;
		const blend = this.positions.has(state.mario) ? 1 - alpha : 0;
		const camX = state.camX + (this.previousCamX - state.camX) * blend;
		const lift =
			this.cameraLift + (this.previousLift - this.cameraLift) * blend;
		ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
		ctx.clearRect(0, 0, WIDTH, HEIGHT);
		if (this.background) {
			ctx.fillStyle = this.background;
			ctx.fillRect(0, 0, WIDTH, HEIGHT);
		} else
			drawBackdrop(ctx, {
				theme: state.theme,
				camX,
				tick: state.tick - blend,
			});
		ctx.save();
		// Привязываем к пикселям холста только сетку тайлов, чтобы не было щелей.
		ctx.translate(
			-Math.round(camX * SCALE) / SCALE,
			Math.round(lift * SCALE) / SCALE,
		);
		drawTiles(ctx, state, camX);
		// Срез растения должен совпадать с краем трубы даже при движении камеры.
		for (const enemy of state.enemies) {
			if (
				enemy.kind === 'piranha' &&
				enemy.x > camX - 32 &&
				enemy.x < camX + WIDTH
			)
				drawEnemy(ctx, this.interpolate(enemy, alpha), state.tick);
		}
		ctx.restore();
		ctx.save();
		ctx.translate(-camX, lift);
		if (state.secret)
			drawEntrance(
				ctx,
				state,
				state.mode === 'secretIn'
					? state.modeTime / transitionDuration(state)
					: 0,
			);
		this.drawFx();
		this.drawFlag();
		this.drawActors(alpha);
		this.drawPopups();
		ctx.restore();
		this.drawBanner();
		const values = [
			state.levelId,
			String(state.coinTotal % 100).padStart(2, '0'),
			String(state.lives),
			String(state.time),
			String(state.score).padStart(6, '0'),
		];
		this.counters.forEach((counter, i) => {
			if (counter.textContent !== values[i])
				counter.textContent = values[i];
		});
	}

	drawFlag() {
		const ctx = this.ctx;
		const state = this.state;
		const exit = state.exit;
		if (!exit) return;
		if (exit.type === 'flag') {
			const x = exit.x;
			ctx.fillStyle = '#253350';
			ctx.fillRect(x - 2, 2 * TILE, 4, (GROUND_Y - 2) * TILE);
			paintOrb(ctx, x, 2 * TILE, 4, FRAME.gold);
			ctx.strokeStyle = FRAME.ink;
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.moveTo(x, 2 * TILE);
			ctx.lineTo(x, GROUND_Y * TILE);
			ctx.stroke();
			const wave = Math.sin(state.tick / 8) * 2;
			const flagY =
				state.mode === 'pole'
					? state.mario.y
					: state.mode === 'play' || state.mode === 'card'
						? 3 * TILE
						: GROUND_Y * TILE - 16;
			ctx.fillStyle = '#ff4659';
			ctx.beginPath();
			ctx.moveTo(x, flagY);
			ctx.lineTo(x + 22, flagY + wave);
			ctx.lineTo(x + 16, flagY + 6 + wave);
			ctx.lineTo(x + 22, flagY + 12 + wave);
			ctx.lineTo(x, flagY + 12);
			ctx.fill();
			if (state.castleX - 64 < state.camX + WIDTH)
				drawCastle(ctx, state.castleX, state.tick);
			return;
		}
		if (exit.type === 'axe' && !state.exitDone) {
			paintBlock(
				ctx,
				exit.x,
				GROUND_Y * TILE - 32,
				12,
				22,
				FRAME.gold,
				2,
			);
			ctx.fillStyle = shade(FRAME.gold, -0.2);
			ctx.fillRect(exit.x - 6, GROUND_Y * TILE - 36, 24, 6);
		}
	}

	drawFx() {
		const ctx = this.ctx;
		for (const fx of this.state.fx ?? []) {
			if (fx.kind === 'coin') {
				const spin = Math.abs(Math.cos(fx.age * 0.55));
				drawCoin(ctx, fx.x + 4, fx.y + 5, spin);
				continue;
			}
			if (fx.kind !== 'shard') continue;
			ctx.save();
			ctx.translate(fx.x + 4, fx.y + 4);
			ctx.rotate(fx.rot || 0);
			ctx.fillStyle = '#b95741';
			ctx.fillRect(-4, -3, 8, 6);
			ctx.fillStyle = 'rgba(255,255,255,0.38)';
			ctx.fillRect(-4, -3, 8, 2);
			ctx.restore();
		}
	}

	drawActors(alpha) {
		const state = this.state;
		for (const platform of state.lifts) {
			const lift = this.interpolate(platform, alpha);
			if (state.theme === 'sky')
				drawCloud(this.ctx, lift.x, lift.y, lift.w);
			else
				paintBlock(
					this.ctx,
					lift.x,
					lift.y,
					lift.w,
					lift.h,
					FRAME.gold,
					3,
				);
		}
		const visible = (actor) =>
			actor.x >= state.camX - 80 && actor.x <= state.camX + WIDTH + 80;
		for (const item of state.items)
			if (visible(item)) this.drawItem(this.interpolate(item, alpha));
		for (const hazard of state.hazards)
			if (visible(hazard))
				this.drawHazard(this.interpolate(hazard, alpha));
		for (const enemy of state.enemies)
			if (enemy.kind !== 'piranha' && visible(enemy))
				drawEnemy(this.ctx, this.interpolate(enemy, alpha), state.tick);
		for (const shot of state.shots) {
			drawActor(this.ctx, 'fireball', this.interpolate(shot, alpha));
		}
		const mario = this.interpolate(state.mario, alpha);
		if (state.exit?.type === 'flag') {
			if (state.mode === 'tally' || state.mode === 'clear') return;
			if (state.mode === 'walkoff') {
				const feet = mario.y + mario.h;
				const x = mario.x + mario.w / 2;
				const depth = Math.max(0, 1 - (state.castleX - x) / 13);
				if (depth > 0) {
					this.ctx.save();
					this.ctx.translate(x, feet);
					const scale = 1 - depth * 0.52;
					this.ctx.scale(scale, scale);
					this.ctx.translate(-x, -feet);
					this.ctx.globalAlpha = 1 - depth * depth;
					this.drawMario(mario);
					this.ctx.restore();
					return;
				}
			}
		}
		this.drawMario(mario);
	}

	drawItem(item) {
		const ctx = this.ctx;
		if (item.kind === 'coin') {
			const spin =
				0.35 + Math.abs(Math.sin(this.state.tick / 7 + item.x)) * 0.65;
			drawCoin(ctx, item.x + 6, item.y + 8, spin);
			return;
		}
		if (item.kind === 'mushroom' || item.kind === 'oneup') {
			drawActor(ctx, 'mushroom', item, {
				replace:
					item.kind === 'oneup'
						? { R: PALETTE.G, r: PALETTE.g }
						: null,
			});
			return;
		}
		if (item.kind === 'flower') {
			drawActor(ctx, 'flower', item);
			return;
		}
		if (item.kind === 'star') {
			drawActor(ctx, 'star', item);
		}
	}

	drawHazard(hazard) {
		const ctx = this.ctx;
		if (hazard.kind === 'firebar') {
			for (let i = 0; i < hazard.len; i += 1) {
				const dist = i * 11;
				paintOrb(
					ctx,
					hazard.x + Math.cos(hazard.angle) * dist,
					hazard.y + Math.sin(hazard.angle) * dist,
					i === 0 ? 5 : 3.5,
					FRAME.amber,
				);
			}
			return;
		}
		if (hazard.kind === 'podoboo' && hazard.y < hazard.origin - 2) {
			drawActor(ctx, 'fireball', hazard);
		}
		if (hazard.kind === 'hammer') {
			drawActor(ctx, 'hammer', hazard, { flip: hazard.vx < 0 });
		}
		if (hazard.kind === 'lakitu' && hazard.respawn <= 0) {
			drawEnemy(ctx, hazard, this.state.tick);
		}
	}

	drawMario(mario) {
		const ctx = this.ctx;
		const { mode, modeTime, secret, exit } = this.state;
		const transition = mode === 'secretIn' || mode === 'secretOut';
		if (transition) {
			ctx.save();
			const t = modeTime / transitionDuration(this.state);
			const gate = mode === 'secretIn' ? secret : exit;
			const x = gate.x + (gate.w - mario.w) / 2;
			const approach = Math.min(1, t * 3);
			mario = { ...mario, x: mario.x + (x - mario.x) * approach };
			if (gate.vine) {
				mario.y -= (mario.y + mario.h) * Math.max(0, (t - 0.18) / 0.82);
				mario.dir = Math.floor(modeTime / 8) % 2 ? 1 : -1;
			} else {
				const rim =
					gate === secret
						? gate.y
						: gate.y + (gate.mode === 'overlap' ? 20 : 2);
				mario.y +=
					(rim - mario.h - mario.y) * approach +
					(mario.h + 2) * Math.max(0, (t - 0.33) / 0.6);
				ctx.beginPath();
				ctx.rect(mario.x - 10, rim - HEIGHT, mario.w + 20, HEIGHT);
				ctx.clip();
			}
		}
		const blink =
			mario.invuln > 0 && Math.floor(this.state.tick / 4) % 2 === 0;
		if (blink && !mario.dead) ctx.globalAlpha = 0.45;
		const tall = mario.form !== 'small';
		const grounded = mario.onGround || this.state.mode === 'walkoff';
		const stepping =
			grounded &&
			(Math.abs(mario.vx) > 0.2 || this.state.mode === 'walkoff') &&
			Math.floor(mario.x / 10) % 2 === 1;
		if (grounded && !mario.dead && !transition) {
			ctx.fillStyle = '#1f153a52';
			ctx.beginPath();
			ctx.ellipse(
				mario.x + mario.w / 2,
				mario.y + mario.h,
				9,
				1.8,
				0,
				0,
				Math.PI * 2,
			);
			ctx.fill();
		}
		let replace = null;
		if (mario.star > 0) {
			const cycle = [
				{ R: PALETTE.Y, B: PALETTE.W, H: PALETTE.O },
				{ R: PALETTE.G, B: PALETTE.Y, H: PALETTE.R },
				{ R: '#f8f8f8', B: PALETTE.O, H: PALETTE.B },
			];
			replace = cycle[Math.floor(this.state.tick / 4) % cycle.length];
		} else if (mario.form === 'fire') {
			replace = FIRE_SUIT;
		}
		drawActor(ctx, tall ? 'marioBig' : 'marioSmall', mario, {
			flip: mario.dir < 0,
			flipY: Boolean(mario.dead),
			pose: stepping ? 'step' : !grounded && !mario.dead ? 'jump' : '',
			replace,
		});
		if (mario.form === 'fire' && mario.fireCd > 8 && !mario.dead) {
			const left = mario.dir < 0;
			ctx.fillStyle = FIRE_SUIT.R;
			ctx.fillRect(
				mario.x + (left ? -4 : mario.w),
				mario.y + mario.h * 0.42,
				4,
				3,
			);
		}
		ctx.globalAlpha = 1;
		if (transition) ctx.restore();
	}

	drawPopups() {
		const ctx = this.ctx;
		ctx.font = `700 8px ${FRAME.font}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';

		for (const popup of this.popups) {
			ctx.globalAlpha = Math.max(0, popup.life / 42);
			ctx.fillStyle = '#22213b';
			ctx.lineWidth = 2;
			ctx.strokeStyle = ctx.fillStyle;
			ctx.strokeText(popup.text, popup.x, popup.y);
			ctx.fillStyle = '#fffde7';
			ctx.fillText(popup.text, popup.x, popup.y);
		}
		ctx.globalAlpha = 1;
	}

	drawBanner() {
		const state = this.state;
		const mode = state.mode;
		const ctx = this.ctx;
		if (mode === 'secretIn' || mode === 'secretOut') {
			ctx.save();
			ctx.globalAlpha = Math.max(
				0,
				(state.modeTime / transitionDuration(state)) * 5 - 4,
			);
			ctx.fillStyle = '#111833';
			ctx.fillRect(0, 0, WIDTH, HEIGHT);
			ctx.restore();
			return;
		}
		if (state.home && mode === 'play') {
			const names = {
				sky: 'Облака',
				underground: 'Тайник',
				underwater: 'Лагуна',
			};
			ctx.save();
			ctx.fillStyle = '#101935dc';
			ctx.beginPath();
			ctx.roundRect(WIDTH / 2 - 39, 7, 78, 16, 8);
			ctx.fill();
			ctx.fillStyle = '#fff4bc';
			ctx.font = 'bold 9px ' + FRAME.font;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText(
				'★ ' +
					names[state.theme] +
					'  +' +
					(state.coinTotal - state.bonusStart),
				WIDTH / 2,
				15.5,
			);
			ctx.restore();
			return;
		}
		if (
			mode !== 'card' &&
			mode !== 'gameover' &&
			mode !== 'victory' &&
			mode !== 'clear'
		) {
			return;
		}
		ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
		ctx.fillRect(0, 0, WIDTH, HEIGHT);
		let title = `WORLD ${state.world}-${state.stage}`;
		let detail = '';
		if (mode === 'gameover') title = 'GAME OVER';
		if (mode === 'victory') {
			title = 'COURSE CLEAR';
			detail = '8-4';
		}
		if (mode === 'clear') title = 'COURSE CLEAR';
		ctx.fillStyle = 'rgba(16, 25, 50, 0.93)';
		ctx.beginPath();
		ctx.roundRect(WIDTH / 2 - 88, HEIGHT / 2 - 24, 176, 48, 9);
		ctx.fill();
		ctx.fillStyle = FRAME.ink;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.font = `700 ${Math.max(16, Math.round(WIDTH * 0.04))}px ${FRAME.font}`;
		ctx.fillText(title, WIDTH / 2, HEIGHT * (detail ? 0.46 : 0.5));
		if (detail) {
			ctx.fillStyle = FRAME.gold;
			ctx.font = `${Math.max(12, Math.round(WIDTH * 0.028))}px ${FRAME.font}`;
			ctx.fillText(detail, WIDTH / 2, HEIGHT * 0.58);
		}
		ctx.textAlign = 'left';
	}
}

function speakerIcon(on) {
	const slash = on ? '' : '<path d="M3 3l10 10" />';
	return `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6.2h2.2L8 3.6v8.8L4.7 9.8H2.5z"/><path d="M10 6.2a2.6 2.6 0 0 1 0 3.6" />${slash}</svg>`;
}

if (!customElements.get('auto-mario')) {
	customElements.define('auto-mario', AutoMario);
}
