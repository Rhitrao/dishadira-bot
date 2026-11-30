# Disha Dira Tarot: the Android app (ticket 60)

A Capacitor shell around the tarot game the Worker serves at `/tarot`. The app opens the game
(`capacitor.config.json` → `server.url`, the test game by default), so every change to the game reaches
the app without a new install. What the app adds: an icon on the phone, a full-screen ritual, and the
daily reminder (`@capacitor/local-notifications`, set from the home screen, nothing sent to us).

- Build: GitHub → Actions → **Android app** → Run workflow (test or live). Download the APK from the
  run's Artifacts, copy it to an Android phone and open it (allow "install unknown apps" once).
- Log in: tap **Continue with WhatsApp**, send the pre-typed `TAROT <code>`, come back to the app.
- Icons and splash: `assets/` (drawn from the card back's lotus), made into Android sizes with
  `npx @capacitor/assets generate --android`.
- The app's pages say "DishaDiraApp" in their user agent: the game sells nothing inside the app (ticket 62).

## The Play Store release (ticket 63)
1. **Upload key, once**: on GitHub, Code → Codespaces → Create codespace on main. In its terminal run
   `bash app/make-upload-key.sh`. It saves the key in the repository's Actions secrets and leaves a backup in
   `~/disha-dira-upload-key/`: download that folder, keep it private, delete the Codespace. Never commit it.
2. **Build**: Actions → **Android app** → Run workflow → target `release`, version e.g. `1.0.0`. The run's
   Artifacts hold `app-release.aab`, signed with the upload key and opening the live game.
3. **Upload**: Play Console → the app → Testing → Closed testing → Create release → upload the .aab
   (accept Play App Signing: Google keeps the signing key; a lost upload key can be reset by Google).
4. Every later upload: run the workflow again with a higher version; the build number goes up by itself.
- Not yet: Google Play billing (passes are sold only on the website), the home-screen widget, offline cards, iOS.

## iOS (ticket 66)
- `app/ios/` is the iOS project (Capacitor 8, Swift Package Manager; the plugins come from `node_modules`).
- Actions → **iOS app** builds it for the iPhone simulator on a Mac runner, unsigned, to prove it compiles.
- Not yet: the Apple Developer account (Amma's), signing, TestFlight, the App Store listing.
  Apple rejects apps that are only a website in a frame (guideline 4.2) and treats fortune telling as a crowded
  category (4.3b): the app's own touches (daily reminder, haptics, share sheet) and Shantha Rao's own content
  are what the review notes must lead with.
