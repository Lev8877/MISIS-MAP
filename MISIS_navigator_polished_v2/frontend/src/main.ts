import './style.css';

import type {
    Vector3,
    FloorData,
    LocationData,
    RouteMode
} from './types';

import { setupMapController } from './mapController';
import { setupFloorTransition } from './floorTransition';

import { setupLocationPicker } from './locationPicker';

import {
    setupRouteRenderer
} from './routeRenderer';
import { getTransfers, makeSteps } from './routePlan';
import type { FloorTransfer, RouteStep } from './routePlan';

import {
    getFloors,
    getLocations,
    getRoute
} from './api';

// ========================
// APPLICATION STATE
// ========================

let floors: FloorData[] = [];
let locations: LocationData[] = [];

let currentFloor: number = 8;
let currentRoute: Vector3[] = [];
let transfers: FloorTransfer[] = [];
let steps: RouteStep[] = [];
let displayedFloor: FloorData | undefined;
let floorRequest = 0;

let isReady = false;
let isLoading = false;

// ========================
// UI REFERENCES
// ========================

const floorButtons =
    document.querySelector<HTMLElement>('#floor-buttons')!;

const floorLabel =
    document.querySelector<HTMLElement>('#floor-label')!;

const map =
    document.querySelector<SVGSVGElement>('#map')!;

const mapContainer =
    document.querySelector<HTMLElement>('#map-container')!;

const floorImage =
    document.querySelector<SVGImageElement>('#floor-image')!;

const routeLayer =
    document.querySelector<SVGGElement>('#route')!;

const markerLayer =
    document.querySelector<SVGGElement>('#markers')!;

const coordinates =
    document.querySelector<HTMLElement>('#coordinates')!;

const floorSelect =
    document.querySelector<HTMLSelectElement>('#floor-select')!;

const routeInfo =
    document.querySelector<HTMLOListElement>('#route-info')!;

const routePanel = document.querySelector<HTMLElement>('.route-panel')!;
const floorIndicator = document.createElement('span');
floorIndicator.className = 'floor-indicator';
floorIndicator.setAttribute('aria-hidden', 'true');
floorIndicator.hidden = true;

const fromSelect =
    document.querySelector<HTMLSelectElement>('#from-select')!;

const toSelect =
    document.querySelector<HTMLSelectElement>('#to-select')!;

const buildButton =
    document.querySelector<HTMLButtonElement>('#build-route')!;

const swapButton =
    document.querySelector<HTMLButtonElement>('#swap-locations')!;

const clearButton =
    document.querySelector<HTMLButtonElement>('#clear-route')!;

const statusMessage =
    document.querySelector<HTMLElement>('#status-message')!;

const modeSelect =
    document.querySelector<HTMLSelectElement>('#route-mode')!;

// ========================
// CONTROLLERS
// ========================

const fromPicker = setupLocationPicker(fromSelect);
const toPicker = setupLocationPicker(toSelect);

const mapController = setupMapController(
    map,
    position => {

        const x = Math.round(position.x);
        const y = Math.round(position.y);

        coordinates.textContent =
            `X: ${x} | Y: ${y} | Z: ${currentFloor}`;

        console.log({
            x,
            y,
            z: currentFloor
        });
    },
    selectFloor
);

const floorTransition = setupFloorTransition(map, mapContainer);

const routeRenderer = setupRouteRenderer(
    routeLayer,
    markerLayer,
    selectFloor
);

// ========================
// UI STATE
// ========================

function setStatus(
    message: string,
    isError: boolean = false
): void {

    statusMessage.textContent = message;
    statusMessage.hidden = !message;

    statusMessage.classList.toggle(
        'error',
        isError
    );
}

function updateControls(): void {

    const disabled = !isReady || isLoading;

    fromSelect.disabled = disabled;
    toSelect.disabled = disabled;
    modeSelect.disabled = disabled;

    fromPicker.setDisabled(disabled);
    toPicker.setDisabled(disabled);

    buildButton.disabled =
        disabled ||
        locations.length < 2 ||
        !fromSelect.value ||
        !toSelect.value;

    swapButton.disabled =
        disabled ||
        locations.length < 2 ||
        !fromSelect.value ||
        !toSelect.value;

    clearButton.disabled =
        disabled || currentRoute.length === 0;

    buildButton.textContent = isLoading
        ? 'Построение...'
        : 'Построить маршрут';
}

// ========================
// ROUTE DISPLAY
// ========================

function redrawRoute(): void {
    routeRenderer.draw(currentRoute, currentFloor, transfers, displayedFloor?.width ?? 800, displayedFloor?.height ?? 440);
    routePanel.hidden = currentRoute.length === 0;
    routeInfo.querySelectorAll<HTMLButtonElement>('.route-step').forEach((button, index) => {
        button.classList.toggle('on-floor', steps[index]?.floors.includes(currentFloor) ?? false);
    });
    floorButtons.querySelectorAll<HTMLButtonElement>('.floor-button').forEach(button => {
        button.classList.toggle('on-route', currentRoute.some(point => point.z === Number(button.dataset.floor)));
    });
}

function renderSteps(): void {
    routeInfo.replaceChildren();
    steps.forEach((step, index) => {
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `route-step step-${step.kind}`;
        const number = document.createElement('span');
        number.className = 'step-number';
        number.textContent = String(index + 1);
        const copy = document.createElement('span');
        copy.className = 'step-copy';
        const text = document.createElement('strong');
        text.textContent = step.text;
        const detail = document.createElement('small');
        detail.textContent = step.detail;
        copy.append(text, detail);
        button.append(number, copy);
        button.addEventListener('click', () => selectFloor(step.floor));
        li.appendChild(button);
        routeInfo.appendChild(li);
    });
}

function resetRouteData(): void {
    currentRoute = [];
    transfers = [];
    steps = [];
    renderSteps();
    redrawRoute();
}

function updateFloorIndicator(reveal = false): void {
    const active = floorButtons.querySelector<HTMLButtonElement>('.floor-button[aria-pressed="true"]');
    if (!active) return;
    const first = floorIndicator.hidden;
    floorIndicator.style.height = `${active.offsetHeight}px`;
    floorIndicator.style.transform = `translateY(${active.offsetTop}px)`;
    floorIndicator.hidden = false;
    if (first) requestAnimationFrame(() => floorIndicator.classList.add('is-ready'));
    if (reveal) {
        const top = active.offsetTop;
        if (top < floorButtons.scrollTop) floorButtons.scrollTop = Math.max(0, top - 4);
        else if (top + active.offsetHeight > floorButtons.scrollTop + floorButtons.clientHeight) {
            floorButtons.scrollTop = top + active.offsetHeight - floorButtons.clientHeight + 4;
        }
    }
}
new ResizeObserver(() => updateFloorIndicator()).observe(floorButtons);

// ========================
// FLOOR MANAGEMENT
// ========================

async function showFloor(floorId: number): Promise<void> {
    const floor = floors.find(item => item.id === floorId);
    if (!floor) {
        console.error('Floor not found:', floorId);
        return;
    }

    // Only the most recent request may replace the visible floor.
    const requestId = ++floorRequest;
    const setPending = (pending: boolean) => {
        mapContainer.setAttribute('aria-busy', String(pending));
        floorButtons.querySelectorAll<HTMLButtonElement>('.floor-button')
            .forEach(button => {
                button.classList.toggle('is-pending', pending && Number(button.dataset.floor) === floorId);
            });
    };

    if (displayedFloor?.id === floorId) {
        setPending(false);
        floorSelect.value = String(currentFloor);
        redrawRoute();
        return;
    }

    setPending(true);
    try {
        await floorTransition.prepare(floor.imageUrl);
    } catch (error) {
        if (requestId !== floorRequest) return;
        floorSelect.value = String(currentFloor);
        throw error;
    } finally {
        if (requestId === floorRequest) setPending(false);
    }
    if (requestId !== floorRequest) return;

    const previousFloor = displayedFloor;
    if (previousFloor) {
        routeRenderer.finishAnimations();
        floorTransition.capture();
    }

    currentFloor = floor.id;
    displayedFloor = floor;

    floorImage.setAttribute('href', floor.imageUrl);
    floorImage.setAttribute('width', String(floor.width));
    floorImage.setAttribute('height', String(floor.height));

    // The typical 3–11 floor plans share dimensions and orientation:
    // keep the camera/zoom when navigating between them. Different
    // dimensions get a new centered fit without stretching the image.
    if (!previousFloor || previousFloor.width !== floor.width ||
        previousFloor.height !== floor.height) {
        mapController.setBounds(floor.width, floor.height);
    }

    floorSelect.value = String(currentFloor);
    floorLabel.textContent = floor.name;
    map.setAttribute('aria-label', `Карта: ${floor.name}`);

    floorButtons.querySelectorAll<HTMLButtonElement>('.floor-button')
        .forEach(button => {
            const isActive = Number(button.dataset.floor) === currentFloor;
            button.setAttribute('aria-pressed', String(isActive));
        });

    updateFloorIndicator(true);
    coordinates.textContent = `X: — | Y: — | Z: ${currentFloor}`;
    redrawRoute();
    if (previousFloor) floorTransition.reveal();
}

function selectFloor(floorId: number): void {
    void showFloor(floorId).catch(error => {
        setStatus(error instanceof Error ? error.message : 'Не удалось загрузить карту', true);
        console.error(error);
    });
}

function initializeFloorSelector(): void {

    floorSelect.replaceChildren();
    floorButtons.replaceChildren(floorIndicator);
    floorIndicator.hidden = true;
    floorIndicator.classList.remove('is-ready');

    for (const floor of floors) {

        // Старый Select

        const option =
            document.createElement('option');

        option.value = String(floor.id);
        option.textContent = floor.name;

        floorSelect.appendChild(option);

        // Новая кнопка этажа

        const button =
            document.createElement('button');

        button.type = 'button';

        button.className = 'floor-button';

        button.dataset.floor = String(floor.id);

        button.textContent = String(floor.id);

        button.title = floor.name;

        button.setAttribute(
            'aria-label',
            floor.name
        );

        button.setAttribute(
            'aria-pressed',
            'false'
        );

        button.addEventListener('click', () => {

            selectFloor(floor.id);
        });

        floorButtons.appendChild(button);
    }
}

// ========================
// LOCATION SELECTORS
// ========================

function initializeLocationSelectors(): void {

    const selectors = [
        fromSelect,
        toSelect
    ];

    for (const select of selectors) {

        select.replaceChildren();

        for (const location of locations) {

            const option =
                document.createElement('option');

            option.value = location.id;

            option.textContent =
                `${location.name} (${location.position.z} этаж)`;

            select.appendChild(option);
        }
    }

    // Выбираем стартовую точку

    const start = locations[0];

    if (!start) return;

    fromSelect.value = start.id;

    // По умолчанию выбираем цель
    // на другом этаже для проверки системы

    const target = locations.find(
        location =>
            location.type === 'room' &&
            location.position.z !== start.position.z
    ) ?? locations[1];

    if (target) {
        toSelect.value = target.id;
    }
}

// ========================
// BUILD ROUTE
// ========================

async function handleBuildRoute(): Promise<void> {

    if (!isReady || isLoading) return;

    const from = fromSelect.value;
    const to = toSelect.value;

    if (!from || !to) {

        setStatus(
            'Выберите начальную и конечную точку',
            true
        );

        return;
    }

    if (from === to) {

        setStatus(
            'Начальная и конечная точки совпадают',
            true
        );

        return;
    }

    isLoading = true;

    resetRouteData();
    updateControls();
    setStatus('');

    try {

        // Запрашиваем маршрут через API

        const mode = modeSelect.value as RouteMode;

        const response = await getRoute(from, to, mode);

        if (response.points.length === 0) {
            throw new Error('Маршрут не найден');
        }

        // Проверяем наличие необходимых этажей

        const hasUnknownFloor = response.points.some(
            point => !floors.some(
                floor => floor.id === point.z
            )
        );

        if (hasUnknownFloor) {
            throw new Error('Отсутствует карта этажа');
        }

        // Сохраняем новый маршрут

        currentRoute = response.points;
        transfers = getTransfers(currentRoute, locations, mode);
        steps = makeSteps(currentRoute, transfers, locations.find(location => location.id === to)?.name);
        renderSteps();

        const startPoint = currentRoute[0]!;

        // Автоматически открываем начальный этаж

        await showFloor(startPoint.z);

        setStatus('');

    } catch (error) {

        resetRouteData();

        const message = error instanceof Error
            ? error.message
            : 'Не удалось построить маршрут';

        setStatus(message, true);

        console.error(error);

    } finally {

        isLoading = false;

        updateControls();
    }
}

// ========================
// CLEAR / SWAP ROUTE
// ========================

function clearRoute(): void {

    resetRouteData();

    setStatus('');

    updateControls();
}

function swapLocations(): void {

    const previousFrom = fromSelect.value;

    fromSelect.value = toSelect.value;
    toSelect.value = previousFrom;

    fromPicker.sync();
    toPicker.sync();

    clearRoute();
}

// ========================
// UI EVENTS
// ========================

floorSelect.addEventListener('change', () => {

    selectFloor(Number(floorSelect.value));
});

buildButton.addEventListener('click', () => {

    void handleBuildRoute();
});

clearButton.addEventListener('click', clearRoute);

swapButton.addEventListener('click', swapLocations);

fromSelect.addEventListener('change', clearRoute);

toSelect.addEventListener('change', clearRoute);

modeSelect.addEventListener('change', clearRoute);

// ========================
// INITIALIZATION
// ========================

async function initialize(): Promise<void> {

    floorSelect.disabled = true;

    updateControls();

    setStatus('Загрузка данных университета...');

    try {

        // Параллельная загрузка данных

        const [loadedFloors, loadedLocations] =
            await Promise.all([
                getFloors(),
                getLocations()
            ]);

        if (loadedFloors.length === 0) {
            throw new Error('Карты этажей не найдены');
        }

        floors = loadedFloors;
        locations = loadedLocations;

        initializeFloorSelector();
        initializeLocationSelectors();
        fromPicker.setLocations(locations);
        toPicker.setLocations(locations);

        await showFloor(floors[0]!.id);
        floorTransition.warmCache(floors.map(floor => floor.imageUrl));

        floorSelect.disabled = false;
        isReady = true;

        setStatus(locations.length >= 2 ? '' : 'Недостаточно доступных объектов', locations.length < 2);

    } catch (error) {

        console.error(error);

        setStatus(
            error instanceof Error
                ? error.message
                : 'Не удалось загрузить данные',
            true
        );

    } finally {

        updateControls();
    }
}

void initialize();
