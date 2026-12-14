const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const main = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const scripts = ['infinitive-fighter-art.js', 'infinitive-battle.js', 'passive-battle.js'];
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
const context = vm.createContext({
    window: {}, document: {
        hidden: false, getElementById: get, createElement: () => node(),
        querySelector: selector => selector === '#grammar-chooser h2' ? get('grammar-heading') : {value: 'initial'},
        addEventListener() {}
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
assert(parts.callout.textContent.endsWith('−9'));
press(answer[0]);
assert.equal(parts.lastKey.dataset.state, 'hit');
assert.equal(keys.find(key => key.dataset.key === answer[0].toUpperCase()).dataset.state, 'hit');
assert.equal(parts.callout.dataset.effect, 'hit');
now = 9600;
for (const char of answer.slice(1)) press(char, 9000);
assert.equal(run('timeRecords[0]'), 2);
assert.equal(scene.dataset.outcome, 'won');
assert.equal(parts.technique.textContent, '旋風キック');
assert.equal(parts.enemyHp.textContent, 'HP 0 / ' + answer.length);

now = 12600;
run('nextQuestion()');
assert.equal(run('questionStartTime'), null);
assert.equal(scene.dataset.outcome, undefined);
assert.equal(parts.lastKey.textContent, '…');
assert.equal(parts.playerHp.textContent, 'HP 91 / 100');
const nextAnswer = run('typingCharElements.map(span => span.dataset.targetChar).join("")');
// Finishing the old question and preparing the next one never enter the average.
now = 16600;
press(nextAnswer[0]);
assert.equal(run('questionStartTime'), 16600);
assert.equal(renderJobs.size, 0);
now = 17600;
for (const char of nextAnswer.slice(1)) press(char);
assert.equal(run('timeRecords[1]'), 1);
assert(parts.specialFx.innerHTML.includes('雷光ラッシュ'));
assert.equal(parts.playerHp.textContent, 'HP 100 / 100');
run('showResults()');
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
        if (input.disabled) context.nextQuestion();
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
correctLetters(19);
assert(heal.disabled && shield.disabled);
assert.equal(get('typing-heal-status').textContent, 'あと1文字');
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
shortcut('1');
assert.equal(parts.playerHp.textContent, 'HP 94 / 100');
correctLetters(30);
assert(input.disabled && shield.disabled);
tapSkill('shield');
assert(!arena.classList.contains('typing-protected'));
context.nextQuestion();
assert(!shield.disabled);
correctLetters(1);
shortcut('2');
assert.equal(input.value, 'i');
assert(shield.disabled && arena.classList.contains('typing-protected'));
const missedBeforeGuard = run('typingMissedKeys');
press('x');
assert.equal(parts.callout.dataset.effect, 'guard');
assert.equal(parts.playerHp.textContent, 'HP 100 / 100');
assert.equal(run('typingMissedKeys'), missedBeforeGuard + 1);
assert(run('hasMadeMistake'));
assert(get('typing-shield-status').textContent.includes('20文字'));
correctLetters(19);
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

const quizExit = html.match(/<button[^>]*class="app-return-button" id="quiz-exit" onclick="([^"]+)"/);
assert(quizExit);
run(`resetQuiz(); ${typingStart[1]}; ${quizExit[1]}`);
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
    context.showResults();
    assert(get('typing-result-metrics').classList.contains('hidden'));
    assert(!get('quiz-result').classList.contains('ib-result'));
}
console.log('PASS: phrase typing battle, start button, HP and both outcomes, render delays excluded from average, and multiple-choice modes.');

for (const [tab, game] of [['shoot', 'Shoot'], ['wh', 'Wh']]) {
    const gamePlay = get(tab + '-play');
    const setup = get(tab + '-setup');
    run(`switchTab('${tab}'); start${game}Game()`);
    assert(gamePlay.classList.contains('action-game-play'));
    assert(!gamePlay.classList.contains('hidden'));
    assert(setup.classList.contains('hidden'));
    if (tab === 'shoot') {
        assert(run("shootQuestions.some(question => question.ja === '仕上げにセットしましょうか？')"));
        run('shootTargets.find(target => target.isAns).y = -90');
        renderAt(now + 16);
        assert(timeoutJobs.has(run('shootNextQuestionTimeout')));
    }
    run("switchTab('list')");
    assert(!run(tab + 'GameActive'));
    assert(gamePlay.classList.contains('hidden'));
    assert(!setup.classList.contains('hidden'));
    if (tab === 'shoot') assert(!timeoutJobs.has(run('shootNextQuestionTimeout')));

    run(`switchTab('${tab}'); start${game}Game(); end${game}Game(false)`);
    assert(gamePlay.classList.contains('hidden'));
    assert(!get(tab + '-result').classList.contains('hidden'));
}
console.log('PASS: action games return to setup when quit, restart, and show results after a game ends.');

function node(initialClasses = '') {
    const classes = new Set(initialClasses.split(/\s+/).filter(Boolean));
    return {
        children: [], dataset: {}, attrs: {}, style: {}, value: '', textContent: '',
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
        addEventListener() {},
        focus() { this.focused = true; },
        setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        animate() { return {cancel() {}}; }
    };
}
