// The landing hero's 3D scene: runs stream in as points of light and feed a glass progress bar
// split into its phases, which fills smoothly; a naive bar below stalls and jumps.
// Loaded on demand (dynamic import), so three.js never weighs on the first paint.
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
	LineBasicMaterial,
	LineSegments,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	PerspectiveCamera,
	PointLight,
	Points,
	PointsMaterial,
	Scene,
	Vector3,
	WebGLRenderer,
} from "three";
import { HERO_PHASES, heroState } from "./timeline.js";

const BLUE = new Color("#3c91e6");
const LIME = new Color("#a2d729");
const ORANGE = new Color("#fa824c");
const WIDTH = 6;
const TOTAL = HERO_PHASES.reduce((a, b) => a + b, 0);

type Options = {
	lowDetail: boolean;
	onFrame: (state: ReturnType<typeof heroState>) => void;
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
	// Phase boundaries, as thin rings around the track.
	let x = -WIDTH / 2;
	for (const share of phases.slice(0, -1)) {
		x += share * WIDTH;
		const ring = new LineSegments(
			new EdgesGeometry(new BoxGeometry(0.02, 0.46, 0.46)),
			new LineBasicMaterial({ color, transparent: true, opacity: 0.35 }),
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
	return { group, setProgress };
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
		HERO_PHASES.map((p) => p / TOTAL),
	);
	const naive = makeBar(-0.75, ORANGE, [1 / 3, 1 / 3, 1 / 3]);
	const bars = new Group();
	bars.add(crowdbar.group, naive.group);
	bars.position.x = 0.4;
	bars.rotation.y = -0.32;
	bars.rotation.x = 0.12;
	scene.add(bars);

	// Each point travels from a random spot in the cloud to the Crowdbar bar's leading edge.
	const count = options.lowDetail ? 450 : 1600;
	const from = new Float32Array(count * 3);
	const offset = new Float32Array(count);
	for (let i = 0; i < count; i++) {
		from[i * 3] = -9 + Math.random() * 6;
		from[i * 3 + 1] = -3.5 + Math.random() * 7;
		from[i * 3 + 2] = -5 + Math.random() * 6;
		offset[i] = Math.random();
	}
	const positions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 3);
	const geometry = new BufferGeometry();
	geometry.setAttribute("position", new BufferAttribute(positions, 3));
	geometry.setAttribute("color", new BufferAttribute(colors, 3));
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
		t += Math.min(0.05, (now - last) / 1000);
		last = now;
		const state = heroState(t);
		crowdbar.setProgress(state.crowdbar.progress);
		naive.setProgress(state.naive.progress);
		light.position.x =
			bars.position.x - WIDTH / 2 + state.crowdbar.progress * WIDTH;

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
			const fade = Math.sin(p * Math.PI);
			colors[i * 3] = color.r * fade;
			colors[i * 3 + 1] = color.g * fade;
			colors[i * 3 + 2] = color.b * fade;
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
			if (
				o instanceof Mesh ||
				o instanceof LineSegments ||
				o instanceof Points
			) {
				o.geometry.dispose();
				(o.material as { dispose(): void }).dispose();
			}
		});
		renderer.dispose();
	};
}
