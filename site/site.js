// disha-dira.com's one script (ticket 81), on the English and Hindi home pages. No third parties, no cookies, nothing stored.
// 1. "Hear Shantha" and the free pause: each [data-audio] block stays hidden until its recording is on the site (site/audio/README.md).
// 2. "Next free call" under the hero button: the earliest ₹99 call the bot would offer now, in India time; nothing if there is none
//    within 7 days or the call fails.
(() => {
  const hi = document.documentElement.lang.startsWith("hi");

  for (const box of document.querySelectorAll("[data-audio]")) {
    const src = box.getAttribute("data-audio");
    fetch(src, { method: "HEAD" })
      .then((r) => {
        if (!r.ok || !(r.headers.get("Content-Type") || "").startsWith("audio/")) return;
        box.querySelector("audio").src = src;
        box.hidden = false;
      })
      .catch(() => {});
  }

  const out = document.querySelector("[data-next-free]");
  if (!out) return;
  const DAYS = hi ? ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"] : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  // "2026-12-02T14:30:00+05:30" → "today, 4:30 pm" / "आज, दोपहर 2:30" (the bot's own Hindi time words: सुबह, दोपहर, शाम from 4 pm).
  const label = (call) => {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):\d{2}\+05:30$/.exec(call || "");
    if (!m) return null;
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const ahead = Math.round((Date.parse(m[1]) - Date.parse(today)) / 86400000);
    if (ahead < 0 || ahead > 6) return null;
    const h = Number(m[2]);
    const clock = `${h % 12 || 12}:${m[3]}`;
    const day = ahead === 0 ? (hi ? "आज" : "today") : ahead === 1 ? (hi ? "कल" : "tomorrow") : DAYS[new Date(m[1] + "T12:00:00Z").getUTCDay()];
    const time = hi ? `${h < 12 ? "सुबह" : h < 16 ? "दोपहर" : "शाम"} ${clock}` : `${clock} ${h < 12 ? "am" : "pm"}`;
    return `${hi ? "अगला खाली समय" : "Next free call"}: ${day}, ${time}`;
  };
  fetch("https://bot.disha-dira.com/api/next-free")
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const text = d && label(d.call);
      if (!text) return;
      out.textContent = text;
      out.hidden = false;
    })
    .catch(() => {});
})();
