interface Vector2 { x: number; y: number }
interface ViewBox extends Vector2 { width: number; height: number }

export function setupMapController(map: SVGSVGElement, onTap: (position: Vector2) => void, onFloorTap: (floor: number) => void) {
    const base: ViewBox = { x: map.viewBox.baseVal.x, y: map.viewBox.baseVal.y, width: map.viewBox.baseVal.width, height: map.viewBox.baseVal.height };
    const target = { ...base };
    const view = { ...base };
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointers = new Map<number, Vector2>();
    let startPointer: Vector2 = { x: 0, y: 0 };
    let dragging = false;
    let pressedFloor: number | null = null;
    let lastBadgeTap = -Infinity;
    let frame = 0;
    let lastFrame = 0;
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
    const distance = (a: Vector2, b: Vector2) => Math.hypot(a.x - b.x, a.y - b.y);
    const midpoint = (a: Vector2, b: Vector2) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

    function paint(): void {
        map.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`);
    }
    function settle(): void {
        if (frame) cancelAnimationFrame(frame);
        frame = 0; lastFrame = 0;
        Object.assign(view, target);
        paint();
    }
    function tick(now: number): void {
        frame = 0;
        if (reducedMotion.matches) { settle(); return; }
        const dt = lastFrame ? Math.min(50, now - lastFrame) : 16;
        lastFrame = now;
        // Frame-rate independent smoothing; responsive while dragging, softer on scroll.
        const alpha = 1 - Math.exp(-dt / (pointers.size ? 38 : 65));
        let remaining = 0;
        for (const key of ['x', 'y', 'width', 'height'] as const) {
            view[key] += (target[key] - view[key]) * alpha;
            remaining = Math.max(remaining, Math.abs(target[key] - view[key]));
        }
        if (remaining < 0.025) { settle(); return; }
        paint();
        frame = requestAnimationFrame(tick);
    }
    function update(immediate = false): void {
        target.x = clamp(target.x, base.x, base.x + base.width - target.width);
        target.y = clamp(target.y, base.y, base.y + base.height - target.height);
        if (immediate || reducedMotion.matches) { settle(); return; }
        if (!frame) { lastFrame = 0; frame = requestAnimationFrame(tick); }
    }
    // Convert through the intended camera, not the lagging viewBox, so repeated
    // wheel/pinch events remain anchored at the cursor with no accumulated drift.
    function targetGeometry(): { left: number; top: number; scale: number } | null {
        const rect = map.getBoundingClientRect();
        const scale = Math.min(rect.width / target.width, rect.height / target.height);
        if (!Number.isFinite(scale) || scale <= 0) return null;
        return { left: rect.left + (rect.width - target.width * scale) / 2, top: rect.top + (rect.height - target.height * scale) / 2, scale };
    }
    function zoomAt(factor: number, before: Vector2, after = before): void {
        const geometry = targetGeometry();
        if (!geometry) return;
        const anchorX = target.x + (before.x - geometry.left) / geometry.scale;
        const anchorY = target.y + (before.y - geometry.top) / geometry.scale;
        const zoom = clamp(base.width / target.width * factor, 1, 5);
        target.width = base.width / zoom;
        target.height = base.height / zoom;
        const next = targetGeometry()!;
        target.x = anchorX - (after.x - next.left) / next.scale;
        target.y = anchorY - (after.y - next.top) / next.scale;
        update();
    }
    function reset(immediate = false): void {
        Object.assign(target, base);
        update(immediate);
    }
    function zoomCenter(factor: number): void {
        const rect = map.getBoundingClientRect();
        zoomAt(factor, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    }
    map.addEventListener('wheel', event => {
        event.preventDefault();
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 300 : 1);
        zoomAt(Math.exp(-clamp(delta, -300, 300) * 0.0019), { x: event.clientX, y: event.clientY });
    }, { passive: false });
    map.addEventListener('dblclick', event => {
        if (event.timeStamp - lastBadgeTap < 500) return;
        reset();
    });
    map.addEventListener('keydown', event => {
        if (event.key === '+' || event.key === '=') zoomCenter(1.25);
        else if (event.key === '-') zoomCenter(0.8);
        else if (event.key === '0' || event.key === 'Home') reset();
        else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
            if (event.key === 'ArrowLeft') target.x -= target.width * 0.12;
            if (event.key === 'ArrowRight') target.x += target.width * 0.12;
            if (event.key === 'ArrowUp') target.y -= target.height * 0.12;
            if (event.key === 'ArrowDown') target.y += target.height * 0.12;
            update();
        } else return;
        event.preventDefault();
    });
    map.addEventListener('pointerdown', event => {
        if ((event.pointerType === 'mouse' && event.button !== 0) || pointers.size >= 2) return;
        if (pointers.size === 0) {
            // Start the next interaction at the visible camera, not an old target.
            Object.assign(target, view); settle();
            startPointer = { x: event.clientX, y: event.clientY }; dragging = false;
            const badge = (event.target as Element | null)?.closest?.('[data-transfer-floor]');
            const floor = badge?.getAttribute('data-transfer-floor');
            pressedFloor = floor != null && Number.isInteger(Number(floor)) ? Number(floor) : null;
        } else { dragging = true; pressedFloor = null; }
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        map.setPointerCapture(event.pointerId);
    });
    map.addEventListener('pointermove', event => {
        const previous = pointers.get(event.pointerId);
        if (!previous) return;
        const current = { x: event.clientX, y: event.clientY };
        pointers.set(event.pointerId, current);
        if (pointers.size === 2) {
            const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)![1];
            const oldDistance = distance(previous, other), newDistance = distance(current, other);
            if (oldDistance >= 1 && newDistance >= 1) zoomAt(newDistance / oldDistance, midpoint(previous, other), midpoint(current, other));
            return;
        }
        if (!dragging && distance(startPointer, current) < 5) return;
        const geometry = targetGeometry();
        if (!geometry) return;
        const origin = dragging ? previous : startPointer;
        dragging = true;
        target.x -= (current.x - origin.x) / geometry.scale;
        target.y -= (current.y - origin.y) / geometry.scale;
        update();
    });
    function finish(event: PointerEvent, tap: boolean): void {
        if (!pointers.has(event.pointerId)) return;
        const isTap = tap && !dragging && pointers.size === 1 && distance(startPointer, { x: event.clientX, y: event.clientY }) < 5;
        const floor = pressedFloor;
        pointers.delete(event.pointerId);
        if (!pointers.size) { dragging = false; pressedFloor = null; }
        if (!isTap) return;
        if (floor !== null) {
            lastBadgeTap = event.timeStamp;
            onFloorTap(floor);
            return;
        }
        const matrix = map.getScreenCTM();
        if (matrix) {
            const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
            onTap({ x: point.x, y: point.y });
        }
    }
    map.addEventListener('pointerup', event => finish(event, true));
    map.addEventListener('pointercancel', event => finish(event, false));
    map.addEventListener('lostpointercapture', event => finish(event, false));
    reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) settle(); });
    return {
        reset,
        setBounds(width: number, height: number) {
            // A change of map dimensions must snap, not interpolate across coordinate systems.
            for (const id of pointers.keys()) if (map.hasPointerCapture(id)) map.releasePointerCapture(id);
            pointers.clear(); dragging = false; pressedFloor = null;
            Object.assign(base, { x: 0, y: 0, width, height });
            reset(true);
        }
    };
}
