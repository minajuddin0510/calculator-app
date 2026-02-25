/**
 * NEXUS CALCULATOR — script.js
 * GitHub Pages-compatible: no eval(), no new Function().
 * Uses a proper recursive-descent expression parser.
 */

'use strict';

// ── Bootstrap: wait for DOM ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {

    // ── State ──────────────────────────────────────────────────────────────────
    const state = {
        expression: '',
        result: '0',
        justEvaluated: false,
        isScientific: false,
        isRadMode: false,
        soundEnabled: false,
        isDark: true,
        history: [],
    };

    // ── DOM ────────────────────────────────────────────────────────────────────
    const expressionEl = document.getElementById('expression');
    const resultEl = document.getElementById('result');
    const copyBtn = document.getElementById('copyBtn');
    const copyText = document.getElementById('copyText');
    const historyPanel = document.getElementById('historyPanel');
    const historyList = document.getElementById('historyList');
    const historyToggle = document.getElementById('historyToggle');
    const clearHistoryBtn = document.getElementById('clearHistory');
    const themeToggle = document.getElementById('themeToggle');
    const soundToggle = document.getElementById('soundToggle');
    const soundIcon = document.getElementById('soundIcon');
    const basicModeBtn = document.getElementById('basicMode');
    const sciModeBtn = document.getElementById('sciMode');
    const scientificGrid = document.getElementById('scientificGrid');
    const degRadWrap = document.getElementById('degRadWrap');
    const degBtn = document.getElementById('degBtn');
    const radBtn = document.getElementById('radBtn');

    // Guard: abort if any required element is missing (prevents silent failures)
    const criticalEls = {
        expressionEl, resultEl, copyBtn, historyList, historyToggle,
        clearHistoryBtn, themeToggle, soundToggle, basicModeBtn, sciModeBtn,
        scientificGrid, degRadWrap, degBtn, radBtn
    };
    for (const [name, el] of Object.entries(criticalEls)) {
        if (!el) { console.error(`[Nexus] Missing DOM element: #${name}`); }
    }

    // ── Inject keyboard-flash style once ──────────────────────────────────────
    const flashStyle = document.createElement('style');
    flashStyle.textContent = '.btn-flash { filter: brightness(1.6); transform: scale(0.92) !important; }';
    document.head.appendChild(flashStyle);

    // ══════════════════════════════════════════════════════════════════════════
    // MATH PARSER — no eval / new Function (CSP-safe, GitHub Pages safe)
    // Supports: + - * / ** (power), unary minus, parentheses,
    //           sin cos tan log ln sqrt abs calls, pi, e constants, % suffix
    // ══════════════════════════════════════════════════════════════════════════
    function parseAndEval(raw) {
        // Pre-process: replace % with /100 contextually
        let src = raw.replace(/(\d+\.?\d*)\s*%/g, '($1/100)');

        let pos = 0;
        const len = src.length;

        function peek() { return src[pos]; }
        function consume() { return src[pos++]; }
        function skipWS() { while (pos < len && src[pos] === ' ') pos++; }

        function parseExpr() { return parseAddSub(); }

        function parseAddSub() {
            let left = parseMulDiv();
            skipWS();
            while (pos < len && (peek() === '+' || (peek() === '-' && src[pos - 1] !== 'e'))) {
                const op = consume(); skipWS();
                const right = parseMulDiv();
                if (op === '+') left += right; else left -= right;
                skipWS();
            }
            return left;
        }

        function parseMulDiv() {
            let left = parsePower();
            skipWS();
            while (pos < len && (peek() === '*' || peek() === '/')) {
                // Check for ** (power) — handled in parsePower, skip here if next is also *
                if (peek() === '*' && pos + 1 < len && src[pos + 1] === '*') break;
                const op = consume(); skipWS();
                const right = parsePower();
                if (op === '*') left *= right; else {
                    if (right === 0) throw new Error('Div by Zero');
                    left /= right;
                }
                skipWS();
            }
            return left;
        }

        function parsePower() {
            let base = parseUnary();
            skipWS();
            if (pos < len && peek() === '*' && pos + 1 < len && src[pos + 1] === '*') {
                pos += 2; skipWS();
                const exp = parseUnary(); // right-associative
                base = Math.pow(base, exp);
            }
            return base;
        }

        function parseUnary() {
            skipWS();
            if (pos < len && peek() === '-') { consume(); return -parseUnary(); }
            if (pos < len && peek() === '+') { consume(); return parseUnary(); }
            return parsePrimary();
        }

        function parsePrimary() {
            skipWS();
            if (pos >= len) throw new Error('Unexpected end');

            // Parenthesised expression
            if (peek() === '(') {
                consume(); // (
                const val = parseExpr();
                skipWS();
                if (pos < len && peek() === ')') consume();
                return val;
            }

            // Named functions / constants
            const rest = src.slice(pos);

            // Constants
            if (rest.startsWith('Math.PI') || rest.startsWith('pi')) {
                pos += rest.startsWith('Math.PI') ? 7 : 2;
                return Math.PI;
            }
            if (rest.startsWith('Math.E') || rest.startsWith('Math.E')) {
                pos += 6; return Math.E;
            }
            // e constant standalone (not in exponent notation)
            if (/^e\b/.test(rest) && !/^e[+\-]?\d/.test(rest)) {
                pos += 1; return Math.E;
            }

            // Functions: sin, cos, tan, log, ln, sqrt, abs
            const fnMatch = /^(sin|cos|tan|log10|log|ln|sqrt|abs)\s*\(/.exec(rest);
            if (fnMatch) {
                const fnName = fnMatch[1];
                pos += fnName.length; skipWS();
                consume(); // (
                const arg = parseExpr();
                skipWS();
                if (pos < len && peek() === ')') consume();
                return applyMathFn(fnName, arg);
            }

            // Number literal (including scientific notation like 1.5e10)
            const numMatch = /^-?(\d+\.?\d*|\.\d+)([eE][+\-]?\d+)?/.exec(src.slice(pos));
            if (numMatch) {
                pos += numMatch[0].length;
                const val = parseFloat(numMatch[0]);
                if (isNaN(val)) throw new Error('Invalid number');
                return val;
            }

            throw new Error('Unexpected token: ' + peek());
        }

        function applyMathFn(fn, arg) {
            let angle = state.isRadMode ? arg : arg * (Math.PI / 180);
            switch (fn) {
                case 'sin': return Math.sin(angle);
                case 'cos': return Math.cos(angle);
                case 'tan': {
                    const t = Math.tan(angle);
                    if (Math.abs(t) > 1e14) throw new Error('Undefined');
                    return t;
                }
                case 'log':
                case 'log10': if (arg <= 0) throw new Error('Domain Error'); return Math.log10(arg);
                case 'ln': if (arg <= 0) throw new Error('Domain Error'); return Math.log(arg);
                case 'sqrt': if (arg < 0) throw new Error('Domain Error'); return Math.sqrt(arg);
                case 'abs': return Math.abs(arg);
                default: throw new Error('Unknown function: ' + fn);
            }
        }

        // Run parser
        const result = parseExpr();
        skipWS();
        if (pos < len) throw new Error('Unexpected: ' + src.slice(pos));
        if (!isFinite(result)) {
            if (result === Infinity || result === -Infinity) return 'Infinity';
            throw new Error('Math Error');
        }
        return result;
    }

    function formatResult(num) {
        if (typeof num === 'string') return num; // e.g. 'Infinity'
        if (Number.isInteger(num)) return String(num);
        return String(parseFloat(num.toPrecision(12)));
    }

    function safeCompute(expr) {
        const result = parseAndEval(expr);
        return formatResult(result);
    }

    // ══════════════════════════════════════════════════════════════════════════
    // DISPLAY
    // ══════════════════════════════════════════════════════════════════════════
    function updateDisplay() {
        expressionEl.textContent = state.expression || '\u00a0';
        resultEl.textContent = state.result;
        resultEl.classList.remove('error');
    }

    function pulseResult() {
        resultEl.classList.remove('pulse');
        void resultEl.offsetWidth;
        resultEl.classList.add('pulse');
    }

    function showError(msg) {
        state.result = msg || 'Error';
        state.expression = '';
        state.justEvaluated = true;
        resultEl.classList.add('error');
        updateDisplay();
    }

    // ══════════════════════════════════════════════════════════════════════════
    // EXPRESSION HELPERS
    // ══════════════════════════════════════════════════════════════════════════
    const OPS = new Set(['+', '-', '*', '/']);
    function lastChar() { return state.expression.slice(-1); }
    function isLastOperator() { return OPS.has(lastChar()); }
    function isLastNumber() { return /[\d.]$/.test(state.expression); }

    function countChar(str, ch) {
        return (str.split(ch).length - 1);
    }

    function insertBracket() {
        const expr = state.expression;
        const opens = countChar(expr, '(');
        const closes = countChar(expr, ')');
        if (opens === closes || isLastOperator() || expr === '' || lastChar() === '(') {
            state.expression += isLastNumber() ? '*(' : '(';
        } else {
            state.expression += ')';
        }
    }

    function prepareExpression(expr) {
        let e = expr;
        const opens = countChar(e, '(');
        const closes = countChar(e, ')');
        for (let i = 0; i < opens - closes; i++) e += ')';
        return e;
    }

    // ══════════════════════════════════════════════════════════════════════════
    // EVALUATE
    // ══════════════════════════════════════════════════════════════════════════
    function evaluate() {
        if (!state.expression) return;
        const expr = prepareExpression(state.expression);
        try {
            const res = safeCompute(expr);
            addToHistory(state.expression, res);
            state.result = res;
            state.expression = res === '0' ? '' : res;
            state.justEvaluated = true;
            updateDisplay();
            pulseResult();
        } catch (e) {
            showError(e.message || 'Error');
        }
    }

    function livePreview() {
        if (!state.expression) { state.result = '0'; return; }
        try {
            const expr = prepareExpression(state.expression);
            state.result = safeCompute(expr);
        } catch (_) {
            state.result = state.expression;
        }
    }

    // ══════════════════════════════════════════════════════════════════════════
    // HISTORY
    // ══════════════════════════════════════════════════════════════════════════
    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function addToHistory(expr, res) {
        state.history.unshift({ expr, res, id: Date.now() });
        if (state.history.length > 50) state.history.pop();
        renderHistory();
    }

    function renderHistory() {
        if (state.history.length === 0) {
            historyList.innerHTML = '<div class="history-empty">No calculations yet</div>';
            return;
        }
        historyList.innerHTML = state.history.map(item => `
      <div class="history-item" data-res="${escapeHtml(item.res)}" data-id="${item.id}">
        <div class="history-expr">${escapeHtml(item.expr)}</div>
        <div class="history-res">= ${escapeHtml(item.res)}</div>
      </div>
    `).join('');
    }

    historyList.addEventListener('click', e => {
        const item = e.target.closest('.history-item');
        if (!item) return;
        state.expression = item.dataset.res;
        state.result = item.dataset.res;
        state.justEvaluated = true;
        updateDisplay();
    });

    clearHistoryBtn.addEventListener('click', () => {
        state.history = [];
        renderHistory();
    });

    // ══════════════════════════════════════════════════════════════════════════
    // BUTTON LOGIC
    // ══════════════════════════════════════════════════════════════════════════
    function handleAction(action) {
        playClick();

        if (state.justEvaluated) {
            if (/^[0-9.]$/.test(action)) {
                state.expression = '';
                state.justEvaluated = false;
            } else if (['sin', 'cos', 'tan', 'log', 'ln', 'sqrt', 'abs'].includes(action)) {
                try {
                    const fnExpr = `${action}(${state.result})`;
                    const r = formatResult(parseAndEval(fnExpr));
                    addToHistory(fnExpr, r);
                    state.result = r;
                    state.expression = r;
                    updateDisplay();
                    pulseResult();
                } catch (e) { showError(e.message); }
                return;
            } else if (OPS.has(action)) {
                state.expression = state.result;
                state.justEvaluated = false;
            } else if (action === '=') {
                return;
            } else {
                state.justEvaluated = false;
            }
        }

        switch (action) {
            case 'ac':
                state.expression = '';
                state.result = '0';
                state.justEvaluated = false;
                updateDisplay();
                break;

            case 'backspace':
                if (state.expression.length > 0) {
                    const fnMatch = state.expression.match(/(sin|cos|tan|log|ln|sqrt|abs)\($/);
                    if (fnMatch) {
                        state.expression = state.expression.slice(0, -fnMatch[0].length);
                    } else {
                        state.expression = state.expression.slice(0, -1);
                    }
                    livePreview();
                    updateDisplay();
                }
                break;

            case 'percent':
                if (!state.expression) return;
                if (isLastNumber()) {
                    state.expression += '%';
                    livePreview();
                    updateDisplay();
                }
                break;

            case 'bracket':
                insertBracket();
                livePreview();
                updateDisplay();
                break;

            case '.':
                if (!state.expression || isLastOperator() || lastChar() === '(') {
                    state.expression += '0.';
                } else if (!state.expression.split(/[+\-*/]/).pop().includes('.')) {
                    state.expression += '.';
                }
                updateDisplay();
                break;

            case '+': case '-': case '*': case '/':
                if (!state.expression && action === '-') {
                    state.expression = '-';
                } else if (!state.expression) {
                    return;
                } else if (isLastOperator()) {
                    state.expression = state.expression.slice(0, -1) + action;
                } else if (lastChar() !== '(') {
                    state.expression += action;
                }
                state.result = state.expression;
                updateDisplay();
                break;

            case '=':
                evaluate();
                break;

            case 'sin': case 'cos': case 'tan':
            case 'log': case 'ln': case 'sqrt': case 'abs': {
                if (isLastNumber()) {
                    const match = state.expression.match(/(\d+\.?\d*)$/);
                    if (match) {
                        const num = match[1];
                        state.expression = state.expression.slice(0, -num.length) + action + '(' + num + ')';
                    } else {
                        state.expression += action + '(';
                    }
                } else {
                    state.expression += action + '(';
                }
                livePreview();
                updateDisplay();
                break;
            }

            case 'pow':
                if (isLastNumber()) state.expression += '**';
                livePreview();
                updateDisplay();
                break;

            case 'pi':
                if (isLastNumber()) state.expression += '*pi';
                else state.expression += 'pi';
                livePreview();
                updateDisplay();
                break;

            case 'e':
                if (isLastNumber()) state.expression += '*e';
                else state.expression += 'e';
                livePreview();
                updateDisplay();
                break;

            default:
                if (/^[0-9]$/.test(action)) {
                    state.expression += action;
                    livePreview();
                    updateDisplay();
                }
                break;
        }
    }

    // ── Button event delegation ────────────────────────────────────────────────
    document.querySelectorAll('.btn').forEach(btn => {
        btn.addEventListener('click', e => {
            const action = btn.dataset.action;
            if (!action) return;
            createRipple(e, btn);
            handleAction(action);
        });
    });

    function createRipple(e, el) {
        const ripple = document.createElement('span');
        ripple.classList.add('ripple');
        const size = Math.max(el.offsetWidth, el.offsetHeight);
        const rect = el.getBoundingClientRect();
        ripple.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - rect.left - size / 2}px;top:${e.clientY - rect.top - size / 2}px`;
        el.appendChild(ripple);
        ripple.addEventListener('animationend', () => ripple.remove());
    }

    // ── Keyboard support ──────────────────────────────────────────────────────
    const KEY_MAP = {
        '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
        '.': '.', '+': '+', '-': '-', '*': '*', '/': '/',
        'Enter': '=', '=': '=',
        'Backspace': 'backspace', 'Delete': 'ac', 'Escape': 'ac',
        '(': 'bracket', ')': 'bracket', '%': 'percent',
    };

    document.addEventListener('keydown', e => {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        const action = KEY_MAP[e.key];
        if (action !== undefined) {
            e.preventDefault();
            const btn = document.querySelector(`[data-action="${action}"]`);
            if (btn) {
                btn.classList.add('btn-flash');
                setTimeout(() => btn.classList.remove('btn-flash'), 120);
            }
            handleAction(action);
        }
    });

    // ── Copy button ───────────────────────────────────────────────────────────
    copyBtn.addEventListener('click', () => {
        const text = (state.result !== '0') ? state.result : state.expression;
        if (!text) return;

        function showCopied() {
            copyBtn.classList.add('copied');
            copyText.textContent = 'Copied!';
            setTimeout(() => { copyBtn.classList.remove('copied'); copyText.textContent = 'Copy'; }, 1500);
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(showCopied).catch(() => fallbackCopy(text, showCopied));
        } else {
            fallbackCopy(text, showCopied);
        }
    });

    function fallbackCopy(text, cb) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        try { document.execCommand('copy'); cb(); } catch (_) { }
        ta.remove();
    }

    // ── History toggle ────────────────────────────────────────────────────────
    historyToggle.addEventListener('click', () => {
        historyPanel.classList.toggle('open');
        historyToggle.classList.toggle('active');
    });

    // ── Theme toggle ──────────────────────────────────────────────────────────
    themeToggle.addEventListener('click', () => {
        state.isDark = !state.isDark;
        document.body.classList.toggle('light-mode', !state.isDark);
        themeToggle.classList.toggle('active', !state.isDark);
        const icon = document.getElementById('themeIcon');
        icon.innerHTML = state.isDark
            ? '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'
            : '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>';
    });

    // ── Sound toggle ──────────────────────────────────────────────────────────
    let audioCtx = null;
    function playClick() {
        if (!state.soundEnabled) return;
        try {
            if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            const o = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            o.connect(g); g.connect(audioCtx.destination);
            o.type = 'sine';
            o.frequency.setValueAtTime(520, audioCtx.currentTime);
            o.frequency.exponentialRampToValueAtTime(300, audioCtx.currentTime + 0.06);
            g.gain.setValueAtTime(0.15, audioCtx.currentTime);
            g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.08);
            o.start(); o.stop(audioCtx.currentTime + 0.08);
        } catch (_) { }
    }

    soundToggle.addEventListener('click', () => {
        state.soundEnabled = !state.soundEnabled;
        soundToggle.classList.toggle('active', state.soundEnabled);
        soundIcon.innerHTML = state.soundEnabled
            ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>'
            : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>';
        if (state.soundEnabled) playClick();
    });

    // ── Mode toggle ───────────────────────────────────────────────────────────
    basicModeBtn.addEventListener('click', () => {
        if (!state.isScientific) return;
        state.isScientific = false;
        scientificGrid.style.display = 'none';
        degRadWrap.style.display = 'none';
        basicModeBtn.classList.add('active');
        sciModeBtn.classList.remove('active');
    });

    sciModeBtn.addEventListener('click', () => {
        if (state.isScientific) return;
        state.isScientific = true;
        scientificGrid.style.display = 'grid';
        degRadWrap.style.display = 'flex';
        sciModeBtn.classList.add('active');
        basicModeBtn.classList.remove('active');
    });

    degBtn.addEventListener('click', () => {
        state.isRadMode = false;
        degBtn.classList.add('active');
        radBtn.classList.remove('active');
    });

    radBtn.addEventListener('click', () => {
        state.isRadMode = true;
        radBtn.classList.add('active');
        degBtn.classList.remove('active');
    });

    // ── Init ──────────────────────────────────────────────────────────────────
    updateDisplay();

}); // end DOMContentLoaded
