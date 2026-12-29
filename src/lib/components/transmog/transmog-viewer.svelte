<script lang="ts">
    /**
     * The 3D preview: draws the outfit with the game-style software renderer, loops the idle
     * animation, plays emotes on request, and turns when dragged, with the arrow keys, or with
     * `turn` (for on-screen buttons, so turning never needs a drag: WCAG 2.5.7).
     */
    import { onMount } from 'svelte';
    import type { Mesh } from '#lib/osrs-model/compose.ts';
    import { CYCLE_MS, PlayerModel, SequencePlayer } from '#lib/osrs-model/player-model.ts';
    import { createPalette, Rasterizer, type Texture } from '#lib/osrs-model/rasterizer.ts';
    import type { TransmogManifest } from '#lib/osrs-model/types.ts';
    import { BRIGHTNESS } from '#lib/transmog/data.ts';
    import { playerCamera, START_YAW } from '#lib/transmog/portrait.ts';

    interface Props {
        manifest: TransmogManifest;
        mesh: Mesh | null;
        textures: Map<number, Texture>;
        /** Name of the looping animation (see idleFor). */
        idle: string;
        /** How big to draw the player, where 1 fills about 80% of the height. */
        scale?: number;
        /**
         * Holds the idle loop and animated textures still (WCAG 2.2.2). Emotes still play, since
         * they only start when asked. Left unset, it follows prefers-reduced-motion.
         */
        paused?: boolean;
        /** What the character is wearing, in words, read out with the view (WCAG 1.1.1). */
        description?: string;
        class?: string;
    }

    const {
        manifest,
        mesh,
        textures,
        idle,
        scale = 1,
        paused,
        description = '',
        class: className = '',
    }: Props = $props();

    const descriptionId = $props.id();

    /**
     * Vertices snap to a grid this many CSS pixels apart, so joints still pop between positions
     * the way they do in game, while the faces themselves are drawn at the screen's full resolution.
     */
    const SNAP_CSS_PX = 2;
    /** Beyond this, extra device pixels cost frame time without looking any different. */
    const MAX_PIXEL_RATIO = 2;
    /** 2048ths of a turn per screen pixel dragged, and per arrow-key press. */
    const DRAG_SPEED = 3;
    const KEY_STEP = 128;

    let canvas: HTMLCanvasElement | undefined = $state();
    let container: HTMLDivElement | undefined = $state();
    /** The emote playing, as its label, for the screen-reader announcement. */
    let emoteName: string | null = $state(null);

    const palette = createPalette(BRIGHTNESS);
    let rasterizer: Rasterizer | null = null;
    let model: PlayerModel | null = null;
    let idlePlayer: SequencePlayer | null = null;
    let emotePlayer: SequencePlayer | null = null;
    let yaw = $state(START_YAW);
    /** The facing as degrees, for the slider role. */
    const facing = $derived(Math.round(((2048 - yaw) % 2048) * (360 / 2048)));
    let cycle = 0;
    let dirty = true;
    let reducedMotion = $state(false);
    /** Whether the idle loop and animated textures move. */
    const still = $derived(paused ?? reducedMotion);

    $effect(() => {
        if (!mesh) return;
        model = new PlayerModel(mesh, manifest.framemaps);
        if (rasterizer) rasterizer.textures = textures;
        dirty = true;
    });

    $effect(() => {
        void scale;
        void still;
        dirty = true;
    });

    $effect(() => {
        idlePlayer = new SequencePlayer(manifest.animations[idle] ?? manifest.animations.idle);
        dirty = true;
    });

    /** Plays an emote once, then goes back to idling. `label` is its name for screen readers. */
    export function playEmote(name: string, label = name): void {
        const animation = manifest.animations[name];
        if (!animation) return;
        emotePlayer = new SequencePlayer(animation);
        emoteName = label;
        dirty = true;
    }

    /** Turns the player one step, as the arrow keys do: -1 is left, 1 is right. */
    export function turn(direction: -1 | 1): void {
        yaw = (yaw - direction * KEY_STEP) & 2047;
        dirty = true;
    }

    /** Turns the player back to the starting angle. */
    export function resetView(): void {
        yaw = START_YAW;
        dirty = true;
    }

    /** The current frame as a PNG with a transparent background, cropped to the player. */
    export async function snapshot(): Promise<Blob | null> {
        if (!rasterizer || !model) return null;
        const { width, height } = rasterizer;
        // Crop to the player, with a little room around them.
        let minX = width;
        let minY = height;
        let maxX = -1;
        let maxY = -1;
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (rasterizer.pixels[y * width + x] >>> 24 === 0) continue;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
        if (maxX < 0) return null;
        const pad = 4;
        minX = Math.max(0, minX - pad);
        minY = Math.max(0, minY - pad);
        maxX = Math.min(width - 1, maxX + pad);
        maxY = Math.min(height - 1, maxY + pad);
        const source = document.createElement('canvas');
        source.width = width;
        source.height = height;
        source.getContext('2d')!.putImageData(rasterizer.image, 0, 0);
        const out = document.createElement('canvas');
        out.width = maxX - minX + 1;
        out.height = maxY - minY + 1;
        out.getContext('2d')!.drawImage(source, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
        return new Promise((resolve) => out.toBlob(resolve, 'image/png'));
    }

    function resize(): void {
        if (!container || !canvas) return;
        const ratio = Math.min(MAX_PIXEL_RATIO, Math.max(1, window.devicePixelRatio || 1));
        const cssWidth = container.clientWidth;
        const cssHeight = container.clientHeight;
        const width = Math.max(64, Math.round(cssWidth * ratio));
        const height = Math.max(64, Math.round(cssHeight * ratio));
        if (rasterizer && rasterizer.width === width && rasterizer.height === height) return;
        canvas.width = width;
        canvas.height = height;
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${cssHeight}px`;
        rasterizer = new Rasterizer(width, height, palette, textures);
        rasterizer.snap = Math.max(1, Math.round(SNAP_CSS_PX * ratio));
        dirty = true;
    }

    function tick(): void {
        cycle++;
        if (emotePlayer) {
            if (emotePlayer.advance(1, false)) {
                emotePlayer = null;
                emoteName = null;
            }
            dirty = true;
        } else if (idlePlayer && !still) {
            idlePlayer.advance(1, true);
            dirty = true;
        }
        // Animated textures (the fire cape's lava) move every cycle.
        if (!still && rasterizer && rasterizer.textures.size > 0) dirty = true;
    }

    function render(ctx: CanvasRenderingContext2D): void {
        if (!rasterizer || !model || !idlePlayer) return;
        model.pose(emotePlayer ? emotePlayer.current : idlePlayer.current);
        rasterizer.cycle = still ? 0 : cycle;
        rasterizer.clear();
        rasterizer.draw(model, playerCamera(rasterizer.width, rasterizer.height, yaw, scale));
        ctx.putImageData(rasterizer.image, 0, 0);
        dirty = false;
    }

    // Dragging
    let dragging = false;
    let lastX = 0;
    function onPointerDown(event: PointerEvent): void {
        dragging = true;
        lastX = event.clientX;
        canvas?.setPointerCapture(event.pointerId);
    }
    function onPointerMove(event: PointerEvent): void {
        if (!dragging) return;
        yaw = (yaw - Math.round((event.clientX - lastX) * DRAG_SPEED)) & 2047;
        lastX = event.clientX;
        dirty = true;
    }
    function onPointerUp(event: PointerEvent): void {
        dragging = false;
        canvas?.releasePointerCapture(event.pointerId);
    }
    function onKeyDown(event: KeyboardEvent): void {
        if (event.key === 'ArrowLeft') turn(-1);
        else if (event.key === 'ArrowRight') turn(1);
        else return;
        event.preventDefault();
    }

    onMount(() => {
        reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const ctx = canvas!.getContext('2d')!;
        resize();
        const resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(container!);

        let visible = true;
        let frame = 0;
        let last = performance.now();
        let carry = 0;
        const loop = (now: number) => {
            carry += Math.min(now - last, 1000);
            last = now;
            while (carry >= CYCLE_MS) {
                carry -= CYCLE_MS;
                tick();
            }
            if (dirty) render(ctx);
            frame = visible ? requestAnimationFrame(loop) : 0;
        };
        const intersection = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            if (visible && !frame) {
                last = performance.now();
                frame = requestAnimationFrame(loop);
            }
        });
        intersection.observe(container!);
        frame = requestAnimationFrame(loop);

        return () => {
            cancelAnimationFrame(frame);
            resizeObserver.disconnect();
            intersection.disconnect();
        };
    });
</script>

<div
    bind:this={container}
    class="relative flex items-center justify-center overflow-hidden outline-hidden focus-visible:ring-2 focus-visible:ring-primary {className}"
    tabindex="0"
    role="slider"
    aria-label="Your outfit in 3D. Drag, use the left and right arrow keys, or the turn buttons, to turn the character."
    aria-describedby={description ? descriptionId : undefined}
    aria-valuemin={0}
    aria-valuemax={359}
    aria-valuenow={facing}
    aria-valuetext="Turned {facing} degrees"
    onkeydown={onKeyDown}
>
    <canvas
        bind:this={canvas}
        aria-hidden="true"
        class="cursor-grab touch-pan-y active:cursor-grabbing"
        onpointerdown={onPointerDown}
        onpointermove={onPointerMove}
        onpointerup={onPointerUp}
        onpointercancel={onPointerUp}
    ></canvas>
</div>
<!--
    Outside the slider, whose children screen readers flatten. The live region stays in the page,
    so a change to its text is announced rather than missed as it's inserted.
-->
{#if description}
    <span id={descriptionId} class="sr-only">{description}</span>
{/if}
<span class="sr-only" aria-live="polite">{emoteName ? `Playing the ${emoteName} emote` : ''}</span>
