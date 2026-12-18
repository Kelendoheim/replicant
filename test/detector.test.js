// Replicant detector tests (Node, no dependencies).
// Run:  node test/detector.test.js
"use strict";

const assert = require("assert");
const { analyze } = require("../detector.js");

let passed = 0;
let failed = 0;
function t(name, fn) {
  try {
    fn();
    console.log("PASS ", name);
    passed++;
  } catch (e) {
    console.log("FAIL ", name, "->", e.message);
    failed++;
  }
}

// Long-form, AI-flavored: hallmark phrases + uniform sentence length.
const aiText = [
  "In today's ever-evolving landscape, it is important to note that modern organizations must leverage cutting-edge tools.",
  "Moreover, the tapestry of digital transformation plays a crucial role in shaping the future of work.",
  "Furthermore, a myriad of solutions exists to navigate the complexities of the modern world.",
  "In conclusion, embracing these transformative approaches is paramount for any compelling strategy.",
  "Additionally, it is worth noting that the realm of innovation demands robust and seamless integration.",
  "Ultimately, delving into these pivotal insights will empower your organization to revolutionize its trajectory.",
].join(" ");

// Human-flavored: varied sentence length, personal, specific, few AI-isms.
const humanText = [
  "I ran to the store. It was pouring rain, so I got soaked.",
  "Mom's lasagna? Still the best I've ever eaten, and I've tried.",
  "Wait—did you hear that weird noise outside? Probably the neighbors again.",
  "Anyway, I forgot my keys. Again. Third this month. I need a system.",
  "Coffee's cold. Back to work. This is fine. Everything is fine.",
].join(" ");

t("AI-flavored text outscores human-flavored text", () => {
  const a = analyze({ text: aiText, images: [], meta: {} });
  const h = analyze({ text: humanText, images: [], meta: {} });
  assert.ok(a.score != null && h.score != null, "both should produce scores");
  assert.ok(a.score > h.score, `expected AI(${a.score}) > human(${h.score})`);
});

t("insufficient text returns an honest null score", () => {
  const r = analyze({ text: "too short", images: [], meta: {} });
  assert.strictEqual(r.score, null);
  assert.strictEqual(r.band, "insufficient-text");
  assert.ok(r.reason && r.reason.length > 0, "should explain why");
});

t("explicit disclosure does not lower the score", () => {
  const base = analyze({ text: aiText, images: [], meta: { disclosure: false } });
  const disclosed = analyze({ text: aiText, images: [], meta: { disclosure: true } });
  assert.ok(disclosed.score >= base.score, "disclosure should not lower the score");
  const sig = disclosed.signals.find((s) => s.key === "disclosure");
  assert.strictEqual(sig.score01, 1);
});

t("every signal is reported with score01 in [0,1] and a positive weight", () => {
  const r = analyze({
    text: aiText,
    images: [{ src: "x", width: 1, height: 1, alt: "" }],
    meta: {},
  });
  assert.ok(r.signals.length >= 7, "expected at least 7 signals");
  r.signals.forEach((s) => {
    assert.ok(s.score01 >= 0 && s.score01 <= 1, `${s.key} score01 out of range: ${s.score01}`);
    assert.ok(typeof s.weight === "number" && s.weight > 0, `${s.key} weight`);
    assert.ok(s.label && s.detail, `${s.key} label/detail`);
  });
});

t("composite score stays within 0-100", () => {
  const r = analyze({ text: aiText, images: [], meta: {} });
  assert.ok(r.score >= 0 && r.score <= 100, `score out of range: ${r.score}`);
});

t("handles empty / malformed input without throwing", () => {
  assert.doesNotThrow(() => analyze({}));
  assert.doesNotThrow(() => analyze(null));
  assert.doesNotThrow(() => analyze({ text: null, images: null, meta: null }));
  assert.doesNotThrow(() => analyze({ text: 123, images: "nope", meta: 5 }));
});

t("disclaimer is present and explicitly says it is not proof", () => {
  const r = analyze({ text: aiText, images: [], meta: {} });
  assert.ok(r.disclaimer && /not proof/i.test(r.disclaimer));
});

t("band labels match the score", () => {
  const r = analyze({ text: aiText, images: [], meta: {} });
  assert.ok(["likely-ai", "probable-ai", "uncertain", "likely-human"].includes(r.band));
  assert.ok(r.bandLabel && r.bandLabel.length > 0);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);