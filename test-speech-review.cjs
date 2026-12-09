const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {rules} = require('./speech-review.js');

const page = fs.readFileSync('index.html', 'utf8');
const phrases = JSON.parse(page.match(/let phraseData = (\[[\s\S]*?\]);/)[1]);
assert.equal(phrases.length, 11);
const deck = rules.createDeck(phrases);
assert.deepEqual(deck.map(entry => entry.tile), [...phrases.keys()]);
assert.equal(rules.createDeck([{id: 8, english: 'A new phrase'}])[0].tile, -1);
assert(rules.matches(phrases[7].english, 'Is the water temperature O.K.?'));
assert(rules.matches(phrases[5].english, 'Have you coloured or permed your hair recently?'));
assert(rules.matches(phrases[2].english, 'How’ve you been?'));
assert(!rules.matches(phrases[8].english, 'Would you like it shorter?'));
assert(!rules.matches(phrases[0].english, 'Hi'));
assert.deepEqual(rules.alignedWords(phrases[8].english, 'Would you a drink'),
    ['would', 'you', '', 'a', 'drink']);

const nodes = {status: {dataset: {}}, words: {}, badge: {dataset: {}},
    mic: {dataset: {}}, model: {}, heading: {focus() {}}};
const observers = {};
const events = {};
const home = {hidden: false};
const view = {hidden: true, style: {setProperty() {}},
    set innerHTML(markup) {
        this.markup = markup;
        nodes.mic.disabled = /data-sr="mic" disabled/.test(markup);
        nodes.model.disabled = false;
        nodes.slots = [...markup.matchAll(/data-sr-word>((?:<span class="sr-letter"><\/span>)+)<\/span>/g)]
            .map(([, cells]) => {
                const letters = [...cells.matchAll(/class="sr-letter"/g)].map(() => ({textContent: ''}));
                return {dataset: {}, letters, querySelectorAll: () => letters,
                    get textContent() { return letters.map(letter => letter.textContent).join(''); }};
            });
        nodes.words.textContent = '';
    },
    get innerHTML() { return this.markup || ''; },
    addEventListener(name, callback) { events[name] = callback; },
    querySelector(selector) {
        return {
            h2: nodes.heading, '[data-sr-status]': nodes.status,
            '[data-sr-words]': nodes.words, '[data-sr-mic-state]': nodes.badge,
            '[data-sr="mic"]': nodes.mic, '[data-sr="model"]': nodes.model
        }[selector];
    },
    querySelectorAll(selector) { return selector === '[data-sr-word]' ? nodes.slots : []; }
};
let receiver;
let started = 0;
let timer = 0;
let now = 0;
let utterance;
const timers = new Map();
const document = {
    hidden: false,
    getElementById(id) { return {'view-speech-review': view, 'phrase-list-home': home, 'speech-review-style': {}}[id]; },
    addEventListener(name, callback) { observers[name] = callback; }
};
const ctx = vm.createContext({
    document, SpeechRecognition: class {
        constructor() { receiver = this; this.results = []; }
        start() { started++; this.onstart(); }
        abort() { this.aborted = true; this.onend(); }
    },
    speechSynthesis: {speak(value) { utterance = value; }, cancel() {}},
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    setTimeout(callback, delay) { timers.set(++timer, {callback, time: now + delay}); return timer; },
    clearTimeout(id) { timers.delete(id); }
});
const art = fs.readFileSync('speech-review-art.js', 'utf8');
const source = fs.readFileSync('speech-review.js', 'utf8');
vm.runInContext(art + source + ';globalThis.review = SpeechReview;', ctx);
new vm.Script(ctx.review.exportSource());
assert(ctx.review.exportSource().includes('data:image/webp;base64,'));
assert(ctx.review.exportSource().includes('data:image/jpeg;base64,'));
const tap = (action, node = {}) =>
    events.click({target: {closest: () => ({dataset: {sr: action}, disabled: node.disabled})}});
const say = (results, final = true) => {
    const result = results.map(transcript => ({transcript}));
    result.isFinal = final;
    const index = receiver.results.filter(entry => entry.isFinal).length;
    receiver.results[index] = result;
    receiver.onresult({results: receiver.results, resultIndex: index});
};
const advance = () => {
    const [id, job] = [...timers.entries()].sort((a, b) => a[1].time - b[1].time)[0];
    timers.delete(id);
    now = job.time;
    job.callback();
};

ctx.review.open(phrases);
assert(view.innerHTML.includes('1 / 11 場面'));
assert(view.innerHTML.includes('background-position:0% 0%'));
assert(home.hidden && !view.hidden);
assert.equal(started, 0);
assert.equal(nodes.slots.length, 5);
assert.deepEqual(nodes.slots.map(slot => slot.letters.length), [2, 3, 1, 4, 3]);

tap('model', nodes.model);
assert.equal(utterance.text, phrases[0].english);
tap('mic', nodes.mic);
assert.equal(started, 0);
utterance.onend();
tap('mic', nodes.mic);
assert.equal(receiver.lang, 'en-US');
assert.equal(receiver.continuous, true);
assert.equal(nodes.badge.textContent, '聞き取り中');
say(['May I help you'], false);
say(['Hi. May I help you?'], false);
assert(nodes.slots.every(slot => !slot.textContent));
assert.equal(nodes.words.textContent, '');
assert.equal(timers.size, 0);
say(['Hi. May I have you?']);
assert.deepEqual(nodes.slots.map(slot => slot.textContent), ['Hi', 'may', 'I', '', 'you']);
assert.equal(timers.size, 0);
assert.equal(nodes.status.dataset.state, 'retry');
assert(!receiver.aborted);
const startingAttempts = started;
say(['Hi. May I help you?']);
assert.equal(timers.size, 1);
assert.equal(started, startingAttempts);
assert(!receiver.aborted);
ctx.review.close();
assert.equal(timers.size, 0);
assert(receiver.aborted);

ctx.review.open(phrases);
tap('mic', nodes.mic);
say(['Hi. May I have you?']);
receiver.onend();
assert.equal(nodes.badge.textContent, '接続中');
advance();
assert.equal(started, startingAttempts + 2);
assert.equal(nodes.badge.textContent, '聞き取り中');
assert.equal(nodes.words.textContent, 'Hi. May I have you?');
receiver.onerror({error: 'no-speech'});
advance();
assert.equal(started, startingAttempts + 3);
assert.equal(nodes.badge.textContent, '聞き取り中');

receiver.onerror({error: 'not-allowed'});
assert(nodes.status.textContent.includes('マイクを許可'));
assert.equal(timers.size, 0);

tap('mic', nodes.mic);
say(['Hi']);
assert.equal(timers.size, 0);
say(['May I help you?']);
assert.equal(timers.size, 1);
assert.equal(nodes.status.dataset.state, 'correct');
ctx.review.close();
assert.equal(timers.size, 0);
assert(view.hidden && !home.hidden);

ctx.review.open(phrases, {startListening: true});
const connectedReceiver = receiver;
const connectedAttempts = started;
for (const [index, phrase] of phrases.entries()) {
    assert(view.innerHTML.includes((index + 1) + ' / 11 場面'));
    if (phrase.id === 11) {
        assert(view.innerHTML.includes('<img class="sr-image" src="data:image/jpeg;base64,'));
        assert(view.innerHTML.includes('セットを提案する'));
        assert(view.innerHTML.includes('A little wax would be great.'));
        assert.deepEqual(nodes.slots.map(slot => slot.letters.length), [5, 3, 4, 2, 2, 5, 4, 4]);
    }
    assert.equal(nodes.mic.textContent, 'マイクをオフにする');
    say(['Misheard words', phrase.english]);
    assert.equal(nodes.words.textContent, phrase.english);
    assert.equal(receiver, connectedReceiver);
    assert.equal(Boolean(receiver.aborted), index === phrases.length - 1);
    advance();
}
assert.equal(started, connectedAttempts);
assert(view.innerHTML.includes('全11フレーズを言えました'));
tap('again');
assert.equal(nodes.badge.textContent, '聞き取り中');
say([phrases[0].english]);
receiver.onend();
advance(); // Restart timer fires while the correct answer is displayed.
advance(); // The next scene opens and reconnects without another click.
assert(view.innerHTML.includes('2 / 11 場面'));
assert.equal(nodes.badge.textContent, '聞き取り中');
const beforeModel = receiver;
tap('model', nodes.model);
assert(beforeModel.aborted);
assert.equal(utterance.text, phrases[1].english);
assert.equal(nodes.badge.textContent, 'お手本を再生中');
utterance.onend();
advance();
assert.notEqual(receiver, beforeModel);
assert.equal(nodes.badge.textContent, '聞き取り中');
document.hidden = true;
observers.visibilitychange();
assert(receiver.aborted);
say([phrases[0].english]);
assert.equal(timers.size, 0);
document.hidden = false;
tap('mic', nodes.mic);
receiver.onend();
assert.equal(timers.size, 1);
tap('mic', nodes.mic);
assert.equal(timers.size, 0);
assert.equal(nodes.badge.textContent, '待機中');
ctx.review.close();
ctx.review.open([phrases[8], phrases[9], phrases[3]], {startListening: true});
assert(view.innerHTML.includes('次のフレーズへ'));
const filled = () => nodes.slots.map(slot => slot.textContent);
say(['Would you like', 'a drink']);
assert.deepEqual(filled(), ['Would', 'you', 'like', '', '']); // Competing alternatives cannot combine.
say(['a drink'], false);
say(['I think'], false);
assert.deepEqual(filled(), ['Would', 'you', 'like', '', '']);
assert.equal(nodes.words.textContent, 'Would you like');
assert.equal(timers.size, 0);
say(['pink']);
assert.deepEqual(filled(), ['Would', 'you', 'like', '', '']);
say(['']);
assert.equal(nodes.words.textContent, 'pink');
receiver.onend();
advance();
say(['drink']);
tap('mic', nodes.mic);
tap('mic', nodes.mic);
assert.deepEqual(filled(), ['Would', 'you', 'like', '', 'drink']);
assert.equal(nodes.words.textContent, 'drink');
say(['a']);
assert.equal(nodes.status.dataset.state, 'correct');
tap('skip'); // Advance immediately after a clear; cancel the scheduled advance.
assert.equal(timers.size, 0);
assert(view.innerHTML.includes('2 / 3 場面'));
assert.deepEqual(filled(), ['', '', '', '', '']);
say(['would you'], false);
const skippedMic = receiver;
tap('skip');
assert(skippedMic.aborted);
assert(view.innerHTML.includes('3 / 3 場面'));
const late = [{transcript: phrases[3].english}];
late.isFinal = true;
skippedMic.onresult({results: [late]});
assert(filled().every(word => word === ''));
advance();
say(['what do']);
say(['what do']);
assert.deepEqual(filled().slice(0, 4), ['What', 'do', '', '']);
say(['on your days off']);
say(['you do']);
assert.equal(nodes.status.dataset.state, 'correct');
advance();
assert(view.innerHTML.includes('クリア 2 ／ 3 フレーズ（スキップ 1）'));
tap('again');
tap('model', nodes.model);
const skippedDemo = utterance;
tap('skip');
skippedDemo.onend();
assert.equal(timers.size, 1);
advance();
assert.equal(nodes.badge.textContent, '聞き取り中');
ctx.review.close();
delete ctx.SpeechRecognition;
ctx.review.open([phrases[0]]);
assert(nodes.mic.disabled);
assert(view.innerHTML.includes('音声認識に対応していません'));
assert(view.innerHTML.includes('英文のヒント・お手本'));
assert(view.innerHTML.includes('結果へ進む'));
tap('skip');
assert(view.innerHTML.includes('クリア 0 ／ 1 フレーズ（スキップ 1）'));
assert.equal(timers.size, 0);

assert(page.includes('onclick="SpeechReview.open(phraseData, {startListening: true})"'));
assert(page.includes('<script src="speech-review-art.js"></script>'));
assert(page.includes('id="app-shell"'));
console.log('PASS: continuous mic, stable display during interim revisions, cumulative confirmed words, repeated words, skipping and results, spoken model and export.');
