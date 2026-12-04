// disha-dira.com's one script (ticket 81), on the English and Hindi home pages. No third parties, no cookies, nothing stored.
// 1. "Hear Shantha" and the free pause: each [data-audio] block stays hidden until its recording is on the site (site/audio/README.md).
// 2. "Next free call" under the hero button: the earliest ₹99 call the bot would offer now, in India time; nothing if there is none
//    within 7 days or the call fails.
// 3. Ticket 99: an ad that sends her here adds ?a=<its code> (A1, A2H, A3…). Every WhatsApp button then carries that code instead of
//    "web" ("Book a call · A1"), so the bot's "Came from" still names the ad; the language switch keeps it. Read from the address only.
(() => {
  const hi = document.documentElement.lang.startsWith("hi");

  const ad = new URLSearchParams(location.search).get("a") || "";
  if (/^[A-Za-z0-9]{1,12}$/.test(ad) && /[A-Za-z]/.test(ad)) {
    for (const link of document.querySelectorAll('a[href^="https://wa.me/"]')) {
      const url = new URL(link.href);
      const text = url.searchParams.get("text");
      if (!text || !/ · webhi$| · web$/.test(text)) continue;
      // %20 for spaces, as in the page itself: WhatsApp may show a "+" from searchParams literally (ticket 100)
      link.href = `${url.origin}${url.pathname}?text=${encodeURIComponent(text.replace(/ · webhi$| · web$/, " · " + ad))}`;
    }
    for (const link of document.querySelectorAll('a[hreflang]')) {
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin) continue;
      url.searchParams.set("a", ad);
      link.href = url.pathname + url.search + url.hash;
    }
  }

  // 4. Ticket 101: the bottom "Book" bar appears once the hero's own button has scrolled out of view.
  const dock = document.querySelector(".dock"), cta = document.querySelector(".hero .btn");
  if (dock && cta && "IntersectionObserver" in window) {
    document.body.classList.add("dockwait");
    new IntersectionObserver(([e]) => document.body.classList.toggle("dockon", !e.isIntersecting && e.boundingClientRect.top < 0)).observe(cta);
  }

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
