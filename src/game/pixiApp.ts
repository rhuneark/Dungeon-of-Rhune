/**
 * Pixi v8 Application factory. One place owns renderer options so the rest of
 * the game never touches them.
 */
import { Application } from 'pixi.js';

/** Remembered across remounts, so a slow device isn't re-tested on every hub visit. */
let resolutionScale = 1;

/** The lit looks cost per pixel. If frames stay slow, render fewer pixels rather than fewer frames. */
function keepUp(app: Application) {
    const full = app.renderer.resolution;
    const apply = () => app.renderer.resize(app.screen.width, app.screen.height, full * resolutionScale);
    if (resolutionScale < 1) apply();
    let slow = 0;
    app.ticker.add((t) => {
        slow = t.elapsedMS > 24 ? slow + 1 : Math.max(0, slow - 2);
        if (slow < 60 || resolutionScale <= 0.45) return;
        slow = 0;
        resolutionScale *= 0.8;
        apply();
    });
}

/**
 * Create and mount a Pixi app inside a host element. The canvas auto-resizes
 * to the host (the device-frame div), so the game is sized by CSS — the same
 * `--frame-w`/`--frame-h` 16:9 box that sizes the DOM UI.
 *
 * @param host element the canvas fills (position: relative/absolute)
 */
export async function createPixiApp(host: HTMLElement): Promise<Application> {
    // Some hosts forbid eval, which Pixi uses to write its uniform uploaders.
    try {
        new Function('');
    } catch {
        await import('pixi.js/unsafe-eval');
    }
    const app = new Application();
    await app.init({
        // The lit renderer (view/lit) ships GLSL only.
        preference: 'webgl',
        resizeTo: host,
        // Cap DPR at 2: on 3x phones full DPR triples fill cost for
        // imperceptible sharpness gain. ADAPT: raise/lower per art style.
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
        // Transparent canvas: DOM background layers (CSS) show through, and
        // React UI stacks above. ADAPT: set a backgroundColor instead if the
        // scene paints every pixel — cheaper than compositing transparency.
        backgroundAlpha: 0,
        antialias: true,
        // ADAPT: pixel-art games want roundPixels: true here, plus
        //     import { TextureStyle } from 'pixi.js';
        //     TextureStyle.defaultOptions.scaleMode = 'nearest';
        // at module scope, and integer design resolutions.
    });
    host.appendChild(app.canvas);
    keepUp(app);
    return app;
}
