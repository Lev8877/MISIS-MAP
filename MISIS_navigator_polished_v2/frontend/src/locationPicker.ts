import type {
    LocationData,
    LocationType
} from './types';

// ========================
// SETTINGS
// ========================

const TYPE_NAMES: Record<LocationType, string> = {
    room: 'Аудитория',
    entrance: 'Вход',
    cloakroom: 'Гардероб',
    library: 'Библиотека',
    stairs: 'Лестница',
    elevator: 'Лифт',
    toilet: 'Туалет',
    canteen: 'Столовая'
};

// ========================
// SEARCH
// ========================

function toRussianLayout(value: string): string {

    const en = "`qwertyuiop[]asdfghjkl;'zxcvbnm,./";
    const ru = "ёйцукенгшщзхъфывапролджэячсмитьбю.";

    return Array.from(value.toLowerCase())
        .map(char => {
            const index = en.indexOf(char);

            return index !== -1
                ? ru.charAt(index)
                : char;
        })
        .join('');
}

function normalize(value: string): string {
    return value
        .toLowerCase()
        .replace(/b/g, 'б')
        .replace(/ё/g, 'е')
        .replace(/[\s-]/g, '');
}

function searchLocations(
    locations: LocationData[],
    query: string
): LocationData[] {

    // Оригинальный и исправленный запросы

    const queries = [...new Set([
        normalize(query),
        normalize(toRussianLayout(query))
    ])].filter(Boolean);

    if (queries.length === 0) {
        return locations;
    }

    return locations
        .map(location => {

            const name = normalize(location.name);
            const id = normalize(location.id);
            const type = normalize(
                TYPE_NAMES[location.type]
            );

            let score = -1;

            for (const q of queries) {

                if (name === q) {
                    score = Math.max(score, 3);

                } else if (name.startsWith(q)) {
                    score = Math.max(score, 2);

                } else if (
                    name.includes(q) ||
                    id.includes(q) ||
                    type.includes(q)
                ) {
                    score = Math.max(score, 1);
                }
            }

            return { location, score };
        })
        .filter(item => item.score >= 0)
        .sort((a, b) => b.score - a.score)
        .map(item => item.location);
}
// ========================
// LOCATION PICKER
// ========================

export function setupLocationPicker(
    select: HTMLSelectElement
) {

    let locations: LocationData[] = [];
    let results: LocationData[] = [];
    let activeIndex = -1;

    const root = select.parentElement!;

    // Создаём поле поиска

    const input = document.createElement('input');

    input.type = 'text';
    input.id = `${select.id}-search`;
    input.className = 'location-search';
    input.placeholder = 'Введите номер или название';
    input.autocomplete = 'off';
    input.disabled = true;

    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');

    // Создаём контейнер результатов

    const dropdown = document.createElement('div');

    dropdown.id = `${select.id}-results`;
    dropdown.className = 'location-dropdown';
    dropdown.hidden = true;

    dropdown.setAttribute('role', 'listbox');

    input.setAttribute(
        'aria-controls',
        dropdown.id
    );

    root.append(input, dropdown);

    select.hidden = true;

    // ========================
    // DROPDOWN
    // ========================

    function close(): void {

        dropdown.hidden = true;
        activeIndex = -1;

        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    }

    function sync(): void {

        const selected = locations.find(
            location => location.id === select.value
        );

        input.value = selected?.name ?? '';

        close();
    }

    function choose(location: LocationData): void {

        select.value = location.id;

        sync();

        select.dispatchEvent(
            new Event('change', { bubbles: true })
        );
    }

    function highlight(
        index: number,
        scroll: boolean = true
    ): void {

        if (results.length === 0) return;

        activeIndex = Math.max(
            0,
            Math.min(index, results.length - 1)
        );

        const buttons = dropdown.querySelectorAll(
            '.location-option'
        );

        buttons.forEach((button, i) => {

            const active = i === activeIndex;

            button.classList.toggle('active', active);

            button.setAttribute(
                'aria-selected',
                String(active)
            );
        });

        const activeButton = buttons[activeIndex];

        if (activeButton) {

            input.setAttribute(
                'aria-activedescendant',
                activeButton.id
            );

            if (scroll) {
                activeButton.scrollIntoView({
                    block: 'nearest'
                });
            }
        }
    }

    // ========================
    // RESULTS RENDERING
    // ========================

    function render(query: string): void {

        results = searchLocations(locations, query);

        dropdown.replaceChildren();
        dropdown.hidden = false;

        activeIndex = -1;

        input.setAttribute('aria-expanded', 'true');
        input.removeAttribute('aria-activedescendant');

        if (results.length === 0) {

            const empty = document.createElement('div');

            empty.className = 'location-empty';
            empty.textContent = 'Ничего не найдено';

            dropdown.appendChild(empty);

            return;
        }

        results.forEach((location, index) => {

            const option = document.createElement('button');

            option.type = 'button';
            option.tabIndex = -1;
            option.className = 'location-option';
            option.id = `${dropdown.id}-${index}`;

            option.setAttribute('role', 'option');
            option.setAttribute('aria-selected', 'false');

            const name = document.createElement('span');

            name.className = 'location-name';
            name.textContent = location.name;

            const description = document.createElement('span');

            description.className = 'location-description';

            description.textContent =
                `${location.position.z} этаж · ` +
                TYPE_NAMES[location.type];

            option.append(name, description);

            option.addEventListener('click', () => {
                choose(location);
            });

            dropdown.appendChild(option);
        });

        highlight(0, false);
    }

    // ========================
    // INPUT EVENTS
    // ========================

    function open(): void {

        if (input.disabled) return;

        // Если помещение уже выбрано,
        // показываем полный список

        render(select.value ? '' : input.value);
    }

    input.addEventListener('focus', () => {

        if (select.value) {
            input.select();
        }

        open();
    });

    input.addEventListener('click', () => {

        if (dropdown.hidden) {
            open();
        }
    });

    input.addEventListener('input', () => {

        // Введённый текст ещё не является
        // выбранным помещением

        if (select.value) {

            select.value = '';

            select.dispatchEvent(
                new Event('change', { bubbles: true })
            );
        }

        render(input.value);
    });

    // Не теряем фокус при клике по результату

    dropdown.addEventListener('mousedown', event => {

        if ((event.target as Element)
            .closest('.location-option')) {

            event.preventDefault();
        }
    });

    // ========================
    // KEYBOARD
    // ========================

    input.addEventListener('keydown', event => {

        switch (event.key) {

            case 'ArrowDown':

                event.preventDefault();

                if (dropdown.hidden) {
                    open();
                } else {
                    highlight(activeIndex + 1);
                }

                break;

            case 'ArrowUp':

                event.preventDefault();

                if (dropdown.hidden) {
                    open();
                } else {
                    highlight(activeIndex - 1);
                }

                break;

            case 'Enter':

                if (!dropdown.hidden) {

                    event.preventDefault();

                    const location = results[activeIndex];

                    if (location) {
                        choose(location);
                    }
                }

                break;

            case 'Escape':

                close();

                break;
        }
    });

    document.addEventListener('pointerdown', event => {

        if (!root.contains(event.target as Node)) {
            close();
        }
    });

    root.addEventListener('focusout', event => {

        if (
            event.relatedTarget &&
            !root.contains(event.relatedTarget as Node)
        ) {
            close();
        }
    });

    // ========================
    // PUBLIC API
    // ========================

    return {

        setLocations: (data: LocationData[]) => {
            locations = data;
            sync();
        },

        setDisabled: (disabled: boolean) => {

            input.disabled = disabled;

            if (disabled) {
                close();
            }
        },

        sync,

        close
    };
}