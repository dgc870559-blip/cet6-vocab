// ===== Shuffle words =====
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}
shuffle(WORDS);

// ===== Speech Synthesis =====
let speaking = false;

function speak(word) {
  if (speaking) {
    window.speechSynthesis.cancel();
    speaking = false;
    document.querySelectorAll('.speak-btn').forEach(b => b.classList.remove('speaking'));
    return;
  }
  const utterance = new SpeechSynthesisUtterance(word);
  utterance.lang = 'en-US';
  utterance.rate = 0.85;
  utterance.pitch = 1;

  // Try to pick an English voice
  const voices = window.speechSynthesis.getVoices();
  const enVoice = voices.find(v => v.lang.startsWith('en')) || voices.find(v => v.lang.startsWith('en-US'));
  if (enVoice) utterance.voice = enVoice;

  const allBtns = document.querySelectorAll('.speak-btn');
  allBtns.forEach(b => b.classList.add('speaking'));

  utterance.onend = () => {
    speaking = false;
    allBtns.forEach(b => b.classList.remove('speaking'));
  };
  utterance.onerror = () => {
    speaking = false;
    allBtns.forEach(b => b.classList.remove('speaking'));
  };

  speaking = true;
  window.speechSynthesis.speak(utterance);
}

function speakCurrentWord() {
  const word = WORDS[currentWordIdx].word;
  speak(word);
}

// ===== State Management =====
const STORAGE_KEY = 'cet6_vocab_state';

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* corrupted data, reset */ }
  return {};
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getWordState(wordIdx) {
  const s = loadState();
  const key = String(wordIdx);
  return s[key] || { status: 'new', interval: 0, ease: 2.5, nextReview: null, reviewedToday: 0 };
}

function updateWordState(wordIdx, updates) {
  const s = loadState();
  const key = String(wordIdx);
  s[key] = { ...getWordState(wordIdx), ...updates };
  saveState(s);
}

// ===== SM-2 Spaced Repetition =====
function sm2Review(wordIdx, score) {
  const ws = getWordState(wordIdx);
  let { interval, ease } = ws;

  if (score < 2) {
    // Failed — reset
    interval = 0;
  } else if (interval === 0) {
    interval = 1;
  } else if (interval === 1) {
    interval = 3;
  } else {
    interval = Math.round(interval * ease);
  }

  // Update ease factor
  ease = Math.max(1.3, ease + (0.1 - (3 - score) * (0.08 + (3 - score) * 0.02)));

  const nextReview = Date.now() + interval * 24 * 60 * 60 * 1000;
  const status = interval >= 21 ? 'mastered' : 'learning';

  updateWordState(wordIdx, {
    interval, ease, nextReview, status,
    reviewedToday: ws.reviewedToday + 1,
    lastScore: score
  });

  return { interval, nextReview, status };
}

// ===== Get today's review queue =====
function getTodayReviews() {
  const now = Date.now();
  const today = new Date().toDateString();
  const reviewList = [];

  WORDS.forEach((_, idx) => {
    const ws = getWordState(idx);
    if (ws.status === 'new') {
      reviewList.push(idx);
    } else if (ws.nextReview && ws.nextReview <= now) {
      reviewList.push(idx);
    }
  });

  // Prioritize overdue items, then new ones
  reviewList.sort((a, b) => {
    const sa = getWordState(a);
    const sb = getWordState(b);
    if (sa.status === 'new' && sb.status !== 'new') return 1;
    if (sb.status === 'new' && sa.status !== 'new') return -1;
    return (sa.nextReview || 0) - (sb.nextReview || 0);
  });

  return reviewList;
}

// ===== Statistics =====
function getStats() {
  let mastered = 0, learning = 0, fresh = 0;
  const todayStr = new Date().toDateString();
  let todayReviewed = 0;

  WORDS.forEach((_, idx) => {
    const ws = getWordState(idx);
    if (ws.status === 'mastered') mastered++;
    else if (ws.status === 'learning') learning++;
    else fresh++;

    // Check if reviewed today
    const lastKey = `lastReviewDate_${idx}`;
    const lastDate = localStorage.getItem(lastKey);
    if (lastDate === todayStr) todayReviewed++;
  });

  return {
    total: WORDS.length,
    mastered,
    learning,
    fresh,
    todayReviewed,
    todayPending: getTodayReviews().length
  };
}

// ===== Navigation =====
let currentWordIdx = 0;

function switchTab(tabName) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));

  const view = document.getElementById('view-' + tabName);
  if (view) view.classList.add('active');

  const tab = document.querySelector(`.tab[data-tab="${tabName}"]`);
  if (tab) tab.classList.add('active');

  if (tabName === 'browse') renderBrowseCard();
  if (tabName === 'review') renderReview();
  if (tabName === 'stats') renderStats();
}

// Tab bar click handlers
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => switchTab(tab.dataset.tab));
});

// ===== Browse Card =====
function renderBrowseCard() {
  const word = WORDS[currentWordIdx];
  const card = document.getElementById('card');
  card.classList.remove('flipped');

  document.getElementById('card-word').textContent = word.word;
  document.getElementById('card-phonetic').textContent = word.phonetic;
  document.getElementById('card-meaning').textContent = word.meaning;
  document.getElementById('card-example').textContent = word.example;
  document.getElementById('card-example-cn').textContent = word.exampleCn;
  const idxText = `${currentWordIdx + 1} / ${WORDS.length}`;
  document.getElementById('card-index').textContent = idxText;
  document.getElementById('card-index-desk').textContent = idxText;
}

document.getElementById('card').addEventListener('click', function() {
  this.classList.toggle('flipped');
});

document.getElementById('btn-prev').addEventListener('click', () => {
  currentWordIdx = (currentWordIdx - 1 + WORDS.length) % WORDS.length;
  renderBrowseCard();
});

document.getElementById('btn-next').addEventListener('click', () => {
  currentWordIdx = (currentWordIdx + 1) % WORDS.length;
  renderBrowseCard();
});

document.getElementById('btn-master').addEventListener('click', () => {
  sm2Review(currentWordIdx, 4);
  currentWordIdx = (currentWordIdx + 1) % WORDS.length;
  renderBrowseCard();
  updateHeaderStats();
});

document.getElementById('btn-forget').addEventListener('click', () => {
  sm2Review(currentWordIdx, 1);
  updateHeaderStats();
});

// Speak buttons
document.getElementById('card-speak').addEventListener('click', (e) => {
  e.stopPropagation();
  speakCurrentWord();
});

document.getElementById('card-speak-back').addEventListener('click', (e) => {
  e.stopPropagation();
  speakCurrentWord();
});

document.getElementById('review-speak').addEventListener('click', (e) => {
  e.stopPropagation();
  const wordIdx = reviewQueue[reviewIdx];
  speak(WORDS[wordIdx].word);
});

document.getElementById('review-speak-back').addEventListener('click', (e) => {
  e.stopPropagation();
  const wordIdx = reviewQueue[reviewIdx];
  speak(WORDS[wordIdx].word);
});

// Desktop browse panel buttons
document.getElementById('btn-prev-desk').addEventListener('click', () => {
  currentWordIdx = (currentWordIdx - 1 + WORDS.length) % WORDS.length;
  renderBrowseCard();
});

document.getElementById('btn-next-desk').addEventListener('click', () => {
  currentWordIdx = (currentWordIdx + 1) % WORDS.length;
  renderBrowseCard();
});

document.getElementById('btn-master-desk').addEventListener('click', () => {
  sm2Review(currentWordIdx, 4);
  currentWordIdx = (currentWordIdx + 1) % WORDS.length;
  renderBrowseCard();
  updateHeaderStats();
});

document.getElementById('btn-forget-desk').addEventListener('click', () => {
  sm2Review(currentWordIdx, 1);
  updateHeaderStats();
});

// Preload voices
window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();

// ===== Quiz =====
let quizState = {
  mode: 'en2cn',
  words: [],
  currentQ: 0,
  score: 0,
  answered: false
};

// Quiz mode toggle
document.querySelectorAll('.quiz-mode .btn-outline').forEach(btn => {
  btn.addEventListener('click', function() {
    document.querySelectorAll('.quiz-mode .btn-outline').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
    quizState.mode = this.dataset.mode;
  });
});

document.getElementById('btn-start-quiz').addEventListener('click', startQuiz);
document.getElementById('btn-retry-quiz').addEventListener('click', startQuiz);

function startQuiz() {
  // Pick 20 random words
  const indices = [];
  while (indices.length < 20) {
    const r = Math.floor(Math.random() * WORDS.length);
    if (!indices.includes(r)) indices.push(r);
  }

  quizState = {
    ...quizState,
    words: indices,
    currentQ: 0,
    score: 0,
    answered: false
  };

  document.getElementById('quiz-setup').classList.add('hidden');
  document.getElementById('quiz-active').classList.remove('hidden');
  document.getElementById('quiz-result').classList.add('hidden');
  document.getElementById('quiz-options').classList.remove('hidden');
  document.getElementById('quiz-question').classList.remove('hidden');
  document.getElementById('quiz-progress-text').classList.remove('hidden');
  document.querySelector('.progress-bar').classList.remove('hidden');

  renderQuizQuestion();
}

function renderQuizQuestion() {
  const wordIdx = quizState.words[quizState.currentQ];
  const correct = WORDS[wordIdx];
  quizState.answered = false;

  // Progress
  document.getElementById('quiz-progress-text').textContent =
    `第 ${quizState.currentQ + 1} / 20 题`;
  document.getElementById('quiz-progress-fill').style.width =
    `${(quizState.currentQ / 20) * 100}%`;

  // Question
  if (quizState.mode === 'en2cn') {
    document.getElementById('quiz-question').textContent = correct.word;
  } else {
    document.getElementById('quiz-question').textContent = correct.meaning;
  }

  // Options: pick 1 correct + 3 random wrong
  const wrongOptions = [];
  while (wrongOptions.length < 3) {
    const r = Math.floor(Math.random() * WORDS.length);
    if (r !== wordIdx && !wrongOptions.includes(r)) {
      wrongOptions.push(r);
    }
  }

  const optionIndices = [wordIdx, ...wrongOptions];
  // Shuffle
  for (let i = optionIndices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [optionIndices[i], optionIndices[j]] = [optionIndices[j], optionIndices[i]];
  }

  const optionsDiv = document.getElementById('quiz-options');
  optionsDiv.innerHTML = '';

  optionIndices.forEach(optIdx => {
    const btn = document.createElement('button');
    btn.className = 'quiz-option';
    if (quizState.mode === 'en2cn') {
      btn.textContent = WORDS[optIdx].meaning;
    } else {
      btn.textContent = WORDS[optIdx].word;
    }
    btn.addEventListener('click', () => handleQuizAnswer(optIdx, btn, wordIdx));
    optionsDiv.appendChild(btn);
  });
}

function handleQuizAnswer(chosenIdx, clickedBtn, correctIdx) {
  if (quizState.answered) return;
  quizState.answered = true;

  const allBtns = document.querySelectorAll('.quiz-option');

  if (chosenIdx === correctIdx) {
    clickedBtn.classList.add('correct');
    quizState.score++;
  } else {
    clickedBtn.classList.add('wrong');
    // Highlight correct
    allBtns.forEach(b => {
      if (!b.classList.contains('wrong')) {
        b.classList.add('correct');
      }
    });
  }

  setTimeout(() => {
    quizState.currentQ++;
    if (quizState.currentQ >= 20) {
      finishQuiz();
    } else {
      renderQuizQuestion();
    }
  }, 800);
}

function finishQuiz() {
  document.getElementById('quiz-options').classList.add('hidden');
  document.getElementById('quiz-question').classList.add('hidden');
  document.getElementById('quiz-progress-text').classList.add('hidden');
  document.querySelector('.progress-bar').classList.add('hidden');
  document.getElementById('quiz-result').classList.remove('hidden');
  document.getElementById('quiz-score').textContent = `${quizState.score} / 20`;

  // Mark quizzed words as learning (score based on result)
  quizState.words.forEach(wIdx => {
    const ws = getWordState(wIdx);
    if (ws.status === 'new') {
      updateWordState(wIdx, { status: 'learning', interval: 0, nextReview: Date.now() });
    }
    const todayStr = new Date().toDateString();
    localStorage.setItem(`lastReviewDate_${wIdx}`, todayStr);
  });

  updateHeaderStats();
}

// ===== Review =====
let reviewQueue = [];
let reviewIdx = 0;

function renderReview() {
  reviewQueue = getTodayReviews();
  reviewIdx = 0;

  if (reviewQueue.length === 0) {
    document.getElementById('review-empty').classList.remove('hidden');
    document.getElementById('review-active').classList.add('hidden');
    return;
  }

  document.getElementById('review-empty').classList.add('hidden');
  document.getElementById('review-active').classList.remove('hidden');
  document.getElementById('review-count').textContent = reviewQueue.length;

  const card = document.getElementById('review-card');
  card.classList.remove('flipped');
  renderReviewCard();
}

function renderReviewCard() {
  if (reviewIdx >= reviewQueue.length) {
    // All done
    document.getElementById('review-count').textContent = '0';
    document.getElementById('review-active').classList.add('hidden');
    document.getElementById('review-empty').classList.remove('hidden');
    document.getElementById('review-empty').innerHTML =
      '<p>复习完成!</p><p>今天干得不错!</p>';
    updateHeaderStats();
    return;
  }

  const wordIdx = reviewQueue[reviewIdx];
  const word = WORDS[wordIdx];

  document.getElementById('review-count').textContent =
    reviewQueue.length - reviewIdx;

  document.getElementById('review-word').textContent = word.word;
  document.getElementById('review-phonetic').textContent = word.phonetic;
  document.getElementById('review-meaning').textContent = word.meaning;
  document.getElementById('review-example').textContent = word.example;
  document.getElementById('review-example-cn').textContent = word.exampleCn;

  const card = document.getElementById('review-card');
  card.classList.remove('flipped');
}

document.getElementById('review-card').addEventListener('click', function() {
  this.classList.toggle('flipped');
});

document.querySelectorAll('.score-btn').forEach(btn => {
  btn.addEventListener('click', function() {
    const score = parseInt(this.dataset.score);
    const wordIdx = reviewQueue[reviewIdx];

    sm2Review(wordIdx, score);

    // Track review date
    const todayStr = new Date().toDateString();
    localStorage.setItem(`lastReviewDate_${wordIdx}`, todayStr);

    reviewIdx++;
    renderReviewCard();
    updateHeaderStats();
  });
});

// ===== Stats =====
function renderStats() {
  const stats = getStats();
  document.getElementById('stat-total').textContent = stats.total;
  document.getElementById('stat-mastered').textContent = stats.mastered;
  document.getElementById('stat-learning').textContent = stats.learning;
  document.getElementById('stat-new').textContent = stats.fresh;
  document.getElementById('stat-today-reviewed').textContent = stats.todayReviewed;
  document.getElementById('stat-today-pending').textContent = stats.todayPending;
}

// ===== Header & Badge =====
function updateHeaderStats() {
  const stats = getStats();
  document.getElementById('today-count').textContent =
    `今日待复习 ${stats.todayPending}`;

  const badge = document.getElementById('review-badge');
  if (stats.todayPending > 0) {
    badge.textContent = stats.todayPending > 99 ? '99+' : stats.todayPending;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

// ===== Keyboard Navigation =====
document.addEventListener('keydown', e => {
  const activeView = document.querySelector('.view.active');
  if (!activeView) return;

  if (activeView.id === 'view-browse') {
    if (e.key === 'ArrowLeft') document.getElementById('btn-prev').click();
    if (e.key === 'ArrowRight') document.getElementById('btn-next').click();
    if (e.key === ' ') { e.preventDefault(); document.getElementById('card').click(); }
  }
});

// ===== Init =====
function init() {
  renderBrowseCard();
  updateHeaderStats();

  // Mark today's date check
  const todayStr = new Date().toDateString();
  const lastOpen = localStorage.getItem('lastOpenDate');
  if (lastOpen !== todayStr) {
    localStorage.setItem('lastOpenDate', todayStr);
  }

  // Register service worker for offline support
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

init();
