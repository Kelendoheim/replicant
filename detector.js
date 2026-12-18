/*!
 * Replicant — heuristic AI-content confidence detector.
 *
 * Loads in two contexts:
 *   - browser content script: defines `self.ReplicantDetector`
 *   - Node (tests):            `module.exports`
 *
 * The detector is intentionally TRANSPARENT: every signal is reported with its
 * own score and evidence, and the composite is a weighted blend — not a black
 * box. AI-text detection is genuinely uncertain; this returns a signal, never a
 * verdict (see DISCLAIMER).
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory();
  } else {
    root.ReplicantDetector = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var VERSION = "0.1.0";

  // Hallmark phrases over-represented in long-form AI text. Curated, not
  // exhaustive; multi-word idioms carry more signal than single words.
  var AI_PHRASES = [
    "delve into", "delve", "moreover", "furthermore", "in conclusion",
    "it's important to note", "it is important to note", "it's worth noting",
    "it is worth noting", "in today's", "tapestry", "leverage", "seamless",
    "seamlessly", "game-changer", "unlock", "unlocking", "a testament to",
    "plays a crucial role", "play a crucial role", "plays a vital role",
    "shed light on", "paramount", "pivotal", "ever-evolving", "rapidly evolving",
    "in the realm of", "when it comes to", "underscores", "showcases",
    "harness", "foster", "fostering", "cultivate", "transformative",
    "cutting-edge", "state-of-the-art", "myriad", "plethora", "intricacies",
    "compelling", "empower", "empowering", "revolutionize", "the world of",
    "in the world of", "elevate", "navigate the", "robust", "seamless integration",
    "delves into", "a wide range of", "a myriad of", "plays a key role"
  ];

  // Vague / hedging language — common in AI prose, also in cautious human prose.
  // Weak signal on its own; contributes a little.
  var HEDGING = [
    "may", "might", "could", "possibly", "potentially", "perhaps", "generally",
    "typically", "often", "usually", "somewhat", "fairly", "arguably",
    "essentially", "basically", "virtually"
  ];

  // Explicit self-labeling: a page that says it is AI-generated. Strongest signal.
  var STRONG_DISCLOSURE = /\b(ai[-\s]?generated|generated\s+(?:by|with|using)\s+ai|written\s+by\s+ai|synthetic\s+content)\b/i;

  var DISCLAIMER =
    "Replicant returns a heuristic confidence estimate from surface signals " +
    "(phrasing, structure, disclosure). It is NOT proof of AI authorship. " +
    "Automated AI detection has well-documented false positives and negatives — " +
    "it can unfairly flag non-native or formal writers — so treat this as one " +
    "input, not a verdict.";

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function countOccurrences(haystackLower, phrase) {
    var re = new RegExp("(^|[^a-z])" + escapeRegExp(phrase.toLowerCase()) + "([^a-z]|$)", "g");
    var m = haystackLower.match(re);
    return m ? m.length : 0;
  }

  function avg(a) {
    return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0;
  }

  function stddev(a) {
    if (a.length < 2) return 0;
    var m = avg(a);
    var v = avg(a.map(function (x) { return (x - m) * (x - m); }));
    return Math.sqrt(v);
  }

  function clamp01(x) {
    return Math.max(0, Math.min(1, x));
  }

  function bandFor(score) {
    if (score >= 75) return { band: "likely-ai", label: "Likely AI-generated" };
    if (score >= 50) return { band: "probable-ai", label: "Mixed signals, leaning AI" };
    if (score >= 25) return { band: "uncertain", label: "Inconclusive" };
    return { band: "likely-human", label: "Likely human-written" };
  }

  /**
   * @param {object} assets
   * @param {string} assets.text      main readable text of the page
   * @param {Array}  [assets.images]  [{src,width,height,alt}]
   * @param {object} [assets.meta]    {title,description,disclosure}
   * @param {string} [assets.url]
   * @returns {object} {score,band,bandLabel,signals[],wordCount,...,disclaimer}
   */
  function analyze(assets) {
    assets = assets || {};
    var text = String(assets.text == null ? "" : assets.text);
    var images = Array.isArray(assets.images) ? assets.images : [];
    var meta = assets.meta || {};
    var words = text.split(/\s+/).filter(function (w) { return w.length > 0; });
    var wordCount = words.length;

    var result = {
      tool: "replicant",
      version: VERSION,
      generatedAt: new Date().toISOString(),
      url: assets.url || null,
      wordCount: wordCount,
      imageCount: images.length,
      score: null,
      band: "unknown",
      bandLabel: "",
      reason: null,
      signals: [],
      disclaimer: DISCLAIMER
    };

    // Honest terminal state: not enough text to say anything meaningful.
    if (wordCount < 40) {
      result.band = "insufficient-text";
      result.bandLabel = "Not enough text to analyze";
      result.reason =
        "This page has only " + wordCount + " readable word(s). Replicant needs " +
        "roughly 40+ words of body text before it will estimate anything.";
      return result;
    }

    var lower = text.toLowerCase();
    var signals = [];

    // --- Signal 1: AI-typical phrase density -------------------------------
    var phraseHits = 0;
    var matched = [];
    for (var i = 0; i < AI_PHRASES.length; i++) {
      var c = countOccurrences(lower, AI_PHRASES[i]);
      if (c > 0) { phraseHits += c; matched.push(AI_PHRASES[i]); }
    }
    var phraseDensity = (phraseHits / wordCount) * 1000;
    var phraseScore = clamp01(phraseDensity / 4); // 4+ hallmark hits / 1k words -> 1.0
    signals.push({
      key: "aiPhrases", label: "AI-typical phrasing", score01: phraseScore, weight: 0.22,
      detail: phraseHits + " hallmark phrase hit(s) across " + wordCount + " words (" +
        phraseDensity.toFixed(1) + " per 1k)",
      evidence: matched.slice(0, 8)
    });

    // --- Signal 2: burstiness (sentence-length variation) ------------------
    // Human prose varies sentence length; LLM prose tends toward uniformity.
    var sentences = text
      .split(/[.!?]+\s|\n+/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return s.split(/\s+/).length >= 3; });
    var sentLens = sentences.map(function (s) { return s.split(/\s+/).length; });
    var cv = 0;
    if (sentLens.length >= 3) {
      var m = avg(sentLens);
      var sd = stddev(sentLens);
      cv = m > 0 ? sd / m : 0;
    }
    var burstScore = sentLens.length >= 3 ? clamp01(1 - cv / 0.55) : 0.5;
    signals.push({
      key: "burstiness", label: "Sentence-length uniformity", weight: 0.18, score01: burstScore,
      detail: sentLens.length + " sentence(s); length CV " + cv.toFixed(2) +
        (cv < 0.35 ? " (notably uniform)" : "")
    });

    // --- Signal 3: hedging density -----------------------------------------
    var hedgeHits = 0;
    for (var h = 0; h < HEDGING.length; h++) hedgeHits += countOccurrences(lower, HEDGING[h]);
    var hedgeDensity = (hedgeHits / wordCount) * 1000;
    var hedgeScore = clamp01(hedgeDensity / 8);
    signals.push({
      key: "hedging", label: "Hedging / vagueness", score01: hedgeScore, weight: 0.08,
      detail: hedgeHits + " hedging word(s) (" + hedgeDensity.toFixed(1) + " per 1k)"
    });

    // --- Signal 4: repetitive phrasing (repeated word pairs) ---------------
    var bigramCount = {};
    var cleaned = words.map(function (w) {
      return w.toLowerCase().replace(/[^a-z0-9']/g, "");
    });
    for (var b = 1; b < cleaned.length; b++) {
      if (!cleaned[b - 1] || !cleaned[b]) continue;
      var key = cleaned[b - 1] + " " + cleaned[b];
      bigramCount[key] = (bigramCount[key] || 0) + 1;
    }
    var repeated = 0;
    for (var bk in bigramCount) {
      if (Object.prototype.hasOwnProperty.call(bigramCount, bk) && bigramCount[bk] >= 3) repeated++;
    }
    var repScore = clamp01((repeated / wordCount) * 1000 / 2);
    signals.push({
      key: "repetition", label: "Repetitive phrasing", score01: repScore, weight: 0.08,
      detail: repeated + " word-pair(s) repeated 3+ times"
    });

    // --- Signal 5: paragraph / structural uniformity -----------------------
    var paras = text
      .split(/\n\s*\n|\n/)
      .map(function (p) { return p.trim(); })
      .filter(function (p) { return p.split(/\s+/).length >= 5; });
    var paraScore = 0.5;
    if (paras.length >= 3) {
      var plens = paras.map(function (p) { return p.split(/\s+/).length; });
      var pm = avg(plens);
      var psd = stddev(plens);
      var pcv = pm > 0 ? psd / pm : 0;
      paraScore = clamp01(1 - pcv / 0.6);
    }
    signals.push({
      key: "structure", label: "Paragraph uniformity", score01: paraScore, weight: 0.10,
      detail: paras.length + " paragraph(s) measured"
    });

    // --- Signal 6: explicit disclosure -------------------------------------
    var disclosure = Boolean(meta.disclosure) || STRONG_DISCLOSURE.test(text);
    signals.push({
      key: "disclosure", label: "Explicit AI disclosure", score01: disclosure ? 1 : 0, weight: 0.14,
      detail: disclosure
        ? "Page carries an AI-generated label / disclosure"
        : "No explicit AI label found"
    });

    // --- Signal 7: image assets (weak, honest limitation) ------------------
    // Without image metadata/EXIF or a vision model, image provenance is not
    // reliably observable from the page alone. Reported, but near-neutral.
    signals.push({
      key: "images", label: "Image assets", score01: 0.5, weight: 0.10,
      detail: images.length + " image(s) observed; provenance not observable from the " +
        "page alone (no EXIF/vision in this version)"
    });

    // --- Combine -----------------------------------------------------------
    var total = 0, wsum = 0;
    for (var s = 0; s < signals.length; s++) {
      total += signals[s].score01 * signals[s].weight;
      wsum += signals[s].weight;
    }
    var score = Math.round((total / wsum) * 100);

    // Disclosure is a strong upward modifier, not just another weighted term.
    if (disclosure) score = Math.min(100, Math.max(score, score + 15));

    var b = bandFor(score);
    result.score = score;
    result.band = b.band;
    result.bandLabel = b.label;
    result.signals = signals;
    return result;
  }

  return {
    analyze: analyze,
    AI_PHRASES: AI_PHRASES,
    HEDGING: HEDGING,
    version: VERSION,
    DISCLAIMER: DISCLAIMER
  };
});