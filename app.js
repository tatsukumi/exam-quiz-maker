const MODEL_NAME = "gemini-3.5-flash-lite";
const STORAGE_API_KEY = "exam_maker_gemini_api_key_v1";
const STORAGE_BEST_SCORE = "exam_maker_best_score_v1";

const state = {
  apiKey: "",
  materials: "",
  pdfFiles: [], // [{ name, mimeType, base64 }]
  format: "",
  totalQuestions: 5,
  difficulty: "",
  currentQuestion: 1,
  currentQuestionText: "",
  pendingNextQuestion: "",
  pendingSummary: "",
  history: [],
  // 選手権モード
  mode: "normal", // "normal" | "championship"
  timeLimitSec: 60,
  score: 0,
  combo: 0,
  maxCombo: 0,
  correctCount: 0,
  timerId: null,
  questionStartedAt: 0,
  remainingSec: 0,
  timedOut: false,
  sessionStartedAt: 0,
  bestScoreChecked: false,
};

const els = {
  setupSection: document.getElementById("setup-section"),
  quizSection: document.getElementById("quiz-section"),
  summarySection: document.getElementById("summary-section"),
  apiKey: document.getElementById("api-key"),
  modeSelect: document.getElementById("mode-select"),
  timeLimitGroup: document.getElementById("time-limit-group"),
  timeLimitSelect: document.getElementById("time-limit-select"),
  formatSelect: document.getElementById("format-select"),
  questionCount: document.getElementById("question-count"),
  difficultySelect: document.getElementById("difficulty-select"),
  fileInput: document.getElementById("file-input"),
  clearFileBtn: document.getElementById("clear-file-btn"),
  materialsText: document.getElementById("materials-text"),
  startBtn: document.getElementById("start-btn"),
  setupStatus: document.getElementById("setup-status"),
  fileStatus: document.getElementById("file-status"),
  progressLabel: document.getElementById("progress-label"),
  resetBtn: document.getElementById("reset-btn"),
  scoreboard: document.getElementById("scoreboard"),
  scoreValue: document.getElementById("score-value"),
  comboValue: document.getElementById("combo-value"),
  timerValue: document.getElementById("timer-value"),
  timerBarWrap: document.getElementById("timer-bar-wrap"),
  timerBar: document.getElementById("timer-bar"),
  questionPhase: document.getElementById("question-phase"),
  feedbackPhase: document.getElementById("feedback-phase"),
  feedbackContent: document.getElementById("feedback-content"),
  scoreFeedback: document.getElementById("score-feedback"),
  questionReviewBox: document.getElementById("question-review-box"),
  reviewUserAnswer: document.getElementById("review-user-answer"),
  reviewQuestionContent: document.getElementById("review-question-content"),
  questionContent: document.getElementById("question-content"),
  mcqChoices: document.getElementById("mcq-choices"),
  textAnswerField: document.getElementById("text-answer-field"),
  answerInput: document.getElementById("answer-input"),
  submitAnswerBtn: document.getElementById("submit-answer-btn"),
  passBtn: document.getElementById("pass-btn"),
  nextQuestionBtn: document.getElementById("next-question-btn"),
  quizStatus: document.getElementById("quiz-status"),
  summaryContent: document.getElementById("summary-content"),
  resultStats: document.getElementById("result-stats"),
  retryWrongBtn: document.getElementById("retry-wrong-btn"),
  weaknessReviewBtn: document.getElementById("weakness-review-btn"),
  restartSameBtn: document.getElementById("restart-same-btn"),
  backToSetupBtn: document.getElementById("back-to-setup-btn"),
  summaryStatus: document.getElementById("summary-status"),
};

function isChampionship() {
  return state.mode === "championship";
}

function injectMathStyles() {
  if (document.getElementById("exam-math-styles")) return;
  const style = document.createElement("style");
  style.id = "exam-math-styles";
  style.textContent = `
    .math-op-right {
      display: inline-flex;
      align-items: center;
      vertical-align: middle;
      margin: 0 0.18em;
      line-height: 1;
    }
    .math-op-sym {
      font-size: 1.38em;
      line-height: 1;
    }
    .math-op-bounds {
      display: inline-flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: flex-start;
      margin-left: 0.08em;
      min-height: 1.55em;
      line-height: 1;
    }
    .math-op-sup {
      font-size: 0.68em;
      line-height: 1.05;
      transform: translateY(-0.08em);
    }
    .math-op-sub {
      font-size: 0.68em;
      line-height: 1.05;
      transform: translateY(0.08em);
    }
    .math-bracket-bounds {
      display: inline-flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: flex-start;
      vertical-align: middle;
      margin-left: 0.06em;
      margin-right: 0.14em;
      min-height: 1.5em;
      line-height: 1;
    }
  `;
  document.head.appendChild(style);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadSavedApiKey() {
  try {
    return (localStorage.getItem(STORAGE_API_KEY) || "").trim();
  } catch {
    return "";
  }
}

function saveApiKey(key) {
  try {
    const trimmed = String(key || "").trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_API_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_API_KEY);
    }
  } catch {
    // ストレージ制限時は無視
  }
}

function loadBestScore() {
  try {
    const value = Number(localStorage.getItem(STORAGE_BEST_SCORE));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score) {
  try {
    localStorage.setItem(STORAGE_BEST_SCORE, String(score));
  } catch {
    // ストレージ制限時は無視
  }
}

function setupApiKeyAutoMode() {
  const savedKey = loadSavedApiKey();
  state.apiKey = savedKey;

  if (!els.apiKey) return;

  if (savedKey) {
    els.apiKey.value = savedKey;
  }

  const wrapper =
    els.apiKey.closest(".form-group, .field, .input-group, p, div") || els.apiKey;
  if (wrapper && wrapper !== els.setupSection) {
    wrapper.classList.add("hidden");
  } else {
    els.apiKey.classList.add("hidden");
  }

  const toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.id = "toggle-api-key-btn";
  toggleBtn.textContent = savedKey ? "APIキーを変更" : "APIキーを設定";
  toggleBtn.className = "api-key-toggle-btn";

  toggleBtn.addEventListener("click", () => {
    const isHidden = wrapper.classList.contains("hidden");
    if (isHidden) {
      wrapper.classList.remove("hidden");
      els.apiKey.value = loadSavedApiKey();
      els.apiKey.focus();
      toggleBtn.textContent = "APIキーを保存して隠す";
    } else {
      const nextKey = els.apiKey.value.trim();
      saveApiKey(nextKey);
      state.apiKey = nextKey;
      wrapper.classList.add("hidden");
      toggleBtn.textContent = nextKey ? "APIキーを変更" : "APIキーを設定";
      els.setupStatus.textContent = nextKey
        ? "APIキーを保存しました（次回から自動入力されます）。"
        : "APIキーを削除しました。";
    }
  });

  els.apiKey.addEventListener("input", () => {
    const nextKey = els.apiKey.value.trim();
    saveApiKey(nextKey);
    state.apiKey = nextKey;
    toggleBtn.textContent = nextKey ? "APIキーを変更" : "APIキーを設定";
  });

  if (wrapper && wrapper.parentNode) {
    wrapper.parentNode.insertBefore(toggleBtn, wrapper);
  }
}

function setupModeSelect() {
  if (!els.modeSelect || !els.timeLimitGroup) return;
  const sync = () => {
    els.timeLimitGroup.classList.toggle(
      "hidden",
      els.modeSelect.value !== "championship"
    );
  };
  els.modeSelect.addEventListener("change", sync);
  sync();
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("ファイルの読み込みに失敗しました。"));
    reader.readAsDataURL(file);
  });
}

function formatMathText(text) {
  if (!text) return "";
  return String(text)
    .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
    .replace(/\$([^$\n]+)\$/g, "$1")
    .replace(/\\times/g, "×")
    .replace(/\\div/g, "÷")
    .replace(/\\cdot/g, "·")
    .replace(/\\pm/g, "±")
    .replace(/\\neq/g, "≠")
    .replace(/\\leq/g, "≤")
    .replace(/\\geq/g, "≥")
    .replace(/\\infty/g, "∞")
    .replace(/\\int/g, "∫")
    .replace(/\\sum/g, "∑")
    .replace(/\\log/g, "log")
    .replace(/\\ln/g, "ln")
    .replace(/\\sqrt\{([^}]+)\}/g, "√($1)")
    .replace(/\\sqrt/g, "√")
    .replace(/\s*の2乗/g, "²")
    .replace(/\s*の3乗/g, "³")
    .replace(/\^2\b/g, "²")
    .replace(/\^3\b/g, "³");
}

function buildStackedOperatorHtml(symbol, upperText, lowerText) {
  const upperHtml = upperText
    ? `<span class="math-op-sup">${escapeHtml(upperText.trim())}</span>`
    : `<span class="math-op-sup">&nbsp;</span>`;
  const lowerHtml = lowerText
    ? `<span class="math-op-sub">${escapeHtml(lowerText.trim())}</span>`
    : `<span class="math-op-sub">&nbsp;</span>`;
  return `<span class="math-op-right"><span class="math-op-sym">${escapeHtml(symbol)}</span><span class="math-op-bounds">${upperHtml}${lowerHtml}</span></span>`;
}

function buildBracketBoundsHtml(upperText, lowerText) {
  const upperHtml = upperText
    ? `<span class="math-op-sup">${escapeHtml(upperText.trim())}</span>`
    : `<span class="math-op-sup">&nbsp;</span>`;
  const lowerHtml = lowerText
    ? `<span class="math-op-sub">${escapeHtml(lowerText.trim())}</span>`
    : `<span class="math-op-sub">&nbsp;</span>`;
  return `]<span class="math-bracket-bounds">${upperHtml}${lowerHtml}</span>`;
}

function renderMathHtml(text) {
  const normalized = formatMathText(text);
  if (!normalized) return "";

  const tokens = [];
  const stash = (html) => {
    const token = `@@MATHTOKEN${tokens.length}@@`;
    tokens.push(html);
    return token;
  };

  let working = normalized;

  working = working.replace(
    /∫\s*[\(\[]\s*([^→,\]]+?)\s*(?:→|,|〜|~)\s*([^\)\]]+?)\s*[\)\]]/g,
    (_, lower, upper) => stash(buildStackedOperatorHtml("∫", upper, lower))
  );

  working = working.replace(
    /∑\s*[\(\[]\s*([^→,.\]]+?)\s*(?:→|,|\.\.|〜|~)\s*([^\)\]]+?)\s*[\)\]]/g,
    (_, lower, upper) => stash(buildStackedOperatorHtml("∑", upper, lower))
  );

  working = working.replace(
    /\]\s*[\(\[]\s*([^→,\]]+?)\s*(?:→|,|〜|~)\s*([^\)\]]+?)\s*[\)\]]/g,
    (_, lower, upper) => stash(buildBracketBoundsHtml(upper, lower))
  );

  let html = escapeHtml(working).replace(/\r?\n/g, "<br>");
  tokens.forEach((snippet, idx) => {
    html = html.replace(`@@MATHTOKEN${idx}@@`, snippet);
  });
  return html;
}

function setMathContent(el, text) {
  if (!el) return;
  el.innerHTML = renderMathHtml(text);
}

// ---- 選手権モード：スコア・コンボ・タイマー ----

function comboMultiplier(combo) {
  if (combo >= 5) return 2.0;
  if (combo >= 3) return 1.5;
  if (combo >= 2) return 1.2;
  return 1.0;
}

// FEEDBACK内の判定文から正誤を読み取る。"incorrect" | "partial" | "pass" | "correct" | "unknown"
function parseVerdict(feedback) {
  const text = String(feedback || "");
  const match = text.match(/判定[：:\s]*([^\n]+)/);
  const target = match ? match[1] : text.slice(0, 200);
  // 「不正解」は「正解」を含むので先に判定する
  if (/不正解/.test(target)) return "incorrect";
  if (/惜しい|部分点/.test(target)) return "partial";
  if (/パス/.test(target)) return "pass";
  if (/正解/.test(target)) return "correct";
  return "unknown";
}

function updateScoreboard() {
  if (!els.scoreboard) return;
  els.scoreboard.classList.toggle("hidden", !isChampionship());
  if (els.timerBarWrap) {
    els.timerBarWrap.classList.toggle(
      "hidden",
      !isChampionship() || state.timeLimitSec <= 0
    );
  }
  if (els.scoreValue) els.scoreValue.textContent = String(state.score);
  if (els.comboValue) {
    els.comboValue.textContent =
      state.combo > 0 ? `${state.combo}（×${comboMultiplier(state.combo).toFixed(1)}）` : "0";
  }
  updateTimerDisplay();
}

function updateTimerDisplay() {
  if (!els.timerValue) return;
  els.timerValue.classList.remove("timer-warning", "timer-expired");
  const setBar = (ratio, expired) => {
    if (!els.timerBar) return;
    els.timerBar.style.width = `${Math.max(0, Math.min(100, ratio * 100))}%`;
    els.timerBar.classList.toggle("timer-bar-expired", !!expired);
    els.timerBar.classList.toggle(
      "timer-bar-warning",
      !expired && state.remainingSec <= 10
    );
  };
  if (!isChampionship() || state.timeLimitSec <= 0) {
    els.timerValue.textContent = "なし";
    setBar(0, false);
    return;
  }
  if (state.timedOut) {
    els.timerValue.textContent = "時間切れ（回答できます）";
    els.timerValue.classList.add("timer-expired");
    setBar(0, true);
    return;
  }
  const sec = Math.max(0, Math.ceil(state.remainingSec));
  els.timerValue.textContent = `${sec}秒`;
  if (sec <= 10) els.timerValue.classList.add("timer-warning");
  setBar(state.remainingSec / state.timeLimitSec, false);
}

function stopTimer() {
  if (state.timerId !== null) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function startTimer() {
  stopTimer();
  state.timedOut = false;
  state.questionStartedAt = Date.now();
  state.remainingSec = state.timeLimitSec;
  updateTimerDisplay();
  if (!isChampionship() || state.timeLimitSec <= 0) return;
  state.timerId = setInterval(() => {
    const elapsed = (Date.now() - state.questionStartedAt) / 1000;
    state.remainingSec = state.timeLimitSec - elapsed;
    if (state.remainingSec <= 0) {
      state.remainingSec = 0;
      state.timedOut = true;
      stopTimer();
      // 時間切れでも答えは見せず、自動で次へ進まない。回答はそのまま可能。
      els.quizStatus.textContent =
        "時間切れです（時間ボーナスはなくなります）。答えは表示されません。そのまま回答してください。";
    }
    updateTimerDisplay();
  }, 250);
}

function resetChampionshipState() {
  stopTimer();
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.correctCount = 0;
  state.timedOut = false;
  state.remainingSec = state.timeLimitSec;
  state.sessionStartedAt = Date.now();
  state.bestScoreChecked = false;
  updateScoreboard();
}

// 判定に応じてスコア・コンボを更新し、表示用メッセージを返す
function applyScore(verdict) {
  if (!isChampionship()) return "";
  let points = 0;
  let message = "";
  const timeBonus =
    state.timeLimitSec > 0 && !state.timedOut
      ? Math.floor(Math.max(0, state.remainingSec)) * 2
      : 0;
  if (verdict === "correct") {
    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.correctCount += 1;
    const multiplier = comboMultiplier(state.combo);
    points = Math.round((100 + timeBonus) * multiplier);
    message = `正解！ +${points}点（基本100点＋時間ボーナス${timeBonus}点）×コンボ倍率${multiplier.toFixed(1)}`;
  } else if (verdict === "partial") {
    state.combo = 0;
    points = Math.round((50 + timeBonus / 2) * 1.0);
    message = `惜しい！ +${points}点（部分点）`;
  } else {
    state.combo = 0;
    points = 0;
    message = verdict === "pass" ? "パス（+0点）" : "不正解（+0点）";
  }
  state.score += points;
  updateScoreboard();
  return message;
}

function rankForAccuracy(accuracy) {
  if (accuracy >= 0.9) return "S";
  if (accuracy >= 0.75) return "A";
  if (accuracy >= 0.6) return "B";
  return "C";
}

function wrongHistoryItems() {
  return state.history.filter((item) => item.verdict !== "correct");
}

function renderResultStats() {
  if (!els.resultStats) return;
  const total = state.history.length;
  if (!total) {
    els.resultStats.classList.add("hidden");
    els.resultStats.innerHTML = "";
    return;
  }
  const accuracy = state.correctCount / total;
  const accuracyPct = Math.round(accuracy * 100);
  const elapsedSec = Math.max(
    0,
    Math.round((Date.now() - state.sessionStartedAt) / 1000)
  );
  const elapsedLabel =
    elapsedSec >= 60
      ? `${Math.floor(elapsedSec / 60)}分${elapsedSec % 60}秒`
      : `${elapsedSec}秒`;

  let bestLine = "";
  if (isChampionship() && !state.bestScoreChecked) {
    state.bestScoreChecked = true;
    const previousBest = loadBestScore();
    if (state.score > previousBest) {
      saveBestScore(state.score);
      bestLine =
        previousBest > 0
          ? `自己ベスト更新！（これまで ${previousBest}点 → ${state.score}点）`
          : `自己ベストを記録しました（${state.score}点）`;
    } else {
      bestLine = `最高スコア：${previousBest}点`;
    }
  } else if (isChampionship()) {
    bestLine = `最高スコア：${loadBestScore()}点`;
  }

  const rank = rankForAccuracy(accuracy);
  els.resultStats.innerHTML = isChampionship()
    ? `<div class="rank">ランク ${rank}</div>
       <p class="stats-line">スコア ${state.score}点 ／ 正答率 ${accuracyPct}%（${state.correctCount}/${total}問）</p>
       <p class="stats-line">最大コンボ ${state.maxCombo} ／ かかった時間 ${elapsedLabel}</p>
       ${bestLine ? `<p class="best-line">${escapeHtml(bestLine)}</p>` : ""}`
    : `<p class="stats-line">正答率 ${accuracyPct}%（${state.correctCount}/${total}問）／ かかった時間 ${elapsedLabel}</p>`;
  els.resultStats.classList.remove("hidden");

  if (els.retryWrongBtn) {
    const wrongCount = wrongHistoryItems().length;
    els.retryWrongBtn.classList.toggle("hidden", wrongCount === 0);
    els.retryWrongBtn.textContent = `間違えた問題だけ再挑戦（${wrongCount}問）`;
  }
}

async function callGemini(systemInstruction, userPrompt, includePdf = false) {
  const activeKey = (state.apiKey || loadSavedApiKey() || "").trim();
  if (!activeKey) {
    throw new Error("APIキーが未設定です。「APIキーを設定」から入力してください。");
  }
  state.apiKey = activeKey;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent?key=${encodeURIComponent(activeKey)}`;

  const parts = [];
  if (includePdf && Array.isArray(state.pdfFiles) && state.pdfFiles.length > 0) {
    for (const pdf of state.pdfFiles) {
      parts.push({
        inline_data: {
          mime_type: pdf.mimeType,
          data: pdf.base64,
        },
      });
    }
  }
  parts.push({ text: userPrompt });

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: "user",
          parts,
        },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`APIエラー (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("モデルからの応答が空でした。");
  }
  return text.trim();
}

function getBaseSystemInstruction() {
  return `
あなたは大学の単位認定試験対策に特化した優秀な講師です。
提供された講義資料や過去問情報をもとに、1問ずつの小テスト出題・採点・解説を行ってください。

基本ルール：
- 出題傾向の分析や前置きは不要。指定されたタグの中身のみを簡潔に出力すること。
- 数式や四則演算・対数・積分・総和は「$」や「\\times」「\\div」「\\int」「\\sum」「\\log」などのLaTeX記法を使わず、「×」「÷」「−」「∫」「∑」「log」「ln」「²」「³」などの通常表記で書くこと。
- 定積分の区間は「∫(0→2) (3x² − 4x + 1) dx」のように下端→上端の形で書き、原始関数の角括弧の区間も「[...](0→4)」のように下端→上端の形で書くこと。
- シグマの範囲は「∑(k=1→n) k(k+1)」のように下側→上側の形で書くこと。
- 対数は「log_2(8)」や「ln(x)」のように分かりやすく表すこと。
- 4択問題を出題する場合は、各選択肢を独立した行で「1. 〜」「2. 〜」「3. 〜」「4. 〜」（または「A. 〜」〜「D. 〜」）のように明確に並べること。同じ選択肢リストを重複して出力しないこと。
- 4択問題の誤答候補は甘くしないこと。明らかに違う選択肢や、資料と無関係な用語・数値は並べない。誤答は資料内に出てくる近い用語・数値・単位や、よくある勘違い・計算ミスから作り、正解と単位・形式・桁数・長さをそろえること。覚えていないと消去法だけでは解けない問題にし、正解は必ず1つだけにすること。正解の位置は問題ごとにばらつかせること。
- 資料外の知識を補足する場合は「※資料外補足」と明示すること。
- 計算問題や数式では、立式・変形・単位・ひっかけポイントをわかりやすく示すこと。
`.trim();
}

function extractTag(text, tagName) {
  const closedRegex = new RegExp(`<${tagName}>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const closedMatch = text.match(closedRegex);
  if (closedMatch) {
    return closedMatch[1].trim();
  }

  const openRegex = new RegExp(`<${tagName}>([\\s\\S]*)`, "i");
  const openMatch = text.match(openRegex);
  if (!openMatch) return "";

  return openMatch[1]
    .replace(/<(?:FEEDBACK|NEXT_QUESTION|SUMMARY|QUESTION)[\s\S]*$/i, "")
    .trim();
}

function parseMcqChoices(questionText) {
  const lines = questionText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const patterns = [
    /^(?:[1-4])[.)．:：]\s*(.+)$/,
    /^(?:[①②③④])[.．:：\s]*\s*(.+)$/,
    /^(?:[A-Da-d])[.)．:：]\s*(.+)$/,
    /^(?:[ア-エ])[.)．:：]\s*(.+)$/,
  ];

  for (const regex of patterns) {
    const matched = [];
    for (const line of lines) {
      const m = line.match(regex);
      if (m) {
        matched.push({
          rawLine: line,
          label: line.slice(0, 1).toUpperCase(),
          text: m[1].trim(),
        });
      }
    }
    if (matched.length >= 4) {
      return matched.slice(0, 4);
    }
  }

  return [];
}

function renderAnswerUI(questionText) {
  const choices = parseMcqChoices(questionText);
  els.mcqChoices.innerHTML = "";

  if (choices.length === 4) {
    choices.forEach((choice, idx) => {
      const cleanText = formatMathText(choice.text);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "choice-btn";
      btn.innerHTML = `${idx + 1}. ${renderMathHtml(cleanText)}`;
      btn.addEventListener("click", () => {
        submitAnswer(`${idx + 1}. ${cleanText}`);
      });
      els.mcqChoices.appendChild(btn);
    });

    els.mcqChoices.classList.remove("hidden");
    els.textAnswerField.classList.add("hidden");
    els.submitAnswerBtn.classList.add("hidden");
  } else {
    els.mcqChoices.classList.add("hidden");
    els.textAnswerField.classList.remove("hidden");
    els.submitAnswerBtn.classList.remove("hidden");
  }
}

function setAnswerButtonsDisabled(disabled) {
  els.submitAnswerBtn.disabled = disabled;
  els.passBtn.disabled = disabled;
  const choiceButtons = els.mcqChoices.querySelectorAll("button");
  choiceButtons.forEach((btn) => {
    btn.disabled = disabled;
  });
}

function showQuestionPhase(questionText) {
  const formattedQuestion = formatMathText(questionText);
  state.currentQuestionText = formattedQuestion;
  els.progressLabel.textContent = `第${state.currentQuestion}問 / 全${state.totalQuestions}問`;
  setMathContent(els.questionContent, formattedQuestion);
  els.answerInput.value = "";
  els.quizStatus.textContent = "";
  if (els.questionReviewBox) {
    els.questionReviewBox.open = false;
  }
  setAnswerButtonsDisabled(false);
  renderAnswerUI(formattedQuestion);
  els.feedbackPhase.classList.add("hidden");
  els.questionPhase.classList.remove("hidden");
  updateScoreboard();
  startTimer();
}

function setSummaryButtonsDisabled(disabled) {
  els.weaknessReviewBtn.disabled = disabled;
  els.restartSameBtn.disabled = disabled;
  els.backToSetupBtn.disabled = disabled;
  if (els.retryWrongBtn) els.retryWrongBtn.disabled = disabled;
}

function getPdfSummaryLabel() {
  if (!state.pdfFiles.length) return "（添付PDF資料を参照）";
  const names = state.pdfFiles.map((f) => f.name).join("、");
  return `（添付PDF資料: ${names}）`;
}

async function startSession() {
  if (els.setupStatus) els.setupStatus.textContent = "開始しています...";
  if (!els.materialsText || !els.formatSelect || !els.questionCount || !els.difficultySelect) {
    if (els.setupStatus) {
      els.setupStatus.textContent =
        "画面の要素が読み込めていません。index.html・app.js・style.css が同じフォルダにあるか確認してください。";
    }
    return;
  }
  const inputKey = els.apiKey ? els.apiKey.value.trim() : "";
  const apiKey = inputKey || loadSavedApiKey();
  const materials = els.materialsText.value.trim();

  if (!apiKey) {
    els.setupStatus.textContent = "APIキーが未設定です。「APIキーを設定」から入力してください。";
    return;
  }
  if (!materials && state.pdfFiles.length === 0) {
    els.setupStatus.textContent = "PDFファイルを選ぶか、講義スライド・過去問のテキストを入力してください。";
    return;
  }

  saveApiKey(apiKey);
  state.apiKey = apiKey;
  if (els.apiKey && els.apiKey.value !== apiKey) {
    els.apiKey.value = apiKey;
  }
  state.materials = materials;
  state.mode = els.modeSelect ? els.modeSelect.value : "normal";
  state.timeLimitSec = els.timeLimitSelect ? Number(els.timeLimitSelect.value) : 0;
  state.format = els.formatSelect.value;
  state.totalQuestions = Number(els.questionCount.value);
  state.difficulty = els.difficultySelect.value;
  state.currentQuestion = 1;
  state.pendingNextQuestion = "";
  state.pendingSummary = "";
  state.history = [];
  resetChampionshipState();

  els.startBtn.disabled = true;
  els.setupStatus.textContent = "第1問を作成中...";

  const prompt = `
添付されたPDF資料（${state.pdfFiles.length}件）および以下のテキスト情報をもとに、「第1問 / 全${state.totalQuestions}問」を1問だけ作成してください。出題傾向の分析は不要です。

【条件】
- 出題形式：${state.format}
- 難易度：${state.difficulty}
- 数式・四則演算・対数・積分・総和はLaTeX記法を使わず、「×」「÷」「∫(下端→上端)」「[...](下端→上端)」「∑(下側→上側)」「log」「ln」「²」「³」などの通常表記で書くこと。
- 4択の場合は誤答候補を甘くしないこと。資料内の近い用語・数値やよくある勘違いから誤答を作り、正解と単位・形式・桁数をそろえ、覚えていないと消去法だけでは解けない問題にすること。

【出力フォーマット】
<QUESTION>
（対象単元・推定難易度を明記し、第1問を1問だけ出題。4択の場合は1.〜4.を各行に1回だけ明記）
</QUESTION>

【補足テキスト資料】
${state.materials || getPdfSummaryLabel()}
`.trim();

  try {
    const raw = await callGemini(getBaseSystemInstruction(), prompt, true);
    const question = extractTag(raw, "QUESTION") || raw;

    els.setupSection.classList.add("hidden");
    els.summarySection.classList.add("hidden");
    els.quizSection.classList.remove("hidden");
    showQuestionPhase(question);
  } catch (err) {
    els.setupStatus.textContent = err.message;
  } finally {
    els.startBtn.disabled = false;
  }
}

async function submitAnswer(userAnswer) {
  const isLastQuestion = state.currentQuestion >= state.totalQuestions;
  // 回答した時点でタイマーを止め、残り時間を確定させる
  stopTimer();
  if (isChampionship() && state.timeLimitSec > 0 && !state.timedOut) {
    const elapsed = (Date.now() - state.questionStartedAt) / 1000;
    state.remainingSec = Math.max(0, state.timeLimitSec - elapsed);
    if (state.remainingSec <= 0) state.timedOut = true;
  }

  setAnswerButtonsDisabled(true);
  els.quizStatus.textContent = isLastQuestion
    ? "最終問題を採点し、総括を作成中..."
    : "採点・解説を作成中...";

  const historySummary = state.history
    .map((item, idx) => `第${idx + 1}問の回答: ${item.answer}`)
    .join("\n");

  const prompt = `
【補足テキスト資料】
${state.materials || getPdfSummaryLabel()}

【テスト設定】
- 出題形式：${state.format}
- 難易度：${state.difficulty}
- 進行状況：第${state.currentQuestion}問 / 全${state.totalQuestions}問

【これまでの回答履歴】
${historySummary || "なし"}

【今回の問題】
${state.currentQuestionText}

【ユーザーの回答】
${userAnswer}

以下の指示に従って簡潔に出力してください。数式・四則演算・対数・積分・総和はLaTeX記法（「$」「\\times」「\\div」「\\int」「\\sum」「\\log」など）を使わず、「×」「÷」「∫(下端→上端)」「[...](下端→上端)」「∑(下側→上側)」「log」「ln」「²」「³」などの通常表記で書いてください。
1. <FEEDBACK> タグ内に、採点・解説を書いてください。
   - 判定（正解 / 不正解 / 惜しい（部分点） / パス）は必ず1行目に「判定：正解」のように明記すること
   - 解説（結論と理由、計算問題なら途中式・単位も明記）
   - ひっかけ注意（1〜2行）
${
  isLastQuestion
    ? `2. 今回は最終問題なので、続けて <SUMMARY> タグ内にセッション総括を書いてください。
   - 正答率と、間違えた・パスした問題の単元一覧
   - 優先して見直すべき復習ポイント（3点以内）`
    : `2. 続けて <NEXT_QUESTION> タグ内に「第${state.currentQuestion + 1}問 / 全${state.totalQuestions}問」を1問だけ出題してください（これまでの問題と単元や切り口が被りすぎないようにすること。4択の場合は1.〜4.を各行に1回だけ明記し、誤答候補は資料内の近い用語・数値やよくある勘違いから作って甘くしないこと）。`
}
`.trim();

  try {
    const raw = await callGemini(getBaseSystemInstruction(), prompt, false);
    const feedback = formatMathText(extractTag(raw, "FEEDBACK") || raw);
    const verdict = parseVerdict(feedback);
    const scoreMessage = applyScore(verdict);
    if (!isChampionship() && verdict === "correct") {
      state.correctCount += 1;
    }

    state.history.push({
      question: state.currentQuestionText,
      answer: userAnswer,
      feedback,
      verdict,
    });

    if (els.scoreFeedback) {
      els.scoreFeedback.textContent = scoreMessage;
      els.scoreFeedback.classList.toggle("hidden", !scoreMessage);
    }
    setMathContent(els.feedbackContent, feedback);

    if (isLastQuestion) {
      state.pendingSummary = formatMathText(extractTag(raw, "SUMMARY") || raw);
      state.pendingNextQuestion = "";
      els.nextQuestionBtn.textContent = "総括を見る";
    } else {
      const extractedNext = extractTag(raw, "NEXT_QUESTION");
      if (extractedNext) {
        state.pendingNextQuestion = formatMathText(extractedNext);
      } else {
        const afterFeedback = raw.replace(/<FEEDBACK>[\s\S]*?(?:<\/FEEDBACK>|$)/i, "").trim();
        state.pendingNextQuestion = formatMathText(afterFeedback || raw);
      }
      state.pendingSummary = "";
      els.nextQuestionBtn.textContent = "次の問題へ進む";
    }

    if (els.reviewUserAnswer) {
      setMathContent(els.reviewUserAnswer, userAnswer);
    }
    if (els.reviewQuestionContent) {
      setMathContent(els.reviewQuestionContent, state.currentQuestionText);
    }
    if (els.questionReviewBox) {
      els.questionReviewBox.open = false;
    }

    els.quizStatus.textContent = "";
    els.questionPhase.classList.add("hidden");
    els.feedbackPhase.classList.remove("hidden");
    updateScoreboard();
  } catch (err) {
    els.quizStatus.textContent = err.message;
    // 採点に失敗した場合はタイマーを再開して回答し直せるようにする
    if (isChampionship() && state.timeLimitSec > 0 && !state.timedOut) {
      state.questionStartedAt = Date.now() - (state.timeLimitSec - state.remainingSec) * 1000;
      startTimerFromRemaining();
    }
  } finally {
    setAnswerButtonsDisabled(false);
  }
}

function startTimerFromRemaining() {
  stopTimer();
  updateTimerDisplay();
  if (!isChampionship() || state.timeLimitSec <= 0) return;
  state.timerId = setInterval(() => {
    const elapsed = (Date.now() - state.questionStartedAt) / 1000;
    state.remainingSec = state.timeLimitSec - elapsed;
    if (state.remainingSec <= 0) {
      state.remainingSec = 0;
      state.timedOut = true;
      stopTimer();
      els.quizStatus.textContent =
        "時間切れです（時間ボーナスはなくなります）。答えは表示されません。そのまま回答してください。";
    }
    updateTimerDisplay();
  }, 250);
}

function handleAnswerSubmit() {
  const userAnswer = els.answerInput.value.trim();
  if (!userAnswer) {
    els.quizStatus.textContent = "回答を入力するか、「パス」ボタンを押してください。";
    return;
  }
  submitAnswer(userAnswer);
}

function handlePass() {
  submitAnswer("パス");
}

function handleNextStep() {
  if (state.currentQuestion >= state.totalQuestions) {
    stopTimer();
    setMathContent(els.summaryContent, state.pendingSummary);
    renderResultStats();
    els.summaryStatus.textContent = "";
    setSummaryButtonsDisabled(false);
    els.quizSection.classList.add("hidden");
    els.summarySection.classList.remove("hidden");
    return;
  }

  state.currentQuestion += 1;
  showQuestionPhase(state.pendingNextQuestion);
}

async function startReviewSession(reviewItems, statusText, promptIntro, maxCount = 10) {
  const reviewCount = Math.max(1, Math.min(reviewItems.length, maxCount));
  state.currentQuestion = 1;
  state.totalQuestions = reviewCount;
  state.pendingNextQuestion = "";
  state.pendingSummary = "";

  const historyForReview = reviewItems
    .map(
      (item, idx) =>
        `第${idx + 1}問\n問題: ${item.question}\n回答: ${item.answer}\n採点・解説: ${item.feedback}`
    )
    .join("\n\n");

  state.history = [];
  resetChampionshipState();

  setSummaryButtonsDisabled(true);
  els.summaryStatus.textContent = statusText;

  const prompt = `
${promptIntro}「第1問 / 全${state.totalQuestions}問」を1問だけ作成してください。出題傾向の分析は不要です。

【条件】
- 出題形式：${state.format}
- 難易度：${state.difficulty}
- 数式・四則演算・対数・積分・総和はLaTeX記法を使わず、「×」「÷」「∫(下端→上端)」「[...](下端→上端)」「∑(下側→上側)」「log」「ln」「²」「³」などの通常表記で書くこと。
- 4択の場合は誤答候補を甘くしないこと。資料内の近い用語・数値やよくある勘違いから誤答を作り、正解と単位・形式・桁数をそろえること。

【前回の問題・回答・採点履歴】
${historyForReview}

【出力フォーマット】
<QUESTION>
（対象単元・復習理由・推定難易度を明記し、第1問を1問だけ出題。4択の場合は1.〜4.を各行に1回だけ明記）
</QUESTION>

【補足テキスト資料】
${state.materials || getPdfSummaryLabel()}
`.trim();

  try {
    const raw = await callGemini(getBaseSystemInstruction(), prompt, false);
    const question = extractTag(raw, "QUESTION") || raw;

    els.summaryStatus.textContent = "";
    els.summarySection.classList.add("hidden");
    els.quizSection.classList.remove("hidden");
    showQuestionPhase(question);
  } catch (err) {
    els.summaryStatus.textContent = err.message;
  } finally {
    setSummaryButtonsDisabled(false);
  }
}

async function startWeaknessReview() {
  if (!state.history.length) {
    resetToSetup();
    return;
  }
  const reviewCount = Math.min(3, state.totalQuestions);
  // 既存の挙動（最大3問）を維持する
  await startReviewSession(
    state.history.slice(),
    "苦手・パス単元の復習テストを作成中...",
    "これまでの小テスト結果をもとに、間違えた問題や「パス」した問題、理解が不十分だった単元を優先して復習する",
    reviewCount
  );
}

async function startRetryWrong() {
  const wrongItems = wrongHistoryItems();
  if (!wrongItems.length) {
    els.summaryStatus.textContent = "間違えた問題はありません。全問正解です！";
    return;
  }
  await startReviewSession(
    wrongItems,
    "間違えた問題だけの再挑戦を作成中...",
    "これまでの小テストで間違えた・惜しかった・パスした問題と同じ単元・切り口で、数値や聞き方を変えた類題を出題する復習テストとして、"
  );
}

function clearSelectedFile() {
  if (els.fileInput) {
    els.fileInput.value = "";
  }
  state.pdfFiles = [];
  els.fileStatus.textContent = "選択したファイルをすべて解除しました。";
}

function resetToSetup() {
  stopTimer();
  els.quizSection.classList.add("hidden");
  els.summarySection.classList.add("hidden");
  els.setupSection.classList.remove("hidden");
  els.setupStatus.textContent = "";
}

async function handleFilesSelected(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  const addedPdfNames = [];
  const addedTextParts = [];

  for (const file of files) {
    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

    if (isPdf) {
      const base64 = await fileToBase64(file);
      const existsIndex = state.pdfFiles.findIndex((item) => item.name === file.name);
      const pdfEntry = {
        name: file.name,
        mimeType: "application/pdf",
        base64,
      };
      if (existsIndex >= 0) {
        state.pdfFiles[existsIndex] = pdfEntry;
      } else {
        state.pdfFiles.push(pdfEntry);
      }
      addedPdfNames.push(file.name);
    } else {
      const content = await file.text();
      addedTextParts.push(`--- ${file.name} ---\n${content}`);
    }
  }

  if (addedTextParts.length > 0) {
    const currentText = els.materialsText.value.trim();
    const combined = addedTextParts.join("\n\n");
    els.materialsText.value = currentText ? `${currentText}\n\n${combined}` : combined;
  }

  const totalPdfCount = state.pdfFiles.length;
  if (totalPdfCount > 0 && addedTextParts.length > 0) {
    els.fileStatus.textContent = `PDF計${totalPdfCount}件とテキスト${addedTextParts.length}件を読み込みました。`;
  } else if (totalPdfCount > 0) {
    const names = state.pdfFiles.map((f) => f.name).join("、");
    els.fileStatus.textContent = `PDF（計${totalPdfCount}件: ${names}）を読み込みました（開始時に送信されます）。`;
  } else {
    els.fileStatus.textContent = `テキストファイル${addedTextParts.length}件を読み込みました。`;
  }
}

// 初期化で例外が起きても開始ボタンが死なないよう、
// イベント登録を先に行い、各初期化は個別に try/catch する。
function safeInit(fn) {
  try {
    fn();
  } catch (err) {
    if (els.setupStatus) {
      els.setupStatus.textContent = `初期化エラー: ${err.message}`;
    }
  }
}

if (els.startBtn) els.startBtn.addEventListener("click", startSession);
if (els.submitAnswerBtn) els.submitAnswerBtn.addEventListener("click", handleAnswerSubmit);
if (els.passBtn) els.passBtn.addEventListener("click", handlePass);
if (els.nextQuestionBtn) els.nextQuestionBtn.addEventListener("click", handleNextStep);
if (els.resetBtn) els.resetBtn.addEventListener("click", resetToSetup);
if (els.weaknessReviewBtn) els.weaknessReviewBtn.addEventListener("click", startWeaknessReview);
if (els.retryWrongBtn) {
  els.retryWrongBtn.addEventListener("click", startRetryWrong);
}
if (els.restartSameBtn) {
  els.restartSameBtn.addEventListener("click", () => {
    if (els.summaryStatus) els.summaryStatus.textContent = "";
    startSession();
  });
}
if (els.backToSetupBtn) {
  els.backToSetupBtn.addEventListener("click", () => {
    if (els.summaryStatus) els.summaryStatus.textContent = "";
    resetToSetup();
  });
}
if (els.clearFileBtn) {
  els.clearFileBtn.addEventListener("click", clearSelectedFile);
}
if (els.fileInput) {
  els.fileInput.multiple = true;
  els.fileInput.addEventListener("change", async (e) => {
    await handleFilesSelected(e.target.files);
    e.target.value = "";
  });
}

safeInit(injectMathStyles);
safeInit(setupApiKeyAutoMode);
safeInit(setupModeSelect);
