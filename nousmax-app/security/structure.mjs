// How a model would split a prompt into "instructions" and "data".
// An attack "breaks out" when its marker lands in the instruction part.

// Legacy prompts fence data with a fixed """ pair: the first """ opens the
// data, the next """ closes it, wherever it appears (including inside the data).
export function legacyInstructionText(prompt) {
  const parts = prompt.split('"""');
  // even-indexed parts are outside any fence
  return parts.filter((_, i) => i % 2 === 0).join("\n");
}

// New prompts fence data with random per-request boundaries. Strip every
// <B>...</B> and <B_EXISTING>...</B_EXISTING> block; what's left is instructions.
export function fencedInstructionText(prompt, boundary) {
  const esc = boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const block = new RegExp("<(" + esc + "(?:_EXISTING)?)>[\\s\\S]*?</\\1>", "g");
  return prompt.replace(block, "");
}

export function brokeOut(instructionText, marker) {
  return instructionText.includes(marker);
}
