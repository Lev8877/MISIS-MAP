
import type {
    FloorData,
    LocationData,
    RouteRequest,
    RouteMode,
    RouteResponse
} from './types';

import { floors } from './floors';
import { locations } from './mockData';
import { buildMockRoute } from './mockBackend';


// ========================
// SETTINGS
// ========================

const USE_MOCK =
    import.meta.env.VITE_USE_MOCK !== 'false';

const API_URL = (
    import.meta.env.VITE_API_BASE_URL ?? '/api'
).replace(/\/+$/, '');

// ========================
// UTILITIES
// ========================

function delay(ms: number): Promise<void> {

    return new Promise(resolve => {
        setTimeout(resolve, ms);
    });
}

async function request<T>(
    endpoint: string,
    options?: RequestInit
): Promise<T> {

    const response = await fetch(
        `${API_URL}${endpoint}`,
        options
    );

    if (!response.ok) {
        throw new Error(
            `Ошибка сервера: ${response.status}`
        );
    }

    return await response.json() as T;
}

// ========================
// GET FLOORS
// ========================

export async function getFloors(): Promise<FloorData[]> {

    if (USE_MOCK) {

        await delay(200);

        return structuredClone(floors);
    }

    return request<FloorData[]>('/floors');
}

// ========================
// GET LOCATIONS
// ========================

export async function getLocations(): Promise<LocationData[]> {

    if (USE_MOCK) {

        await delay(200);

        return structuredClone(locations);
    }

    return request<LocationData[]>('/locations');
}

// ========================
// GET ROUTE
// ========================

export async function getRoute(
    from: string,
    to: string,
    mode: RouteMode = 'auto'
): Promise<RouteResponse> {

    const body: RouteRequest = {
        from,
        to,
        mode
    };
    if (USE_MOCK) {

        await delay(600);

        return buildMockRoute(body);
    }

    return request<RouteResponse>('/route', {
        method: 'POST',

        headers: {
            'Content-Type': 'application/json'
        },

        body: JSON.stringify(body)
    });
}
