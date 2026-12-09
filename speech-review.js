/* The browser handles microphone recognition and optional model audio. */
const SpeechReview = (function createSpeechReview(art, stylingArt) {
    'use strict';

    // The first ten scenes are in the same order as the salon illustration sheet.
    const scenes = [
        {target: 'Hi. May I help you?', title: 'お客様を迎える', setting: 'お客様が来店しました。受付で迎えましょう。',
            image: 'サロンの受付で、来店したお客様を美容師が迎えている',
            after: ['２時に予約しています。', 'I have an appointment at two.']},
        {target: 'How would you like it today?', title: '今日の希望を聞く', setting: '鏡の前に座ったお客様に、今日の髪型の希望を聞きましょう。',
            image: '鏡の前でお客様が希望の髪型の写真をスマホで見せている',
            before: ['今日はカットをお願いします。', 'I’d like a haircut today.'],
            after: ['少しだけ切ってください。', 'Just a trim, please.']},
        {target: 'How have you been?', title: '久しぶりのお客様と話す', setting: '以前から通ってくれているお客様と久しぶりに会いました。',
            image: 'なじみのお客様と美容師が笑顔で話している',
            before: ['お久しぶりですね。', 'It’s been a while!'],
            after: ['元気ですよ。仕事が少し忙しかったです。', 'I’ve been good. Work has been a little busy.']},
        {target: 'What do you do on your days off?', title: '休みの日の話をする', setting: 'カット中の雑談です。お客様の休日の過ごし方を聞きましょう。',
            image: 'カットをしながら、美容師とお客様が会話をしている',
            before: ['今週末は休みなんです。', 'I have this weekend off.'],
            after: ['家で映画を見るのが好きです。', 'I like watching movies at home.']},
        {target: 'How did you hear about us?', title: 'お店を知ったきっかけ', setting: '初めてのお客様です。このサロンを知ったきっかけを聞きましょう。',
            image: '初めて来たお客様と美容師が受付で話している',
            before: ['こちらに来るのは初めてです。', 'It’s my first time here.'],
            after: ['友達にすすめられました。', 'A friend recommended you.']},
        {target: 'Have you colored or permed your hair recently?', title: 'カラーやパーマの履歴', setting: '施術を始める前に、最近カラーやパーマをしたか確認しましょう。',
            image: '美容師が髪色の見本を見せながら、カラーについて相談している',
            before: ['今日はもう少し明るくしたいです。', 'I’d like to go a little lighter today.'],
            after: ['先月、髪を染めました。', 'I colored my hair last month.']},
        {target: 'Are you comfortable?', title: '座り心地を確かめる', setting: 'ケープをかけ、椅子の高さを調整しました。苦しくないか聞きましょう。',
            image: '美容師がお客様のケープと椅子のヘッドレストを調整している',
            after: ['はい、大丈夫です。', 'Yes, I’m fine. Thank you.']},
        {target: 'Is the water temperature OK?', title: 'シャンプーのお湯加減', setting: 'シャンプー台で、お客様にお湯の温度を確認しましょう。',
            image: 'シャンプー台で美容師がお湯を手に当てて温度を確かめている',
            after: ['はい、ちょうどいいです。', 'Yes, it’s just right.']},
        {target: 'Would you like a drink?', title: '飲み物をすすめる', setting: '施術の待ち時間です。お客様に飲み物をすすめましょう。',
            image: '美容師が待っているお客様にトレーに載せた飲み物を運んでいる',
            after: ['お水をお願いします。', 'Water, please.']},
        {target: 'Would you like it shorter?', title: '長さをもう一度確認する', setting: '仕上がりを鏡で見てもらっています。もう少し短くしたいか聞きましょう。',
            image: '鏡の前で男性美容師と男性のお客様が短髪の長さを確かめている',
            before: ['この長さもいいですね。', 'I like this length.'],
            after: ['はい、あと少しだけ。', 'Yes, just a little shorter.']},
        {target: 'Would you like me to style your hair?', title: 'セットを提案する',
            setting: 'カットが終わり、お客様は長さを確認しました。仕上げに髪をセットするか聞きましょう。',
            image: '男性美容師がカット後のお客様にワックスを見せてセットを提案している', art: stylingArt,
            before: ['長さはちょうどいいです。', 'The length looks good.'],
            after: ['はい、お願いします。ワックスを少しつけてください。', 'Yes, please. A little wax would be great.']}
    ];

    function normalize(value) {
        return String(value ?? '').normalize('NFKC').toLowerCase()
            .replace(/[’‘]/g, "'")
            .replace(/\bhow'?ve\b/g, 'how have')
            .replace(/\bcoloured\b/g, 'colored')
            .replace(/[^a-z0-9]+/g, ' ')
            .replace(/\b(?:okay|o k)\b/g, 'ok')
            .replace(/\b(?:um+|uh+|erm)\b/g, ' ')
            .replace(/\s+/g, ' ').trim();
    }

    function matches(expected, spoken) {
        const target = normalize(expected);
        const answer = normalize(spoken);
        return Boolean(target) && (answer === target ||
            (target === 'hi may i help you' && answer === 'hello may i help you'));
    }

    function words(text) {
        return normalize(text).split(' ').filter(Boolean);
    }

    function alignedWords(expected, spoken, confirmed = []) {
        const target = words(expected);
        const heard = words(spoken).slice(-80);
        const aligned = target.map(() => '');
        if (!heard.length) return aligned;
        if (target.join(' ') === 'hi may i help you') {
            for (let i = 0; i < heard.length; i++) if (heard[i] === 'hello') heard[i] = 'hi';
        }
        // An intact fragment anchors repeated words: "you do" identifies the second "do".
        let start = -1;
        let bestNew = -1;
        for (let i = 0; i <= target.length - heard.length; i++) {
            if (!heard.every((word, j) => word === target[i + j])) continue;
            const added = heard.filter((_, j) => !confirmed[i + j]).length;
            if (added > bestNew) { start = i; bestNew = added; }
        }
        if (start >= 0) {
            aligned.splice(start, heard.length, ...heard);
            return aligned;
        }
        // With noisy speech, prefer the longest ordered match, then remaining slots.
        const weight = i => target.length + 1 + (confirmed[i] ? 0 : 1);
        const scores = Array.from({length: target.length + 1}, () => Array(heard.length + 1).fill(0));
        for (let i = target.length - 1; i >= 0; i--) {
            for (let j = heard.length - 1; j >= 0; j--) {
                const take = target[i] === heard[j] ? weight(i) + scores[i + 1][j + 1] : 0;
                scores[i][j] = Math.max(take, scores[i + 1][j], scores[i][j + 1]);
            }
        }
        for (let i = 0, j = 0; i < target.length && j < heard.length;) {
            if (target[i] === heard[j] && scores[i][j] === weight(i) + scores[i + 1][j + 1]) {
                aligned[i++] = heard[j++];
            } else if (scores[i + 1][j] > scores[i][j + 1]) {
                i++;
            } else {
                j++;
            }
        }
        return aligned;
    }

    function createDeck(phrases) {
        return phrases.filter(phrase => normalize(phrase.english)).map(phrase => {
            const tile = scenes.findIndex(scene => normalize(scene.target) === normalize(phrase.english));
            return {phrase, tile, scene: scenes[tile]};
        });
    }

    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
        ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[ch]);
    const recognitionType = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
    const canSpeakModel = () => Boolean(globalThis.speechSynthesis && globalThis.SpeechSynthesisUtterance);
    const root = () => document.getElementById('view-speech-review');
    const home = () => document.getElementById('phrase-list-home');

    let deck = [];
    let position = 0;
    let skipped = 0;
    let confirmedWords = [];
    let active = false;
    let matched = false;
    let listening = false;
    let micReady = false;
    let hasInterim = false;
    let mic = null;
    let demo = null;
    let nextTimer = null;
    let restartTimer = null;

    const errors = {
        'not-allowed': 'マイクを使うには、ブラウザでこのサイトのマイクを許可してください。',
        'service-not-allowed': 'このブラウザで音声認識を使えません。対応ブラウザで開き直してください。',
        'audio-capture': 'マイクが見つかりません。接続とブラウザの設定を確認してください。',
        'network': '音声認識サービスにつながりませんでした。通信を確認して再試行してください。',
        'language-not-supported': 'このブラウザでは英語の音声認識を利用できません。'
    };

    function imageMarkup(scene, tile) {
        if (!scene) return '';
        if (scene.art !== undefined) {
            return scene.art ? `<img class="sr-image" src="${esc(scene.art)}" alt="${esc(scene.image)}">` : '';
        }
        if (!art) return '';
        const x = tile % 2 * 100;
        const y = Math.floor(tile / 2) * 25;
        return '<div class="sr-image sr-image-tile" role="img" aria-label="' + esc(scene.image) +
            '" style="background-position:' + x + '% ' + y + '%"></div>';
    }

    function customer(line) {
        if (!line) return '';
        return '<div class="sr-turn"><b>お客様</b><div><p lang="en">' + esc(line[1]) +
            '</p><small>' + esc(line[0]) + '</small></div></div>';
    }

    function listeningMarkup(english) {
        const slots = words(english).map(word => '<span class="sr-word" data-sr-word>' +
            '<span class="sr-letter"></span>'.repeat(word.length) + '</span>').join('');
        return `<div class="sr-heard">
            <div class="sr-heard-header"><h3>聞き取った英語</h3><span class="sr-mic-state" data-sr-mic-state>待機中</span></div>
            <div class="sr-word-line" aria-hidden="true">${slots}</div>
            <p class="sr-words" lang="en" data-sr-words></p>
        </div>`;
    }

    function render() {
        const host = root();
        const closeButton = '<button type="button" class="app-return-button" data-sr="close"><span aria-hidden="true">←</span> フレーズ集へ</button>';
        if (position >= deck.length) {
            const message = !deck.length ? '復習できるフレーズがありません' :
                skipped ? '練習が終わりました' : '全' + deck.length + 'フレーズを言えました！';
            host.innerHTML = `<div class="sr-card sr-summary">
                <div class="app-return-row">${closeButton}</div>
                <h2 tabindex="-1">${message}</h2>
                ${skipped ? `<p>クリア ${deck.length - skipped} ／ ${deck.length} フレーズ（スキップ ${skipped}）</p>` : ''}
                ${deck.length ? '<button type="button" class="sr-primary" data-sr="again">最初からもう一度</button>' : ''}
            </div>`;
            host.querySelector('h2')?.focus();
            return;
        }
        const {phrase, scene, tile} = deck[position];
        confirmedWords = words(phrase.english).map(() => '');
        const supported = Boolean(recognitionType());
        host.innerHTML = `<div class="sr-top app-return-row app-return-sticky">
            <div class="sr-count app-return-context"><span>${position + 1} / ${deck.length} 場面</span>
                <progress value="${position}" max="${deck.length}" aria-label="練習した場面数"></progress></div>
            ${closeButton}
            </div>
            <article class="sr-card">
                <div class="sr-scene">
                    ${imageMarkup(scene, tile)}
                    <div class="sr-scene-copy">
                        <h2 tabindex="-1">${esc(scene?.title || 'フレーズを声に出す')}</h2>
                        ${scene ? '<p class="sr-setting">' + esc(scene.setting) + '</p>' : ''}
                    </div>
                </div>
                <div class="sr-content">
                    <div class="sr-dialogue" aria-label="会話の場面">
                        ${customer(scene?.before)}
                        <div class="sr-turn sr-your-turn"><b>美容師<br><span>あなた</span></b>
                            <p>${esc(phrase.meaning)}</p></div>
                        ${customer(scene?.after)}
                    </div>
                    ${listeningMarkup(phrase.english)}
                    <div class="sr-actions">
                        <button type="button" class="sr-primary" data-sr="mic" ${supported ? '' : 'disabled'}>マイクをオンにする</button>
                        <button type="button" class="sr-secondary" data-sr="skip">${position + 1 === deck.length ? '結果へ進む' : '次のフレーズへ'} →</button>
                    </div>
                    <p class="sr-status" data-sr-status role="status" aria-atomic="true">${supported
                        ? '最初にマイクをオンにすると、練習が終わるまで英語で答え続けられます。'
                        : 'このブラウザは音声認識に対応していません。対応ブラウザ（例：Chrome）で開くか、下の英文で練習できます。'}</p>
                    <details class="sr-hint">
                        <summary>英文のヒント・お手本</summary>
                        <p lang="en">${esc(phrase.english)}</p>
                        ${phrase.reading ? '<small>' + esc(phrase.reading) + '</small>' : ''}
                        ${canSpeakModel() ? '<button type="button" class="sr-secondary" data-sr="model">お手本を聞く</button>' : ''}
                    </details>
                    ${supported ? '<p class="sr-privacy">認識にはブラウザの音声サービスが使われる場合があります。このアプリは録音を保存しません。</p>' : ''}
                </div>
            </article>`;
        paintControls();
        if (listening) status('聞き取れた単語は残ります。空いているところだけ言い直せます。', 'listening');
        host.querySelector('h2')?.focus();
    }

    function status(text, state = '') {
        const node = root().querySelector('[data-sr-status]');
        if (!node) return;
        node.textContent = text;
        node.dataset.state = state;
    }

    function showRecognitionResult(text) {
        const host = root();
        host.querySelector('[data-sr-words]').textContent = text;
        host.querySelectorAll('[data-sr-word]').forEach((slot, index) => {
            const word = confirmedWords[index];
            if (!word || slot.dataset.filled === 'true') return;
            const display = word === 'i' ? 'I' : word === 'ok' ? 'OK' :
                (index === 0 ? word[0].toUpperCase() + word.slice(1) : word);
            slot.querySelectorAll('.sr-letter').forEach((letter, offset) => {
                letter.textContent = display[offset] || '';
            });
            slot.dataset.filled = 'true';
        });
    }

    function paintControls() {
        const host = root();
        const button = host.querySelector('[data-sr="mic"]');
        if (!button) return;
        button.disabled = !recognitionType() || (!listening && Boolean(matched || demo));
        button.textContent = listening ? 'マイクをオフにする' : 'マイクをオンにする';
        button.dataset.listening = String(listening);
        const badge = host.querySelector('[data-sr-mic-state]');
        badge.textContent = matched ? 'クリア' : demo ? 'お手本を再生中' :
            micReady ? '聞き取り中' : listening ? '接続中' : '待機中';
        badge.dataset.live = String(micReady && !matched);
        const model = host.querySelector('[data-sr="model"]');
        if (model) model.disabled = Boolean(demo || matched);
    }

    function stopMic() {
        listening = false;
        closeRecognition();
    }

    function closeRecognition() {
        micReady = false;
        hasInterim = false;
        if (restartTimer !== null) clearTimeout(restartTimer);
        restartTimer = null;
        const current = mic;
        mic = null;
        if (current) {
            try { current.abort(); } catch { /* The browser may have closed the session already. */ }
        }
    }

    function cancelPending() {
        stopMic();
        if (nextTimer !== null) clearTimeout(nextTimer);
        nextTimer = null;
        stopModel();
    }

    function stopModel() {
        if (demo) {
            demo = null;
            globalThis.speechSynthesis.cancel();
        }
    }

    function next() {
        if (!active || position >= deck.length) return;
        if (nextTimer !== null) clearTimeout(nextTimer);
        nextTimer = null;
        if (!matched) skipped++;
        const reconnect = !matched || hasInterim;
        if (reconnect) {
            closeRecognition();
            stopModel();
        }
        position++;
        matched = false;
        if (position >= deck.length) stopMic();
        render();
        if (listening && !mic && restartTimer === null) {
            if (reconnect) retryRecognition();
            else startRecognition();
        }
    }

    function retryRecognition() {
        mic = null;
        micReady = false;
        hasInterim = false;
        paintControls();
        restartTimer = setTimeout(() => {
            restartTimer = null;
            if (active && listening && !matched && !demo) startRecognition();
        }, 350);
    }

    function recognize() {
        if (listening) {
            stopMic();
            status(matched ? 'マイクをオフにしました。次の場面へ進みます。' : '聞き取りを中止しました。');
            paintControls();
            return;
        }
        if (matched || demo || !recognitionType()) return;
        listening = true;
        status('マイクを準備しています…');
        startRecognition();
    }

    function startRecognition() {
        const Recognition = recognitionType();
        function fail(message) {
            stopMic();
            status(message, 'retry');
            paintControls();
        }
        let receiver;
        try {
            receiver = new Recognition();
        } catch {
            fail('このブラウザでは音声認識を開始できません。');
            return;
        }
        receiver.lang = 'en-US';
        receiver.continuous = true;
        receiver.interimResults = true;
        receiver.maxAlternatives = 5;
        let processedFinals = 0;
        mic = receiver;
        paintControls();
        receiver.onstart = () => {
            if (mic !== receiver) return;
            micReady = true;
            if (!matched) status('聞き取れた単語は残ります。空いているところだけ言い直せます。', 'listening');
            paintControls();
        };
        receiver.onresult = event => {
            if (mic !== receiver) return;
            hasInterim = event.results.length > 0 && !event.results[event.results.length - 1].isFinal;
            const expected = deck[position].phrase.english;
            for (let i = processedFinals; i < event.results.length; i++) {
                const result = event.results[i];
                if (!result.isFinal) continue;
                processedFinals = i + 1;
                if (matched) continue;
                const alternatives = Array.from(result, item => item.transcript.trim()).filter(Boolean);
                if (!alternatives.length) continue;
                // Alternatives describe the same utterance. Only one can earn credit.
                let bestText = alternatives[0] || '';
                let bestSlots = [];
                let bestScore = -1;
                for (const text of alternatives) {
                    const slots = alignedWords(expected, text, confirmedWords);
                    const total = slots.filter(Boolean).length;
                    const added = slots.filter((word, j) => word && !confirmedWords[j]).length;
                    const score = added * (slots.length + 1) + total;
                    if (score > bestScore) {
                        bestText = text;
                        bestSlots = slots;
                        bestScore = score;
                    }
                }
                confirmedWords = confirmedWords.map((word, j) => word || bestSlots[j] || '');
                showRecognitionResult(bestText);

                const remaining = confirmedWords.filter(word => !word).length;
                if (remaining === 0) {
                    matched = true;
                    if (position + 1 === deck.length) stopMic();
                    status('言えました！ 次の場面へ進みます。', 'correct');
                    nextTimer = setTimeout(next, 1250);
                    paintControls();
                    if (!listening) return;
                    continue;
                }
                status(`あと${remaining}語です。空いているところを言ってみましょう。`, 'retry');
            }
        };
        receiver.onerror = event => {
            if (mic !== receiver) return;
            if (event.error === 'no-speech') {
                if (!matched) status('声が聞き取れませんでした。そのまま話してみてください。', 'retry');
                retryRecognition();
            } else {
                fail(errors[event.error] || '音声を認識できませんでした。マイクを入れ直してください。');
            }
        };
        receiver.onend = () => {
            if (mic !== receiver) return;
            retryRecognition();
        };
        try {
            receiver.start();
        } catch {
            fail('マイクを開始できませんでした。ブラウザのマイク設定を確認してください。');
        }
    }

    function playModel() {
        if (!canSpeakModel() || demo || matched) return;
        const utterance = new globalThis.SpeechSynthesisUtterance(deck[position].phrase.english);
        utterance.lang = 'en-US';
        utterance.rate = .85;
        demo = utterance;
        if (listening) closeRecognition();
        const finish = () => {
            if (demo !== utterance) return;
            demo = null;
            if (listening) retryRecognition();
            else paintControls();
        };
        utterance.onend = finish;
        utterance.onerror = () => {
            if (demo !== utterance) return;
            finish();
            status('お手本の音を再生できませんでした。画面の英文を確認できます。', 'retry');
        };
        paintControls();
        try { globalThis.speechSynthesis.speak(utterance); }
        catch { utterance.onerror(); }
    }

    function open(phrases, {startListening = false} = {}) {
        cancelPending();
        deck = createDeck(phrases);
        position = 0;
        skipped = 0;
        matched = false;
        active = true;
        const host = root();
        if (art) host.style.setProperty('--sr-art', 'url("' + art + '")');
        home().hidden = true;
        host.hidden = false;
        render();
        if (startListening && deck.length) recognize();
    }

    function close({restoreFocus = false} = {}) {
        if (!active) return;
        active = false;
        cancelPending();
        deck = [];
        const host = root();
        host.hidden = true;
        host.innerHTML = '';
        home().hidden = false;
        if (restoreFocus) document.getElementById('open-speech-review')?.focus();
    }

    const style = `
        .sr-entry {display:flex; align-items:center; justify-content:space-between; gap:12px; margin:0 0 16px; padding:14px 17px; border:1px solid #bcdcd6; border-radius:14px; background:#effaf5; color:#173a38}
        .sr-entry p {margin-top:2px; color:#345651; font-size:13px}
        .sr-entry button {flex:none}
        #view-speech-review {max-width:940px; margin:auto; color:#173330}
        .sr-top {margin-bottom:12px}
        .sr-count {display:grid; justify-items:start; gap:4px; font-size:13px; font-weight:800}
        .sr-count progress {width:min(26vw,150px); height:6px; accent-color:#15776a}
        .sr-card {border:1px solid #c9ddd7; border-radius:18px; overflow:hidden; background:#fbfcf8}
        .sr-image {display:block; width:100%; aspect-ratio:2; object-fit:cover; background-color:#e2eee7}
        .sr-image-tile {background-image:var(--sr-art); background-size:200% 500%; background-repeat:no-repeat}
        .sr-scene {background:#edf3eb}
        .sr-content, .sr-summary, .sr-scene-copy {padding:clamp(14px,3vw,25px)}
        .sr-card h2 {margin:0 0 6px; font-size:clamp(21px,4vw,29px); line-height:1.35; font-weight:900}
        .sr-setting {margin:0; color:#42605c; font-size:14px; line-height:1.6}
        .sr-dialogue {display:grid; gap:6px; margin:0 0 14px}
        .sr-turn {display:grid; grid-template-columns:53px minmax(0,1fr); align-items:start; gap:6px; padding:7px 9px; border:1px solid #e1e8e3; border-radius:8px; background:#f1f4f0; font-size:14px; overflow-wrap:anywhere}
        .sr-turn b {font-size:11px; white-space:nowrap; color:#315951; padding-top:2px}
        .sr-turn b span {font-size:10px}
        .sr-turn small {display:block; color:#47645f; font-size:12px}
        .sr-your-turn {border-color:#84b9ad; background:#e3f5ef}
        .sr-your-turn p {font-weight:800}
        .sr-primary,.sr-secondary {border:1px solid transparent; min-height:40px; border-radius:9px; padding:8px 12px; font-size:14px; font-weight:800}
        .sr-primary {background:#126b60; color:#fff}
        .sr-primary:hover:not(:disabled) {background:#0b574e}
        .sr-primary:disabled,.sr-secondary:disabled {opacity:.55; cursor:default}
        .sr-primary[data-listening="true"] {background:#8a3e32}
        .sr-secondary {background:#fff; color:#174f47; border-color:#bcd5ce}
        .sr-primary:focus-visible,.sr-secondary:focus-visible,.sr-hint summary:focus-visible {outline:2px solid #267cba; outline-offset:3px}
        .sr-actions {display:flex; flex-wrap:wrap; gap:8px}
        .sr-actions > button {flex:1 1 145px; min-height:44px}
        .sr-status {margin:6px 0; min-height:1.5em; color:#42605c; font-size:13px}
        .sr-status[data-state="correct"] {color:#0b6b54; font-weight:800}
        .sr-status[data-state="retry"] {color:#8c4933}
        .sr-heard {min-height:112px; margin:0 0 10px; padding:clamp(10px,2vw,15px); background:#e8f4f0; border:1px solid #a8c9c0; border-radius:10px; color:#173a38}
        .sr-heard-header {display:flex; align-items:center; flex-wrap:wrap; justify-content:space-between; gap:4px 8px}
        .sr-heard-header h3 {font-size:14px; font-weight:900}
        .sr-mic-state {display:inline-flex; align-items:center; gap:5px; font-size:11px; font-weight:800; color:#365952}
        .sr-mic-state::before {content:''; width:8px; height:8px; border-radius:50%; background:#67827b}
        .sr-mic-state[data-live="true"] {color:#075e4b}
        .sr-mic-state[data-live="true"]::before {background:#118568; animation:sr-mic-pulse 1.25s ease-in-out infinite}
        @keyframes sr-mic-pulse {50% {box-shadow:0 0 0 4px #0e886932}}
        @media (prefers-reduced-motion:reduce) {.sr-mic-state[data-live="true"]::before {animation:none}}
        .sr-word-line {display:flex; flex-wrap:wrap; gap:6px 10px; margin:8px 0}
        .sr-word {display:inline-flex; gap:2px; font:800 clamp(14px,3.3vw,21px)/1.3 ui-monospace,monospace}
        .sr-letter {display:block; width:1ch; min-height:1.4em; border-bottom:2px solid #81a79c; text-align:center}
        .sr-word[data-filled="true"] .sr-letter {color:#0d6752; border-color:#168469}
        .sr-words {min-height:1.4em; font-size:clamp(17px,4vw,23px); line-height:1.4; font-weight:750; overflow-wrap:anywhere}
        .sr-hint {margin-top:10px; padding-top:8px; border-top:1px solid #c9ddd7}
        .sr-hint summary {cursor:pointer; font-size:13px; font-weight:800; color:#174f47}
        .sr-hint summary::before {content:'＋'; margin-right:5px}
        .sr-hint[open] summary::before {content:'−'}
        .sr-hint p {margin:6px 0 2px; font-size:16px; font-weight:800}
        .sr-hint small {display:block; margin-bottom:6px}
        .sr-hint .sr-secondary {margin-top:5px}
        .sr-privacy {margin-top:10px; font-size:11px; line-height:1.5; color:#47645f}
        .sr-summary > button {margin:10px 6px 0 0}
        @media (min-width:720px) {
            .sr-card:has(.sr-image) {display:grid; grid-template-columns:44% minmax(0,1fr)}
        }
        @media (max-width:479px) {
            .sr-entry {align-items:flex-start; flex-direction:column}
        }
    `;

    if (typeof document !== 'undefined') {
        if (!document.getElementById('speech-review-style')) {
            const css = document.createElement('style');
            css.id = 'speech-review-style';
            css.textContent = style;
            document.head.appendChild(css);
        }
        root()?.addEventListener('click', event => {
            const button = event.target.closest('button[data-sr]');
            if (!active || !button || button.disabled) return;
            const action = button.dataset.sr;
            if (action === 'close') close({restoreFocus: true});
            else if (action === 'skip') next();
            else if (action === 'mic') recognize();
            else if (action === 'model') playModel();
            else if (action === 'again') {
                position = 0;
                skipped = 0;
                matched = false;
                render();
                recognize();
            }
        });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden || !active || !listening) return;
            stopMic();
            status('聞き取りを中止しました。');
            paintControls();
        });
    }

    return {open, close, exportSource: () => `const SpeechReview = (${createSpeechReview.toString()})(${JSON.stringify(art)}, ${JSON.stringify(stylingArt)});`,
        rules: {normalize, matches, createDeck, alignedWords}};
})(typeof SpeechReviewArt === 'string' ? SpeechReviewArt : '',
    typeof SpeechReviewStylingArt === 'string' ? SpeechReviewStylingArt : '');
if (typeof module !== 'undefined' && module.exports) module.exports = SpeechReview;
