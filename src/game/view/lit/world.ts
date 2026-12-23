/**
 * Runtime half of the lit renderer: shared per-frame uniforms, poseable
 * meshes, and the paint map — a texture covering the arena floor that
 * remembers what happened on it.
 */
import { Container, Geometry, GlProgram, Graphics, GraphicsContext, Mesh, RenderTexture, Shader, State, UniformGroup, type Renderer } from 'pixi.js';
import { unproject, type Vec } from '../iso.ts';
import { rgb } from './builder.ts';
import { fragment, MAX_LIGHTS, MAX_OCCLUDERS, MAX_PITS, VERTEX } from './shader.ts';

export interface LightSource {
    x: number;
    y: number;
    z: number;
    color: number;
    radius: number;
    power: number;
}

/** Everything a body can do visually; all optional per frame. */
export interface MeshPose {
    yaw: number;
    /** Lean forward (+) / topple back (-), radians. */
    pitch: number;
    wide: number;
    tall: number;
    /** Height above the ground. */
    z: number;
    ox: number;
    oy: number;
    oz: number;
    stride: number;
    moving: number;
    windup: number;
    flash: number;
    dissolve: number;
    /** Falling into a pit: clip to the hole. */
    falling: boolean;
    /** Status tint; 0xffffff = none. */
    tint: number;
}

export interface LitMesh {
    node: Mesh<Geometry, Shader>;
    pose: MeshPose;
    /** Push `pose` to the GPU. Call after changing it, or every frame for things that move. */
    sync(): void;
}

/** Label of the camera-driven container; positions below it are projected world space. */
export const WORLD_LABEL = 'world';
const PAINT_SIZE = 1024;
const PERSPECTIVE = 0.00048;

export class LitWorld {
    readonly size: number;
    private shared: UniformGroup;
    private u: Record<string, Float32Array>;
    private program: GlProgram;
    private live = new Set<LitMesh>();
    private flashes: (LightSource & { life: number; max: number })[] = [];
    private paint: RenderTexture;
    private brush = new Container();
    private stamps: { g: Graphics }[] = [];
    private splats: GraphicsContext[] = [];
    private wash = new Graphics().rect(0, 0, PAINT_SIZE, PAINT_SIZE).fill(0x000000);
    private washTimer = 0;
    time = 0;

    constructor(private renderer: Renderer, style: 0 | 1 | 2, size: number, fog: number, private paintFade: number) {
        this.size = size;
        this.program = GlProgram.from({ vertex: VERTEX, fragment: fragment(style), name: `lit-${style}` });
        this.paint = RenderTexture.create({ width: PAINT_SIZE, height: PAINT_SIZE });
        renderer.render({ container: this.wash, target: this.paint, clear: true });
        this.shared = new UniformGroup(
            {
                uMisc: { value: new Float32Array(4), type: 'vec4<f32>' },
                uView: { value: new Float32Array([0, 0, PERSPECTIVE, size]), type: 'vec4<f32>' },
                uLightPos: { value: new Float32Array(MAX_LIGHTS * 4), type: 'vec4<f32>', size: MAX_LIGHTS },
                uLightCol: { value: new Float32Array(MAX_LIGHTS * 4), type: 'vec4<f32>', size: MAX_LIGHTS },
                uOcc: { value: new Float32Array(MAX_OCCLUDERS * 4), type: 'vec4<f32>', size: MAX_OCCLUDERS },
                uPit: { value: new Float32Array(MAX_PITS * 4), type: 'vec4<f32>', size: MAX_PITS },
                uEssence: { value: new Float32Array([1, 1, 1, 0]), type: 'vec4<f32>' },
                uGobo: { value: new Float32Array(4), type: 'vec4<f32>' },
                uHero: { value: new Float32Array(3), type: 'vec3<f32>' },
                uFog: { value: new Float32Array(rgb(fog)), type: 'vec3<f32>' },
                uAccent: { value: new Float32Array([0.5, 0.6, 1]), type: 'vec3<f32>' },
            },
            { isStatic: true }, // uploaded once per frame, not once per mesh
        );
        this.u = this.shared.uniforms as unknown as Record<string, Float32Array>;
        for (let i = 0; i < 5; i++) this.splats.push(makeSplat());
    }

    /** @param depthWrite false for the floor, so things can fall through it. */
    mesh(geometry: Geometry, size: number, depthWrite = true): LitMesh {
        const own = new UniformGroup({
            uPos: { value: new Float32Array(3), type: 'vec3<f32>' },
            uOffset: { value: new Float32Array(3), type: 'vec3<f32>' },
            uPose: { value: new Float32Array([0, 0, 1, 1]), type: 'vec4<f32>' },
            uAnim: { value: new Float32Array([0, 0, 0, size]), type: 'vec4<f32>' },
            uFx: { value: new Float32Array([0, Math.random(), 0, 0]), type: 'vec4<f32>' },
            uStatus: { value: new Float32Array(4), type: 'vec4<f32>' },
        }); // NOT static: Pixi tracks static groups per program, and every mesh shares one
        const shader = new Shader({ glProgram: this.program, resources: { shared: this.shared, own, uPaint: this.paint.source } });
        const state = State.for2d();
        state.depthTest = true;
        state.depthMask = depthWrite;
        const node = new Mesh<Geometry, Shader>({ geometry, shader, state });
        const pose: MeshPose = { yaw: 0, pitch: 0, wide: 1, tall: 1, z: 0, ox: 0, oy: 0, oz: 0, stride: 0, moving: 0, windup: 0, flash: 0, dissolve: 0, falling: false, tint: 0xffffff };
        const v = own.uniforms as unknown as Record<string, Float32Array>;
        const lit: LitMesh = {
            node,
            pose,
            sync() {
                // World position comes from wherever the scene put the root on screen.
                let sx = 0;
                let sy = 0;
                for (let c: Container | null = node; c && c.label !== WORLD_LABEL; c = c.parent) {
                    sx += c.position.x;
                    sy += c.position.y;
                }
                const w = unproject(sx, sy);
                v.uPos.set([w.x, w.y, pose.z]);
                v.uOffset.set([pose.ox, pose.oy, pose.oz]);
                v.uPose.set([pose.yaw, pose.pitch, pose.wide, pose.tall]);
                v.uAnim.set([pose.stride, pose.moving, pose.windup, size]);
                v.uFx[0] = pose.flash;
                v.uFx[2] = pose.dissolve;
                v.uFx[3] = pose.falling ? 1 : 0;
                const tinted = pose.tint !== 0xffffff;
                const c = rgb(pose.tint);
                v.uStatus.set([c[0], c[1], c[2], tinted ? 0.6 : 0]);
            },
        };
        this.live.add(lit);
        node.once('destroyed', () => {
            this.live.delete(lit);
            shader.destroy();
        });
        return lit;
    }

    /** A short-lived light: impacts, deaths, the slam. */
    flash(x: number, y: number, color: number, radius: number, power: number, life: number) {
        if (this.flashes.length > 10) this.flashes.shift();
        this.flashes.push({ x, y, z: 55, color, radius, power, life, max: life });
    }

    /** Stamp the paint map. `dir` stretches the splat along a direction. */
    stamp(x: number, y: number, radius: number, color: number, alpha = 1, dir?: Vec) {
        const g = new Graphics(this.splats[Math.floor(Math.random() * this.splats.length)]);
        const k = PAINT_SIZE / this.size;
        g.position.set(x * k, y * k);
        g.rotation = dir ? Math.atan2(dir.y, dir.x) : Math.random() * 6.28;
        g.scale.set((radius / 100) * k * (dir ? 1.7 : 1), (radius / 100) * k);
        g.tint = color;
        g.alpha = alpha;
        this.stamps.push({ g });
        this.brush.addChild(g);
    }

    setEssence(colors: number[], gobo: [number, number, number, number]) {
        const mix = [0, 0, 0];
        for (const c of colors) rgb(c).forEach((v, i) => (mix[i] += v / colors.length));
        // Averaging hues goes grey; push it back toward full brightness.
        const peak = Math.max(...mix, 0.01);
        this.u.uEssence.set([mix[0] / peak, mix[1] / peak, mix[2] / peak, colors.length]);
        this.u.uGobo.set(gobo);
    }

    setAccent(color: number) {
        this.u.uAccent.set(rgb(color));
    }

    update(dt: number, frame: { cam: Vec; hero: Vec; key: LightSource; lights: LightSource[]; occluders: { x: number; y: number; radius: number; height: number }[]; pits: { x: number; y: number; radius: number }[]; pitOpen: number }) {
        this.time += dt;
        const { u } = this;
        this.flashes = this.flashes.filter((f) => (f.life -= dt) > 0);
        const near = (a: Vec) => (a.x - frame.hero.x) ** 2 + (a.y - frame.hero.y) ** 2;
        const extras = [
            ...this.flashes.map((f) => ({ ...f, power: f.power * (f.life / f.max) ** 2 })),
            ...frame.lights.sort((a, b) => near(a) - near(b)),
        ];
        const lights = [frame.key, ...extras].slice(0, MAX_LIGHTS);
        lights.forEach((l, i) => {
            u.uLightPos.set([l.x, l.y, l.z, l.radius], i * 4);
            u.uLightCol.set([...rgb(l.color), l.power], i * 4);
        });
        const occ = frame.occluders.length > MAX_OCCLUDERS ? [...frame.occluders].sort((a, b) => near(a) - near(b)).slice(0, MAX_OCCLUDERS) : frame.occluders;
        occ.forEach((o, i) => u.uOcc.set([o.x, o.y, o.radius, o.height], i * 4));
        const pits = frame.pits.slice(0, MAX_PITS);
        pits.forEach((p, i) => u.uPit.set([p.x, p.y, p.radius, frame.pitOpen], i * 4));
        u.uMisc.set([this.time, lights.length, occ.length, pits.length]);
        u.uView[0] = frame.cam.x;
        u.uView[1] = frame.cam.y;
        u.uHero.set([frame.hero.x, frame.hero.y, 0]);
        this.shared.update();

        this.washTimer += dt;
        // Big infrequent steps: tiny ones round to nothing in an 8-bit texture and leave ghosts.
        if (this.washTimer * this.paintFade > 0.045) {
            this.wash.alpha = Math.min(1, this.paintFade * this.washTimer);
            this.washTimer = 0;
            this.renderer.render({ container: this.wash, target: this.paint, clear: false });
        }
        if (this.stamps.length > 0) {
            this.renderer.render({ container: this.brush, target: this.paint, clear: false });
            for (const s of this.stamps) s.g.destroy();
            this.stamps = [];
        }
    }

    destroy() {
        this.brush.destroy({ children: true });
        this.wash.destroy();
        this.paint.destroy(true);
        for (const s of this.splats) s.destroy();
    }
}

/** A brush/paint splat: ragged blob, thrown droplets, a couple of dragged bristles. Drawn at radius ~100. */
function makeSplat(): GraphicsContext {
    const ctx = new GraphicsContext();
    const pts: number[] = [];
    const n = 26;
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = 42 + Math.random() * 26 + (Math.random() < 0.22 ? 30 : 0);
        pts.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.poly(pts).fill(0xffffff);
    for (let i = 0; i < 11; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 62 + Math.random() * 60;
        ctx.circle(Math.cos(a) * r, Math.sin(a) * r, 2 + Math.random() * 9).fill(0xffffff);
    }
    for (let i = 0; i < 4; i++) {
        const y = (Math.random() - 0.5) * 60;
        ctx.roundRect(20, y, 60 + Math.random() * 70, 3 + Math.random() * 5, 3).fill({ color: 0xffffff, alpha: 0.8 });
    }
    return ctx;
}
