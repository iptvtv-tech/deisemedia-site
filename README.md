# deisemedia.com

Déise Media website, served by Cloudflare Pages. Private and noindex.

- `index.html` – front door: intro (countdown, doors, lights, curtains; once per visit, Skip, off for reduced motion), marquee, Watch / Join / Forgot password, server status light, help corner, Déise Media tiles. No film titles, ever.
- `robots.txt`, `_headers` – keep search engines out (X-Robots-Tag noindex).
- No build step: Cloudflare Pages framework preset "None", output directory `/`.

- `games/` – Déise Games: free games at TC Arcade (tcarcade.com) and how games night works.
- `sounds/` – Déise Sounds: shared music (Jellyfin Music library), how to listen; "opening soon" until the library is filled.
- `pages.css` – shared look for the side pages.
- `members/` – members' area behind the Picture House login, including the Déise Games night list, scoreboard and league table (function `deise-members` in the jellyfin-signup repo).

