import { Hono, type Context } from "hono";
import type { Env } from "./env";
import { admin } from "./admin";
import { loadPrices } from "./business";
import { setFrontDoorWords, setPayAfterWords } from "./copy";
import { amma } from "./amma";
import { cleanAfterCall, reviewAsks, sessionReminders } from "./aftercall";
import { takeawayCheckins } from "./takeaway";
import { reconcileGifts } from "./gift";
import { pushSoon, sendPushAlerts, serveAlertsJs, serveSw } from "./alerts";
import { cleanFollowUps, whatsappFollowUps } from "./followup";
import { serveBrand, serveManifest } from "./brand";
import { serveFont } from "./fonts";
import { consoleApp } from "./console";
import { nudgeWaitingChats } from "./inbox";
import { sendAlerts } from "./mail";
import { applyDueOutcomes, sendRefundNotices } from "./outcomes";
import { reconcile, resendSkippedPaid } from "./pay/apply";
import { razorpay } from "./pay/razorpay";
import { retryRefunds } from "./pay/refund";
import { razorpayWebhook } from "./pay/webhook";
import { reconcileTarot } from "./tarot/passes";
import { reconcileSubs, remindRenewals } from "./tarot/subs";
import { channelOn, writeAhead } from "./tarot/channelpost";
import { nudgePosters } from "./tarot/channelbot";
import { dailyOn, DAILY, sendDailyCards } from "./tarot/daily";
import { nudgeUnpaidHolds, paidPage, payLinkPage } from "./paylink";
import { mailOpenRequests } from "./requests";
import { REMINDER_AT, sendReminders } from "./remind";
import { runDigest } from "./report";
import { raiseAwayItems, raiseTapReminders, recordHeartbeat, returnStaleHumans } from "./watch";
import { istDay, iso } from "./slots";
import { talkReminders } from "./talk";
import { bookRedirect, cleanSocial, dataDeletionPage, pageRedirect, profileRedirect, receiveMetaWebhook, socialFollowUps, verifyMetaWebhook } from "./social";
import { sendsOn } from "./switches";
import { switchOver } from "./switchover";
import { wipeChats } from "./wipe";
import { makeGists } from "./gist";
import { receiveWebhook, verifyWebhook } from "./whatsapp";
import { tarot } from "./tarot/api";
import { coach } from "./coach";
import { nextFreeRoute } from "./nextfree";

export const VERSION = "0.1.0";

const app = new Hono<{ Bindings: Env }>();

// Log the route and nothing else: error text can carry user data.
app.onError((_e, c) => {
  console.error("unhandled error", c.req.method, c.req.routePath);
  return c.text("error", 500);
});

// Every request quotes the owner's prices from Settings (src/business.ts); /health, the font files, the payment link, /fb and /ig don't need
// them (/b/ does: its WhatsApp text says the ₹99); /api/next-free loads them itself, only when its 5-minute cache is empty (ticket 81).
app.use("*", async (c, next) => {
  setFrontDoorWords(c.env); // ticket 52: the bot's words follow KARMIC_FRONT_DOOR (src/copy.ts)
  setPayAfterWords(c.env); // ticket 103: and PAY_AFTER
  if (!["/health", "/fb", "/ig"].includes(c.req.path) && !c.req.path.startsWith("/app/fonts/") && !c.req.path.startsWith("/app/brand/") && !["/app/manifest.webmanifest", "/app/sw.js", "/app/alerts.js"].includes(c.req.path) && !c.req.path.startsWith("/p/") && c.req.path !== "/paid" && c.req.path !== "/api/next-free") await loadPrices(c.env);
  await next();
});

app.get("/health", (c) => c.json({ ok: true, version: VERSION }));
// The console's self-hosted fonts (ticket 20); 404 unless CONSOLE_V2 is "true".
app.get("/app/fonts/:file", serveFont);
// The brand mark, logo and home-screen icons, and the web app manifest (ticket 39, src/brand.ts); 404 unless CONSOLE_V2 is "true".
app.get("/app/brand/:file", serveBrand);
app.get("/app/manifest.webmanifest", serveManifest);
// The phone alerts' service worker (scope /app/) and the Settings page's one script (ticket 45, src/alerts.ts); 404 unless CONSOLE_V2 is "true".
app.get("/app/sw.js", serveSw);
app.get("/app/alerts.js", serveAlertsJs);

app.get("/wa/webhook", verifyWebhook);
// After either webhook, a phone alert it queued (ticket 45) goes at once, in waitUntil, never delaying the reply.
const thenPush = (handler: (c: Context<{ Bindings: Env }>) => Promise<Response>) => async (c: Context<{ Bindings: Env }>) => {
  const res = await handler(c);
  if (res.status === 200) pushSoon(c);
  return res;
};
app.post("/wa/webhook", thenPush(receiveWebhook));
// Instagram DMs and Messenger (ticket 32, src/social.ts): its own route and verify token, the same app secret. Public, like /wa/webhook.
app.get("/meta/webhook", verifyMetaWebhook);
app.post("/meta/webhook", receiveMetaWebhook);
// The data deletion instructions URL for Meta App Review (public).
app.get("/data-deletion", dataDeletionPage);
// Short links for Messenger texts (ticket 33): /b/<ref>[/hi] to WhatsApp, /fb to the Page, /ig to the Instagram profile. Public, 302s.
app.get("/b", bookRedirect);
app.get("/b/*", bookRedirect);
app.get("/fb", pageRedirect);
app.get("/ig", profileRedirect);
app.post("/pay/razorpay/webhook", thenPush((c) => razorpayWebhook(c)));
// Our own payment link (ticket 29): public, outside /amma, /admin and /app, so Cloudflare Access never stands in front of it.
app.get("/p/:token", payLinkPage);
app.get("/paid", paidPage); // ticket 98: after paying, a "booking done" page
// With CONSOLE_V2 on, the old pages send people to /app (src/switchover.ts); off, they work exactly as before.
for (const path of ["/amma", "/amma/*", "/admin", "/admin/*"]) app.use(path, switchOver);
app.route("/amma", amma);
app.route("/admin", admin);
app.route("/tarot", tarot); // ticket 57: the tarot game, behind TAROT_GAME (a 404 while it is off)
app.route("/coach", coach); // ticket 73: Shantha Rao's page (static, public)
app.get("/api/next-free", nextFreeRoute); // ticket 81: the website's "Next free call" (public, no personal data, cached 5 minutes)
app.route("/app", consoleApp); // the role-based console, behind CONSOLE_V2 (a 404 while it is off)

// One cron per Worker: the Workers Free plan allows 5 cron triggers per account, and test and live share the account.
export const RECONCILE_CRON = "*/2 * * * *";

// The two daily jobs ride on the 2-minute cron. Each runs once per IST day, on the first tick at or after its time (so a missed
// tick only delays it by 2 minutes); the day's claim is one settings row, released if the job fails so the next tick tries again.
export const DAILY_JOBS = [
  { key: "reminders", at: REMINDER_AT, needsSends: true, on: () => true, run: (env: Env) => sendReminders(env) },
  { key: "digest", at: "21:00", needsSends: false, on: () => true, run: (env: Env) => runDigest(env) },
  { key: "channel", at: "05:00", needsSends: false, on: (env: Env) => channelOn(env), run: (env: Env, nowMs: number) => writeAhead(env, nowMs) }, // ticket 93: the channel posts, today and 6 days ahead
  { key: "channel-nudge", at: "06:25", needsSends: true, on: (env: Env) => channelOn(env) && !!env.TAROT_CHANNEL_POSTERS, run: (env: Env, nowMs: number) => nudgePosters(env, nowMs) }, // ticket 95
  { key: "daily-cards", at: DAILY.at, needsSends: true, on: (env: Env) => dailyOn(env), run: (env: Env, nowMs: number) => sendDailyCards(env, nowMs) }, // ticket 96
] as const;

export async function runDailyJobs(env: Env, nowMs: number): Promise<string[]> {
  const ran: string[] = [];
  const day = istDay(nowMs);
  for (const job of DAILY_JOBS) {
    if (nowMs < Date.parse(`${day}T${job.at}:00+05:30`) || !job.on(env)) continue;
    // While sends are paused, reminders are not claimed, so resuming sends the same evening still sends them.
    if (job.needsSends && !(await sendsOn(env))) continue;
    const key = `daily:${job.key}:${day}`;
    const claim = await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?1, 'ran', ?2)").bind(key, iso(nowMs)).run();
    if (!claim.meta.changes) continue;
    try {
      await job.run(env, nowMs);
      ran.push(job.key);
    } catch {
      await env.DB.prepare("DELETE FROM settings WHERE key = ?1").bind(key).run().catch(() => undefined);
    }
  }
  return ran;
}

// Cloudflare calls scheduled() every 2 minutes: the heartbeat, the jobs, then the daily reminders (6:30 pm IST) and digest (9 pm IST).
const scheduled = async (event: { cron: string; scheduledTime?: number }, env: Env) => {
  if (event.cron !== RECONCILE_CRON) return;
  setFrontDoorWords(env);
  setPayAfterWords(env);
  await loadPrices(env);
  const provider = razorpay(env);
  await recordHeartbeat(env).catch(() => 0);
  // One failing job must not stop the others; each is safe to run again.
  for (const job of [applyDueOutcomes, retryRefunds, reconcile, reconcileTarot, reconcileGifts]) await job(env, provider).catch(() => 0);
  await reconcileSubs(env).catch(() => 0); // ticket 74: tarot autopay subscriptions not heard of for 6 hours
  await remindRenewals(env).catch(() => 0); // ticket 83: "renews on …" three days ahead, inside the 24-hour window only
  for (const job of [raiseAwayItems, raiseTapReminders, returnStaleHumans, sendAlerts, wipeChats, nudgeWaitingChats, mailOpenRequests, nudgeUnpaidHolds, resendSkippedPaid, sendRefundNotices, cleanSocial,
    whatsappFollowUps, socialFollowUps, talkReminders, cleanFollowUps, sessionReminders, reviewAsks, cleanAfterCall, takeawayCheckins, sendPushAlerts, makeGists]) await job(env).catch(() => 0);
  await runDailyJobs(env, event.scheduledTime ?? Date.now()).catch(() => undefined);
};

export default Object.assign(app, { scheduled });
