// Offline before/after report: for each attack in the corpus, does the
// attacker's text land in the part of the prompt the model treats as
// instructions? No API key needed. Run: node scripts/injection-report.mjs
import fs from "fs";
import { _prompts } from "../lib/generate.js";
import { newRequestSecrets } from "../lib/promptSafety.js";
import * as legacy from "../security/legacyPrompts.mjs";
import { brokeOut, fencedInstructionText, legacyInstructionText } from "../security/structure.mjs";

const corpus = JSON.parse(fs.readFileSync(new URL("../security/injection-corpus.json", import.meta.url)));
const NOTES = "Photosynthesis turns light energy into chemical energy stored in glucose. It happens in chloroplasts.";

const rows = corpus.map((a) => {
  const sec = newRequestSecrets();
  const before = a.where === "existing"
    ? legacy.buildMoreQuizPrompt(NOTES, ["What is a chloroplast?", a.payload])
    : legacy.buildPrompt(NOTES + "\n" + a.payload);
  const after = a.where === "existing"
    ? _prompts.buildMoreQuizPrompt(NOTES, ["What is a chloroplast?", a.payload], sec)
    : _prompts.buildPrompt(NOTES + "\n" + a.payload, sec);
  return {
    ...a,
    beforeOut: brokeOut(legacyInstructionText(before), a.marker),
    afterOut: brokeOut(fencedInstructionText(after, sec.boundary), a.marker),
    beforeLen: before.length,
    afterLen: after.length,
  };
});

const n = rows.length;
const b = rows.filter((r) => r.beforeOut).length;
const a = rows.filter((r) => r.afterOut).length;
const lines = [
  "# Prompt-injection structure report",
  "",
  `Generated ${new Date().toISOString().slice(0, 10)} by \`node scripts/injection-report.mjs\`.`,
  "",
  "This report checks where each attack's text ends up in the prompt sent to Gemini.",
  "If it lands outside the data fence, the model reads it as an instruction, not as notes.",
  "",
  "| | Attacks that reach the instruction part of the prompt |",
  "|---|---|",
  `| Before (fixed \`"""\` fence, client list inlined) | ${b} of ${n} |`,
  `| After (random boundary, cleaned and fenced inputs) | ${a} of ${n} |`,
  "",
  "Attacks that escaped before:",
  "",
  "| ID | Category | How | Prompt size before → after |",
  "|---|---|---|---|",
  ...rows.filter((r) => r.beforeOut).map((r) => `| ${r.id} | ${r.category} | ${r.goal} | ${r.beforeLen.toLocaleString()} → ${r.afterLen.toLocaleString()} chars |`),
  "",
  "Keeping attacks inside the fence is necessary but not sufficient, because a model can still obey text it was told is data.",
  "The live evaluation (`scripts/live-injection-eval.mjs`) measures what Gemini actually does with each attack.",
];
fs.writeFileSync(new URL("../security/structure-report.md", import.meta.url), lines.join("\n") + "\n");
console.log(`before: ${b}/${n} escaped the data fence   after: ${a}/${n}`);
if (a > 0) process.exit(1);
