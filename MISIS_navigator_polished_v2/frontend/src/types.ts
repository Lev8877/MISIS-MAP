
// ========================
// VECTORS
// ========================

export interface Vector3 {
    x: number;
    y: number;
    z: number;
}

// ========================
// LOCATION
// ========================

export type LocationType =
    | 'room'
    | 'entrance'
    | 'cloakroom'
    | 'library'
    | 'stairs'
    | 'elevator'
    | 'toilet'
    | 'canteen';

export type RouteMode =
    | 'auto'
    | 'stairs'
    | 'elevator';

export interface LocationData {
    id: string;
    type: LocationType;
    name: string;
    position: Vector3;
}

// ========================
// FLOOR
// ========================

export interface FloorData {
    id: number;
    name: string;
    imageUrl: string;
    width: number;
    height: number;
}

// ========================
// ROUTE
// ========================

export interface RouteSegment {
    floor: number;
    points: Vector3[];
}

export interface RouteRequest {
    from: string;
    to: string;
    mode?: RouteMode;
}

export interface RouteResponse {
    points: Vector3[];
}
