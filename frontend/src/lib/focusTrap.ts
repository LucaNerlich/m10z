/**
 * Keeps Tab/Shift+Tab inside `container` while focus is within it. By default
 * only the wrap-around at either end is handled, leaving the rest to the
 * browser; `stepManually` moves focus through `selector` matches explicitly.
 */
export function trapTabFocus(
    event: KeyboardEvent,
    container: HTMLElement | null,
    selector: string,
    stepManually = false,
): void {
    const active = document.activeElement;
    if (event.key !== 'Tab' || !container || !active || !container.contains(active)) return;

    const elements = Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
        (el) => !el.hasAttribute('disabled'),
    );
    const index = elements.indexOf(active as HTMLElement);
    if (index === -1) return;

    const next = index + (event.shiftKey ? -1 : 1);
    const wraps = next < 0 || next >= elements.length;
    if (!wraps && !stepManually) return;

    event.preventDefault();
    elements[(next + elements.length) % elements.length]?.focus();
}
