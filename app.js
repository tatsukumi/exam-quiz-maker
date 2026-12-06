const MODEL_NAME = "gemini-3.5-flash-lite";
const STORAGE_API_KEY = "exam_maker_gemini_api_key_v1";

const state = {
  apiKey: "",
  materials: "",
  pdfFile: null, // { name, mimeType, base64 }
  format: "",
  totalQuestions: 5,
  difficulty: "",
  currentQuestion: 1,
  currentQuestionText: "",
  pendingNextQuestion: "",
  pendingSummary: "",
  history: [],
};

const els = {
  setupSection: document.getElementById("setup-section"),
  quizSection: document.getElementById("quiz-section"),
  summarySection: document.getElementById("summary-section"),
  apiKey: document.getElementById("api-key"),
  formatSelect: document.getElementById("format-select"),
  questionCount: document.getElementById("question-count"),
  difficultySelect: document.getElementById("difficulty-select"),
  fileInput: document.getElementById("file-input"),
  clearFileBtn: document.getElementById("clear-file-btn"),
  materialsText: document.getElementById("materials-text"),
  startBtn: document.getElementById("start-btn"),
  setupStatus: document.getElementById("setup-status"),
  progressLabel: document.getElementById("progress-label"),
  resetBtn: document.getElementById("reset-btn"),
  questionPhase: document.getElementById("question-phase"),
  feedbackPhase: document.getElementById("feedback-phase"),
  feedbackContent: document.getElementById("feedback-content"),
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
  weaknessReviewBtn: document.getElementById("weakness-review-btn"),
  restartSameBtn: document.getElementById("restart-same-btn"),
  backToSetupBtn: document.getElementById("back-to-setup-btn"),
  summaryStatus: document.getElementById("summary-status"),
};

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
  toggleBtn.style.marginBottom = "10px";
  toggleBtn.style.fontSize = "0.85rem";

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

  // 定積分: ∫(a→b), ∫[a→b], ∫[a, b], ∫(a, b)
  working = working.replace(
    /∫\s*[\(\[]\s*([^→,\]]+?)\s*(?:→|,|〜|~)\s*([^\)\]]+?)\s*[\)\]]/g,
    (_, lower, upper) => stash(buildStackedOperatorHtml("∫", upper, lower))
  );

  // シグマ: ∑(k=1→n), ∑[k=1→n], ∑(k=1, n), ∑(k=1..n)
  working = working.replace(
    /∑\s*[\(\[]\s*([^→,.\]]+?)\s*(?:→|,|\.\.|〜|~)\s*([^\)\]]+?)\s*[\)\]]/g,
    (_, lower, upper) => stash(buildStackedOperatorHtml("∑", upper, lower))
  );

  // 角括弧の後ろの積分区間: ](0→4), ][0, 4], ](a→b)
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

async function callGemini(systemInstruction, userPrompt, includePdf = false) {
  const activeKey = (state.apiKey || loadSavedApiKey() || "").trim();
  if (!activeKey) {
    throw new Error("APIキーが未設定です。「APIキーを設定」から入力してください。");
  }
  state.apiKey = activeKey;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent?key=${encodeURIComponent(activeKey)}`;

  const parts = [];
  if (includePdf && state.pdfFile) {
    parts.push({
      inline_data: {
        mime_type: state.pdfFile.mimeType,
        data: state.pdfFile.base64,
      },
    });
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

/**
 * 問題文から4つの選択肢を抽出する
 * 対応例:
 * 1. xxx / 2) xxx / ① xxx / A. xxx / ア. xxx
 */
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
}

function setSummaryButtonsDisabled(disabled) {
  els.weaknessReviewBtn.disabled = disabled;
  els.restartSameBtn.disabled = disabled;
  els.backToSetupBtn.disabled = disabled;
}

async function startSession() {
  const inputKey = els.apiKey ? els.apiKey.value.trim() : "";
  const apiKey = inputKey || loadSavedApiKey();
  const materials = els.materialsText.value.trim();

  if (!apiKey) {
    els.setupStatus.textContent = "APIキーが未設定です。「APIキーを設定」から入力してください。";
    return;
  }
  if (!materials && !state.pdfFile) {
    els.setupStatus.textContent = "PDFファイルを選ぶか、講義スライド・過去問のテキストを入力してください。";
    return;
  }

  saveApiKey(apiKey);
  state.apiKey = apiKey;
  if (els.apiKey && els.apiKey.value !== apiKey) {
    els.apiKey.value = apiKey;
  }
  state.materials = materials;
  state.format = els.formatSelect.value;
  state.totalQuestions = Number(els.questionCount.value);
  state.difficulty = els.difficultySelect.value;
  state.currentQuestion = 1;
  state.pendingNextQuestion = "";
  state.pendingSummary = "";
  state.history = [];

  els.startBtn.disabled = true;
  els.setupStatus.textContent = "第1問を作成中...";

  const prompt = `
添付されたPDF資料および以下のテキスト情報をもとに、「第1問 / 全${state.totalQuestions}問」を1問だけ作成してください。出題傾向の分析は不要です。

【条件】
- 出題形式：${state.format}
- 難易度：${state.difficulty}
- 数式・四則演算・対数・積分・総和はLaTeX記法を使わず、「×」「÷」「∫(下端→上端)」「[...](下端→上端)」「∑(下側→上側)」「log」「ln」「²」「³」などの通常表記で書くこと。

【出力フォーマット】
<QUESTION>
（対象単元・推定難易度を明記し、第1問を1問だけ出題。4択の場合は1.〜4.を各行に1回だけ明記）
</QUESTION>

【補足テキスト資料】
${state.materials || "（PDF資料を参照）"}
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

  setAnswerButtonsDisabled(true);
  els.quizStatus.textContent = isLastQuestion
    ? "最終問題を採点し、総括を作成中..."
    : "採点・解説を作成中...";

  const historySummary = state.history
    .map((item, idx) => `第${idx + 1}問の回答: ${item.answer}`)
    .join("\n");

  const prompt = `
【補足テキスト資料】
${state.materials || "（添付PDF資料を参照）"}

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
   - 判定（正解 / 不正解 / 惜しい（部分点） / パス）
   - 解説（結論と理由、計算問題なら途中式・単位も明記）
   - ひっかけ注意（1〜2行）
${
  isLastQuestion
    ? `2. 今回は最終問題なので、続けて <SUMMARY> タグ内にセッション総括を書いてください。
   - 正答率と、間違えた・パスした問題の単元一覧
   - 優先して見直すべき復習ポイント（3点以内）`
    : `2. 続けて <NEXT_QUESTION> タグ内に「第${state.currentQuestion + 1}問 / 全${state.totalQuestions}問」を1問だけ出題してください（これまでの問題と単元や切り口が被りすぎないようにすること。4択の場合は1.〜4.を各行に1回だけ明記）。`
}
`.trim();

  try {
    const raw = await callGemini(getBaseSystemInstruction(), prompt, false);
    const feedback = formatMathText(extractTag(raw, "FEEDBACK") || raw);

    state.history.push({
      question: state.currentQuestionText,
      answer: userAnswer,
      feedback,
    });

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
  } catch (err) {
    els.quizStatus.textContent = err.message;
  } finally {
    setAnswerButtonsDisabled(false);
  }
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
    setMathContent(els.summaryContent, state.pendingSummary);
    els.summaryStatus.textContent = "";
    setSummaryButtonsDisabled(false);
    els.quizSection.classList.add("hidden");
    els.summarySection.classList.remove("hidden");
    return;
  }

  state.currentQuestion += 1;
  showQuestionPhase(state.pendingNextQuestion);
}

async function startWeaknessReview() {
  if (!state.history.length) {
    resetToSetup();
    return;
  }

  const reviewCount = Math.min(3, state.totalQuestions);
  state.currentQuestion = 1;
  state.totalQuestions = reviewCount;
  state.pendingNextQuestion = "";
  state.pendingSummary = "";

  const historyForReview = state.history
    .map(
      (item, idx) =>
        `第${idx + 1}問\n問題: ${item.question}\n回答: ${item.answer}\n採点・解説: ${item.feedback}`
    )
    .join("\n\n");

  state.history = [];

  setSummaryButtonsDisabled(true);
  els.summaryStatus.textContent = "苦手・パス単元の復習テストを作成中...";

  const prompt = `
これまでの小テスト結果をもとに、間違えた問題や「パス」した問題、理解が不十分だった単元を優先して復習する「第1問 / 全${state.totalQuestions}問」を1問だけ作成してください。出題傾向の分析は不要です。

【条件】
- 出題形式：${state.format}
- 難易度：${state.difficulty}
- 数式・四則演算・対数・積分・総和はLaTeX記法を使わず、「×」「÷」「∫(下端→上端)」「[...](下端→上端)」「∑(下側→上側)」「log」「ln」「²」「³」などの通常表記で書くこと。

【前回の問題・回答・採点履歴】
${historyForReview}

【出力フォーマット】
<QUESTION>
（対象単元・復習理由・推定難易度を明記し、第1問を1問だけ出題。4択の場合は1.〜4.を各行に1回だけ明記）
</QUESTION>

【補足テキスト資料】
${state.materials || "（PDF資料を参照）"}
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

function clearSelectedFile() {
  if (els.fileInput) {
    els.fileInput.value = "";
  }
  state.pdfFile = null;
  els.setupStatus.textContent = "選択したファイルを解除しました。";
}

function resetToSetup() {
  els.quizSection.classList.add("hidden");
  els.summarySection.classList.add("hidden");
  els.setupSection.classList.remove("hidden");
  els.setupStatus.textContent = "";
}

injectMathStyles();
setupApiKeyAutoMode();

els.startBtn.addEventListener("click", startSession);
els.submitAnswerBtn.addEventListener("click", handleAnswerSubmit);
els.passBtn.addEventListener("click", handlePass);
els.nextQuestionBtn.addEventListener("click", handleNextStep);
els.resetBtn.addEventListener("click", resetToSetup);
els.weaknessReviewBtn.addEventListener("click", startWeaknessReview);
els.restartSameBtn.addEventListener("click", () => {
  els.summaryStatus.textContent = "";
  startSession();
});
els.backToSetupBtn.addEventListener("click", () => {
  els.summaryStatus.textContent = "";
  resetToSetup();
});
if (els.clearFileBtn) {
  els.clearFileBtn.addEventListener("click", clearSelectedFile);
}

if (els.fileInput) {
  els.fileInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      const base64 = await fileToBase64(file);
      state.pdfFile = {
        name: file.name,
        mimeType: "application/pdf",
        base64,
      };
      els.setupStatus.textContent = `PDF「${file.name}」を読み込みました（開始時に送信されます）。`;
    } else {
      state.pdfFile = null;
      els.materialsText.value = await file.text();
      els.setupStatus.textContent = `「${file.name}」を読み込みました。`;
    }
  });
}