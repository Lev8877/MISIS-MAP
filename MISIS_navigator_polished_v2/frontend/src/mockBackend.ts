
import type {
    Vector3,
    RouteRequest,
    RouteResponse
} from './types';

import { locations } from './mockData';

// ========================
// SETTINGS
// ========================

const CORRIDOR_Y = 220;

// ========================
// SAME FLOOR ROUTE
// ========================

function buildFloorRoute(
    from: Vector3,
    to: Vector3
): Vector3[] {

    if (from.x === to.x && from.y === to.y && from.z === to.z) {
    return [from];
    }
    return [
        from,

        {
            x: from.x,
            y: CORRIDOR_Y,
            z: from.z
        },

        {
            x: to.x,
            y: CORRIDOR_Y,
            z: to.z
        },

        to
    ];
}

// ========================
// REMOVE DUPLICATES
// ========================

function removeDuplicates(
    points: Vector3[]
): Vector3[] {

    return points.filter((point, index) => {

        const previous = points[index - 1];

        return !previous ||
            point.x !== previous.x ||
            point.y !== previous.y ||
            point.z !== previous.z;
    });
}

// ========================
// BUILD ROUTE
// ========================

export function buildMockRoute(
    request: RouteRequest
): RouteResponse {

    const from = locations.find(
        location => location.id === request.from
    );

    const to = locations.find(
        location => location.id === request.to
    );

    if (!from || !to) {
        throw new Error('Объект не найден');
    }

    if (from.id === to.id) {
        return {
            points: [from.position]
        };
    }

    let points: Vector3[];

    // Одинаковый этаж

    if (from.position.z === to.position.z) {

        points = buildFloorRoute(
            from.position,
            to.position
        );

    } else {

        // Пока Mock поддерживает переход
        // только между соседними этажами

        if (Math.abs(from.position.z - to.position.z) !== 1) {
            throw new Error('Переход между этажами не настроен');
        }

        const startStairs = locations.find(
            location =>
                location.type === 'stairs' &&
                location.position.z === from.position.z
        );

        const endStairs = locations.find(
            location =>
                location.type === 'stairs' &&
                location.position.z === to.position.z
        );

        if (!startStairs || !endStairs) {
            throw new Error('Переход между этажами не найден');
        }

        points = [

            ...buildFloorRoute(
                from.position,
                startStairs.position
            ),

            ...buildFloorRoute(
                endStairs.position,
                to.position
            )
        ];
    }

    return {
        points: removeDuplicates(points)
    };
}
