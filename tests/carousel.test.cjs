const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'js', 'script.js'), 'utf8');

function mountCarousel() {
    const slides = ['Limão', 'Açaí', 'Manga'].map((name, index) => {
        const classes = new Set(index === 0 ? ['active'] : []);
        return {
            classList: classes,
            style: { getPropertyValue: () => name },
            querySelector: () => ({ textContent: name }),
        };
    });
    for (const slide of slides) slide.classList.remove = slide.classList.delete;
    const handlers = {};
    const status = {};
    const divider = { style: { setProperty: (name, value) => { divider.background = value; } } };
    const carousel = {
        querySelectorAll: () => slides,
        addEventListener: (event, handler) => { handlers[event] = handler; },
    };
    const selectors = {
        '.product-carousel': carousel,
        '.smooth-divider': divider,
        '#slide-status': status,
        '#prev': { addEventListener: (event, handler) => { handlers.previous = handler; } },
        '#next': { addEventListener: (event, handler) => { handlers.next = handler; } },
    };
    runInNewContext(source, { document: { querySelector: selector => selectors[selector] } });
    return { slides, handlers, status, divider };
}

test('os botões percorrem o carrossel nos dois sentidos e dão a volta', () => {
    const { slides, handlers, status, divider } = mountCarousel();
    assert.equal(status.textContent, '1 de 3 — Limão');
    handlers.previous();
    assert.equal(status.textContent, '3 de 3 — Manga');
    assert.equal(divider.background, 'Manga');
    assert.deepEqual(slides.map(slide => slide.classList.has('active')), [false, false, true]);
    handlers.next();
    assert.equal(status.textContent, '1 de 3 — Limão');
});

test('somente as setas horizontais são tratadas pelo carrossel', () => {
    const { handlers, status } = mountCarousel();
    let prevented = 0;
    const press = key => handlers.keydown({ key, preventDefault: () => { prevented++; } });
    press('ArrowRight');
    assert.equal(status.textContent, '2 de 3 — Açaí');
    press('ArrowDown');
    assert.equal(status.textContent, '2 de 3 — Açaí');
    press('ArrowLeft');
    assert.equal(status.textContent, '1 de 3 — Limão');
    assert.equal(prevented, 2);
});
