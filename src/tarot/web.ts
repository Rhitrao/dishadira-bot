// Ticket 70: the tarot page as an installable web app ("Add to home screen" with its own icon and name, opening full-screen at /tarot)
// and a proper preview when someone shares the /tarot link (WhatsApp, Telegram and others read the Open Graph tags). Static files only;
// no service worker, so nothing is cached on the phone beyond what the browser does anyway.
import appleIcon from "../../images/tarot-web/apple-touch-icon.png";
import icon192 from "../../images/tarot-web/icon-192.png";
import icon512 from "../../images/tarot-web/icon-512.png";
import preview from "../../images/tarot-web/preview.jpg";
import coachFace from "../../images/coach/shantha-face.webp";
import bell from "../../images/tarot-web/bell.mp3";
import shuffle from "../../images/tarot-web/shuffle.mp3";

export const WEB_FILES: Record<string, ArrayBuffer> = {
  "apple-touch-icon.png": appleIcon,
  "icon-192.png": icon192,
  "icon-512.png": icon512,
  "preview.jpg": preview,
  "shantha-face.webp": coachFace, // ticket 73: the coach's photo in the game
  "bell.mp3": bell, // ticket 89: a soft bell as a card turns (made for us: three sine tones, no samples)
  "shuffle.mp3": shuffle, // ticket 89: a soft shuffle (filtered noise)
};

export const MANIFEST = JSON.stringify({
  name: "Disha Dira Tarot",
  short_name: "Tarot",
  description: "A daily tarot ritual for calm moments.",
  id: "/tarot",
  start_url: "/tarot",
  scope: "/tarot",
  display: "standalone",
  orientation: "portrait",
  background_color: "#120f26",
  theme_color: "#120f26",
  icons: [
    { src: "/tarot/web/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/tarot/web/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  ],
});
