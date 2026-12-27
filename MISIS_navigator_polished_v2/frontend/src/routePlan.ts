import type { LocationData, RouteMode, Vector3 } from './types';

export interface FloorTransfer {
    start: number;
    end: number;
    kind: 'stairs' | 'elevator' | 'unknown';
    name?: string;
    floors: number[];
}

export interface RouteStep {
    text: string;
    detail: string;
    floor: number;
    floors: number[];
    kind: 'walk' | 'transfer' | 'destination';
}

function samePosition(a: Vector3, b: Vector3): boolean {
    return a.z === b.z && Math.hypot(a.x - b.x, a.y - b.y) < 0.001;
}

// The API returns coordinates, not edge metadata. Match transfer endpoints
// to the actual known elevator/stair locations; never guess in auto mode.
export function getTransfers(points: Vector3[], locations: LocationData[], mode: RouteMode): FloorTransfer[] {
    const transferLocations = locations.filter(location => location.type === 'stairs' || location.type === 'elevator');
    const at = (point: Vector3) => transferLocations.find(location => samePosition(location.position, point));
    const transfers: FloorTransfer[] = [];
    let i = 0;
    while (i + 1 < points.length) {
        if (points[i]!.z === points[i + 1]!.z) { i++; continue; }
        const start = i;
        const origin = at(points[i]!);
        const direction = Math.sign(points[i + 1]!.z - points[i]!.z);
        const identify = (a: Vector3, b: Vector3): FloorTransfer['kind'] => {
            const first = at(a)?.type;
            const second = at(b)?.type;
            if (first && second && first !== second) return 'unknown';
            const type = first ?? second;
            if (type === 'stairs' || type === 'elevator') return type;
            return mode === 'auto' ? 'unknown' : mode;
        };
        const kind = identify(points[i]!, points[i + 1]!);
        i++;
        // Only consecutive vertical edges with no horizontal walk and the same direction/type.
        while (i + 1 < points.length && Math.sign(points[i + 1]!.z - points[i]!.z) === direction &&
            identify(points[i]!, points[i + 1]!) === kind) i++;
        transfers.push({ start, end: i, kind, name: origin?.name, floors: points.slice(start, i + 1).map(point => point.z) });
    }
    return transfers;
}

export function floorTitle(floor: number): string {
    return floor < 0 ? `−${Math.abs(floor)} этаж` : `${floor} этаж`;
}

export function floorTarget(floor: number): string {
    return floor < 0 ? '−1-й этаж' : `${floor}-й этаж`;
}

function approach(transfer: FloorTransfer): string {
    if (transfer.kind === 'elevator') {
        const code = transfer.name?.match(/\bL\d+\b/i)?.[0];
        return `Дойдите до лифта${code ? ` ${code}` : ''}`;
    }
    if (transfer.kind === 'stairs') return 'Дойдите до лестницы';
    return 'Дойдите до межэтажного перехода';
}

export function makeSteps(points: Vector3[], transfers: FloorTransfer[], destination?: string): RouteStep[] {
    if (!points.length) return [];
    const steps: RouteStep[] = [];
    let cursor = 0;
    for (const transfer of transfers) {
        const from = points[transfer.start]!.z;
        const to = points[transfer.end]!.z;
        if (transfer.start > cursor && !samePosition(points[cursor]!, points[transfer.start]!)) {
            steps.push({ text: approach(transfer), detail: transfer.kind === 'stairs' && transfer.name ? `${floorTitle(from)} · ${transfer.name}` : floorTitle(from), floor: from, floors: [from], kind: 'walk' });
        }
        const verb = to > from ? 'Поднимитесь' : 'Спуститесь';
        const method = transfer.kind === 'elevator' ? 'на лифте' : transfer.kind === 'stairs' ? 'по лестнице' : '';
        steps.push({ text: `${verb}${method ? ` ${method}` : ''} на ${floorTarget(to)}`, detail: `${floorTitle(from)} → ${floorTitle(to)}`, floor: from, floors: transfer.floors, kind: 'transfer' });
        cursor = transfer.end;
    }
    const end = points.at(-1)!;
    const walking = cursor < points.length - 1 && !samePosition(points[cursor]!, end);
    steps.push({ text: walking ? `Дойдите до точки назначения` : 'Вы у точки назначения', detail: `${destination ? `${destination} · ` : ''}${floorTitle(end.z)}`, floor: end.z, floors: [end.z], kind: 'destination' });
    return steps;
}
