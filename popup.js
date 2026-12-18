/*!
 * Replicant popup — asks the content script to analyze the page, renders the
 * score + full signal breakdown, and sets the toolbar badge.
 *
 * All processing happens on-device; nothing is sent off the machine.
 */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function colorFor(score) {
    if (score >= 75) return "var(--red)";
    if (score >= 50) return "var(--orange)";
    if (score >= 25) return "var(--amber)";
    return "var(--green)";
  }

  function setBadge(score) {
    if (score == null) {
      chrome.action.setBadgeText({ text: "" });
      return;
    }
    chrome.action.setBadgeText({ text: String(score) });
    chrome.action.setBadgeBackgroundColor({ color: colorFor(score) });
  }

  function renderError(msg) {
    $("status").classList.add("hidden");
    $("result").classList.add("hidden");
    var el = $("error");
    el.textContent = msg;
    el.classList.remove("hidden");
    setBadge(null);
  }

  function render(result) {
    $("status").classList.add("hidden");
    $("error").classList.add("hidden");
    var resultEl = $("result");
    resultEl.classList.remove("hidden");

    var scoreEl = $("score");
    var reasonEl = $("reason");

    if (result.score == null) {
      // honest terminal state: not enough text
      scoreEl.textContent = "–";
      scoreEl.style.color = "var(--muted)";
      $("band").textContent = result.bandLabel || "Unknown";
      $("gaugeFill").style.width = "0%";
      $("metaLine").textContent = result.wordCount + " words · " + result.imageCount + " images";
      reasonEl.textContent = result.reason || "";
      reasonEl.classList.remove("hidden");
      $("signals").innerHTML = "";
      $("disclaimer").textContent = result.disclaimer || "";
      setBadge(null);
      return;
    }

    scoreEl.textContent = String(result.score);
    scoreEl.style.color = colorFor(result.score);
    $("band").textContent = result.bandLabel || "";
    $("gaugeFill").style.width = result.score + "%";
    $("gaugeFill").style.background = colorFor(result.score);
    $("metaLine").textContent =
      result.wordCount + " words · " + result.imageCount + " images · " +
      result.signals.length + " signals";

    // signal breakdown
    var html = "";
    result.signals.forEach(function (sig) {
      var pct = Math.round((sig.score01 || 0) * 100);
      var col = colorFor(pct);
      html += '<div class="signal">' +
        '<div class="row"><span class="name">' + esc(sig.label) + "</span>" +
        '<span class="val">' + pct + "%</span></div>" +
        '<div class="bar"><div class="fill" style="width:' + pct + "%;background:" + col + '"></div></div>' +
        '<div class="detail">' + esc(sig.detail || "") + "</div>" +
        (sig.evidence && sig.evidence.length
          ? '<div class="evidence">e.g. “' + esc(sig.evidence.join(", ")) + "”</div>"
          : "") +
        "</div>";
    });
    $("signals").innerHTML = html;

    $("disclaimer").textContent = result.disclaimer || "";
    setBadge(result.score);
  }

  async function analyze() {
    var statusEl = $("status");
    var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    var tab = tabs && tabs[0];
    if (!tab || tab.id == null) {
      renderError("No active tab found.");
      return;
    }
    statusEl.textContent = "Observing page assets…";
    try {
      var result = await chrome.tabs.sendMessage(tab.id, { type: "replicant:analyze" });
      if (!result) {
        renderError("No response from the page. Try reloading the page, then reopen this panel.");
        return;
      }
      if (result.error) {
        renderError("Analysis failed: " + result.error);
        return;
      }
      render(result);
    } catch (e) {
      renderError(
        "Can't analyze this page (" + ((e && e.message) || e) + "). " +
        "Browser-internal pages (chrome://), the Chrome Web Store, and some " +
        "protected pages don't allow content scripts."
      );
    }
  }

  document.addEventListener("DOMContentLoaded", analyze);
})();