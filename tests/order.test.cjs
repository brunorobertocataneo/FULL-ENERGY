const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'js', 'order.js'), 'utf8');

function montarPedido(search = '', clipboard = undefined) {
    const fields = { nome: 'Ana', cidade: 'Videira', telefone: '', email: '', observacoes: '' };
    let foco;
    const elements = new Map();
    function element(selector) {
        if (!elements.has(selector)) {
            elements.set(selector, {
                addEventListener(event, handler) { this[event] = handler; },
                focus() { foco = selector; },
                replaceChildren(...children) { this.children = children; },
            });
        }
        return elements.get(selector);
    }
    const quantities = [['acai', 'Açaí'], ['limao', 'Limão']].map(([name, label]) =>
        Object.assign(element(name), {
            name, value: '0',
            parentElement: { querySelector: () => ({ textContent: label }) },
        }));
    // O getter acompanha cada edição, como em um input numérico do formulário.
    for (const input of quantities) {
        Object.defineProperty(input, 'valueAsNumber', { get() { return Number(this.value); } });
    }
    const form = element('#pedido');
    form.querySelector = element;
    form.querySelectorAll = () => quantities;
    runInNewContext(source, {
        document: { querySelector: element, createElement: () => ({}) },
        location: { search }, URLSearchParams,
        navigator: { clipboard }, window: {},
        FormData: class { get(key) { return fields[key]; } },
    });
    return { element, quantities, foco: () => foco, enviar: () => form.submit({ preventDefault() {} }), form };
}

test('o sabor do link entra no resumo e no pedido compartilhável', () => {
    const { element, quantities, enviar, foco } = montarPedido('?sabor=acai');
    assert.equal(quantities[0].value, '1');
    assert.equal(element('#order-total').textContent, '1 unidade');
    enviar();
    const texto = element('#order-message').textContent;
    assert.match(texto, /1 × Açaí/);
    assert.match(texto, /Cidade: Videira/);
    assert.equal(new URL(element('#order-share').href).searchParams.get('text'), texto);
    assert.equal(foco(), '#preview-title');
});

test('um sabor desconhecido deixa o pedido vazio e a validação indica onde começar', () => {
    const { element, enviar, foco } = montarPedido('?sabor=desconhecido');
    assert.equal(element('#order-total').textContent, '0 unidades');
    enviar();
    assert.equal(element('#order-error').hidden, false);
    assert.equal(foco(), 'acai');
});

test('alterar a quantidade atualiza os totais e oculta a prévia antiga', () => {
    const { element, quantities, enviar, form } = montarPedido('?sabor=acai');
    enviar();
    assert.equal(element('.order-preview').hidden, false);
    quantities[0].value = '3';
    quantities[0].input();
    form.input();
    assert.equal(element('#order-total').textContent, '3 unidades');
    assert.equal(element('#mobile-total').textContent, '3 unidades');
    assert.equal(element('.order-preview').hidden, true);
    enviar();
    assert.match(element('#order-message').textContent, /3 × Açaí/);
});

test('uma falha antiga não substitui a confirmação da cópia mais recente', async () => {
    const tentativas = [];
    const clipboard = {
        writeText(text) {
            return new Promise((resolve, reject) => tentativas.push({ text, resolve, reject }));
        },
    };
    const { element, enviar } = montarPedido('?sabor=acai', clipboard);
    enviar();
    const copiar = element('#order-copy').click;
    const anterior = copiar();
    const atual = copiar();
    assert.equal(tentativas[1].text, element('#order-message').textContent);
    tentativas[1].resolve();
    await atual;
    tentativas[0].reject(new Error('Falha da primeira tentativa'));
    await anterior;
    assert.equal(element('#copy-status').textContent, 'Pedido copiado.');
});

test('sem área de transferência, orienta a pessoa a copiar o texto', async () => {
    const { element, enviar } = montarPedido('?sabor=acai');
    enviar();
    await element('#order-copy').click();
    assert.match(element('#copy-status').textContent, /Selecione o texto do pedido/);
});

test('ignora a confirmação de cópia cuja prévia foi ocultada por uma edição', async () => {
    let concluir;
    const clipboard = { writeText: () => new Promise(resolve => { concluir = resolve; }) };
    const { element, enviar, form } = montarPedido('?sabor=acai', clipboard);
    enviar();
    const tentativa = element('#order-copy').click();
    form.input();
    concluir();
    await tentativa;
    assert.equal(element('#copy-status').textContent, '');
});
