/*!
 * Replicant content script — observes the page's assets and answers the popup.
 *
 * Runs in the page's isolated world alongside detector.js. It does NOT modify
 * the page; it reads main-content text, image assets, and any AI disclosure,
 * then hands them to ReplicantDetector.analyze() when the popup asks.
 */
(function () {
  "use strict";

  function collectAssets() {
    // Main readable content: prefer semantic landmarks, fall back to <body>.
    var main =
      document.querySelector("article, main, [role='main']") ||
      document.body;
    var text = "";
    try {
      text = (main && (main.innerText || main.textContent)) || "";
    } catch (e) {
      text = (main && main.textContent) || "";
    }
    text = String(text).replace(/[ \t]+/g, " ").trim();

    // Image assets (bounded).
    var images = [];
    try {
      images = Array.prototype.slice.call(document.images || [], 0, 60).map(function (img) {
        return {
          src: img.currentSrc || img.src || "",
          width: img.naturalWidth || 0,
          height: img.naturalHeight || 0,
          alt: img.alt || ""
        };
      });
    } catch (e) { /* images are optional */ }

    // Explicit AI self-labeling anywhere on the page.
    var bodyText = "";
    try {
      bodyText = String((document.body && document.body.innerText) || "");
    } catch (e) { /* ignore */ }
    var disclosure = /\b(ai[-\s]?generated|generated\s+(?:by|with|using)\s+ai|written\s+by\s+ai|synthetic\s+content)\b/i
      .test(bodyText);

    var meta = {
      title: document.title || "",
      description: (document.querySelector('meta[name="description"]') || {}).content || "",
      disclosure: disclosure
    };

    return { text: text, images: images, meta: meta, url: location.href };
  }

  chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (msg && msg.type === "replicant:analyze") {
      var result;
      try {
        var detector = (typeof self !== "undefined" && self.ReplicantDetector) ||
          (typeof window !== "undefined" && window.ReplicantDetector);
        if (!detector || typeof detector.analyze !== "function") {
          result = { error: "detector not loaded" };
        } else {
          result = detector.analyze(collectAssets());
        }
      } catch (e) {
        result = { error: String((e && e.message) || e) };
      }
      sendResponse(result);
      return false; // synchronous response; close the message channel
    }
    return undefined; // let other listeners handle
  });
})();