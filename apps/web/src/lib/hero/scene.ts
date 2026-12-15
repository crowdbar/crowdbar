// The landing hero's 3D scene: runs stream in as points of light and feed a glass progress bar
// split into its phases, which fills smoothly; a naive bar below stalls and jumps.
// Loaded on demand (dynamic import), so three.js never weighs on the first paint.

import { Crowdbar, type Run } from "crowdbar";
import {
	AdditiveBlending,
	AmbientLight,
	BoxGeometry,
	BufferAttribute,
	BufferGeometry,
	CanvasTexture,
	Color,
	EdgesGeometry,
	Group,
	Line,
	LineBasicMaterial,
	LineLoop,
	LineSegments,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	PerspectiveCamera,
	PointLight,
	Points,
	PointsMaterial,
	RingGeometry,
	Scene,
	Vector3,
	WebGLRenderer,
} from "three";
import { PHASES } from "#lib/simulated-job.js";
import {
	type HeroFrame,
	type HeroJob,
	jobState,
	planHeroJob,
} from "./timeline.js";

const BLUE = new Color("#3c91e6");
const LIME = new Color("#a2d729");
const ORANGE = new Color("#fa824c");
const WHITE = new Color("#ffffff");
const WIDTH = 6;
// Job seconds per real second, so slow demo jobs do not drag.
const SPEED = 2;
// Real seconds the finished bars stay up (flash, then the streams fade) before the next job.
const HOLD = 1.8;
// What Crowdbar has learned: each phase's typical length (the middle of its demo range).
const ESTIMATE = PHASES.map((p) => ({
	phase: p.phase,
	p50: (p.min + p.max) / 2,
	p90: p.max,
	samples: 1,
}));
const ESTIMATE_TOTAL = ESTIMATE.reduce((a, e) => a + e.p50, 0);

type Options = {
	lowDetail: boolean;
	onFrame: (frame: HeroFrame) => void;
};

function glowSprite() {
	const c = document.createElement("canvas");
	c.width = c.height = 64;
	const g = c.getContext("2d");
	if (!g) throw new Error("No 2D canvas");
	const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
	grad.addColorStop(0, "rgba(255,255,255,1)");
	grad.addColorStop(0.3, "rgba(255,255,255,0.5)");
	grad.addColorStop(1, "rgba(255,255,255,0)");
	g.fillStyle = grad;
	g.fillRect(0, 0, 64, 64);
	return new CanvasTexture(c);
}

function makeBar(y: number, color: Color, phases: number[]) {
	const group = new Group();
	group.position.y = y;
	const track = new BoxGeometry(WIDTH, 0.42, 0.42);
	group.add(
		new Mesh(
			track,
			new MeshStandardMaterial({
				color: 0xffffff,
				transparent: true,
				opacity: 0.07,
				roughness: 0.15,
				metalness: 0.2,
			}),
		),
		new LineSegments(
			new EdgesGeometry(track),
			new LineBasicMaterial({ color, transparent: true, opacity: 0.55 }),
		),
	);
	// Phase boundaries: one flat square, exactly the track's cross-section, so it lines up with its edges.
	const h = 0.21;
	let x = -WIDTH / 2;
	for (const share of phases.slice(0, -1)) {
		x += share * WIDTH;
		const ring = new LineLoop(
			new BufferGeometry().setFromPoints([
				new Vector3(0, -h, -h),
				new Vector3(0, h, -h),
				new Vector3(0, h, h),
				new Vector3(0, -h, h),
			]),
			new LineBasicMaterial({ color, transparent: true, opacity: 0.55 }),
		);
		ring.position.x = x;
		group.add(ring);
	}
	const fill = new Mesh(
		new BoxGeometry(1, 0.3, 0.3),
		new MeshBasicMaterial({ color }),
	);
	group.add(fill);
	const setProgress = (p: number) => {
		const w = Math.max(0.0001, p * WIDTH);
		fill.scale.x = w;
		fill.position.x = -WIDTH / 2 + w / 2;
	};
	return { group, fill, setProgress };
}

// Throws if WebGL is unavailable; the caller shows the still version instead.
export function startScene(canvas: HTMLCanvasElement, options: Options) {
	const renderer = new WebGLRenderer({
		canvas,
		antialias: !options.lowDetail,
		alpha: true,
		powerPreference: "low-power",
	});
	renderer.setPixelRatio(
		Math.min(devicePixelRatio, options.lowDetail ? 1.5 : 2),
	);
	const scene = new Scene();
	const camera = new PerspectiveCamera(38, 1, 0.1, 100);
	const lookAt = new Vector3(0.2, -0.1, 0);

	scene.add(new AmbientLight(0xffffff, 0.6));
	const light = new PointLight(LIME, 30, 12);
	light.position.set(0, 1.5, 2.5);
	scene.add(light);

	const crowdbar = makeBar(
		0.55,
		LIME,
		ESTIMATE.map((e) => e.p50 / ESTIMATE_TOTAL),
	);
	const naive = makeBar(-0.75, ORANGE, [1 / 3, 1 / 3, 1 / 3]);
	const bars = new Group();
	bars.add(crowdbar.group, naive.group);
	bars.position.x = -0.6;
	bars.rotation.y = -0.32;
	bars.rotation.x = 0.12;
	scene.add(bars);

	// Each point travels from a random spot in the cloud to the Crowdbar bar's leading edge.
	const count = options.lowDetail ? 450 : 1600;
	const from = new Float32Array(count * 3);
	const offset = new Float32Array(count);
	for (let i = 0; i < count; i++) {
		from[i * 3] = -6.5 + Math.random() * 6.5;
		from[i * 3 + 1] = 0.5 + Math.random() * 3.5;
		from[i * 3 + 2] = -7 + Math.random() * 6;
		offset[i] = Math.random();
	}
	const positions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 4);
	const geometry = new BufferGeometry();
	geometry.setAttribute("position", new BufferAttribute(positions, 3));
	geometry.setAttribute("color", new BufferAttribute(colors, 4));
	const sprite = glowSprite();
	const points = new Points(
		geometry,
		new PointsMaterial({
			size: options.lowDetail ? 0.26 : 0.2,
			map: sprite,
			vertexColors: true,
			transparent: true,
			depthWrite: false,
			blending: AdditiveBlending,
		}),
	);
	scene.add(points);

	// A ring that bursts from the end of the Crowdbar bar when the job finishes.
	const ringMaterial = new MeshBasicMaterial({
		color: LIME,
		transparent: true,
		opacity: 0,
		depthWrite: false,
		blending: AdditiveBlending,
	});
	const ring = new Mesh(new RingGeometry(0.3, 0.38, 48), ringMaterial);
	ring.position.set(WIDTH / 2, 0, 0);
	crowdbar.group.add(ring);
	const fillMaterial = crowdbar.fill.material as MeshBasicMaterial;

	// Each loop runs a new demo job through the SDK's own Run on a fake clock: the same maths
	// as a real app. finish() is never called, so nothing is ever reported.
	let clock = 0;
	const client = new Crowdbar({
		key: "hero",
		now: () => clock,
		fetch: async () => Response.json({ ready: true, phases: ESTIMATE }),
	});
	let job: HeroJob = planHeroJob();
	let run: Run | undefined;
	let at = 0;
	let started = -1;
	let finishedFor = -1;
	const nextJob = () => {
		job = planHeroJob();
		at = 0;
		started = -1;
		finishedFor = -1;
		run = undefined;
		client.start("hero").then((r) => {
			run = r;
		});
	};
	nextJob();

	const target = new Vector3();
	const color = new Color();
	let pointer = 0;
	const onPointer = (e: PointerEvent) => {
		pointer = (e.clientX / innerWidth) * 2 - 1;
	};
	addEventListener("pointermove", onPointer);

	const resize = () => {
		const { clientWidth: w, clientHeight: h } = canvas;
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		// Pull back on narrow screens so both bars stay in frame.
		camera.position.z = w / h < 1 ? 14.5 : 10;
		camera.updateProjectionMatrix();
	};
	const resizer = new ResizeObserver(resize);
	resizer.observe(canvas);
	resize();

	let frame = 0;
	let visible = true;
	let last = performance.now();
	let t = 0;
	const render = (now: number) => {
		const dt = Math.min(0.05, (now - last) / 1000);
		t += dt;
		last = now;
		const job_ = jobState(job, at);
		let state: HeroFrame;
		if (finishedFor < 0) {
			at += dt * SPEED;
			clock += dt * SPEED * 1000;
			while (run && started < job_.phase && job_.phase < PHASES.length)
				run.phase(PHASES[++started].phase);
			if (job_.finished) finishedFor = 0;
			const p = run?.progress();
			state = {
				crowdbar: job_.finished
					? { progress: 1, eta: 0 }
					: {
							progress: p?.progress ?? 0,
							eta: p?.remainingMs == null ? null : p.remainingMs / 1000,
						},
				naive: job_.naive,
			};
		} else {
			finishedFor += dt;
			state = { crowdbar: { progress: 1, eta: 0 }, naive: job_.naive };
			if (finishedFor > HOLD) nextJob();
		}
		crowdbar.setProgress(state.crowdbar.progress);
		naive.setProgress(state.naive.progress);
		light.position.x =
			bars.position.x - WIDTH / 2 + state.crowdbar.progress * WIDTH;

		// The finish: the fill flashes white and swells, a ring bursts out, the streams fade away;
		// the next job's streams fade back in.
		const flash = finishedFor < 0 ? 0 : Math.max(0, 1 - finishedFor / 0.6);
		fillMaterial.color.copy(LIME).lerp(WHITE, flash);
		crowdbar.fill.scale.y = crowdbar.fill.scale.z = 1 + flash * 0.5;
		light.intensity = 30 + flash * 120;
		const burst = finishedFor < 0 ? 1 : Math.min(1, finishedFor / 0.9);
		ring.scale.setScalar(1 + burst * 3);
		ringMaterial.opacity = finishedFor < 0 ? 0 : (1 - burst) * 0.9;
		const streams =
			finishedFor < 0
				? Math.min(1, at / SPEED / 0.8)
				: Math.max(0, 1 - finishedFor / 0.5);

		// The leading edge of the Crowdbar fill, in world space.
		target.set(-WIDTH / 2 + state.crowdbar.progress * WIDTH, 0, 0);
		crowdbar.group.localToWorld(target);
		for (let i = 0; i < count; i++) {
			const p = (t * 0.22 + offset[i]) % 1;
			const ease = p * p * (3 - 2 * p);
			const sx = from[i * 3];
			const sy = from[i * 3 + 1];
			const sz = from[i * 3 + 2];
			// A gentle arc: the midpoint rises, so streams curve in rather than fly straight.
			const lift = Math.sin(p * Math.PI) * 1.2;
			positions[i * 3] = sx + (target.x - sx) * ease;
			positions[i * 3 + 1] = sy + (target.y - sy) * ease + lift;
			positions[i * 3 + 2] = sz + (target.z - sz) * ease;
			color.copy(BLUE).lerp(LIME, ease);
			const fade = Math.sin(p * Math.PI) * streams;
			// Fade through alpha, not colour: on a transparent canvas a dimmed colour shows as black.
			colors[i * 4] = color.r;
			colors[i * 4 + 1] = color.g;
			colors[i * 4 + 2] = color.b;
			colors[i * 4 + 3] = fade;
		}
		geometry.attributes.position.needsUpdate = true;
		geometry.attributes.color.needsUpdate = true;

		camera.position.x += (pointer * 0.8 - camera.position.x) * 0.04;
		camera.position.y = 0.8 + Math.sin(t * 0.3) * 0.15;
		camera.lookAt(lookAt);
		renderer.render(scene, camera);
		options.onFrame(state);
		frame = requestAnimationFrame(render);
	};
	const play = () => {
		cancelAnimationFrame(frame);
		if (!visible || document.hidden) return;
		last = performance.now();
		frame = requestAnimationFrame(render);
	};
	const observer = new IntersectionObserver(([entry]) => {
		visible = entry.isIntersecting;
		play();
	});
	observer.observe(canvas);
	document.addEventListener("visibilitychange", play);
	play();

	return () => {
		cancelAnimationFrame(frame);
		observer.disconnect();
		resizer.disconnect();
		document.removeEventListener("visibilitychange", play);
		removeEventListener("pointermove", onPointer);
		sprite.dispose();
		scene.traverse((o) => {
			if (o instanceof Mesh || o instanceof Line || o instanceof Points) {
				o.geometry.dispose();
				(o.material as { dispose(): void }).dispose();
			}
		});
		renderer.dispose();
	};
}
