import type { Vector3, RouteSegment } from './types';
import type { FloorTransfer } from './routePlan';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function splitRoute(points: Vector3[]): RouteSegment[] {
    const segments: RouteSegment[] = [];
    for (const point of points) {
        const last = segments.at(-1);
        if (last?.floor === point.z) last.points.push(point);
        else segments.push({ floor: point.z, points: [point] });
    }
    return segments;
}

export function setupRouteRenderer(routeLayer: SVGGElement, markerLayer: SVGGElement, onSelectFloor: (floor: number) => void) {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lastPoints: Vector3[] | undefined;
    let lastFloor: number | undefined;
    let visited = new Set<number>();
    let animations: Animation[] = [];
    let dimensions = { width: 800, height: 440 };
    const svg = markerLayer.ownerSVGElement!;
    const badges: { element: SVGGElement; position: Vector3; width: number }[] = [];
    function positionBadges(): void {
        const box = svg.getBoundingClientRect();
        const fit = Math.min(box.width / dimensions.width, box.height / dimensions.height);
        // About 1.6 times smaller than before, with a small readability floor.
        const scale = fit > 0 ? Math.max(0.62, Math.min(2, 9 / (23 * fit))) : 0.62;
        for (const badge of badges) {
            const { position, width, element } = badge;
            const right = position.x + 21 + width * scale <= dimensions.width;
            const x = right ? position.x + 21 : Math.max(0, position.x - 21 - width * scale);
            const y = Math.max(0, Math.min(dimensions.height - 40 * scale, position.y - 20 * scale));
            element.setAttribute('transform', `translate(${x} ${y}) scale(${scale})`);
        }
    }
    new ResizeObserver(positionBadges).observe(svg);

    function finishAnimations(): void {
        for (const animation of animations) {
            animation.cancel();
        }
        animations = [];
    }
    motion.addEventListener('change', () => { if (motion.matches) finishAnimations(); });

    function createMarker(position: Vector3, color: string, radius = 11): SVGCircleElement {
        const marker = document.createElementNS(SVG_NS, 'circle');
        marker.setAttribute('cx', String(position.x));
        marker.setAttribute('cy', String(position.y));
        marker.setAttribute('r', String(radius));
        marker.setAttribute('fill', color);
        marker.setAttribute('stroke', 'var(--background)');
        marker.setAttribute('stroke-width', '3');
        markerLayer.appendChild(marker);
        return marker;
    }
    function createTransferMarker(position: Vector3, targetFloor: number, arrival: boolean): void {
        const marker = createMarker(position, 'var(--transition)', 14);
        marker.classList.add('transfer-marker');
        const displayFloor = String(Math.abs(targetFloor));
        const number = targetFloor < 0 ? `−${displayFloor}` : displayFloor;
        const arrow = arrival ? '' : targetFloor > position.z ? '↑ ' : '↓ ';
        const caption = `${arrow}${number} эт.`;
        const group = document.createElementNS(SVG_NS, 'g');
        group.classList.add('transfer-badge');
        const description = document.createElementNS(SVG_NS, 'title');
        description.textContent = arrival ? `Прибытие на ${number} этаж` : `${targetFloor > position.z ? 'Поднимитесь' : 'Спуститесь'} на ${number} этаж`;
        group.appendChild(description);
        if (!arrival) {
            group.setAttribute('data-transfer-floor', String(targetFloor));
            group.setAttribute('role', 'button');
            group.setAttribute('tabindex', '0');
            group.setAttribute('aria-label', `Перейти на ${number} этаж`);
            // Pointer taps are handled by the camera controller, so dragging
            // from a badge never turns into an accidental floor switch.
            group.addEventListener('keydown', event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                event.stopPropagation();
                if (!event.repeat) onSelectFloor(targetFloor);
            });
            group.addEventListener('click', event => {
                // Assistive-technology / programmatic activation; physical
                // clicks have already been handled on pointerup.
                if (event.detail === 0) onSelectFloor(targetFloor);
            });
        }
        // Slightly tighter padding while still fitting two-digit/negative floors.
        const width = 20 + caption.length * 12;

        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('width', String(width)); rect.setAttribute('height', '40'); rect.setAttribute('rx', '9');
        const label = document.createElementNS(SVG_NS, 'text');
        label.setAttribute('x', String(width / 2)); label.setAttribute('y', '21');
        label.setAttribute('text-anchor', 'middle'); label.setAttribute('dominant-baseline', 'central');
        label.textContent = caption;
        group.append(rect, label);
        markerLayer.appendChild(group);
        badges.push({ element: group, position, width });
    }
    function createPolyline(points: Vector3[], animate: boolean, delay: number): number {
        const polyline = document.createElementNS(SVG_NS, 'polyline');
        polyline.setAttribute('points', points.map(point => `${point.x},${point.y}`).join(' '));
        polyline.setAttribute('fill', 'none');
        polyline.setAttribute('stroke', 'var(--route)');
        polyline.setAttribute('stroke-width', '8');
        polyline.setAttribute('stroke-linecap', 'round');
        polyline.setAttribute('stroke-linejoin', 'round');
        const halo = polyline.cloneNode(true) as SVGPolylineElement;
        halo.setAttribute('stroke', 'var(--background)');
        halo.setAttribute('stroke-width', '12');
        routeLayer.append(halo, polyline);
        if (!animate) return 0;
        const length = polyline.getTotalLength();
        if (length <= 0.1) return 0;
        const duration = Math.max(240, Math.min(1050, 180 + length * 0.85));
        for (const line of [halo, polyline]) {
            const dash = `${length + 1} ${length + 1}`;
            const animation = line.animate([
                { strokeDasharray: dash, strokeDashoffset: String(length + 1) },
                { strokeDasharray: dash, strokeDashoffset: '0' }
            ], { duration, delay, easing: 'cubic-bezier(.36,.1,.25,1)', fill: 'backwards' });
            animations.push(animation);
        }
        return duration;
    }
    function draw(points: Vector3[], currentFloor: number, transfers: FloorTransfer[], floorWidth: number, floorHeight: number): void {
        if (points === lastPoints && currentFloor === lastFloor) return;
        if (points !== lastPoints) visited = new Set();
        lastPoints = points; lastFloor = currentFloor;
        finishAnimations();
        dimensions = { width: floorWidth, height: floorHeight };
        badges.length = 0;
        routeLayer.replaceChildren(); markerLayer.replaceChildren();
        const animate = !motion.matches && !visited.has(currentFloor);
        const segments = splitRoute(points).filter(segment => segment.floor === currentFloor);
        if (segments.length) visited.add(currentFloor);
        let delay = 0;
        for (const segment of segments) {
            if (segment.points.length >= 2) delay += createPolyline(segment.points, animate, delay);
        }
        const start = points[0], end = points.at(-1);

        // One label per transfer node. Intermediate floors still tell the user
        // the actual exit floor rather than the next graph vertex.
        const markers = new Map<string, { position: Vector3; floor: number; arrival: boolean }>();
        for (const transfer of transfers) {
            const target = points[transfer.end]!.z;
            for (let i = transfer.start; i <= transfer.end; i++) {
                const position = points[i]!;
                if (position.z !== currentFloor) continue;
                const key = `${position.x},${position.y}`;
                const arrival = i === transfer.end;
                const existing = markers.get(key);
                if (!existing || !arrival) markers.set(key, { position, floor: target, arrival });
            }
        }
        for (const marker of markers.values()) createTransferMarker(marker.position, marker.floor, marker.arrival);
        // If a transfer is itself selected as start/goal, preserve its color in
        // the center of the yellow transfer marker rather than hiding it.
        if (start?.z === currentFloor) createMarker(start, 'var(--start)', markers.has(`${start.x},${start.y}`) ? 7 : 11);
        if (end?.z === currentFloor && points.length > 1) createMarker(end, 'var(--destination)', markers.has(`${end.x},${end.y}`) ? 7 : 11);
        positionBadges();
    }
    return { draw, finishAnimations };
}
