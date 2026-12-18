import { Miniflare } from "miniflare";
import type { D1Database } from "@cloudflare/workers-types";
import initSql from "../migrations/0001_init.sql?raw";
import messagesSql from "../migrations/0002_messages_skipped.sql?raw";
import outcomesSql from "../migrations/0003_outcomes_refunds.sql?raw";
import paidSql from "../migrations/0004_paid_amount_declined.sql?raw";
import hindiSql from "../migrations/0005_hindi_booking_steps.sql?raw";
import gatekeeperSql from "../migrations/0006_gatekeeper.sql?raw";
import packagesSql from "../migrations/0007_packages.sql?raw";
import handoffSql from "../migrations/0008_handoff.sql?raw";
import adClickSql from "../migrations/0009_ad_click.sql?raw";
import membersSql from "../migrations/0010_members.sql?raw";
import inboxSql from "../migrations/0011_inbox.sql?raw";
import socialSql from "../migrations/0012_social.sql?raw";
import socialMoreSql from "../migrations/0013_social_more.sql?raw";
import socialNoiseSql from "../migrations/0014_social_noise.sql?raw";
import followupsSql from "../migrations/0015_followups.sql?raw";
import mediaSql from "../migrations/0016_media.sql?raw";
import afterCallSql from "../migrations/0017_after_call.sql?raw";
import intentSql from "../migrations/0018_intent.sql?raw";
import pushSql from "../migrations/0019_push.sql?raw";
import notesSql from "../migrations/0020_notes_gist.sql?raw";
import servicesSql from "../migrations/0021_services.sql?raw";
import cardSql from "../migrations/0022_card_test.sql?raw";
import intakeSql from "../migrations/0023_service_intake.sql?raw";
import topicSql from "../migrations/0024_topic.sql?raw";
import tarotSql from "../migrations/0025_tarot.sql?raw";
import tarotProfileSql from "../migrations/0026_tarot_profile.sql?raw";
import tarotStorySql from "../migrations/0027_tarot_story.sql?raw";
import tarotCodesSql from "../migrations/0028_tarot_codes.sql?raw";
import tarotHomeSql from "../migrations/0029_tarot_home.sql?raw";
import tarotOrdersSql from "../migrations/0030_tarot_orders.sql?raw";
import tarotSubsSql from "../migrations/0031_tarot_subs.sql?raw";
import sourceSql from "../migrations/0032_source.sql?raw";
import takeawaysSql from "../migrations/0033_takeaways.sql?raw";
import giftsSql from "../migrations/0034_gifts.sql?raw";
import dayCancelsSql from "../migrations/0035_day_cancels.sql?raw";
import tarotPolishSql from "../migrations/0036_tarot_polish.sql?raw";
import tarotReportsSql from "../migrations/0037_tarot_reports.sql?raw";
import tarotLearnSql from "../migrations/0038_tarot_learn.sql?raw";
import tarotLangSql from "../migrations/0039_tarot_lang.sql?raw";
import channelPostsSql from "../migrations/0040_channel_posts.sql?raw";
import channelEventsSql from "../migrations/0041_channel_events.sql?raw";
import tarotDailySql from "../migrations/0042_tarot_daily.sql?raw";
import payAfterSql from "../migrations/0043_pay_after.sql?raw";
import tarotReadingsSql from "../migrations/0044_tarot_readings.sql?raw";
import talkAlertsSql from "../migrations/0045_talk_alerts.sql?raw";
import messageErrorsSql from "../migrations/0046_message_errors.sql?raw";

// D1 runs one statement per prepare(); split a migration file on ";" at line ends.
export async function applySql(db: D1Database, sql: string): Promise<void> {
  const statements = sql
    .replace(/^--.*$/gm, "")
    .split(/;\s*$/m)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  for (const s of statements) await db.prepare(s).run();
}

export const migrations = { initSql, messagesSql, outcomesSql, paidSql, hindiSql, gatekeeperSql, packagesSql, handoffSql, adClickSql, membersSql, inboxSql, socialSql, socialMoreSql, socialNoiseSql, followupsSql, mediaSql, afterCallSql, intentSql, pushSql, notesSql, servicesSql, cardSql, intakeSql, topicSql, tarotSql, tarotProfileSql, tarotStorySql, tarotCodesSql, tarotHomeSql, tarotOrdersSql, tarotSubsSql, sourceSql, takeawaysSql, giftsSql, dayCancelsSql, tarotPolishSql, tarotReportsSql, tarotLearnSql, tarotLangSql, channelPostsSql, channelEventsSql, tarotDailySql, payAfterSql, tarotReadingsSql, talkAlertsSql };

// A fresh local D1 (real workerd SQLite) with the migrations applied. `through` stops early (4 = before the Hindi/booking-steps migration, 5 = before the gatekeeper migration, 6 = before the packages migration, 7 = before the handoff migration, 8 = before the ad-click migration, 9 = before the members migration, 10 = before the inbox migration, 11 = before the social migration, 12 = before the second social migration, 13 = before the social noise migration, 14 = before the follow-ups migration, 15 = before the media migration 0016, 16 = before the after-call migration 0017, 17 = before the intent migration 0018, 18 = before the push migration 0019, 19 = before the notes and gist migration 0020, 20 = before the services migration 0021, 21 = before the CARD test migration 0022, 22 = before the intake migration 0023, 23 = before the topic migration 0024, 24 = before the tarot migration 0025, 25 = before the tarot profile migration 0026, 26 = before the tarot story migration 0027, 27 = before the tarot codes migration 0028, 28 = before the tarot home migration 0029, 29 = before the tarot orders migration 0030, 30 = before the tarot subscriptions migration 0031, 31 = before the source migration 0032, 32 = before the takeaways migration 0033, 33 = before the gifts migration 0034, 34 = before the day-cancel migration 0035, 35 = before the tarot polish migration 0036, 36 = before the tarot reports migration 0037, 37 = before the tarot learn migration 0038, 38 = before the tarot language migration 0039, 39 = before the channel posts migration 0040, 40 = before the channel events migration 0041, 41 = before the tarot daily migration 0042, 42 = before the pay-after migration 0043, 43 = before the tarot readings migration 0044, 44 = before the talk alerts migration 0045, 45 = before the message errors migration 0046).
export async function newDb(through = 46): Promise<{ db: D1Database; close: () => Promise<void> }> {
  const mf = new Miniflare({ modules: true, script: "export default {}", d1Databases: { DB: "test" } });
  const db = (await mf.getD1Database("DB")) as unknown as D1Database;
  await applySql(db, [initSql, messagesSql, outcomesSql, paidSql, hindiSql, gatekeeperSql, packagesSql, handoffSql, adClickSql, membersSql, inboxSql, socialSql, socialMoreSql, socialNoiseSql, followupsSql, mediaSql, afterCallSql, intentSql, pushSql, notesSql, servicesSql, cardSql, intakeSql, topicSql, tarotSql, tarotProfileSql, tarotStorySql, tarotCodesSql, tarotHomeSql, tarotOrdersSql, tarotSubsSql, sourceSql, takeawaysSql, giftsSql, dayCancelsSql, tarotPolishSql, tarotReportsSql, tarotLearnSql, tarotLangSql, channelPostsSql, channelEventsSql, tarotDailySql, payAfterSql, tarotReadingsSql, talkAlertsSql, messageErrorsSql].slice(0, through).join("\n"));
  return { db, close: () => mf.dispose() };
}

// Tests of the booking, payment and reminder steps start from someone who has already said they are 18+ (the age gate has its own tests).
export async function addPerson(db: D1Database, waId: string, ageOk = true): Promise<number> {
  const r = await db.prepare("INSERT INTO conversations (wa_id, age_ok_at) VALUES (?1, ?2)").bind(waId, ageOk ? "2026-01-01T00:00:00Z" : null).run();
  return r.meta.last_row_id;
}
