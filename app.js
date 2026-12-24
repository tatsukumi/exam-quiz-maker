const MODEL_NAME = "gemini-3.5-flash-lite";
const FALLBACK_MODEL_NAME = "gemini-3.1-flash-lite";
// 503・429・500系（混雑・一時障害）の自動リトライ待ち時間（ミリ秒）
const API_RETRY_DELAYS_MS = [2000, 4000, 8000];
const STORAGE_API_KEY = "exam_maker_gemini_api_key_v1";
const STORAGE_BEST_SCORE = "exam_maker_best_score_v1";
const STORAGE_WEAKNESS = "exam_maker_weakness_v1";
const STORAGE_GENERATION_TIMING = "exam_maker_generation_timing_v1";
const WEAKNESS_MAX_RECORDS = 200;

const state = {
  apiKey: "",
  materials: "",
  pdfFiles: [], // [{ name, mimeType, base64 }]
  format: "",
  totalQuestions: 5,
  difficulty: "",
  currentQuestion: 1,
  currentQuestionText: "",
  questions: [], // 生成済みの問題 [{unit,type,question,choices,correctIndex,answer,explanation,trap}]（残りは裏で追加される）
  currentIndex: 0,
  // 先に2問だけ生成して開始し、残りを裏で生成するための管理
  sessionId: 0, // セッションが変わるたびに増やし、古い裏生成の結果を捨てる
  backgroundStatus: "idle", // "idle" | "pending" | "done" | "error"
  backgroundError: null,
  backgroundStartedAt: 0,
  backgroundEstimateSec: 0,
  backgroundPromise: null,
  waitingForRest: false,
  // 問題生成の文脈（通常は講義資料、似た問題生成では苦手データ要約）
  generationContext: null,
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
  setupLoading: document.getElementById("setup-loading"),
  setupLoadingStage: document.getElementById("setup-loading-stage"),
  setupLoadingElapsed: document.getElementById("setup-loading-elapsed"),
  setupLoadingBar: document.getElementById("setup-loading-bar"),
  waitingPhase: document.getElementById("waiting-phase"),
  waitingStage: document.getElementById("waiting-stage"),
  waitingElapsed: document.getElementById("waiting-elapsed"),
  waitingBar: document.getElementById("waiting-bar"),
  waitingNote: document.getElementById("waiting-note"),
  retryRestBtn: document.getElementById("retry-rest-btn"),
  weaknessSummary: document.getElementById("weakness-summary"),
  weaknessUnits: document.getElementById("weakness-units"),
  weaknessStartBtn: document.getElementById("weakness-start-btn"),
  weaknessSimilarBtn: document.getElementById("weakness-similar-btn"),
  weaknessClearBtn: document.getElementById("weakness-clear-btn"),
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

// ---- 苦手克服モード（端末保存） ----
// 間違えた問題を localStorage に貯め、解き直しと似た問題生成に使う。
// 保存上限は200件。超えたら克服済みの古いもの、次に古いものから間引く。
// 2回連続で正解したら克服済み（mastered）として一覧・件数から外す。
// 克服済みの問題を再び間違えたら、苦手として復活する。

function normalizeQuestionKey(questionText) {
  return String(questionText || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s。、,.・「」『』()（）[\]【】:：;；!?！？'"“”‘’]/g, "");
}

function loadWeaknessRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_WEAKNESS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r) => r && typeof r.question === "string" && r.question.trim()
    );
  } catch {
    return [];
  }
}

function pruneWeaknessRecords(records) {
  if (records.length <= WEAKNESS_MAX_RECORDS) return records;
  const byOldest = (a, b) =>
    (a.lastAskedAt || a.lastWrongAt || 0) - (b.lastAskedAt || b.lastWrongAt || 0);
  const mastered = records.filter((r) => r.mastered).sort(byOldest);
  const active = records.filter((r) => !r.mastered).sort(byOldest);
  // 克服済みの古いものから先に間引き、それでも多ければ古い苦手から間引く
  const kept = [...mastered, ...active].slice(
    records.length - WEAKNESS_MAX_RECORDS
  );
  return kept;
}

function saveWeaknessRecords(records) {
  try {
    localStorage.setItem(
      STORAGE_WEAKNESS,
      JSON.stringify(pruneWeaknessRecords(records))
    );
  } catch {
    // ストレージ制限時は無視（アプリは止めない）
  }
}

function activeWeaknessRecords() {
  return loadWeaknessRecords().filter((r) => !r.mastered);
}

// 採点結果を苦手データに反映する。
// 不正解・部分点・パスは間違いとして記録し、正解は保存済みの場合のみ
// 正解回数と連続正解を更新する（2回連続で克服済み）。
function recordWeaknessResult(q, verdict) {
  if (!q || !q.question) return;
  try {
    const records = loadWeaknessRecords();
    const key = normalizeQuestionKey(q.question);
    const now = Date.now();
    let record = records.find(
      (r) => normalizeQuestionKey(r.question) === key
    );

    if (verdict === "correct") {
      if (!record) return; // 保存されていない問題の正解は記録しない
      record.correctCount = (record.correctCount || 0) + 1;
      record.correctStreak = (record.correctStreak || 0) + 1;
      record.lastAskedAt = now;
      if (record.correctStreak >= 2) {
        record.mastered = true;
      }
    } else {
      if (!record) {
        record = {
          unit: q.unit || "総合",
          question: q.question,
          choices: Array.isArray(q.choices) ? [...q.choices] : [],
          correctIndex:
            typeof q.correctIndex === "number" ? q.correctIndex : -1,
          answer: q.answer || "",
          explanation: q.explanation || "",
          trap: q.trap || "",
          type: q.type === "text" ? "text" : "choice",
          wrongCount: 0,
          correctCount: 0,
          correctStreak: 0,
          lastWrongAt: 0,
          lastAskedAt: 0,
          mastered: false,
        };
        records.push(record);
      }
      // 最新の問題内容（選択肢の並びなど）で上書きする
      record.unit = q.unit || record.unit || "総合";
      record.choices = Array.isArray(q.choices) ? [...q.choices] : [];
      record.correctIndex =
        typeof q.correctIndex === "number" ? q.correctIndex : -1;
      record.answer = q.answer || record.answer || "";
      record.explanation = q.explanation || record.explanation || "";
      record.trap = q.trap || "";
      record.type = q.type === "text" ? "text" : "choice";
      record.wrongCount = (record.wrongCount || 0) + 1;
      record.correctStreak = 0;
      record.lastWrongAt = now;
      record.lastAskedAt = now;
      record.mastered = false;
    }
    saveWeaknessRecords(records);
  } catch {
    // 保存に失敗しても採点・進行は止めない
  }
}

function weaknessTopUnits(records, limit = 5) {
  const totals = new Map();
  for (const r of records) {
    const unit = r.unit || "総合";
    totals.set(unit, (totals.get(unit) || 0) + (r.wrongCount || 0));
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

function renderWeaknessBox() {
  if (!els.weaknessSummary) return;
  const active = activeWeaknessRecords();
  const hasData = active.length > 0;
  if (hasData) {
    els.weaknessSummary.textContent = `苦手な問題が${active.length}件保存されています。`;
    if (els.weaknessUnits) {
      const tops = weaknessTopUnits(active)
        .map(([unit, count]) => `${unit}（間違い${count}回）`)
        .join("、");
      els.weaknessUnits.textContent = tops ? `苦手単元：${tops}` : "";
    }
  } else {
    els.weaknessSummary.textContent =
      "まだ苦手データがありません。小テストで間違えた問題がここに貯まります。";
    if (els.weaknessUnits) els.weaknessUnits.textContent = "";
  }
  if (els.weaknessStartBtn) els.weaknessStartBtn.disabled = !hasData;
  if (els.weaknessSimilarBtn) els.weaknessSimilarBtn.disabled = !hasData;
  if (els.weaknessClearBtn) els.weaknessClearBtn.disabled = !hasData;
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

// ---- 生成所要時間の記録と目安（残り時間表示用） ----
// 過去の生成にかかった時間を「1問あたり秒数」として保存し、
// 次回の目安 = 基礎時間 + 1問あたり秒数 × 問題数（資料サイズで補正）で出す。
// 記録がなければ初期目安（2問で約15秒）を使う。
const GENERATION_BASE_SEC = 5;
const GENERATION_DEFAULT_PER_QUESTION_SEC = 5;

function loadGenerationTimingStats() {
  try {
    const raw = localStorage.getItem(STORAGE_GENERATION_TIMING);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveGenerationTimingStats(stats) {
  try {
    localStorage.setItem(STORAGE_GENERATION_TIMING, JSON.stringify(stats));
  } catch {
    // ストレージ制限時は無視（目安は初期値のまま）
  }
}

// 現在の生成文脈での資料サイズ（おおよそのバイト数）
function currentMaterialSizeBytes() {
  const ctx = state.generationContext || {};
  const includePdf = ctx.includePdf !== false;
  const materialsText =
    typeof ctx.materials === "string" ? ctx.materials : state.materials;
  let bytes = (materialsText || "").length * 2;
  if (includePdf && Array.isArray(state.pdfFiles)) {
    for (const pdf of state.pdfFiles) {
      bytes += (pdf.base64 || "").length;
    }
  }
  return bytes;
}

// 資料が大きいほど少し長めに見積もる（最大で約1.45倍まで）
function materialSizeFactor(bytes) {
  const kb = Math.max(0, Number(bytes) || 0) / 1024;
  if (kb <= 50) return 1;
  return Math.min(1.45, 1 + Math.log10(kb / 50) * 0.18);
}

function estimateGenerationSec(count, kind) {
  const questionCount = Math.max(1, Number(count) || 1);
  const stats = loadGenerationTimingStats();
  const kindStats = stats?.kinds?.[kind];
  const overallStats = stats?.overall;
  const perQuestionSec =
    Number(kindStats?.perQuestionSec) > 0
      ? Number(kindStats.perQuestionSec)
      : Number(overallStats?.perQuestionSec) > 0
        ? Number(overallStats.perQuestionSec)
        : GENERATION_DEFAULT_PER_QUESTION_SEC;
  const estimate =
    (GENERATION_BASE_SEC + perQuestionSec * questionCount) *
    materialSizeFactor(currentMaterialSizeBytes());
  return Math.min(180, Math.max(5, estimate));
}

// 生成が完了したら実際の所要時間を記録し、次回の目安に反映する
function recordGenerationTiming(count, durationSec, kind) {
  const questionCount = Math.max(1, Number(count) || 1);
  const duration = Number(durationSec);
  if (!Number.isFinite(duration) || duration <= 0) return;
  // 資料サイズ補正分を割り戻して、基準サイズでの1問あたり秒数にする
  const normalizedSec = duration / materialSizeFactor(currentMaterialSizeBytes());
  const samplePerQuestion = Math.min(
    30,
    Math.max(1, (normalizedSec - GENERATION_BASE_SEC) / questionCount)
  );
  const stats = loadGenerationTimingStats() || { overall: null, kinds: {} };
  if (!stats.kinds || typeof stats.kinds !== "object") stats.kinds = {};
  const updateEntry = (entry) => {
    if (!entry || !(Number(entry.perQuestionSec) > 0)) {
      return { perQuestionSec: samplePerQuestion, samples: 1 };
    }
    // 直近の実績を重めに反映する指数移動平均
    const alpha = 0.4;
    return {
      perQuestionSec:
        Number(entry.perQuestionSec) * (1 - alpha) + samplePerQuestion * alpha,
      samples: (Number(entry.samples) || 0) + 1,
    };
  };
  stats.overall = updateEntry(stats.overall);
  if (kind) stats.kinds[kind] = updateEntry(stats.kinds[kind]);
  saveGenerationTimingStats(stats);
}

// ---- 問題生成中のローディング表示 ----
// 経過時間ではなく「目安 あと約○秒」を表示する。目安を超えたら
// マイナス表示にはせず「まもなく完了します…」等に切り替える。
// バーは目安に対する進捗で進め、完了までは90〜95%で頭打ちにする。
function createLoadingIndicator(containerEl, stageEl, elapsedEl, barEl, stages) {
  let timerId = null;
  let startedAt = 0;
  let estimateSec = 15;
  let stageOverride = "";
  let paused = false;

  const render = () => {
    const elapsedSec = Math.max(0, (Date.now() - startedAt) / 1000);
    const remainingSec = estimateSec - elapsedSec;
    if (stageEl) {
      let stage = stageOverride;
      if (!stage) {
        const ratio = estimateSec > 0 ? elapsedSec / estimateSec : 1;
        stage = stages[stages.length - 1].text;
        for (const item of stages) {
          if (ratio < item.untilRatio) {
            stage = item.text;
            break;
          }
        }
      }
      stageEl.textContent = stage;
    }
    if (elapsedEl) {
      if (paused) {
        elapsedEl.textContent = "";
      } else if (remainingSec > 0) {
        elapsedEl.textContent = `目安 あと約${Math.ceil(remainingSec)}秒`;
      } else if (remainingSec > -10) {
        elapsedEl.textContent = "まもなく完了します…";
      } else {
        elapsedEl.textContent =
          "混み合っているようです。もう少しお待ちください";
      }
    }
    if (barEl) {
      let width;
      if (elapsedSec <= estimateSec) {
        const ratio = estimateSec > 0 ? elapsedSec / estimateSec : 1;
        width = 5 + 85 * Math.pow(ratio, 0.9);
      } else {
        // 目安を超えたら90%から95%へゆっくり近づく（100%にはしない）
        width = 90 + 5 * (1 - Math.exp(-(elapsedSec - estimateSec) / 20));
      }
      barEl.style.width = `${Math.min(95, Math.max(2, width))}%`;
    }
  };

  return {
    // start() / start(開始時刻) / start({ startedAt, estimateSec })
    start(options) {
      this.stop();
      if (typeof options === "number") {
        startedAt = options;
        estimateSec = 15;
      } else if (options && typeof options === "object") {
        startedAt = options.startedAt || Date.now();
        estimateSec =
          Number(options.estimateSec) > 0 ? Number(options.estimateSec) : 15;
      } else {
        startedAt = Date.now();
        estimateSec = 15;
      }
      stageOverride = "";
      paused = false;
      if (containerEl) containerEl.classList.remove("hidden");
      render();
      timerId = setInterval(render, 250);
    },
    setStage(text) {
      stageOverride = text || "";
      render();
    },
    // リトライ・作り直しが入ったら目安を延長して不自然な表示を避ける
    noteRetry(message) {
      const text = String(message || "");
      if (!/再試行|作り直し/.test(text)) return 0;
      const waitMatch = text.match(/(\d+)秒待って/);
      const waitSec = waitMatch ? Number(waitMatch[1]) : 0;
      const addedSec = waitSec + 8;
      estimateSec += addedSec;
      render();
      return addedSec;
    },
    extendEstimate(addSec) {
      if (Number(addSec) > 0) estimateSec += Number(addSec);
      render();
    },
    // エラー表示時はカウントダウンを止め、残り時間表示を消す
    pauseForError() {
      paused = true;
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
      if (elapsedEl) elapsedEl.textContent = "";
    },
    stop(hide = true) {
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
      if (hide && containerEl) containerEl.classList.add("hidden");
    },
    get running() {
      return timerId !== null;
    },
    get estimateSec() {
      return estimateSec;
    },
  };
}

const setupLoading = createLoadingIndicator(
  els.setupLoading,
  els.setupLoadingStage,
  els.setupLoadingElapsed,
  els.setupLoadingBar,
  [
    { untilRatio: 0.2, text: "資料を読み込んでいます…" },
    { untilRatio: 0.85, text: "問題を作っています…" },
    { untilRatio: Infinity, text: "選択肢と解説を整えています…" },
  ]
);

const waitingLoading = createLoadingIndicator(
  els.waitingPhase,
  els.waitingStage,
  els.waitingElapsed,
  els.waitingBar,
  [
    { untilRatio: 0.85, text: "残りの問題を作っています…" },
    { untilRatio: Infinity, text: "残りの問題の選択肢と解説を整えています…" },
  ]
);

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

// 出題形式に合わせてスキーマ自体を絞る。
// 4択設定なら type は "choice" のみ・選択肢はちょうど4つ、
// 記述式設定なら type は "text" のみ・選択肢は空、という形しか返せなくする。
function buildQuestionSetSchema(format, totalQuestions) {
  const isChoiceOnly = format.startsWith("4択問題");
  const isTextOnly = format.startsWith("記述式");
  return {
    type: "OBJECT",
    properties: {
      questions: {
        type: "ARRAY",
        minItems: totalQuestions,
        maxItems: totalQuestions,
        items: {
          type: "OBJECT",
          properties: {
            unit: { type: "STRING" },
            type: {
              type: "STRING",
              enum: isChoiceOnly ? ["choice"] : isTextOnly ? ["text"] : ["choice", "text"],
            },
            question: { type: "STRING" },
            choices: {
              type: "ARRAY",
              items: { type: "STRING" },
              minItems: isTextOnly ? 0 : isChoiceOnly ? 4 : 0,
              maxItems: isTextOnly ? 0 : 4,
            },
            correctIndex: {
              type: "INTEGER",
              minimum: isTextOnly ? -1 : isChoiceOnly ? 0 : -1,
              maximum: isTextOnly ? -1 : 3,
            },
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
}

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
  if (status === 503 || status >= 500) {
    return "モデルが混雑しています。少し時間をおいてからもう一度お試しください。";
  }
  return `APIエラー (${status})${detail ? `: ${detail}` : ""}`;
}

// JSONを1回だけ取得する。解析できない場合は例外を投げる（リトライは呼び出し側）。
async function callGeminiJsonOnce(systemInstruction, userPrompt, schema, options = {}, modelName = MODEL_NAME) {
  const activeKey = (state.apiKey || loadSavedApiKey() || "").trim();
  if (!activeKey) {
    throw new Error("APIキーが未設定です。「APIキーを設定」から入力してください。");
  }
  state.apiKey = activeKey;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(activeKey)}`;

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
    const err = new Error(
      "APIに接続できませんでした。通信環境を確認するか、ブラウザで直接開いてお試しください。"
    );
    err.retryable = true; // 一時的な通信失敗としてリトライ対象にする
    throw err;
  }

  if (!response.ok) {
    const err = new Error(friendlyApiError(response.status, await response.text()));
    err.status = response.status;
    // 429（上限）・500系（混雑・一時障害）は待てば直ることが多い
    err.retryable = response.status === 429 || response.status >= 500;
    throw err;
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

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function notifyApiStatus(options, message) {
  if (options && typeof options.onStatus === "function") {
    try {
      options.onStatus(message);
    } catch {
      // 表示の失敗で処理を止めない
    }
  }
}

// 503・429・500系は数秒待って最大3回まで自動リトライし、
// それでもだめならフォールバックモデルで1回だけ試す。
async function callGeminiJsonWithRetry(systemInstruction, userPrompt, schema, options) {
  let lastError = null;
  for (let retry = 0; retry <= API_RETRY_DELAYS_MS.length; retry++) {
    try {
      return await callGeminiJsonOnce(systemInstruction, userPrompt, schema, options);
    } catch (err) {
      lastError = err;
      if (!err.retryable) throw err;
      if (retry < API_RETRY_DELAYS_MS.length) {
        const waitSec = Math.round(API_RETRY_DELAYS_MS[retry] / 1000);
        notifyApiStatus(
          options,
          `モデルが混雑しています。${waitSec}秒待って再試行中...（${retry + 1}/${API_RETRY_DELAYS_MS.length}回目）`
        );
        await sleepMs(API_RETRY_DELAYS_MS[retry]);
      }
    }
  }
  // 通常モデルが混雑し続けている場合は、別モデルで1回だけ試す
  notifyApiStatus(options, "混雑が続いているため、別のモデルで再試行中...");
  try {
    return await callGeminiJsonOnce(
      systemInstruction,
      userPrompt,
      schema,
      options,
      FALLBACK_MODEL_NAME
    );
  } catch (err) {
    throw err.retryable && lastError ? lastError : err;
  }
}

// validate(parsed) が真値を返したらそれを採用。形式が崩れていたら1回だけ作り直す。
async function callGeminiJson(systemInstruction, userPrompt, schema, options, validate) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const parsed = await callGeminiJsonWithRetry(
        systemInstruction,
        userPrompt,
        schema,
        options
      );
      const validated = validate ? validate(parsed) : parsed;
      if (validated) return validated;
      lastError = new Error("応答の形式が想定と違いました。");
      if (attempt === 0) {
        notifyApiStatus(options, "問題の形式が崩れていたため、作り直しています...");
      }
    } catch (err) {
      lastError = err;
      // リトライ済みのHTTPエラー・APIキー不正は作り直しても直らないので即終了
      if (err.retryable || err.status || /^APIキーが/.test(err.message)) {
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

// 問題文の中に「1. ...」「2. ...」のような選択肢が埋め込まれていたら取り除く。
// 取り除けない形（1行に選択肢が並んでいる等）なら null を返して再生成対象にする。
const EMBEDDED_CHOICE_LINE =
  /^\s*(?:[1-4]\s*[.)．:：]|[①②③④]|[A-Da-d]\s*[.)．:：]|[ア-エ]\s*[.)．:：])\s*\S/;

function stripEmbeddedChoices(questionText) {
  const lines = String(questionText).split(/\r?\n/);
  const choiceLineCount = lines.filter((line) => EMBEDDED_CHOICE_LINE.test(line)).length;
  let cleaned = questionText;
  if (choiceLineCount >= 2) {
    cleaned = lines
      .filter((line) => !EMBEDDED_CHOICE_LINE.test(line))
      .join("\n")
      .trim();
  }
  // 1行の中に「1. 〜 2. 〜」と並んでいる形は安全に切り分けられないので再生成
  if (/(?:^|\s)1\s*[.)．:：][\s\S]*\s2\s*[.)．:：]/.test(cleaned)) return null;
  if (cleaned.trim().length < 10) return null;
  return cleaned.trim();
}

function stripChoiceNumbering(choiceText) {
  return String(choiceText)
    .trim()
    .replace(/^(?:[1-4]\s*[.)．:：]|[①②③④]\s*|[A-Da-d]\s*[.)．:：]|[ア-エ]\s*[.)．:：])\s*/, "")
    .trim();
}

// 生成された問題配列を検証・正規化する。形式に合わない問題は捨てる（再生成対象）。
function normalizeQuestions(parsed, format) {
  const list = Array.isArray(parsed?.questions) ? parsed.questions : [];
  const normalized = [];
  for (const item of list) {
    if (!item || typeof item.question !== "string") continue;

    // 形式は強制する。4択設定で記述式が混ざっていたら、その問題は使わない。
    const type = item.type;
    if (format.startsWith("4択問題") && type !== "choice") continue;
    if (format.startsWith("記述式") && type !== "text") continue;
    if (type !== "choice" && type !== "text") continue;

    const question = stripEmbeddedChoices(formatMathText(item.question.trim()));
    if (!question) continue;

    const explanation = formatMathText(String(item.explanation || "").trim());
    if (!explanation) continue;

    let choices = [];
    let correctIndex = -1;
    let answer = formatMathText(String(item.answer || "").trim());

    if (type === "choice") {
      if (!Array.isArray(item.choices)) continue;
      choices = item.choices
        .map((c) => stripChoiceNumbering(formatMathText(String(c).trim())))
        .filter(Boolean);
      correctIndex = Number(item.correctIndex);
      if (choices.length !== 4) continue;
      if (new Set(choices).size !== 4) continue; // 重複した選択肢は使わない
      if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
        continue;
      }
      answer = choices[correctIndex];
    } else {
      if (!answer) continue; // 記述式は模範解答がなければ採点できない
    }

    normalized.push({
      unit: formatMathText(String(item.unit || "総合").trim()) || "総合",
      type,
      question,
      choices,
      correctIndex,
      answer,
      explanation,
      trap: formatMathText(String(item.trap || "").trim()),
    });
  }
  return normalized;
}

// 問題セット全体が設定形式に合っているか（ミックスは両形式が混ざっていること）
function questionSetMatchesFormat(questions, format, totalQuestions) {
  if (!questions.length) return false;
  if (format.startsWith("4択問題")) {
    return questions.every((q) => q.type === "choice" && q.choices.length === 4);
  }
  if (format.startsWith("記述式")) {
    return questions.every((q) => q.type === "text");
  }
  // ミックス：2問以上なら選択式と記述式の両方が入っていること
  if (totalQuestions < 2) return true;
  return (
    questions.some((q) => q.type === "choice") &&
    questions.some((q) => q.type === "text")
  );
}

function formatInstruction(format, count) {
  if (format.startsWith("4択問題")) {
    return '全問 type は "choice" にし、choices に4つの選択肢、correctIndex に正解の番号（0〜3）、answer に正解の選択肢の文を入れること。question の中には選択肢を書かないこと（「1. 〜」「2. 〜」のような並べ方も禁止）。選択肢は choices 配列だけに入れること。';
  }
  if (format.startsWith("記述式")) {
    return '全問 type は "text" にし、choices は空配列、correctIndex は -1、answer に模範解答（簡潔に）を入れること。question の中に選択肢を並べないこと。';
  }
  if (count < 2) {
    return 'type は "choice" か "text" のどちらか1つにすること。choice は choices に4つの選択肢と correctIndex（0〜3）、text は choices 空配列・correctIndex -1 とし、answer には正解または模範解答を入れること。question の中には選択肢を書かないこと（「1. 〜」「2. 〜」のような並べ方も禁止）。';
  }
  return 'type は "choice" と "text" を半分程度ずつ混ぜ、必ず両方を含めること。choice は choices に4つの選択肢と correctIndex（0〜3）、text は choices 空配列・correctIndex -1 とし、answer には正解または模範解答を入れること。question の中には選択肢を書かないこと（「1. 〜」「2. 〜」のような並べ方も禁止）。';
}

// 指定した問数だけ生成する。existingQuestions がある場合は、
// そのテーマ・問題文と重複・類似しないよう指示に入れる（残りの裏生成用）。
async function generateQuestionsBatch(count, existingQuestions, onStatus, timingKind = "first") {
  const generationStartedAt = Date.now();
  const ctx = state.generationContext || {};
  const format = ctx.format || state.format;
  const difficulty = ctx.difficulty || state.difficulty;
  const includePdf = ctx.includePdf !== false;
  const materialsText =
    typeof ctx.materials === "string" ? ctx.materials : state.materials;
  const existing = Array.isArray(existingQuestions) ? existingQuestions : [];
  const existingBlock = existing.length
    ? `
【すでに作成済みの問題（重複・類似を避けること）】
以下と同じテーマ・同じ切り口・似た問題文の問題は作らないこと。別の単元や別の切り口から出題すること。
${existing.map((q, idx) => `${idx + 1}. 単元「${q.unit}」: ${q.question}`).join("\n")}
`
    : "";
  const sourceLabel = includePdf
    ? `添付されたPDF資料（${state.pdfFiles.length}件）および以下のテキスト情報`
    : "以下のテキスト情報";
  const prompt = `
${sourceLabel}をもとに、小テストを${count}問作成してください。出題傾向の分析は不要です。

【条件】
- 出題形式：${format}。${formatInstruction(format, count)}
- 難易度：${difficulty}
- ${count}問を questions 配列にちょうど${count}件入れること。単元や切り口が被りすぎないようにすること。
- 各問題に unit（対象単元）、question（問題文。選択肢は含めない）、explanation（簡潔な解説）、trap（ひっかけ注意を1文。なければ空文字）を入れること。
${existingBlock}
【補足テキスト資料】
${materialsText || getPdfSummaryLabel()}
`.trim();

  let partial = [];
  const questions = await callGeminiJson(
    getBaseSystemInstruction(),
    prompt,
    buildQuestionSetSchema(format, count),
    {
      includePdf,
      maxOutputTokens: 8192,
      temperature: 0.7,
      onStatus,
    },
    (parsed) => {
      const normalized = normalizeQuestions(parsed, format);
      if (
        normalized.length > partial.length &&
        questionSetMatchesFormat(normalized, format, count)
      ) {
        partial = normalized;
      }
      if (normalized.length < count) return null;
      const sliced = normalized.slice(0, count);
      return questionSetMatchesFormat(sliced, format, count) ? sliced : null;
    }
  ).catch((err) => {
    // 作り直しても問題数が足りない場合は、形式に合う使える分を返す。
    // 不足分は呼び出し側（裏生成）で追加生成して補う。
    if (
      partial.length >= 1 &&
      !err.retryable &&
      !err.status &&
      questionSetMatchesFormat(partial, format, count)
    ) {
      return partial;
    }
    throw err;
  });
  recordGenerationTiming(
    count,
    (Date.now() - generationStartedAt) / 1000,
    timingKind
  );
  return questions.slice(0, count);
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
  waitingLoading.stop();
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
  state.generationContext = null; // 通常生成（講義資料から）

  els.startBtn.disabled = true;
  const sessionId = ++state.sessionId;
  const targetTotal = state.totalQuestions;
  const firstCount = Math.min(2, targetTotal);
  els.setupStatus.textContent =
    targetTotal > firstCount
      ? `まず最初の${firstCount}問を作成中...（残りは解いている間に作ります）`
      : `全${targetTotal}問を作成中...`;
  setupLoading.start({ estimateSec: estimateGenerationSec(firstCount, "first") });

  try {
    const questions = await generateQuestionsBatch(firstCount, [], (message) => {
      if (els.setupStatus) els.setupStatus.textContent = message;
      setupLoading.noteRetry(message);
    });
    if (sessionId !== state.sessionId) return; // 途中で戻された場合は捨てる
    beginQuiz(questions, targetTotal, sessionId);
    els.setupStatus.textContent = "";
    if (state.questions.length < state.totalQuestions) {
      startBackgroundGeneration(sessionId);
    }
  } catch (err) {
    if (sessionId === state.sessionId && els.setupStatus) {
      els.setupStatus.textContent = err.message;
    }
  } finally {
    setupLoading.stop();
    els.startBtn.disabled = false;
  }
}

// 生成済み（または再利用する）問題でクイズを開始する。
// targetTotal が questions.length より多い場合は、残りを裏で生成する前提。
function beginQuiz(questions, targetTotal, sessionId) {
  state.sessionId = sessionId ?? ++state.sessionId;
  state.questions = questions;
  state.totalQuestions = targetTotal ?? questions.length;
  state.currentIndex = 0;
  state.history = [];
  state.backgroundStatus = "idle";
  state.backgroundError = null;
  state.backgroundPromise = null;
  state.waitingForRest = false;
  waitingLoading.stop();
  if (els.retryRestBtn) els.retryRestBtn.classList.add("hidden");
  resetChampionshipState();
  els.setupSection.classList.add("hidden");
  els.summarySection.classList.add("hidden");
  els.quizSection.classList.remove("hidden");
  showQuestionPhase();
}

// 残りの問題を裏で生成する。既に作った問題を渡して重複・類似を避ける。
// セッションが変わっていたら（設定に戻る・再開始など）結果は捨てる。
function startBackgroundGeneration(sessionId) {
  state.backgroundStatus = "pending";
  state.backgroundError = null;
  state.backgroundStartedAt = Date.now();
  state.backgroundEstimateSec = estimateGenerationSec(
    Math.max(1, state.totalQuestions - state.questions.length),
    "background"
  );
  const promise = (async () => {
    try {
      let guard = 0;
      while (state.questions.length < state.totalQuestions) {
        if (sessionId !== state.sessionId) return;
        if (++guard > 5) {
          throw new Error("残りの問題を十分に作れませんでした。");
        }
        const remaining = state.totalQuestions - state.questions.length;
        if (guard > 1) {
          // 不足分の追加生成に入ったら目安を延長する
          const extraSec = estimateGenerationSec(remaining, "background");
          state.backgroundEstimateSec += extraSec;
          if (state.waitingForRest) waitingLoading.extendEstimate(extraSec);
        }
        const batch = await generateQuestionsBatch(
          remaining,
          [...state.questions],
          (message) => {
            if (sessionId === state.sessionId) {
              // 待機表示前でも目安がずれないよう、裏生成側の目安にも反映する
              state.backgroundEstimateSec += waitingLoading.noteRetry(message);
              if (state.waitingForRest) {
                waitingLoading.setStage(message);
              }
            }
          },
          "background"
        );
        if (sessionId !== state.sessionId) return;
        if (!batch.length) {
          throw new Error("残りの問題を作れませんでした。");
        }
        state.questions.push(...batch.slice(0, remaining));
      }
      if (sessionId !== state.sessionId) return;
      state.backgroundStatus = "done";
      if (state.waitingForRest) {
        advanceAfterWaiting();
      }
    } catch (err) {
      if (sessionId !== state.sessionId) return;
      state.backgroundStatus = "error";
      state.backgroundError = err;
      if (state.waitingForRest) {
        showWaitingError(err);
      }
    }
  })();
  state.backgroundPromise = promise;
  return promise;
}

// 残りがまだできていない状態で次の問題へ進もうとしたときの待機表示
function showWaitingPhase() {
  state.waitingForRest = true;
  stopTimer();
  els.questionPhase.classList.add("hidden");
  els.feedbackPhase.classList.add("hidden");
  els.progressLabel.textContent = `第${state.currentIndex + 2}問 / 全${state.totalQuestions}問`;
  els.quizStatus.textContent = "";
  if (els.retryRestBtn) els.retryRestBtn.classList.add("hidden");
  if (els.waitingNote) {
    els.waitingNote.textContent =
      "でき次第、自動で次の問題へ進みます。ここまでの結果はそのまま残ります。";
  }
  if (state.backgroundStatus === "idle") {
    startBackgroundGeneration(state.sessionId);
  }
  // 裏生成の開始時刻から数え、目安の残り時間を表示する
  waitingLoading.start({
    startedAt: state.backgroundStartedAt || Date.now(),
    estimateSec:
      state.backgroundEstimateSec > 0
        ? state.backgroundEstimateSec
        : estimateGenerationSec(
            Math.max(1, state.totalQuestions - state.questions.length),
            "background"
          ),
  });

  if (state.backgroundStatus === "error" && state.backgroundError) {
    showWaitingError(state.backgroundError);
  }
}

function showWaitingError(err) {
  waitingLoading.pauseForError();
  waitingLoading.setStage("残りの問題を作れませんでした。");
  if (els.waitingNote) {
    els.waitingNote.textContent = `${err.message} ここまでの結果はそのまま残ります。もう一度試してください。`;
  }
  if (els.retryRestBtn) els.retryRestBtn.classList.remove("hidden");
}

function advanceAfterWaiting() {
  if (!state.waitingForRest) return;
  if (state.currentIndex + 1 >= state.questions.length) return;
  state.waitingForRest = false;
  waitingLoading.stop();
  state.currentIndex += 1;
  showQuestionPhase();
}

function retryRestGeneration() {
  if (state.backgroundStatus === "pending") return;
  if (els.retryRestBtn) els.retryRestBtn.classList.add("hidden");
  if (els.waitingNote) {
    els.waitingNote.textContent =
      "でき次第、自動で次の問題へ進みます。ここまでの結果はそのまま残ります。";
  }
  startBackgroundGeneration(state.sessionId);
  waitingLoading.start({
    startedAt: state.backgroundStartedAt || Date.now(),
    estimateSec: state.backgroundEstimateSec,
  });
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
  recordWeaknessResult(q, verdict);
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
      {
        includePdf: false,
        maxOutputTokens: 1024,
        temperature: 0.2,
        onStatus: (message) => {
          els.quizStatus.textContent = message;
        },
      },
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
      {
        includePdf: false,
        maxOutputTokens: 1024,
        temperature: 0.4,
        onStatus: (message) => {
          els.quizStatus.textContent = message;
        },
      },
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
  if (state.currentIndex + 1 >= state.questions.length) {
    // 次の問題がまだ裏生成中（または失敗）なので待機表示を出す
    showWaitingPhase();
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

// ---- 苦手克服モードの開始 ----

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function applyModeFromSetup() {
  state.mode = els.modeSelect ? els.modeSelect.value : "normal";
  state.timeLimitSec = els.timeLimitSelect
    ? Number(els.timeLimitSelect.value)
    : 0;
}

// 保存済みの間違えた問題をシャッフルして再出題する（API不要で即開始）
function startWeaknessMode() {
  const active = activeWeaknessRecords();
  if (!active.length) {
    renderWeaknessBox();
    if (els.setupStatus) {
      els.setupStatus.textContent =
        "まだ苦手データがありません。小テストで間違えた問題が貯まると使えます。";
    }
    return;
  }
  applyModeFromSetup();
  state.generationContext = null;
  const questionObjs = shuffleArray(active).map((r) => ({
    unit: r.unit || "総合",
    type: r.type === "text" ? "text" : "choice",
    question: r.question,
    choices: Array.isArray(r.choices) ? [...r.choices] : [],
    correctIndex:
      typeof r.correctIndex === "number" ? r.correctIndex : -1,
    answer: r.answer || "",
    explanation: r.explanation || "",
    trap: r.trap || "",
  }));
  if (els.setupStatus) els.setupStatus.textContent = "";
  startReuseSession(questionObjs);
}

// 苦手単元と間違えた問題の要約（似た問題生成の資料にする）
function buildWeaknessMaterials(active) {
  const tops = weaknessTopUnits(active, 10)
    .map(([unit, count]) => `・${unit}（間違い${count}回）`)
    .join("\n");
  const sorted = [...active].sort(
    (a, b) => (b.wrongCount || 0) - (a.wrongCount || 0)
  );
  const lines = sorted.slice(0, 20).map((r, idx) => {
    const parts = [
      `${idx + 1}. 単元「${r.unit || "総合"}」間違い${r.wrongCount || 0}回`,
      `問題: ${r.question}`,
    ];
    if (r.answer) parts.push(`正解: ${r.answer}`);
    if (r.explanation) parts.push(`解説: ${r.explanation}`);
    if (r.trap) parts.push(`ひっかけ注意: ${r.trap}`);
    return parts.join("\n");
  });
  return `
以下は、学習者がこれまでに間違えた問題の記録です。同じ単元の理解を確認する新しい4択問題を作ってください。
間違えた問題そのものや、問題文・選択肢がほぼ同じ問題は作らず、同じ単元・同じ考え方を別の切り口で問う問題にすること。

【苦手単元（間違い回数順）】
${tops}

【間違えた問題の記録】
${lines.join("\n\n")}
`.trim().slice(0, 8000);
}

// 苦手単元の似た問題（新しい4択）をAPIで生成する。
// 先に2問作って開始し、残りは裏で生成する既存の仕組みを再利用する。
async function startWeaknessSimilar() {
  const active = activeWeaknessRecords();
  if (!active.length) {
    renderWeaknessBox();
    if (els.setupStatus) {
      els.setupStatus.textContent =
        "まだ苦手データがありません。小テストで間違えた問題が貯まると使えます。";
    }
    return;
  }
  const inputKey = els.apiKey ? els.apiKey.value.trim() : "";
  const apiKey = inputKey || loadSavedApiKey();
  if (!apiKey) {
    if (els.setupStatus) {
      els.setupStatus.textContent =
        "似た問題を作るにはAPIキーが必要です。「APIキーを設定」から入力してください。保存した問題の解き直しはAPIキーなしでできます。";
    }
    return;
  }
  saveApiKey(apiKey);
  state.apiKey = apiKey;
  applyModeFromSetup();
  state.format = "4択問題";
  state.difficulty = els.difficultySelect
    ? els.difficultySelect.value
    : "標準（試験本番レベル）";
  state.totalQuestions = els.questionCount
    ? Number(els.questionCount.value)
    : 5;
  state.generationContext = {
    format: "4択問題",
    difficulty: state.difficulty,
    includePdf: false,
    materials: buildWeaknessMaterials(active),
  };

  const targetTotal = state.totalQuestions;
  const firstCount = Math.min(2, targetTotal);
  const sessionId = ++state.sessionId;
  if (els.weaknessSimilarBtn) els.weaknessSimilarBtn.disabled = true;
  if (els.weaknessStartBtn) els.weaknessStartBtn.disabled = true;
  if (els.setupStatus) {
    els.setupStatus.textContent =
      targetTotal > firstCount
        ? `苦手単元の似た問題をまず${firstCount}問作成中...（残りは解いている間に作ります）`
        : `苦手単元の似た問題を${targetTotal}問作成中...`;
  }
  setupLoading.start({
    estimateSec: estimateGenerationSec(firstCount, "similar"),
  });
  try {
    const questions = await generateQuestionsBatch(
      firstCount,
      [],
      (message) => {
        if (els.setupStatus) els.setupStatus.textContent = message;
        setupLoading.noteRetry(message);
      },
      "similar"
    );
    if (sessionId !== state.sessionId) return;
    beginQuiz(questions, targetTotal, sessionId);
    if (els.setupStatus) els.setupStatus.textContent = "";
    if (state.questions.length < state.totalQuestions) {
      startBackgroundGeneration(sessionId);
    }
  } catch (err) {
    if (sessionId === state.sessionId && els.setupStatus) {
      els.setupStatus.textContent = err.message;
    }
  } finally {
    setupLoading.stop();
    renderWeaknessBox();
  }
}

function clearWeaknessData() {
  const active = activeWeaknessRecords();
  if (!active.length && !loadWeaknessRecords().length) {
    renderWeaknessBox();
    return;
  }
  let confirmed = false;
  try {
    confirmed = confirm(
      "苦手データをすべて削除しますか？この操作は取り消せません。"
    );
  } catch {
    confirmed = false;
  }
  if (!confirmed) return;
  try {
    localStorage.removeItem(STORAGE_WEAKNESS);
  } catch {
    // ストレージ制限時は無視
  }
  renderWeaknessBox();
  if (els.setupStatus) {
    els.setupStatus.textContent = "苦手データを削除しました。";
  }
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
  // 裏生成が残っていても、古いセッションの結果は混ざらないようにする
  state.sessionId += 1;
  state.backgroundStatus = "idle";
  state.backgroundError = null;
  state.backgroundPromise = null;
  state.waitingForRest = false;
  waitingLoading.stop();
  setupLoading.stop();
  els.quizSection.classList.add("hidden");
  els.summarySection.classList.add("hidden");
  els.setupSection.classList.remove("hidden");
  els.setupStatus.textContent = "";
  renderWeaknessBox();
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
if (els.retryRestBtn) els.retryRestBtn.addEventListener("click", retryRestGeneration);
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
if (els.weaknessStartBtn) {
  els.weaknessStartBtn.addEventListener("click", startWeaknessMode);
}
if (els.weaknessSimilarBtn) {
  els.weaknessSimilarBtn.addEventListener("click", startWeaknessSimilar);
}
if (els.weaknessClearBtn) {
  els.weaknessClearBtn.addEventListener("click", clearWeaknessData);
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
safeInit(renderWeaknessBox);
