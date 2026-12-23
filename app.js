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
  questions: [], // 事前生成した全問 [{unit,type,question,choices,correctIndex,answer,explanation,trap}]
  currentIndex: 0,
  answered: false,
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

// ---- Gemini API（構造化出力 / JSON） ----
// タグ方式の解析はやめ、responseSchema で決まった形のJSONだけを受け取る。
// 解析・検証に失敗したら1回だけ自動リトライし、それでもだめなら
// 分かりやすいエラーを表示する（切れた断片を問題文として表示しない）。

const QUESTION_SET_SCHEMA = {
  type: "OBJECT",
  properties: {
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          unit: { type: "STRING" },
          type: { type: "STRING", enum: ["choice", "text"] },
          question: { type: "STRING" },
          choices: { type: "ARRAY", items: { type: "STRING" } },
          correctIndex: { type: "INTEGER" },
          answer: { type: "STRING" },
          explanation: { type: "STRING" },
          trap: { type: "STRING" },
        },
        required: [
          "unit",
          "type",
          "question",
          "choices",
          "correctIndex",
          "answer",
          "explanation",
          "trap",
        ],
        propertyOrdering: [
          "unit",
          "type",
          "question",
          "choices",
          "correctIndex",
          "answer",
          "explanation",
          "trap",
        ],
      },
    },
  },
  required: ["questions"],
};

const GRADE_SCHEMA = {
  type: "OBJECT",
  properties: {
    verdict: {
      type: "STRING",
      enum: ["correct", "partial", "incorrect"],
    },
    feedback: { type: "STRING" },
  },
  required: ["verdict", "feedback"],
  propertyOrdering: ["verdict", "feedback"],
};

const SUMMARY_SCHEMA = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    reviewPoints: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["summary", "reviewPoints"],
  propertyOrdering: ["summary", "reviewPoints"],
};

function friendlyApiError(status, errText) {
  let detail = "";
  try {
    detail = JSON.parse(errText)?.error?.message || "";
  } catch {
    detail = String(errText || "").slice(0, 200);
  }
  if (status === 400 && /api key/i.test(detail)) {
    return "APIキーが正しくないようです。「APIキーを変更」から確認してください。";
  }
  if (status === 429) {
    return "APIの利用上限に達しました。少し時間をおいてからもう一度お試しください。";
  }
  return `APIエラー (${status})${detail ? `: ${detail}` : ""}`;
}

// JSONを1回だけ取得する。解析できない場合は例外を投げる（リトライは呼び出し側）。
async function callGeminiJsonOnce(systemInstruction, userPrompt, schema, options = {}) {
  const activeKey = (state.apiKey || loadSavedApiKey() || "").trim();
  if (!activeKey) {
    throw new Error("APIキーが未設定です。「APIキーを設定」から入力してください。");
  }
  state.apiKey = activeKey;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent?key=${encodeURIComponent(activeKey)}`;

  const parts = [];
  if (options.includePdf && Array.isArray(state.pdfFiles) && state.pdfFiles.length > 0) {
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

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }],
        },
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: schema,
          maxOutputTokens: options.maxOutputTokens || 8192,
          temperature: options.temperature ?? 0.7,
        },
        contents: [
          {
            role: "user",
            parts,
          },
        ],
      }),
    });
  } catch {
    throw new Error(
      "APIに接続できませんでした。通信環境を確認するか、ブラウザで直接開いてお試しください。"
    );
  }

  if (!response.ok) {
    throw new Error(friendlyApiError(response.status, await response.text()));
  }

  const data = await response.json();
  const candidate = data?.candidates?.[0];
  const text = (candidate?.content?.parts || [])
    .map((part) => part?.text || "")
    .join("")
    .trim();
  if (!text) {
    throw new Error("モデルからの応答が空でした。");
  }
  if (candidate?.finishReason === "MAX_TOKENS") {
    throw new Error("応答が途中で切れてしまいました。");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("応答を読み取れませんでした。");
  }
}

// validate(parsed) が真値を返したらそれを採用。失敗したら1回だけ作り直す。
async function callGeminiJson(systemInstruction, userPrompt, schema, options, validate) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const parsed = await callGeminiJsonOnce(
        systemInstruction,
        userPrompt,
        schema,
        options
      );
      const validated = validate ? validate(parsed) : parsed;
      if (validated) return validated;
      lastError = new Error("応答の形式が想定と違いました。");
    } catch (err) {
      lastError = err;
      // APIキー不正・上限などのHTTPエラーは作り直しても直らないので即終了
      if (/^APIエラー|^APIキーが|^APIの利用上限|^APIに接続/.test(err.message)) {
        throw err;
      }
    }
  }
  throw new Error(
    `${lastError ? lastError.message : "応答を読み取れませんでした。"}もう一度お試しください。`
  );
}

function getBaseSystemInstruction() {
  return `
あなたは大学の単位認定試験対策に特化した優秀な講師です。
提供された講義資料や過去問情報をもとに、小テストの問題作成・採点を行ってください。

基本ルール：
- 出力は指定されたJSON形式のみ。前置きや説明文は書かないこと。
- 数式や四則演算・対数・積分・総和は「$」や「\\times」「\\div」「\\int」「\\sum」「\\log」などのLaTeX記法を使わず、「×」「÷」「−」「∫」「∑」「log」「ln」「²」「³」などの通常表記で書くこと。
- 定積分の区間は「∫(0→2) (3x² − 4x + 1) dx」のように下端→上端の形で書き、原始関数の角括弧の区間も「[...](0→4)」のように下端→上端の形で書くこと。
- シグマの範囲は「∑(k=1→n) k(k+1)」のように下側→上側の形で書くこと。
- 対数は「log_2(8)」や「ln(x)」のように分かりやすく表すこと。
- 解説は簡潔に。結論と理由を2〜4文（150字程度）で書き、計算問題では途中式と単位を短く示すこと。ひっかけ注意は1文だけにすること。
- 4択問題の誤答候補は甘くしないこと。明らかに違う選択肢や、資料と無関係な用語・数値は並べない。誤答は資料内に出てくる近い用語・数値・単位や、よくある勘違い・計算ミスから作り、正解と単位・形式・桁数・長さをそろえること。覚えていないと消去法だけでは解けない問題にし、正解は必ず1つだけにすること。正解の位置は問題ごとにばらつかせること。
- 資料外の知識を補足する場合は解説の中で「※資料外補足」と明示すること。
`.trim();
}

// 生成された問題配列を検証・正規化する。使える問題だけを返す。
function normalizeQuestions(parsed, format) {
  const list = Array.isArray(parsed?.questions) ? parsed.questions : [];
  const normalized = [];
  for (const item of list) {
    if (!item || typeof item.question !== "string" || item.question.trim().length < 10) {
      continue;
    }
    let type = item.type === "text" ? "text" : "choice";
    if (format.startsWith("4択問題")) type = "choice";
    if (format.startsWith("記述式")) type = "text";

    const choices = Array.isArray(item.choices)
      ? item.choices.map((c) => formatMathText(String(c).trim())).filter(Boolean)
      : [];
    const correctIndex = Number(item.correctIndex);

    if (type === "choice") {
      if (choices.length !== 4) continue;
      if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
        continue;
      }
    }
    normalized.push({
      unit: formatMathText(String(item.unit || "総合").trim()) || "総合",
      type,
      question: formatMathText(item.question.trim()),
      choices: type === "choice" ? choices : [],
      correctIndex: type === "choice" ? correctIndex : -1,
      answer: formatMathText(String(item.answer || "").trim()),
      explanation: formatMathText(String(item.explanation || "").trim()),
      trap: formatMathText(String(item.trap || "").trim()),
    });
  }
  return normalized;
}

function formatInstruction(format) {
  if (format.startsWith("4択問題")) {
    return '全問 type は "choice" にし、choices に4つの選択肢、correctIndex に正解の番号（0〜3）、answer に正解の選択肢の文を入れること。';
  }
  if (format.startsWith("記述式")) {
    return '全問 type は "text" にし、choices は空配列、correctIndex は -1、answer に模範解答（簡潔に）を入れること。';
  }
  return 'type は "choice" と "text" を半分程度ずつ混ぜること。choice は choices に4つの選択肢と correctIndex（0〜3）、text は choices 空配列・correctIndex -1 とし、answer には正解または模範解答を入れること。';
}

// 開始時に全問をまとめて生成する。資料を送るのはこの1回だけ。
async function generateAllQuestions() {
  const prompt = `
添付されたPDF資料（${state.pdfFiles.length}件）および以下のテキスト情報をもとに、小テストを全${state.totalQuestions}問まとめて作成してください。出題傾向の分析は不要です。

【条件】
- 出題形式：${state.format}。${formatInstruction(state.format)}
- 難易度：${state.difficulty}
- 全${state.totalQuestions}問を questions 配列にちょうど${state.totalQuestions}件入れること。単元や切り口が被りすぎないようにすること。
- 各問題に unit（対象単元）、question（問題文。選択肢は含めない）、explanation（簡潔な解説）、trap（ひっかけ注意を1文。なければ空文字）を入れること。

【補足テキスト資料】
${state.materials || getPdfSummaryLabel()}
`.trim();

  let partial = [];
  const questions = await callGeminiJson(
    getBaseSystemInstruction(),
    prompt,
    QUESTION_SET_SCHEMA,
    { includePdf: true, maxOutputTokens: 8192, temperature: 0.7 },
    (parsed) => {
      const normalized = normalizeQuestions(parsed, state.format);
      if (normalized.length > partial.length) partial = normalized;
      return normalized.length >= state.totalQuestions
        ? normalized.slice(0, state.totalQuestions)
        : null;
    }
  ).catch((err) => {
    // リトライしても問題数が足りない場合は、使える分だけで開始する
    if (partial.length >= 1 && !/^API/.test(err.message)) {
      return partial;
    }
    throw err;
  });
  return questions;
}

function currentQuestionObj() {
  return state.questions[state.currentIndex] || null;
}

function questionDisplayText(q) {
  return `【対象単元】${q.unit}\n${q.question}`;
}

function renderAnswerUI(q) {
  els.mcqChoices.innerHTML = "";
  if (q.type === "choice") {
    q.choices.forEach((choice, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "choice-btn";
      btn.innerHTML = `${idx + 1}. ${renderMathHtml(choice)}`;
      btn.addEventListener("click", () => {
        submitChoiceAnswer(idx);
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

function showQuestionPhase() {
  const q = currentQuestionObj();
  if (!q) return;
  state.answered = false;
  state.currentQuestion = state.currentIndex + 1;
  state.currentQuestionText = questionDisplayText(q);
  els.progressLabel.textContent = `第${state.currentQuestion}問 / 全${state.totalQuestions}問`;
  setMathContent(els.questionContent, state.currentQuestionText);
  els.answerInput.value = "";
  els.quizStatus.textContent = "";
  if (els.questionReviewBox) {
    els.questionReviewBox.open = false;
  }
  setAnswerButtonsDisabled(false);
  renderAnswerUI(q);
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

  els.startBtn.disabled = true;
  els.setupStatus.textContent = `全${state.totalQuestions}問をまとめて作成中...（最初だけ少し待ちます。その後は待ち時間なしで解けます）`;

  try {
    const questions = await generateAllQuestions();
    beginQuiz(questions);
    els.setupStatus.textContent = "";
  } catch (err) {
    els.setupStatus.textContent = err.message;
  } finally {
    els.startBtn.disabled = false;
  }
}

// 生成済み（または再利用する）問題でクイズを開始する
function beginQuiz(questions) {
  state.questions = questions;
  state.totalQuestions = questions.length;
  state.currentIndex = 0;
  state.history = [];
  resetChampionshipState();
  els.setupSection.classList.add("hidden");
  els.summarySection.classList.add("hidden");
  els.quizSection.classList.remove("hidden");
  showQuestionPhase();
}

function freezeTimer() {
  stopTimer();
  if (isChampionship() && state.timeLimitSec > 0 && !state.timedOut) {
    const elapsed = (Date.now() - state.questionStartedAt) / 1000;
    state.remainingSec = Math.max(0, state.timeLimitSec - elapsed);
    if (state.remainingSec <= 0) state.timedOut = true;
  }
}

const VERDICT_LABELS = {
  correct: "正解",
  partial: "惜しい（部分点）",
  incorrect: "不正解",
  pass: "パス",
};

// 採点結果を確定して解説画面へ。選択式・パスはここまでAPI待ちなし。
function finalizeAnswer(verdict, feedbackText, userAnswer) {
  const q = currentQuestionObj();
  const scoreMessage = applyScore(verdict);
  if (!isChampionship() && verdict === "correct") {
    state.correctCount += 1;
  }
  state.history.push({
    question: state.currentQuestionText,
    questionObj: q,
    answer: userAnswer,
    feedback: feedbackText,
    verdict,
  });
  if (els.scoreFeedback) {
    els.scoreFeedback.textContent = scoreMessage;
    els.scoreFeedback.classList.toggle("hidden", !scoreMessage);
  }
  setMathContent(els.feedbackContent, feedbackText);
  els.nextQuestionBtn.textContent =
    state.currentIndex >= state.totalQuestions - 1
      ? "総括を見る"
      : "次の問題へ進む";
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
}

function explanationBlock(q) {
  const lines = [];
  if (q.type === "choice") {
    lines.push(`正解：${q.correctIndex + 1}. ${q.choices[q.correctIndex]}`);
  } else if (q.answer) {
    lines.push(`模範解答：${q.answer}`);
  }
  if (q.explanation) lines.push(`解説：${q.explanation}`);
  if (q.trap) lines.push(`ひっかけ注意：${q.trap}`);
  return lines.join("\n");
}

// 選択式はローカルで即採点（API待ちなし）
function submitChoiceAnswer(choiceIndex) {
  if (state.answered) return;
  const q = currentQuestionObj();
  if (!q || q.type !== "choice") return;
  state.answered = true;
  freezeTimer();
  setAnswerButtonsDisabled(true);
  const verdict = choiceIndex === q.correctIndex ? "correct" : "incorrect";
  const userAnswer = `${choiceIndex + 1}. ${q.choices[choiceIndex]}`;
  const feedback = `判定：${VERDICT_LABELS[verdict]}\n${explanationBlock(q)}`;
  finalizeAnswer(verdict, feedback, userAnswer);
}

function submitPass() {
  if (state.answered) return;
  const q = currentQuestionObj();
  if (!q) return;
  state.answered = true;
  freezeTimer();
  setAnswerButtonsDisabled(true);
  const feedback = `判定：パス\n${explanationBlock(q)}`;
  finalizeAnswer("pass", feedback, "パス");
}

// 記述式だけ採点をAPIに投げる。資料は再送せず、出力は判定＋短い解説のみ。
async function submitTextAnswer(userAnswer) {
  if (state.answered) return;
  const q = currentQuestionObj();
  if (!q) return;
  state.answered = true;
  freezeTimer();
  setAnswerButtonsDisabled(true);
  els.quizStatus.textContent = "採点中...";

  const prompt = `
以下の記述式問題を採点してください。資料は送りません。模範解答と解説を基準に判定してください。

【問題】（単元：${q.unit}）
${q.question}

【模範解答】
${q.answer || "（なし）"}

【解説】
${q.explanation || "（なし）"}

【ユーザーの回答】
${userAnswer}

verdict は correct（正解）/ partial（惜しい・部分点）/ incorrect（不正解）のいずれか。
feedback は2〜3文で簡潔に。合っている点と不足している点を短く指摘すること。
`.trim();

  try {
    const result = await callGeminiJson(
      getBaseSystemInstruction(),
      prompt,
      GRADE_SCHEMA,
      { includePdf: false, maxOutputTokens: 1024, temperature: 0.2 },
      (parsed) =>
        parsed &&
        ["correct", "partial", "incorrect"].includes(parsed.verdict) &&
        typeof parsed.feedback === "string" &&
        parsed.feedback.trim()
          ? { verdict: parsed.verdict, feedback: formatMathText(parsed.feedback.trim()) }
          : null
    );
    const feedback =
      `判定：${VERDICT_LABELS[result.verdict]}\n${result.feedback}\n${explanationBlock(q)}`;
    finalizeAnswer(result.verdict, feedback, userAnswer);
  } catch (err) {
    state.answered = false;
    els.quizStatus.textContent = err.message;
    setAnswerButtonsDisabled(false);
    if (isChampionship() && state.timeLimitSec > 0 && !state.timedOut) {
      state.questionStartedAt =
        Date.now() - (state.timeLimitSec - state.remainingSec) * 1000;
      startTimerFromRemaining();
    }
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
  submitTextAnswer(userAnswer);
}

function handlePass() {
  submitPass();
}

// 総括は履歴（単元と判定だけ）からJSONで作る。失敗したらローカル生成に切り替える。
function localSummaryText() {
  const total = state.history.length;
  const wrongUnits = wrongHistoryItems().map((item) => item.questionObj?.unit || "総合");
  const lines = [
    `正答率 ${total ? Math.round((state.correctCount / total) * 100) : 0}%（${state.correctCount}/${total}問）`,
  ];
  if (wrongUnits.length) {
    lines.push(`間違えた・パスした単元：${[...new Set(wrongUnits)].join("、")}`);
    lines.push("優先して見直すべき復習ポイント：上記の単元の解説を読み直すこと。");
  } else {
    lines.push("全問正解です。この調子で次の範囲に進みましょう。");
  }
  return lines.join("\n");
}

async function showSummary() {
  stopTimer();
  els.nextQuestionBtn.disabled = true;
  els.quizStatus.textContent = "総括を作成中...";
  let summaryText = localSummaryText();
  try {
    const historyLines = state.history
      .map(
        (item, idx) =>
          `第${idx + 1}問 単元「${item.questionObj?.unit || "総合"}」判定：${VERDICT_LABELS[item.verdict] || item.verdict}`
      )
      .join("\n");
    const result = await callGeminiJson(
      getBaseSystemInstruction(),
      `小テストの結果から短い総括を作ってください。\n\n【結果】\n${historyLines}\n\nsummary は2〜3文で簡潔に。reviewPoints は優先して見直すべき復習ポイントを3点以内で短く。`,
      SUMMARY_SCHEMA,
      { includePdf: false, maxOutputTokens: 1024, temperature: 0.4 },
      (parsed) =>
        parsed && typeof parsed.summary === "string" && parsed.summary.trim()
          ? {
              summary: formatMathText(parsed.summary.trim()),
              reviewPoints: Array.isArray(parsed.reviewPoints)
                ? parsed.reviewPoints.map((p) => formatMathText(String(p).trim())).filter(Boolean)
                : [],
            }
          : null
    );
    summaryText = result.summary;
    if (result.reviewPoints.length) {
      summaryText +=
        "\n\n優先して見直すべき復習ポイント：\n" +
        result.reviewPoints.map((p) => `・${p}`).join("\n");
    }
  } catch {
    // 総括が作れなくても結果画面は出す（ローカル生成の総括を使う）
  } finally {
    els.nextQuestionBtn.disabled = false;
    els.quizStatus.textContent = "";
  }
  setMathContent(els.summaryContent, summaryText);
  renderResultStats();
  els.summaryStatus.textContent = "";
  setSummaryButtonsDisabled(false);
  els.quizSection.classList.add("hidden");
  els.summarySection.classList.remove("hidden");
}

function handleNextStep() {
  if (state.currentIndex >= state.totalQuestions - 1) {
    showSummary();
    return;
  }
  state.currentIndex += 1;
  showQuestionPhase();
}

// 再挑戦・復習は事前生成した問題を再利用する（API待ちなし）。
// 選択肢の並びをシャッフルして、正解の位置だけ覚えるのを防ぐ。
function cloneQuestionShuffled(q) {
  const clone = { ...q, choices: [...q.choices] };
  if (clone.type === "choice" && clone.choices.length === 4) {
    const order = [0, 1, 2, 3];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    clone.choices = order.map((idx) => q.choices[idx]);
    clone.correctIndex = order.indexOf(q.correctIndex);
  }
  return clone;
}

function startReuseSession(questionObjs) {
  if (!questionObjs.length) return;
  beginQuiz(questionObjs.map(cloneQuestionShuffled));
}

function startWeaknessReview() {
  if (!state.history.length) {
    resetToSetup();
    return;
  }
  const wrong = wrongHistoryItems().map((item) => item.questionObj).filter(Boolean);
  const targets = (wrong.length
    ? wrong
    : state.history.map((item) => item.questionObj).filter(Boolean)
  ).slice(0, 3);
  startReuseSession(targets);
}

function startRetryWrong() {
  const wrong = wrongHistoryItems().map((item) => item.questionObj).filter(Boolean);
  if (!wrong.length) {
    els.summaryStatus.textContent = "間違えた問題はありません。全問正解です！";
    return;
  }
  startReuseSession(wrong);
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
