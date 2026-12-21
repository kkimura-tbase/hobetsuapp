const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const main = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const scripts = ['infinitive-fighter-art.js', 'infinitive-battle.js', 'passive-battle.js',
    'typing-battle-art.js', 'word-sniper-art.js', 'word-sniper.js'];
const ids = new Map();
for (const [, id, classes] of html.matchAll(/id="([^"]+)"[^>\n]*?class="([^"]*)"/g)) {
    ids.set(id, node(classes));
}
const get = id => {
    if (!ids.has(id)) ids.set(id, node());
    return ids.get(id);
};
const play = get('quiz-play');
const scene = node();
let parts;
let keys;
play.querySelector = selector => selector === '.ib-fight' ? scene : null;
play.querySelectorAll = selector => {
    if (selector === '[data-part]') {
        parts = Object.fromEntries([...get('battle-ui').innerHTML.matchAll(/data-part="([^"]+)"/g),
            ...get('typing-keyboard').innerHTML.matchAll(/data-part="([^"]+)"/g)].map(([, part]) =>
            [part, {...node(), dataset: {part}}]));
        return Object.values(parts);
    }
    if (selector === '[data-key]') {
        keys = [...get('typing-keyboard').innerHTML.matchAll(/<kbd class="ib-key" data-key="([^"]+)"[^>]*>([^<]+)<\/kbd>/g)]
            .map(([, key, label]) => ({...node(), dataset: {key}, textContent: label}));
        return keys;
    }
    return [];
};

const timeoutJobs = new Map();
const renderJobs = new Map();
let now = 1000;
let nextId = 0;
const hotkeys = {};
const hintSelection = {value: 'initial'};
const context = vm.createContext({
    window: {}, document: {
        hidden: false, getElementById: get, createElement: () => node(),
        querySelector: selector => selector === '#grammar-chooser h2' ? get('grammar-heading') : hintSelection,
        addEventListener(type, listener) { hotkeys[type] = listener; }
    },
    performance: {now: () => now},
    requestAnimationFrame(callback) { renderJobs.set(++nextId, callback); return nextId; },
    cancelAnimationFrame(id) { renderJobs.delete(id); },
    setInterval: () => ++nextId, clearInterval() {},
    setTimeout(callback, delay) { timeoutJobs.set(++nextId, {callback, delay}); return nextId; },
    clearTimeout(id) { timeoutJobs.delete(id); }
});
const run = text => vm.runInContext(text, context);
function renderAt(time) {
    now = time;
    const callbacks = [...renderJobs.values()];
    renderJobs.clear();
    callbacks.forEach(callback => callback(time));
}
run(main);
for (const script of scripts) run(fs.readFileSync(script, 'utf8'));
run("switchTab('grammar')");
assert.equal(get('tab-grammar').attrs['aria-current'], 'page');
assert(!get('grammar-chooser').classList.contains('hidden'));
run("selectGrammarTopic('infinitive', true)");
assert(!get('view-infinitive').classList.contains('hidden'));
assert(get('view-infinitive').innerHTML.includes('不定詞バトル'));
assert(get('view-passive').classList.contains('hidden'));
run("selectGrammarTopic(null, true); selectGrammarTopic('passive', true)");
assert(!get('view-passive').classList.contains('hidden'));
assert(get('view-passive').innerHTML.includes('過去分詞で強攻撃'));
assert(get('view-infinitive').classList.contains('hidden'));
assert(run("PassiveBattle.rules.battleScene(PassiveBattle.rules.createRun(), true).includes('pb-shared-fighter')"));
run("switchTab('quiz')");
assert(html.includes('<script src="typing-battle-art.js"></script>'));
for (const key of ['--tb-rooftop', '--tb-versus']) {
    assert(get('view-quiz').style[key].startsWith('url(data:image/webp;base64,'));
}
assert(get('view-grammar').classList.contains('hidden'));
assert(get('view-passive').classList.contains('hidden'));
assert(!html.includes('id="tab-order"'));
const typingStart = html.match(/<button[^>]*id="quiz-start-typing"[^>]*onclick="([^"]+)"[^>]*>([\s\S]*?)<\/button>/);
assert(typingStart?.[2].includes('ゲーム開始'));
assert(!get('quiz-setup').classList.contains('hidden'));
run('renderPhraseList()');
const phraseCards = get('phrase-list-container').children;
assert(phraseCards.every(card => !card.innerHTML.includes('会話例は登録されていません。')));
const lastPhraseCard = phraseCards.at(-1).innerHTML;
assert(lastPhraseCard.includes('Would you like me to style your hair?'));
assert(lastPhraseCard.includes('A little wax would be great.'));
run(typingStart[1]);
assert(run('quizQuestions.some(phrase => phrase.id === 11)'));
assert(play.classList.contains('ib-phrase-play'));
assert(!play.classList.contains('hidden'));
assert(!get('typing-stage-panel').classList.contains('hidden'));
assert(get('battle-ui').innerHTML.includes('data:image/webp;base64,'));
assert(get('battle-ui').innerHTML.includes('tb-portrait'));
assert(!get('battle-ui').innerHTML.includes('ib-city'));
assert(run("typingCharElements[0].classList.contains('tb-cursor')"));
assert.equal(get('typing-display').children.at(-1).children.at(-1).textContent, '?');
assert(get('typing-keyboard').innerHTML.includes('JIS キーボード'));
assert.equal(parts.playerHp.textContent, 'HP 100 / 100');
assert.equal(get('hidden-typing-input').focused, true);
assert(run('typingCharElements.some(span => span.dataset.isHint === "true")'));
const answer = run('typingCharElements.map(span => span.dataset.targetChar).join("")');
assert.equal(parts.enemyHp.textContent, 'HP ' + answer.length + ' / ' + answer.length);
assert.equal(run('questionStartTime'), null);
renderAt(6000);
assert.equal(run('questionStartTime'), null);
renderAt(7000);
assert.equal(run('questionStartTime'), 7000);
const input = get('hidden-typing-input');
const press = (char, timeStamp = now) => {
    input.value += char;
    context.handleTypingInput({data: char, timeStamp});
};
const wrong = answer[0].toLowerCase() === 'z' ? 'X' : 'Z';
press(wrong);
assert.equal(input.value, '');
assert.equal(parts.lastKey.textContent, wrong);
assert.equal(parts.lastKey.dataset.state, 'miss');
assert.equal(parts.playerHp.textContent, 'HP 91 / 100');
assert.equal(parts.callout.dataset.effect, 'enemy');
assert.equal(get('perfect-status').dataset.effect, 'enemy');
assert.equal(parts.playerDrain.style.transform, parts.playerBar.style.transform);
assert(parts.callout.textContent.endsWith('−9'));
press(answer[0]);
assert.equal(parts.lastKey.dataset.state, 'hit');
assert.equal(keys.find(key => key.dataset.key === answer[0].toUpperCase()).dataset.state, 'hit');
assert.equal(parts.callout.dataset.effect, 'hit');
assert.equal(parts.callout.textContent, '1 HIT');
assert(run("!typingCharElements[0].classList.contains('tb-cursor') && typingCharElements[1].classList.contains('tb-cursor')"));
now = 9600;
for (const char of answer.slice(1)) press(char, 9000);
assert.equal(run('timeRecords[0]'), 2);
assert.equal(scene.dataset.outcome, 'won');
assert.equal(parts.technique.textContent, '旋風キック');
assert.equal(parts.enemyHp.textContent, 'HP 0 / ' + answer.length);
const advanceId = run('typingNextTimer');
assert.equal(timeoutJobs.get(advanceId).delay, 1500);
assert.equal(run('autoNextInterval'), null);
assert(!input.disabled && input.focused);
assert(get('auto-next-msg').classList.contains('hidden'));
assert(get('next-btn').classList.contains('hidden'));
press('.');
assert.equal(run('typingNextTimer'), advanceId);
assert.equal(run('timeRecords.length'), 1);
// Simulate a busy browser. Neither this delay nor building the next screen counts.
now = 12600;
timeoutJobs.get(advanceId).callback();
assert(!timeoutJobs.has(advanceId));
assert.equal(run('currentQuestionIndex'), 1);
assert.equal(play.dataset.advancing, undefined);
assert(get('perfect-status').textContent.includes('2.0秒'));
assert.equal(run('questionStartTime'), null);
assert.equal(scene.dataset.outcome, undefined);
assert.equal(parts.callout.textContent, '');
assert.equal(parts.lastKey.textContent, '…');
assert.equal(parts.playerHp.textContent, 'HP 91 / 100');
const nextAnswer = run('typingCharElements.map(span => span.dataset.targetChar).join("")');
// Finishing the old question and preparing the next one never enter the average.
now = 16600;
press(nextAnswer[0]);
assert.equal(get('perfect-status').textContent, run('TYPING_PERFECT_HINT'));
assert.equal(run('questionStartTime'), 16600);
assert.equal(renderJobs.size, 0);
now = 17600;
for (const char of nextAnswer.slice(1)) press(char);
assert.equal(run('timeRecords[1]'), 1);
assert(parts.specialFx.innerHTML.includes('雷光ラッシュ'));
assert.equal(parts.playerHp.textContent, 'HP 100 / 100');
const perfectId = run('typingNextTimer');
assert.equal(timeoutJobs.get(perfectId).delay, 1500);
run('showResults()');
assert(!timeoutJobs.has(perfectId));
assert(play.classList.contains('hidden'));
assert(!get('quiz-result').classList.contains('hidden'));
const correct = answer.length + nextAnswer.length;
const accuracy = (100 * correct / (correct + 1)).toFixed(1) + '%';
assert(get('typing-result-metrics').innerHTML.includes('<dt>正解率</dt><dd>' + accuracy));
assert(get('typing-result-metrics').innerHTML.includes('<dt>スコア</dt><dd>' + (correct * 10 + 250).toLocaleString('ja-JP')));
assert(get('typing-award-detail').textContent.includes('ノーミス撃破 1'));
assert(get('quiz-result').classList.contains('ib-result'));
assert.equal(get('average-time').textContent, '1.5');

run("resetQuiz(); startQuiz('typing')");
const expected = run('typingCharElements[0].dataset.targetChar');
for (let misses = 1; misses <= 12; misses++) {
    press(expected.toLowerCase() === 'z' ? 'x' : 'z');
    const remainingHP = Math.max(0, 100 - 9 * misses);
    assert.equal(parts.playerHp.textContent, 'HP ' + remainingHP + ' / 100');
    assert.equal(input.disabled, misses === 12);
    if (misses === 3) assert.equal(run('typingCharElements[0].textContent'), expected);
    assert.equal(parts.playerBar.dataset.low, String(remainingHP <= 30));
}
assert.equal(scene.dataset.outcome, 'lost');
assert(input.disabled);
const defeat = [...timeoutJobs.values()].find(job => job.delay === 2000);
assert(defeat);
defeat.callback();
assert.equal(get('result-title').textContent, 'GAME OVER...');
assert(get('typing-result-metrics').innerHTML.includes('<dt>正解率</dt><dd>0.0%'));

// Ten 10-letter questions put each unlock exactly on a round boundary.
run(`resetQuiz();
    const originalPhrases = phraseData;
    phraseData = Array.from({length: 10}, () => ({english: 'Is this good?', meaning: 'これでいいですか？'}));
    startQuiz('typing');
    phraseData = originalPhrases;`);
const heal = get('typing-heal');
const shield = get('typing-shield');
const arena = get('battle-ui');
function correctLetters(count) {
    for (let n = 0; n < count; n++) {
        const pending = run('typingNextTimer');
        if (pending !== null) {
            const job = timeoutJobs.get(pending);
            now += job.delay;
            job.callback();
        }
        press('isthisgood'[input.value.length]);
    }
}
function shortcut(key) {
    let prevented = false;
    context.handleTypingKeyDown({key, preventDefault() { prevented = true; }});
    assert(prevented);
}
function tapSkill(name) {
    const button = html.match(new RegExp('id="typing-' + name + '"[^>]*onclick="([^"]+)"'));
    assert(button);
    run(button[1]);
}
assert.equal(get('typing-heal-status').textContent, 'あと20文字');
assert.equal(get('typing-shield-status').textContent, 'あと50文字');
correctLetters(10);
const earlyId = run('typingNextTimer');
assert(earlyId !== null);
now += 1499;
press('x');
press('i');
assert.equal(run('currentQuestionIndex'), 0);
assert.equal(run('typingNextTimer'), earlyId);
assert.equal(run('questionStartTime'), null);
assert.equal(run('typingMissedKeys'), 0);
assert.equal(input.value, '');
now += 1;
timeoutJobs.get(earlyId).callback();
correctLetters(1);
assert.equal(run('currentQuestionIndex'), 1);
assert(!timeoutJobs.has(earlyId));
assert.equal(run('questionStartTime'), now);
assert.equal(input.value, 'i');
assert.equal(run('lastValidCount'), 1);
assert(parts.specialFx.innerHTML.includes('雷光ラッシュ'));
correctLetters(8);
assert(heal.disabled && shield.disabled);
assert.equal(get('typing-heal-status').textContent, 'あと1文字');
assert.equal(parts.callout.textContent, '9 HIT');
input.value = input.value.slice(0, -1);
context.handleTypingInput({data: null});
correctLetters(1);
assert.equal(get('typing-heal-status').textContent, 'あと1文字');
correctLetters(1);
context.nextQuestion();
assert.equal(heal.dataset.state, 'full');
shortcut('1');
for (let n = 0; n < 4; n++) press('x');
assert.equal(parts.playerHp.textContent, 'HP 64 / 100');
assert.equal(get('typing-shield-status').textContent, 'あと30文字');
assert(!heal.disabled);
input.focused = false;
tapSkill('heal');
assert(input.focused);
assert.equal(parts.playerHp.textContent, 'HP 94 / 100');
assert.equal(parts.callout.dataset.effect, 'heal');
assert.equal(parts.callout.textContent, 'リカバリーコア\nHP＋30');
shortcut('1');
assert.equal(parts.playerHp.textContent, 'HP 94 / 100');
correctLetters(30);
assert(!input.disabled && shield.disabled);
assert.equal(play.dataset.advancing, 'true');
tapSkill('shield');
assert(!arena.classList.contains('typing-protected'));
context.nextQuestion();
assert(!shield.disabled);
assert.equal(get('typing-shield-status').textContent, '20文字無敵');
correctLetters(1);
shortcut('2');
assert.equal(parts.callout.textContent, 'ミラージュガード\n20文字無敵');
assert.equal(input.value, 'i');
assert(shield.disabled && arena.classList.contains('typing-protected'));
const missedBeforeGuard = run('typingMissedKeys');
press('x');
assert.equal(parts.callout.dataset.effect, 'guard');
assert.equal(get('perfect-status').dataset.effect, 'guard');
assert.equal(parts.playerHp.textContent, 'HP 100 / 100');
assert.equal(run('typingMissedKeys'), missedBeforeGuard + 1);
assert(run('hasMadeMistake'));
assert(get('typing-shield-status').textContent.includes('20文字'));
correctLetters(1);
assert.equal(parts.callout.textContent, '1 HIT');
correctLetters(18);
context.nextQuestion();
assert(get('typing-shield-status').textContent.includes('残り1文字'));
press('x');
assert.equal(parts.playerHp.textContent, 'HP 100 / 100');
correctLetters(1);
assert(!arena.classList.contains('typing-protected'));
tapSkill('shield');
press('x');
assert.equal(parts.playerHp.textContent, 'HP 91 / 100');
assert.equal(heal.dataset.state, 'used');
assert.equal(shield.dataset.state, 'used');
context.resetQuiz();
context.startQuiz('typing');
assert.equal(heal.dataset.state, 'charging');
assert.equal(shield.dataset.state, 'charging');
assert.equal(get('typing-shield-fill').style.transform, 'scaleX(0)');
console.log('PASS: skill charge, full HP protection, tap and keyboard activation, 20 protected letters across questions, single use and restart.');

assert(html.includes('name="hint-level" value="full"'));
assert(html.includes('name="hint-level" value="length" checked'));
hintSelection.value = 'full';
run("resetQuiz(); startQuiz('typing')");
const display = get('typing-display');
const shownPhrase = () => display.children.map(word => word.children.map(c => c.textContent).join('')).join(' ');
const currentPhrase = () => run('quizQuestions[currentQuestionIndex].english');
assert(display.classList.contains('full-hint-mode'));
assert(run('typingCharElements.every(span => span.dataset.isHint === "true")'));
assert.equal(shownPhrase(), currentPhrase());
const fullAnswer = currentPhrase().replace(/[^a-z]/gi, '');
press(fullAnswer[0].toLowerCase() === 'z' ? 'x' : 'z');
assert.equal(shownPhrase(), currentPhrase());
assert.equal(input.value, '');
press(fullAnswer[0]);
assert(run("typingCharElements[0].classList.contains('text-indigo-600') && typingCharElements[1].classList.contains('tb-cursor')"));
input.value = '';
context.handleTypingInput({data:null});
assert.equal(shownPhrase(), currentPhrase());
assert(run("typingCharElements[0].classList.contains('tb-cursor')"));
for (const letter of fullAnswer) press(letter);
assert.equal(run('typingCorrectKeys'), fullAnswer.length);
assert.equal(run('typingMissedKeys'), 1);
assert.equal(timeoutJobs.get(run('typingNextTimer')).delay, 1500);
timeoutJobs.get(run('typingNextTimer')).callback();
assert.equal(shownPhrase(), currentPhrase());
assert.equal(input.value, '');
for (const level of ['none','length','initial']) {
    hintSelection.value = level;
    run("resetQuiz(); startQuiz('typing')");
    assert(!display.classList.contains('full-hint-mode'));
    assert.equal(display.classList.contains('no-hint-mode'), level === 'none');
    assert(run('typingCharElements.some(span => !span.textContent)'));
    assert.equal(run('typingCharElements.some(span => !!span.textContent)'), level === 'initial');
}
console.log('PASS: full sentence hints survive mistakes, deletions and round changes without affecting other modes.');

const quizExit = html.match(/<button[^>]*class="app-return-button" id="quiz-exit" onclick="([^"]+)"/);
assert(quizExit);
run(`resetQuiz(); ${typingStart[1]}`);
for (const char of run('typingCharElements.map(span => span.dataset.targetChar).join("")')) press(char);
const exitTimer = run('typingNextTimer');
assert(timeoutJobs.has(exitTimer));
run(quizExit[1]);
assert(!timeoutJobs.has(exitTimer));
assert(get('view-quiz').classList.contains('hidden'));
assert.equal(get('tab-list').attrs['aria-current'], 'page');
assert.equal(run('questionStartTime'), null);
run("switchTab('quiz')");
assert(play.classList.contains('hidden'));
assert(!get('quiz-setup').classList.contains('hidden'));

for (const mode of ['en2ja', 'ja2en']) {
    context.resetQuiz();
    context.startQuiz(mode);
    assert(!play.classList.contains('ib-phrase-play'));
    assert(get('battle-ui').classList.contains('hidden'));
    assert(get('typing-stage-panel').classList.contains('hidden'));
    assert(get('typing-container').classList.contains('hidden'));
    assert(get('options-container').children.length > 1);
    context.checkAnswer('a', 'a', get('options-container').children[0]);
    assert.equal(run('typingNextTimer'), null);
    assert(get('auto-next-msg').innerHTML.includes('3秒'));
    context.showResults();
    assert(get('typing-result-metrics').classList.contains('hidden'));
    assert(!get('quiz-result').classList.contains('ib-result'));
}
console.log('PASS: phrase typing battle, start button, HP and both outcomes, render delays excluded from average, and multiple-choice modes.');

run("switchTab('wh'); startWhGame()");
assert(get('wh-play').classList.contains('action-game-play'));
assert(!get('wh-play').classList.contains('hidden'));
assert(get('wh-setup').classList.contains('hidden'));
run("switchTab('list')");
assert(!run('whGameActive'));
assert(get('wh-play').classList.contains('hidden'));
assert(!get('wh-setup').classList.contains('hidden'));
run("switchTab('wh'); startWhGame(); endWhGame(false)");
assert(get('wh-play').classList.contains('hidden'));
assert(!get('wh-result').classList.contains('hidden'));
console.log('PASS: question word game quits, restarts, and shows results.');

const shoot = get('shoot-play');
const targets = () => get('sn-field').children;
const advance = frames => {
    for (let i = 0; i < frames; i++) renderAt(now + 125);
};
const advance60Hz = frames => {
    for (let i = 0; i < frames; i++) renderAt(now + 1000 / 60);
};
function checkStationaryTargets() {
    const cells = targets();
    assert.equal(get('sn-field').dataset.count, String(cells.length));
    for (const el of cells) {
        assert.equal(el.children[0].children[0].className, 'sn-core');
        assert.equal(el.children[1].children[1].textContent, el.attrs['aria-label']);
    }
    const geometry = () => cells.map(({style}) => [style.transform, style.left, style.top]);
    const initial = geometry();
    for (let frame = 0; frame < 42; frame++) {
        advance(1);
        assert.deepEqual(geometry(), initial);
    }
}
function fire(correct, frames) {
    const slot = targets().findIndex(el => (el.attrs['aria-label'] === 'hi') === correct && !el.disabled);
    assert(slot >= 0);
    const event = {key: String(slot + 1), preventDefault() {}};
    hotkeys.keydown(event);
    assert.equal(shoot.dataset.firing, 'true');
    advance(frames);
    hotkeys.keyup(event);
}
function tapCore(correct) {
    const button = targets().find(el => (el.attrs['aria-label'] === 'hi') === correct && !el.disabled);
    assert(button);
    const core = button.children[0].children[0];
    core.closest = selector => selector === '.sn-core' ? core : selector === '.sn-drone' ? button : null;
    context.document.elementFromPoint = () => core;
    const event = {button: 0, pointerId: 1, clientX: 10, clientY: 20, target: core, preventDefault() {}};
    get('shoot-area').listeners.pointerdown(event);
    get('shoot-area').listeners.pointerup(event);
}
run("switchTab('shoot'); WordSniper.start(phraseData.filter(phrase => phrase.id === 11))");
assert(shoot.classList.contains('action-game-play'));
assert(!shoot.classList.contains('hidden'));
assert(get('shoot-setup').classList.contains('hidden'));
assert.equal(get('shoot-ja').textContent, '仕上げにセットしましょうか？');
assert(get('view-shoot').style['--sn-world'].startsWith('url(data:image/webp;base64,'));
assert.equal(new Set(targets().map(el => el.attrs['aria-label'])).size, 5);
checkStationaryTargets();
run("WordSniper.start(Array(6).fill({english:'Hi!', meaning:'こんにちは'}))");
tapCore(false);
advance60Hz(14);
assert.equal(get('shoot-score').textContent, 0);
tapCore(true);
advance60Hz(18);
assert.equal(get('shoot-score').textContent, 30);
assert.equal(get('sn-points').textContent, 'CORE +30');
for (let i = 0; i < 3; i++) {
    fire(true, 0);
    advance60Hz(18);
}
assert.equal(get('sn-wave').textContent, 'BOSS 05');
tapCore(true);
advance60Hz(14);
tapCore(true);
advance60Hz(24);
assert.equal(get('shoot-score').textContent, 160);
run('WordSniper.burst()');
tapCore(true);
advance60Hz(18);
assert.equal(get('shoot-score').textContent, 220);
run("WordSniper.start(Array(11).fill({english:'Hi!', meaning:'こんにちは'}))");
advance(28);
assert.equal(shoot.dataset.warning, 'true');
run('WordSniper.pause(true)');
const beforePause = get('sn-time').textContent;
advance(30);
assert.equal(get('sn-time').textContent, beforePause);
run('WordSniper.pause(false)');
advance(9);
assert.match(get('sn-alert').textContent, /GUARD/);
assert.equal(get('shoot-hp').textContent, 100);
fire(false, 0);
advance60Hz(8);
assert.equal(get('shoot-hp').textContent, 92);
assert.equal(get('sn-gap').textContent, '?');
advance(1);
for (let i = 1; i <= 3; i++) {
    // Release immediately. No input should be required for the follow-up hits.
    fire(true, 0);
    advance60Hz(8);
    assert.equal(get('sn-gap').textContent, 'Hi');
    assert.equal(get('shoot-score').textContent, 20 * i);
    advance60Hz(10);
    assert.equal(get('sn-wave').textContent, 'WAVE 0' + (i + 1));
    assert.equal(get('sn-gap').textContent, '?');
    assert.equal(get('sn-recap').hidden, false);
    assert.equal(get('sn-last-word').textContent, 'Hi');
    assert.equal(get('sn-last-after').textContent, '!');
    assert.equal(get('sn-combo').textContent, i === 1 ? 'NICE!' : i + ' COMBO');
}
assert.equal(get('sn-burst').disabled, false);
hotkeys.keydown({key:' ', preventDefault() {}});
assert.equal(shoot.dataset.burst, 'true');
fire(true, 0);
advance60Hz(4);
assert.equal(get('shoot-score').textContent, 100);
advance60Hz(10);
assert.equal(get('sn-wave').textContent, 'BOSS 05');
assert.equal(targets()[2].dataset.model, 'titan');
fire(true, 0);
advance60Hz(8);
assert.equal(get('shoot-score').textContent, 220);
run("switchTab('list')");
advance(10);
assert.equal(targets().length, 0);
assert.equal(get('sn-recap').hidden, true);
assert(shoot.classList.contains('hidden'));
assert(!get('shoot-setup').classList.contains('hidden'));
run("switchTab('shoot'); WordSniper.start(Array(11).fill({english:'Hi!', meaning:'こんにちは'}))");
for (let i = 0; i < 4; i++) {
    fire(true, 0);
    advance60Hz(18);
}
assert.equal(get('sn-wave').textContent, 'BOSS 05');
checkStationaryTargets();
fire(true, 0);
advance60Hz(2);
fire(true, 0);
advance60Hz(20);
assert.equal(get('shoot-score').textContent, 140);
assert.equal(get('sn-combo').textContent, '5 COMBO');
advance60Hz(14);
fire(false, 0);
advance60Hz(12);
assert.equal(get('sn-recap').hidden, true);
fire(true, 0);
advance60Hz(18);
assert.equal(get('sn-combo').textContent, 'NICE!');
fire(true, 0);
run('WordSniper.pause(true); WordSniper.pause(false)');
advance60Hz(20);
assert.equal(get('shoot-score').textContent, 160);
run("switchTab('shoot'); WordSniper.start([{english:'Hi!', meaning:'こんにちは'}])");
advance(35);
fire(true, 2);
assert.equal(get('shoot-hp').textContent, 85);
advance(2);
assert.equal(targets().length, 6);
assert.equal(get('shoot-level-display').textContent, 2);
advance(120);
assert.equal(targets().length, 8);
checkStationaryTargets();
advance(750);
assert(shoot.classList.contains('hidden'));
assert(!get('shoot-result').classList.contains('hidden'));
assert.equal(get('sn-review').textContent, 'Hi!');
assert.equal(get('sn-clears').textContent, 1);
assert.equal(get('shoot-final-score').textContent, '20');
console.log('PASS: Word Sniper tap volleys, 300 ms waves, combos, recap, cover, counter, burst, boss, pause, quit, restart and results.');

function node(initialClasses = '') {
    const classes = new Set(initialClasses.split(/\s+/).filter(Boolean));
    return {
        children: [], dataset: {}, attrs: {}, style: {setProperty(name, value) { this[name] = value; }}, value: '', textContent: '',
        set innerHTML(value) { this.markup = value; this.children = []; },
        get innerHTML() { return this.markup || ''; },
        classList: {
            add(...names) { names.forEach(name => classes.add(name)); },
            remove(...names) { names.forEach(name => classes.delete(name)); },
            contains(name) { return classes.has(name); },
            toggle(name, enabled = !classes.has(name)) { enabled ? classes.add(name) : classes.delete(name); }
        },
        setAttribute(name, value) { this.attrs[name] = String(value); },
        removeAttribute(name) {
            delete this.attrs[name];
            if (name === 'data-state') delete this.dataset.state;
        },
        appendChild(child) { this.children.push(child); child.parentNode = this; },
        remove() {
            const parent = this.parentNode;
            if (parent) parent.children = parent.children.filter(child => child !== this);
        },
        listeners: {},
        addEventListener(type, listener) { this.listeners[type] = listener; },
        getBoundingClientRect() { return {left:0, top:0, width:360, height:540}; },
        focus() { this.focused = true; },
        setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        animate() { return {cancel() {}}; }
    };
}
