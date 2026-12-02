(() => {
  'use strict';

  const DURATION_SECONDS = 60;
  const STORAGE_KEY = 'multiplication_drill_best_v1';

  const DIFFICULTIES = {
    easy: {
      label: '구구단 (1자리 × 1자리)',
      shortLabel: '구구단',
      minA: 2,
      maxA: 9,
      minB: 2,
      maxB: 9,
    },
    medium: {
      label: '두 자리 × 한 자리',
      shortLabel: '중급',
      minA: 11,
      maxA: 29,
      minB: 2,
      maxB: 9,
    },
    hard: {
      label: '암산 마스터',
      shortLabel: '고급',
      minA: 12,
      maxA: 99,
      minB: 2,
      maxB: 19,
    },
  };

  // State
  const state = {
    phase: 'start', // 'start' | 'playing' | 'result'
    difficulty: 'easy',
    autoSubmit: true,
    soundEnabled: true,
    score: 0,
    attempts: 0,
    streak: 0,
    maxStreak: 0,
    currentProblem: null,
    lastProblemKey: '',
    history: [], // { a, b, answer, userAnswer, status: 'correct'|'wrong'|'skipped' }
    historyFilter: 'all',
    endTimeMs: 0,
    rafId: null,
    lastWholeSecond: DURATION_SECONDS,
    bestScores: loadBestScores(),
  };

  // DOM elements
  const els = {
    startScreen: document.getElementById('startScreen'),
    gameScreen: document.getElementById('gameScreen'),
    resultScreen: document.getElementById('resultScreen'),

    soundToggle: document.getElementById('soundToggle'),
    soundIcon: document.getElementById('soundIcon'),

    diffCards: document.querySelectorAll('.diff-card'),
    autoSubmitToggle: document.getElementById('autoSubmitToggle'),
    startBtn: document.getElementById('startBtn'),

    timerStat: document.querySelector('.timer-stat'),
    timerValue: document.getElementById('timerValue'),
    timerBar: document.getElementById('timerBar'),
    scoreValue: document.getElementById('scoreValue'),
    streakValue: document.getElementById('streakValue'),
    currentDiffLabel: document.getElementById('currentDiffLabel'),
    quitBtn: document.getElementById('quitBtn'),

    problemCard: document.getElementById('problemCard'),
    factorA: document.getElementById('factorA'),
    factorB: document.getElementById('factorB'),
    answerForm: document.getElementById('answerForm'),
    answerInput: document.getElementById('answerInput'),
    feedbackBadge: document.getElementById('feedbackBadge'),
    submitBtn: document.getElementById('submitBtn'),
    skipBtn: document.getElementById('skipBtn'),
    numpad: document.querySelector('.numpad'),

    newRecordBadge: document.getElementById('newRecordBadge'),
    resultDiffLabel: document.getElementById('resultDiffLabel'),
    finalScore: document.getElementById('finalScore'),
    resultMessage: document.getElementById('resultMessage'),
    finalAccuracy: document.getElementById('finalAccuracy'),
    finalAvgTime: document.getElementById('finalAvgTime'),
    finalMaxStreak: document.getElementById('finalMaxStreak'),
    finalBestScore: document.getElementById('finalBestScore'),
    historyCount: document.getElementById('historyCount'),
    historyList: document.getElementById('historyList'),
    filterTabs: document.querySelectorAll('.filter-tab'),
    retryBtn: document.getElementById('retryBtn'),
    changeDiffBtn: document.getElementById('changeDiffBtn'),
  };

  // Web Audio sound generator (no external assets)
  let audioCtx = null;

  function playTone(type) {
    if (!state.soundEnabled) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    try {
      if (!audioCtx) {
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === 'correct') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(659.25, now); // E5
        osc.frequency.setValueAtTime(987.77, now + 0.055); // B5
        gain.gain.setValueAtTime(0.045, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (type === 'wrong') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.setValueAtTime(164.81, now + 0.07);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        osc.start(now);
        osc.stop(now + 0.18);
      } else if (type === 'finish') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(523.25, now); // C5
        osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
        osc.frequency.setValueAtTime(783.99, now + 0.16); // G5
        osc.frequency.setValueAtTime(1046.5, now + 0.24); // C6
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.start(now);
        osc.stop(now + 0.43);
      }
    } catch (_) {
      // Ignore audio errors when autoplay policy restricts sound
    }
  }

  function loadBestScores() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          easy: Number(parsed.easy) || 0,
          medium: Number(parsed.medium) || 0,
          hard: Number(parsed.hard) || 0,
        };
      }
    } catch (_) {
      // ignore storage errors
    }
    return { easy: 0, medium: 0, hard: 0 };
  }

  function saveBestScores() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.bestScores));
    } catch (_) {
      // ignore storage errors
    }
  }

  function updateBestScoreLabels() {
    document.querySelectorAll('[data-best]').forEach((el) => {
      const key = el.getAttribute('data-best');
      el.textContent = String(state.bestScores[key] || 0);
    });
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function nextProblem() {
    const cfg = DIFFICULTIES[state.difficulty];
    let a = 0;
    let b = 0;
    let key = '';

    // Avoid immediate duplicate question
    for (let i = 0; i < 6; i++) {
      a = randInt(cfg.minA, cfg.maxA);
      b = randInt(cfg.minB, cfg.maxB);
      // Randomly swap factors on medium/hard so operands feel varied
      if (state.difficulty !== 'easy' && Math.random() < 0.5) {
        [a, b] = [b, a];
      }
      key = `${a}x${b}`;
      if (key !== state.lastProblemKey) break;
    }

    state.lastProblemKey = key;
    state.currentProblem = {
      a,
      b,
      answer: a * b,
    };

    els.factorA.textContent = String(a);
    els.factorB.textContent = String(b);
    els.answerInput.value = '';
    els.answerInput.focus();
  }

  function showScreen(phase) {
    state.phase = phase;
    els.startScreen.hidden = phase !== 'start';
    els.gameScreen.hidden = phase !== 'playing';
    els.resultScreen.hidden = phase !== 'result';
  }

  function flashFeedback(isCorrect) {
    els.problemCard.classList.remove('flash-correct', 'flash-wrong');
    els.feedbackBadge.classList.remove('show', 'correct', 'wrong');

    // Force reflow so rapid consecutive flashes trigger cleanly
    void els.problemCard.offsetWidth;

    if (isCorrect) {
      els.problemCard.classList.add('flash-correct');
      els.feedbackBadge.textContent = '✓';
      els.feedbackBadge.classList.add('show', 'correct');
    } else {
      els.problemCard.classList.add('flash-wrong');
      els.feedbackBadge.textContent = '✕';
      els.feedbackBadge.classList.add('show', 'wrong');
    }

    setTimeout(() => {
      els.problemCard.classList.remove('flash-correct', 'flash-wrong');
      els.feedbackBadge.classList.remove('show');
    }, 260);
  }

  function recordResult(status, userAnswer) {
    const { a, b, answer } = state.currentProblem;
    state.attempts += 1;

    if (status === 'correct') {
      state.score += 1;
      state.streak += 1;
      if (state.streak > state.maxStreak) {
        state.maxStreak = state.streak;
      }
      playTone('correct');
      flashFeedback(true);
    } else {
      state.streak = 0;
      playTone('wrong');
      flashFeedback(false);
    }

    state.history.push({
      a,
      b,
      answer,
      userAnswer,
      status,
    });

    els.scoreValue.textContent = String(state.score);
    els.streakValue.textContent = String(state.streak);
    nextProblem();
  }

  function handleSubmit() {
    if (state.phase !== 'playing' || !state.currentProblem) return;
    const raw = els.answerInput.value.trim();
    if (raw === '') return;

    const numeric = Number(raw);
    if (numeric === state.currentProblem.answer) {
      recordResult('correct', numeric);
    } else {
      recordResult('wrong', numeric);
    }
  }

  function handleSkip() {
    if (state.phase !== 'playing' || !state.currentProblem) return;
    recordResult('skipped', null);
  }

  function startGame() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }

    state.score = 0;
    state.attempts = 0;
    state.streak = 0;
    state.maxStreak = 0;
    state.history = [];
    state.lastProblemKey = '';
    state.lastWholeSecond = DURATION_SECONDS;
    state.endTimeMs = performance.now() + DURATION_SECONDS * 1000;

    els.scoreValue.textContent = '0';
    els.streakValue.textContent = '0';
    els.currentDiffLabel.textContent = DIFFICULTIES[state.difficulty].shortLabel;
    els.timerStat.classList.remove('urgent');
    els.timerBar.classList.remove('urgent');
    els.timerBar.style.width = '100%';
    els.timerValue.innerHTML = `${DURATION_SECONDS.toFixed(1)}<small>초</small>`;

    showScreen('playing');
    nextProblem();

    const tick = (now) => {
      if (state.phase !== 'playing') return;

      const remainingMs = Math.max(0, state.endTimeMs - now);
      const remainingSec = remainingMs / 1000;
      const pct = (remainingMs / (DURATION_SECONDS * 1000)) * 100;

      els.timerValue.innerHTML = `${remainingSec.toFixed(1)}<small>초</small>`;
      els.timerBar.style.width = `${pct}%`;

      if (remainingSec <= 10) {
        els.timerStat.classList.add('urgent');
        els.timerBar.classList.add('urgent');
      }

      if (remainingMs <= 0) {
        finishGame();
        return;
      }

      state.rafId = requestAnimationFrame(tick);
    };

    state.rafId = requestAnimationFrame(tick);
  }

  function finishGame() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }

    playTone('finish');

    const prevBest = state.bestScores[state.difficulty] || 0;
    const isNewRecord = state.score > 0 && state.score > prevBest;
    if (isNewRecord) {
      state.bestScores[state.difficulty] = state.score;
      saveBestScores();
      updateBestScoreLabels();
    }

    const bestNow = state.bestScores[state.difficulty] || 0;
    const accuracy = state.attempts > 0 ? Math.round((state.score / state.attempts) * 100) : 0;
    const avgTime = state.score > 0 ? `${(DURATION_SECONDS / state.score).toFixed(2)}초` : '-';

    els.newRecordBadge.hidden = !isNewRecord;
    els.resultDiffLabel.textContent = `${DIFFICULTIES[state.difficulty].label} · 1분 결과`;
    els.finalScore.textContent = String(state.score);
    els.finalAccuracy.textContent = `${accuracy}%`;
    els.finalAvgTime.textContent = avgTime;
    els.finalMaxStreak.textContent = String(state.maxStreak);
    els.finalBestScore.textContent = `${bestNow}문제`;
    els.resultMessage.textContent = getEncouragementMessage(state.score);

    state.historyFilter = 'all';
    els.filterTabs.forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.filter === 'all');
    });
    renderHistory();

    showScreen('result');
  }

  function getEncouragementMessage(score) {
    if (score >= 45) return '엄청난 연산 속도입니다! 인간 계산기 수준이에요.';
    if (score >= 30) return '정말 빠르고 정확해요! 훌륭한 페이스입니다.';
    if (score >= 15) return '좋아요! 조금만 더 연습하면 30문제도 거뜬해요.';
    if (score >= 1) return '좋은 출발이에요! 한 번 더 도전해 기록을 높여보세요.';
    return '준비되셨다면 다시 한 번 도전해 보세요!';
  }

  function renderHistory() {
    const items =
      state.historyFilter === 'missed'
        ? state.history.filter((item) => item.status !== 'correct')
        : state.history;

    els.historyCount.textContent = String(items.length);
    els.historyList.innerHTML = '';

    if (items.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'history-empty';
      empty.textContent =
        state.historyFilter === 'missed'
          ? '틀리거나 패스한 문제가 없습니다! 완벽해요.'
          : '풀이한 문제가 없습니다.';
      els.historyList.appendChild(empty);
      return;
    }

    items.forEach((item) => {
      const li = document.createElement('li');
      li.className = `history-item ${item.status}`;

      const left = document.createElement('span');
      left.textContent = `${item.a} × ${item.b} = ${item.answer}`;

      const right = document.createElement('strong');
      if (item.status === 'correct') {
        right.textContent = '정답';
      } else if (item.status === 'skipped') {
        right.textContent = '패스';
      } else {
        right.textContent = `입력: ${item.userAnswer}`;
      }

      li.append(left, right);
      els.historyList.appendChild(li);
    });
  }

  // Event Listeners
  els.soundToggle.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    els.soundToggle.setAttribute('aria-pressed', String(state.soundEnabled));
    els.soundIcon.textContent = state.soundEnabled ? '♪ ON' : '♪ OFF';
    if (state.phase === 'playing') {
      els.answerInput.focus();
    }
  });

  els.diffCards.forEach((card) => {
    card.addEventListener('click', () => {
      state.difficulty = card.dataset.diff;
      els.diffCards.forEach((c) => {
        const selected = c === card;
        c.classList.toggle('selected', selected);
        c.setAttribute('aria-checked', String(selected));
      });
    });
  });

  els.autoSubmitToggle.addEventListener('change', (e) => {
    state.autoSubmit = e.target.checked;
  });

  els.startBtn.addEventListener('click', startGame);
  els.retryBtn.addEventListener('click', startGame);

  els.changeDiffBtn.addEventListener('click', () => {
    showScreen('start');
  });

  els.quitBtn.addEventListener('click', () => {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    showScreen('start');
  });

  els.answerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleSubmit();
  });

  els.submitBtn.addEventListener('click', handleSubmit);
  els.skipBtn.addEventListener('click', handleSkip);

  els.answerInput.addEventListener('input', (e) => {
    // Allow digits only
    const digits = e.target.value.replace(/\D+/g, '');
    if (digits !== e.target.value) {
      e.target.value = digits;
    }

    if (
      state.autoSubmit &&
      state.phase === 'playing' &&
      state.currentProblem &&
      digits !== '' &&
      Number(digits) === state.currentProblem.answer
    ) {
      recordResult('correct', Number(digits));
    }
  });

  // Space to skip during active game
  document.addEventListener('keydown', (e) => {
    if (state.phase === 'playing') {
      if (e.code === 'Space') {
        e.preventDefault();
        handleSkip();
      }
      return;
    }

    if (e.key === 'Enter') {
      const active = document.activeElement;
      if (state.phase === 'start' && active !== els.soundToggle) {
        e.preventDefault();
        startGame();
      } else if (
        state.phase === 'result' &&
        active !== els.soundToggle &&
        active !== els.changeDiffBtn &&
        !active?.classList.contains('filter-tab')
      ) {
        e.preventDefault();
        startGame();
      }
    }
  });

  // On-screen numpad
  els.numpad.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || state.phase !== 'playing') return;

    const key = btn.dataset.key;
    const action = btn.dataset.action;

    if (key !== undefined) {
      if (els.answerInput.value.length < 5) {
        els.answerInput.value += key;
        els.answerInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } else if (action === 'backspace') {
      els.answerInput.value = els.answerInput.value.slice(0, -1);
    } else if (action === 'submit') {
      handleSubmit();
    }

    els.answerInput.focus();
  });

  els.filterTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      state.historyFilter = tab.dataset.filter;
      els.filterTabs.forEach((t) => t.classList.toggle('active', t === tab));
      renderHistory();
    });
  });

  // Init
  updateBestScoreLabels();
})();
