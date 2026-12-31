// The prompt builders exactly as they were before the prompt-injection
// defenses (commit 96e1747). Kept only so the report can compare before/after.
const NL = String.fromCharCode(10);

export function buildPrompt(src) {
  return [
    "You are NousMax, a study assistant. From the SOURCE below, build a study set:",
    "- title: a short topic title.",
    "- summary: comprehensive study notes as an array of bullet points. Cover essentially EVERYTHING in the source — every key idea, definition, fact, name, date, formula, cause/effect and relationship — so a student could revise from the bullets alone. Each bullet is one clear, self-contained point. Use as many bullets as the material needs (there is no upper limit); do not artificially shorten or drop details.",
    "- flashcards: 6 active-recall question/answer pairs. Questions test understanding, not trivia.",
    "- quiz: 3-4 multiple-choice questions. Each has EXACTLY 4 options, correct is the 0-based index of the right one, and explanation is one sentence on why that option is right. Make the wrong options plausible.",
    "Stay strictly faithful to the SOURCE. If the source is too short or unclear, do your best with what is given.",
    "",
    "SOURCE:",
    '"""',
    src,
    '"""',
  ].join(NL);
}

export function buildMoreQuizPrompt(src, existing) {
  const lines = [
    "You are NousMax, a study assistant. Write NEW multiple-choice quiz questions based ONLY on the SOURCE below.",
    "- Each question has EXACTLY 4 options, correct is the 0-based index of the right one, and explanation is one sentence on why that option is right.",
    "- Make the wrong options plausible. Test understanding, not trivia.",
    "- Produce up to 4 questions.",
    "Do NOT repeat or closely paraphrase any of these already-asked questions:",
  ];
  const ex = Array.isArray(existing) ? existing.slice(0, 60) : [];
  for (const q of ex) lines.push("- " + String(q));
  lines.push("If the SOURCE genuinely has no more distinct, fair questions left, return an empty quiz array.");
  lines.push("");
  lines.push("SOURCE:");
  lines.push('"""');
  lines.push(src);
  lines.push('"""');
  return lines.join(NL);
}
