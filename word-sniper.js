// Word Sniper — the same controller runs in the app and the standalone export.
const WordSniper = (function createWordSniper() {
    const $ = id => document.getElementById(id);
    const area = $('shoot-area');
    const play = $('shoot-play');
    const field = $('sn-field');
    const energyMax = 12;
    const chargeMax = 3;
    const volleySize = 3;
    const shotInterval = .06;
    const decoys = 'do did are is would will have has can could what how where when who why you me it this that about for to in on at good bad much many some any get take make'.split(' ');
    const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let game = null;
    let frame = null;
    let previousTime = 0;
    let audio = null;
    let audible = true;

    // Split at a single word occurrence. The sentence and labels are always plain text.
    function question(phrase) {
        const tokens = [...phrase.english.matchAll(/[a-zA-Z]+(?:'[a-zA-Z]+)*/g)].filter(match => match[0].length >= 2);
        if (!tokens.length) return null;
        const token = tokens[Math.floor(Math.random() * tokens.length)];
        return {
            before: phrase.english.slice(0, token.index), answer: token[0],
            after: phrase.english.slice(token.index + token[0].length), ja: phrase.meaning
        };
    }

    function unlockAudio() {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!audible || !Audio) return;
        try {
            audio ||= new Audio();
            if (audio.state === 'suspended') audio.resume().catch(() => {});
        } catch { audio = null; }
    }

    function tone(from, to, seconds, level = .05, type = 'sine') {
        if (!audible || audio?.state !== 'running' || document.hidden) return;
        const t = audio.currentTime;
        const wave = audio.createOscillator();
        const envelope = audio.createGain();
        wave.type = type;
        wave.frequency.setValueAtTime(from, t);
        wave.frequency.exponentialRampToValueAtTime(to, t + seconds);
        envelope.gain.setValueAtTime(.001, t);
        envelope.gain.linearRampToValueAtTime(level, t + .006);
        envelope.gain.exponentialRampToValueAtTime(.001, t + seconds);
        wave.connect(envelope).connect(audio.destination);
        wave.onended = () => {wave.disconnect(); envelope.disconnect();};
        wave.start(t);
        wave.stop(t + seconds);
    }
    function sound(button) {
        audible = !audible;
        button.textContent = audible ? '音 ON' : '音 OFF';
        button.setAttribute('aria-pressed', String(audible));
        unlockAudio();
        tone(620, 910, .13);
    }

    function screen(name) {
        for (const id of ['setup','play','result']) $('shoot-' + id).classList.toggle('hidden', id !== name);
        play.classList.toggle('flex', name === 'play');
        $('main-panel').scrollTop = 0;
    }

    function start(phrases) {
        reset();
        const deck = shuffleArray(phrases.map(question).filter(Boolean));
        if (!deck.length) {
            alert('問題を作れるフレーズがありません。');
            return;
        }
        game = {
            deck, phrases, level: 1, index: 0, rounds: 0, score: 0, clears: 0, hp: 100,
            charge: 0, boost: 0, power: energyMax, recharging: 0, paused: false,
            held: null, lock: null, targets: [], wait: 0, cooldown: 0,
            volley: 0, combo: 0, recapLeft: 0
        };
        screen('play');
        unlockAudio();
        load();
        beginLoop();
    }

    function load() {
        const g = game;
        if (g.index === g.deck.length) {
            g.level++;
            g.deck = shuffleArray(g.phrases.map(question).filter(Boolean));
            g.index = 0;
        }
        const q = g.deck[g.index];
        g.rounds++;
        g.boss = g.rounds % 5 === 0;
        g.duration = Math.max(7, 14 - (g.level - 1) * 1.5);
        g.left = g.duration;
        g.period = Math.max(2.6, 4.6 - (g.level - 1) * .35 - (g.boss ? .9 : 0));
        // Keep the attack rhythm across questions. A new formation always gives
        // the player time to see a full warning before its first counter.
        g.counter = g.counter == null ? g.period : Math.max(1.65, Math.min(g.period, g.counter));
        g.warning = false;
        g.notice = '';
        g.noticeLeft = 0;
        g.cooldown = 0;
        g.wait = 0;
        play.dataset.boss = String(g.boss);
        play.dataset.verdict = '';
        $('shoot-ja').textContent = q.ja;
        $('sn-before').textContent = q.before;
        $('sn-gap').textContent = '?';
        $('sn-after').textContent = q.after;
        $('sn-wave').textContent = (g.boss ? 'BOSS ' : 'WAVE ') + String(g.rounds).padStart(2, '0');
        $('shoot-level-display').textContent = g.level;
        const count = g.boss || g.level === 1 ? 5 : g.level === 2 ? 6 : 8;
        field.dataset.count = String(count);
        const answer = q.answer.toLowerCase();
        const options = shuffleArray(decoys.filter(word => word !== answer)).slice(0, count - 1);
        options.push(answer);
        field.innerHTML = '';
        g.targets = shuffleArray(options).map((word, i) => {
            const el = document.createElement('button');
            el.type = 'button';
            el.className = 'sn-drone';
            el.dataset.slot = i;
            el.dataset.model = g.boss && i === 2 ? 'titan' : ['wing','shell','orb'][i % 3];
            el.setAttribute('aria-label', word);
            el.setAttribute('aria-keyshortcuts', i + 1);
            const unit = document.createElement('span');
            unit.className = 'sn-unit';
            const core = document.createElement('span');
            core.className = 'sn-core';
            core.setAttribute('aria-hidden', 'true');
            unit.appendChild(core);
            const label = document.createElement('span');
            label.className = 'sn-label';
            label.dataset.long = String(word.length >= 9);
            const key = document.createElement('kbd');
            key.textContent = i + 1;
            const text = document.createElement('span');
            text.textContent = word;
            const meter = document.createElement('i');
            label.appendChild(key);
            label.appendChild(text);
            label.appendChild(meter);
            el.appendChild(unit);
            el.appendChild(label);
            field.appendChild(el);
            const hp = g.boss ? 2 * volleySize : volleySize;
            return {el, unit, meter, hp, max: hp, correct: word === answer, coreHit: false};
        });
        paint();
    }

    function say(text, duration) {
        game.notice = text;
        game.noticeLeft = duration;
    }

    function setText(id, value) {
        const el = $(id);
        if (el.textContent !== String(value)) el.textContent = value;
    }
    function flag(key,value) {
        if (play.dataset[key] !== String(value)) play.dataset[key] = String(value);
    }
    function scale(el, fraction) {
        el.style.transform = 'scaleX(' + Math.max(0, Math.min(1, fraction)) + ')';
    }
    function firing(g) { return !!(g.held || g.volley) && !g.recharging && !g.wait; }

    function paint() {
        const g = game;
        const live = firing(g);
        const alert = g.warning && !g.wait;
        flag('warning', alert);
        flag('firing', live);
        flag('critical', g.hp <= 25);
        flag('burst', g.boost > 0);
        setText('shoot-score', g.score);
        setText('shoot-hp', g.hp);
        scale($('shoot-hp-bar'), g.hp / 100);
        scale($('sn-power'), g.boost ? 1 : g.power / energyMax);
        scale($('sn-timer'), g.left / g.duration);
        setText('sn-time', g.left.toFixed(1) + '秒');
        setText('sn-stance', g.recharging ? 'チャージ中' : live ? '連射中' : '防御中');
        const hint = g.boss ? (g.boost ? 'ボス戦  1タップで撃破！' : 'ボス戦  長押しか2回タップ') : '正しい単語をタップ　コアで＋10';
        const message = alert ? (live && g.held ? '反撃！ 今すぐ離して防御' : '反撃！ 離したまま防御') + ' ' + g.counter.toFixed(1)
            : g.noticeLeft > 0 ? g.notice : hint;
        setText('sn-alert', message);
        const ready = g.charge === chargeMax;
        const button = $('sn-burst');
        const disabled = !ready || !!g.wait || g.paused;
        if (button.disabled !== disabled) button.disabled = disabled;
        setText('sn-count', g.boost > 0 ? '×2  ' + g.boost.toFixed(1) + '秒' : ready ? '発動！' : g.charge + ' / ' + chargeMax);
    }

    function burst() {
        if (!game || game.paused || game.wait || game.charge !== chargeMax) return;
        game.charge = 0;
        game.boost = 8;
        game.recharging = 0;
        game.power = energyMax;
        tone(240, 1080, .38, .08, 'triangle');
        tone(94, 46, .48, .12);
        if (!reduced()) $('sn-callout').animate?.([
            {opacity:0}, {opacity:1, offset:.16}, {opacity:1, offset:.77}, {opacity:0}
        ], 820);
        say('BURST！ 攻撃力・得点 ×2', 1.15);
        paint();
    }

    function center(el, bounds) {
        const box = el.getBoundingClientRect();
        return [box.left + box.width / 2 - bounds.left, box.top + box.height / 2 - bounds.top];
    }

    function beam(from, to, color, incoming = false) {
        const el = $(incoming ? 'sn-return-beam' : 'sn-beam');
        const dx = to[0] - from[0], dy = to[1] - from[1];
        el.style.left = from[0] + 'px';
        el.style.top = from[1] + 'px';
        el.style.width = Math.hypot(dx, dy) + 'px';
        el.style.color = color;
        el.style.rotate = Math.atan2(dy, dx) + 'rad';
        if (reduced()) return;
        // Overlapping shots sustain a single beam instead of flashing for each hit.
        el.animate?.([{opacity:.8}, {opacity:.8, offset:.55}, {opacity:0}], incoming ? 240 : 150);
    }

    function explode(point) {
        if (reduced()) return;
        const el = document.createElement('i');
        el.className = 'sn-explosion';
        el.style.left = point[0] + 'px';
        el.style.top = point[1] + 'px';
        area.appendChild(el);
        const anim = el.animate?.([{opacity:.7,transform:'scale(.65)'},{opacity:0,transform:'scale(1)'}], 180);
        if (anim) anim.onfinish = () => el.remove();
        else el.remove();
    }

    function damage(amount) {
        game.hp = Math.max(0, game.hp - amount);
        tone(230, 54, .28, .086, 'triangle');
        if (!game.hp) finish(false);
    }

    // Keep the last sentence readable without delaying the next question.
    function recap(q, points, coreHit = false) {
        const card = $('sn-recap');
        game.recapLeft = 2.4;
        card.hidden = false;
        card.dataset.miss = String(!points);
        setText('sn-combo', points ? (game.combo > 1 ? game.combo + ' COMBO' : 'NICE!') : '正解');
        setText('sn-points', points ? (coreHit ? 'CORE +' : '+') + points : '');
        setText('sn-last-before', q.before);
        setText('sn-last-word', q.answer);
        setText('sn-last-after', q.after);
    }

    function finish(win, coreHit = false) {
        const g = game;
        if (g.wait) return;
        const q = g.deck[g.index];
        const answer = q.answer;
        g.wait = win ? (g.boss ? .22 : .15) : .55;
        g.warning = false;
        release();
        play.dataset.verdict = win ? 'win' : 'miss';
        $('sn-gap').textContent = answer;
        for (const target of g.targets) {
            target.el.disabled = true;
            if (target.correct) target.el.dataset.answer = 'true';
        }
        if (win) {
            if (g.boss) tone(130, 36, .5, .11, 'triangle');
            const points = ((g.boss ? 60 : 20) + (coreHit ? 10 : 0)) * (g.boost > 0 ? 2 : 1);
            g.score += points;
            g.clears++;
            g.combo++;
            recap(q, points, coreHit);
            if (coreHit) tone(1200, 1760, .1, .035);
            if (!g.boost) g.charge = Math.min(chargeMax, g.charge + 1);
            say((g.boss ? 'BOSS CLEAR' : 'NICE!') + '  ＋' + points, g.wait);
            const pitch = 520 * (2 ** (Math.min(g.combo - 1, 7) / 12));
            tone(156, 55, .115, .075, 'triangle');
            tone(pitch, pitch * 2, .16, .07);
        } else {
            g.combo = 0;
            recap(q, 0);
            say((g.hp ? 'TIME UP' : 'MISSION END') + '   正解　' + answer, g.wait);
        }
        paint();
    }

    function pulse() {
        const g = game;
        const target = g.lock;
        const rect = area.getBoundingClientRect();
        const pilot = $('sn-pilot').getBoundingClientRect();
        const hand = [pilot.left - rect.left + pilot.width * .91, pilot.top - rect.top + pilot.height * .24];
        const point = target ? center(target.unit, rect) : g.point;
        $('sn-aim').style.left = point[0] + 'px';
        $('sn-aim').style.top = point[1] + 'px';
        beam(hand, point, g.boost || g.onCore ? '#ffbe23' : '#0efbff');
        tone(g.boost ? 1100 : 820, 190, .095, .036, 'triangle');
        g.cooldown = shotInterval;
        if (g.volley) g.volley--;
        if (!g.boost) g.power = Math.max(0, g.power - 1);
        if (target) {
            // Credit the small core once per defeated target, even for a multi-hit boss.
            if (g.onCore) target.coreHit = true;
            target.hp = Math.max(0, target.hp - (g.boost ? 2 : 1));
            scale(target.meter, target.hp / target.max);
            if (!target.hp) {
                explode(point);
                if (target.correct) {
                    finish(true, target.coreHit);
                    return;
                }
                target.el.dataset.down = 'true';
                target.el.disabled = true;
                release();
                g.combo = 0;
                $('sn-recap').hidden = true;
                say('MISS   HP −8', .85);
                damage(8);
            }
        }
        if (g.power <= 0) g.recharging = .95;
        if (!g.held && (!g.volley || g.recharging)) release();
    }

    function counter() {
        const g = game;
        g.warning = false;
        g.counter = g.period;
        const live = g.targets.filter(t => t.hp);
        const source = live.find(t => t.el.dataset.model === 'titan') || live[Math.floor(Math.random() * live.length)];
        const rect = area.getBoundingClientRect();
        const impact = center($('sn-pilot'), rect);
        beam(center(source.unit, rect), impact, '#ff3354', true);
        if (g.held && firing(g)) {
            const amount = g.boss ? 22 : 15;
            say('被弾   HP −' + amount, .8);
            damage(amount);
        } else {
            say('GUARD！ 反撃をブロック', .85);
            const guard = $('sn-guard');
            guard.style.left = impact[0] + 'px';
            guard.style.top = impact[1] + 'px';
            if (!reduced()) guard.animate?.([{opacity:0}, {opacity:.8, offset:.26}, {opacity:0}], 420);
            tone(310, 690, .16);
        }
    }

    function recharge(g, dt) {
        if (g.recharging) {
            g.recharging = Math.max(0, g.recharging - dt);
            g.power = energyMax * (1 - g.recharging / .95);
        } else {
            g.power = Math.min(energyMax, g.power + dt * (g.wait ? 20 : 12));
        }
    }

    function step(dt) {
        const g = game;
        if (!g) return;
        if (g.recapLeft > 0) {
            g.recapLeft -= dt;
            if (g.recapLeft <= 0) $('sn-recap').hidden = true;
        }
        if (g.wait) {
            recharge(g, dt);
            scale($('sn-power'), g.power / energyMax);
            g.wait = Math.max(0, g.wait - dt);
            if (!g.wait) {
                if (!g.hp) return end();
                g.index++;
                load();
            }
            return;
        }
        g.left = Math.max(0, g.left - dt);
        if (!g.left) {
            damage(15);
            finish(false);
            return;
        }
        g.noticeLeft -= dt;
        g.boost = Math.max(0, g.boost - dt);
        g.cooldown = Math.max(0, g.cooldown - dt);
        g.counter -= dt;
        if (g.counter <= 0) counter();
        else if (!g.warning && g.counter <= 1.3 && g.left > g.counter) {
            g.warning = true;
            tone(590, 340, .28, .055, 'triangle');
        }
        if (g.wait) return;
        if (!firing(g)) recharge(g, dt);
        else if (!g.cooldown) pulse();
        paint();
    }

    function loop(now) {
        if (!game || game.paused) return;
        step(Math.max(0, Math.min((now - previousTime) / 1000, .15)));
        previousTime = now;
        if (game && !game.paused) frame = requestAnimationFrame(loop);
    }
    function beginLoop() {
        previousTime = performance.now();
        frame = requestAnimationFrame(loop);
    }

    function release(finishVolley = false) {
        if (!game) return;
        // A short tap commits one volley. Lifting still guards immediately.
        // Cancellation, pause and a wave change discard all pending shots.
        game.held = null;
        if (finishVolley && game.volley && game.lock && !game.recharging) return;
        game.volley = 0;
        if (game.lock) game.lock.el.dataset.locked = 'false';
        game.lock = null;
        flag('firing', false);
    }
    function aim(target, point, onCore = false) {
        game.point = point;
        game.onCore = onCore;
        if (game.lock === target) return;
        if (game.lock) game.lock.el.dataset.locked = 'false';
        game.lock = target?.hp ? target : null;
        game.volley = game.lock ? volleySize : 0;
        if (game.lock) game.lock.el.dataset.locked = 'true';
    }
    function press(id, target, point, onCore = false) {
        if (!game || game.paused || game.wait || game.held) return;
        game.held = id;
        if (target && game.lock === target) game.volley = Math.min(target.hp, game.volley + volleySize);
        aim(target, point, onCore);
        paint();
        if (firing(game) && !game.cooldown) pulse();
        paint();
    }
    function pointerAim(event, initial) {
        const rect = area.getBoundingClientRect();
        const point = [event.clientX - rect.left, event.clientY - rect.top];
        if (!initial && Math.hypot(point[0]-game.point[0], point[1]-game.point[1]) < 4) return;
        const hit = document.elementFromPoint(event.clientX, event.clientY);
        const node = hit?.closest('.sn-drone');
        const target = node ? game.targets[Number(node.dataset.slot)] : null;
        const onCore = !!hit?.closest('.sn-core');
        if (initial) press('p' + event.pointerId, target, point, onCore);
        else aim(target, point, onCore);
    }

    area.addEventListener('pointerdown', event => {
        if (!game || game.held || game.paused || game.wait || event.button !== 0 || event.target.closest('#sn-burst')) return;
        event.preventDefault();
        area.setPointerCapture?.(event.pointerId);
        pointerAim(event, true);
    });
    area.addEventListener('pointermove', event => {
        if (game?.held !== 'p' + event.pointerId) return;
        pointerAim(event, false);
    });
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
        area.addEventListener(type, event => {
            if (game?.held === 'p' + event.pointerId) release(type === 'pointerup');
        });
    }
    document.addEventListener('keydown', event => {
        if (!game || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.key === 'Escape' && !event.repeat) return pause(!game.paused);
        if (game.paused) return;
        if (event.key === ' ' && event.target !== $('sn-resume')) {
            event.preventDefault();
            if (!event.repeat) burst();
            return;
        }
        if (event.repeat || game.wait || game.held) return;
        const slot = event.target?.dataset?.slot;
        const index = event.key === 'Enter' && slot != null ? Number(slot) : Number(event.key) - 1;
        const target = game.targets[index];
        if (target?.hp) {
            event.preventDefault();
            press('k' + (event.code || event.key), target);
        }
    });
    document.addEventListener('keyup', event => {
        if (game?.held === 'k' + (event.code || event.key)) release(true);
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
    window.addEventListener?.('blur', () => pause(true));

    function pause(value) {
        if (!game || game.paused === value) return;
        game.paused = value;
        play.dataset.paused = String(value);
        $('sn-paused').hidden = !value;
        release();
        if (value) {
            cancelAnimationFrame(frame);
            $('sn-resume').focus();
        } else {
            unlockAudio();
            $('sn-pause').focus({preventScroll:true});
            beginLoop();
        }
    }
    function stop() {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        release();
        game = null;
        play.dataset.paused = 'false';
        $('sn-paused').hidden = true;
        $('sn-recap').hidden = true;
        field.innerHTML = '';
        area.querySelectorAll('.sn-explosion').forEach(el => el.remove());
        area.getAnimations?.({subtree:true}).forEach(anim => anim.cancel());
    }
    function end() {
        if (!game) return;
        const q = game.deck[game.index];
        $('shoot-final-score').textContent = game.score.toLocaleString('ja-JP');
        $('shoot-final-level').textContent = game.level;
        $('sn-clears').textContent = game.clears;
        $('sn-review').textContent = q.before + q.answer + q.after;
        stop();
        screen('result');
        $('shoot-result-title').focus({preventScroll:true});
    }
    function reset() {
        stop();
        screen('setup');
    }

    return {
        start, reset, pause, burst, sound,
        leave() { if (game) reset(); },
        exportSource: () => `const WordSniper = (${createWordSniper.toString()})();`
    };
})();
