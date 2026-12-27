// Load floor images before changing the viewBox, then crossfade the old and
// new map (including route/markers). Do not stretch or rotate floor coordinates.
export function setupFloorTransition(
    map: SVGSVGElement,
    container: HTMLElement
) {
    const images = new Map<string, Promise<void>>();
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let snapshot: SVGSVGElement | null = null;
    let animations: Animation[] = [];

    function prepare(url: string): Promise<void> {
        const existing = images.get(url);
        if (existing) return existing;

        const promise = new Promise<void>((resolve, reject) => {
            const image = new Image();
            const cleanup = () => {
                clearTimeout(timeout);
                image.onload = null;
                image.onerror = null;
            };
            const timeout = window.setTimeout(() => {
                cleanup();
                reject(new Error('Не удалось загрузить карту этажа'));
            }, 12000);

            image.onload = () => {
                cleanup();
                resolve();
            };
            image.onerror = () => {
                cleanup();
                reject(new Error('Не удалось загрузить карту этажа'));
            };
            image.src = url;
        });

        images.set(url, promise);
        // Permit another attempt after a failed network request.
        void promise.catch(() => {
            if (images.get(url) === promise) images.delete(url);
        });
        return promise;
    }

    function cancel(): void {
        for (const animation of animations) animation.cancel();
        animations = [];
        snapshot?.remove();
        snapshot = null;
    }

    function capture(): void {
        cancel();
        if (motionPreference.matches || typeof map.animate !== 'function') return;
        // A separate SVG preserves the old viewBox; interpolating viewBox
        // dimensions would distort the map and its route during the transition.
        snapshot = map.cloneNode(true) as SVGSVGElement;
        snapshot.removeAttribute('id');
        snapshot.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
        snapshot.classList.add('map-snapshot');
        snapshot.setAttribute('aria-hidden', 'true');
        snapshot.setAttribute('focusable', 'false');
        snapshot.setAttribute('inert', '');
        snapshot.removeAttribute('tabindex');
        snapshot.querySelectorAll('[tabindex]').forEach(element => element.removeAttribute('tabindex'));
        snapshot.removeAttribute('aria-label');
        container.insertBefore(snapshot, map);
    }

    function reveal(): void {
        if (!snapshot) return;
        if (motionPreference.matches) {
            cancel();
            return;
        }

        const outgoing = snapshot;
        const timing = { duration: 230, easing: 'ease-in-out', fill: 'both' } as const;
        const exit = outgoing.animate([{ opacity: 1 }, { opacity: 0 }], timing);
        const enter = map.animate([{ opacity: 0 }, { opacity: 1 }], timing);
        animations = [exit, enter];

        // Fast floor switching may cancel an earlier transition.
        void Promise.all([exit.finished, enter.finished]).then(() => {
            if (snapshot === outgoing) cancel();
        }).catch(() => {});
    }

    function warmCache(urls: string[]): void {
        const queue = [...new Set(urls)];
        // Do not block initialization and avoid firing a dozen requests together.
        const worker = async () => {
            while (queue.length) {
                const url = queue.shift()!;
                try {
                    await prepare(url);
                } catch {
                    // A later click can retry the failed map.
                }
            }
        };
        window.setTimeout(() => { void worker(); void worker(); void worker(); }, 120);
    }

    return { prepare, capture, reveal, cancel, warmCache };
}
