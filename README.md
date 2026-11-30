# Fit Moves Physio and Wellness Clinic: website

A fast, single-page clinic website for Fit Moves Physio and Wellness Clinic (Dr. Riya Gupta), Mayur Vihar Phase 1, Delhi. It's plain HTML, CSS and JavaScript, with no frameworks and no build step. It's hosted free on **GitHub Pages** at **https://www.fitmovesphysio.in**.

**Booking = Google Sheet + WhatsApp.** When the patient taps *Continue to WhatsApp*, the booking is saved straight away to a **private Google Sheet in the clinic's own Google account**, with an **email alert** (see "Booking backup" below), and WhatsApp opens with the details filled in for the fastest reply. If the Sheet can't be reached, the summary screen honestly says **"Not sent yet"** and the request reaches the clinic only when the patient presses Send in WhatsApp.

```
index.html               The whole website (SEO meta tags, JSON-LD schema, all sections)
css/styles.css           Styles (mobile-first)
js/main.js               Booking wizard (WhatsApp), service filters, calendar invite, map
404.html                 "Page not found" page (GitHub Pages serves it automatically)
llms.txt                 Plain-text fact sheet for AI assistants (ChatGPT, Gemini, Claude, Perplexity)
robots.txt, sitemap.xml  For search engines and AI crawlers
site.webmanifest, favicon.svg, images/   Icons, share image, photos and treatment images
.github/workflows/deploy.yml   Publishes the site to GitHub Pages on every push to main
tools/                   Treatment-image scripts and prompts (kept in the repo, never published)
tools/google-apps-script/Code.gs   Booking backup: saves each booking to the clinic's Google Sheet + email alert
```

---

## 1. Before going live

Use **Find & Replace across all files** (VS Code: `Ctrl+Shift+H`). The same values appear in several files on purpose, so search and AI engines see identical facts everywhere.

| Item | What to do | Where it appears |
|---|---|---|
| `99999 99999` | **Required.** Clinic mobile in display format (e.g. `98100 12345`). This is also the WhatsApp booking number, so a wrong number means every booking is lost | index.html, 404.html, llms.txt, js/main.js |
| `919999999999` | **Required.** Same number as `91` + 10 digits, no spaces | index.html (tel:, wa.me, schema), js/main.js, 404.html |
| `care@fitmovesphysio.in` | **Required.** Replace with the clinic's real Gmail address. There is no mailbox at this domain, and a bouncing address must not be published | index.html (contact, footer, schema), llms.txt |
| `sheetEndpoint: ''` | **Required.** The Google Sheet backup URL (ends in `/exec`), see "Booking backup" below | js/main.js |
| Sample reviews (`data-sample`) | **Required.** Replace each of the 6 with a genuine review (patient's permission; first name + initial is fine) and delete `data-sample`, or remove the card | index.html (reviews section) |
| Domain (**done**) | `https://www.fitmovesphysio.in`. Only change it if the domain changes | index.html, llms.txt, robots.txt, sitemap.xml, js/main.js |
| Address (**set** from the clinic flyer) | `P-16, Street 9, Pratap Nagar, Mayur Vihar Phase 1`, landmark "near Jeevan Anmol Hospital". Check it's written **exactly as on Google Business Profile** | index.html (5 places + schema), llms.txt, js/main.js |
| `28.60568` / `77.29431` | Exact clinic pin from Google Maps (right-click the clinic → copy the coordinates). The current pin came from a search for "16F, Pratap Nagar" | index.html (meta, schema, directions link), llms.txt, js/main.js |
| `10+ years`, "Trained in dry needling…" | Dr. Riya Gupta's real experience and trainings (BPT, MPT (Orthopaedics) is confirmed from the flyer) | index.html (hero, trust bar, about, schema, FAQ), llms.txt |
| `4.9 on Google` / `4.9` | Your real Google rating, or delete the badge until you have reviews | index.html (trust bar, reviews section) |
| Clinic hours | Real hours | index.html (book section, contact, footer, schema, FAQ), llms.txt, js/main.js (`slots`) |
| "Where does it hurt?" and "Your first visit" text | Check the wording matches how Dr. Riya actually works (visit length, what happens on day one) | index.html (`#start`, `#first-visit`, FAQ visible **and** JSON-LD), llms.txt |
| Google Maps search links (`google.com/maps/search/?api=1&query=Fit%20Moves…`) | Your Google Business Profile link and review link (GBP → Share / Ask for reviews) | index.html (trust bar, reviews section) |
| `"sameAs": []` in the schema | Links to your GBP, Practo, Justdial, Lybrate and Instagram pages | index.html `<head>` |

**Launch guard:** the deploy workflow refuses to publish while the placeholder number `99999 99999`, any `data-sample` review, `care@fitmovesphysio.in`, or an empty Google Sheet URL is still in the site. The run fails with a message saying which one. Fix it, push again, and it deploys.

### Booking backup: Google Sheet + email alert (one-time, ~10 minutes)

Do this signed in to the **clinic's own Google account** (the Gmail that should receive booking alerts).

1. Open <https://sheets.new> and name the sheet **Fit Moves bookings**.
2. In the sheet: **Extensions → Apps Script**. Delete the sample code, paste the whole of `tools/google-apps-script/Code.gs`, and click **Save** (💾).
3. In the function list at the top choose **`testBooking`** and click **Run**. Google asks for permission: **Review permissions → choose the clinic account → Advanced → Go to (unsafe) → Allow**. ("Unsafe" only means Google hasn't reviewed this private script.) A **Bookings** tab appears with a TEST row, and a test email arrives. Delete the TEST row.
4. **Deploy → New deployment →** gear icon **→ Web app**. Description: `Website bookings`. **Execute as: Me. Who has access: Anyone.** Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
5. Put that URL in `js/main.js` → `sheetEndpoint: 'https://script.google.com/macros/s/…/exec',` (or send it to whoever maintains the site).
6. Optional but recommended: choose **`setupMonthlyCleanup`** and click **Run**. Rows older than 12 months are then deleted automatically on the 1st of each month.

**Good to know:**
- The Sheet holds patients' health details. Don't share it; only the clinic account should open it.
- Each row has a **Check** column (e.g. "time today has already passed", "edited by the patient") and a **Status** column the clinic can update (New → Confirmed / Called / Cancelled).
- An edited request arrives as a new row with the **same booking ref**; the newest one counts.
- Spam protection: a hidden spam-trap field, input checks, and limits of 20 bookings per 10 minutes overall and 3 per phone number.
- If you change `Code.gs` later: **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The URL stays the same.
- Gmail sends up to about 100 alert emails a day from a script, far more than a clinic needs.

**Treatment images (Gemini):** each of the 29 treatment cards shows `images/services/<slug>.webp`. The script adds the `<img>` tag to `index.html` only once that image file exists, so the page never shows broken image slots (a card without an image shows a soft teal header). The prompts are in `tools/service-images.json`.
- *Gemini app:* run `python tools/service_images.py prompts --missing`, paste each prompt from `tools/gemini-prompts-missing.md` into Gemini, save each image under the file name shown, then run `python tools/service_images.py import <folder>`.
- *Gemini API:* save the key, and nothing else, in `%USERPROFILE%\.gemini_api_key` (never inside this repo; it's public), then run `python tools/service_images.py generate`.
- These are AI-generated scenes, not photos of the clinic. A line under the Treatments section says so. Keep it while these images are used.

**Images:** the hero uses Dr. Riya Gupta's photo (`images/dr-riya-gupta-physiotherapist-mayur-vihar.webp`, plus a `-480` version), and `images/og-image.jpg` (the WhatsApp/Facebook link preview) shows her photo with the clinic name and tagline. Still to replace: `images/clinic-treatment-room-mayur-vihar.svg` in the About section, with a real clinic photo saved as `.webp`, about 1000px wide.

**Patient reviews (important):** publishing made-up reviews misleads patients. It also breaks Google's review policies and India's consumer-protection and advertising rules, and it can get your Google listing penalised.

**Fees and payments:** the site deliberately shows no prices and takes no payments ("No payment needed to book"). GitHub Pages may not be used mainly for online sales or payments, so **don't add online payment** while the site is on Pages.

**FAQ rule:** each FAQ answer appears twice, once on the page and once in the `FAQPage` schema in `<head>`. If you edit one, make the same edit to the other, word for word.

**Public repo:** never commit API keys, booking data or patient details. `.gitignore` blocks `.env*`, `*.key`, `.gemini_api_key`, `*.csv`, `clinic-bookings*/` and `tools/__pycache__/`.

---

## 2. Deploy on GitHub Pages

The repo is public (free Pages) under the GitHub account `Vaigo`. Every push to `main` runs `.github/workflows/deploy.yml`, which copies **only** this allowlist into the published site: `index.html`, `404.html`, `css/`, `js/`, `images/`, `favicon.svg`, `site.webmanifest`, `robots.txt`, `sitemap.xml`, `llms.txt`. README.md, `tools/` and `.github/` are never published.

### One-time setup

1. **Create the repo and push** the project to `main`.
2. **Pages source:** repo → *Settings* → *Pages* → *Build and deployment* → Source: **GitHub Actions**.
3. **Custom domain:** same page → *Custom domain* → `www.fitmovesphysio.in` → Save. (With an Actions deploy, no `CNAME` file is needed.)
4. **DNS** at the domain registrar (Hostinger: hPanel → *Domains* → `fitmovesphysio.in` → *DNS / Nameservers*). First delete any existing parking `A` record for `@` and any `CNAME` for `www`, then add:

   | Type | Name | Value |
   |---|---|---|
   | CNAME | `www` | `vaigo.github.io` |
   | A | `@` | `185.199.108.153` |
   | A | `@` | `185.199.109.153` |
   | A | `@` | `185.199.110.153` |
   | A | `@` | `185.199.111.153` |
   | AAAA (optional) | `@` | `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153` |

   DNS can take from minutes to a few hours to update.
5. **HTTPS:** once *Settings* → *Pages* shows the certificate is issued, tick **Enforce HTTPS**. GitHub then sends `http://` and the bare `fitmovesphysio.in` to `https://www.fitmovesphysio.in` by itself.
6. **Verify the domain** so nobody else can claim it: your GitHub profile → *Settings* → *Pages* → *Add a domain* → `fitmovesphysio.in`, then add the `TXT` record GitHub shows at the registrar and click *Verify*.

### Good to know

- **No server code:** Pages serves static files only (no PHP, no `.htaccess`). HTTPS and the www redirect are handled by GitHub; custom security headers can't be set, and that's accepted.
- **404 page:** works automatically. It uses root paths (`/css/...`), so it only looks right on the real domain, not on the temporary `vaigo.github.io/<repo>/` address.
- **Caching:** Pages caches files for about 10 minutes. The `?v=` numbers on the CSS/JS links are harmless and no longer needed.
- **Preview locally:** run `python -m http.server 8000` in this folder and open <http://localhost:8000/>.

### Test after the first deploy (on a phone)

- Make a full test booking at https://www.fitmovesphysio.in. The summary should say **"Request received"**, a new row should appear in the Google Sheet, and the alert email should arrive.
- Then tap *Send booking on WhatsApp*, press Send, and confirm the message reaches the clinic's number with every field (visit type, problem, treatment, date, time, patient, phone, address, notes) and the same booking ref as the Sheet row.
- `http://www.fitmovesphysio.in` and `fitmovesphysio.in` both end up at `https://www.fitmovesphysio.in/`.
- An unknown address (e.g. `/abc`) shows the 404 page.
- `/robots.txt`, `/sitemap.xml` and `/llms.txt` open.

---

## 3. After launch: get recommended by Google and AI assistants

1. **Google Business Profile:** claim and verify it. Use **exactly** the same name, address and phone as the website, with primary category *Physiotherapist*. Add photos and hours, and set the website link to `https://www.fitmovesphysio.in/`.
2. **Directories:** list the clinic on Practo, Justdial and Lybrate with identical name, address and phone. Then add those profile URLs to `"sameAs"` in the schema.
3. **Reviews:** ask happy patients for Google reviews that mention the treatment and the area (e.g. "slip disc", "home visit", "Mayur Vihar Phase 1"). Aim for 20+ genuine reviews.
4. **Search Console + Bing:** verify the domain in [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters), then submit `https://www.fitmovesphysio.in/sitemap.xml` to both. ChatGPT search draws heavily on Bing's index.
5. **Check the AI files:** open `https://www.fitmovesphysio.in/llms.txt` and `/robots.txt` in a browser to confirm they load.
6. **Validate the schema:** run the homepage through Google's [Rich Results Test](https://search.google.com/test/rich-results) and the [Schema Markup Validator](https://validator.schema.org/).

> **Note on the "Dr." prefix:** in 2025 the DGHS issued, and then withdrew, guidance on whether physiotherapists in India may use "Dr.". Check the current position with the Indian Association of Physiotherapists (IAP) before printing the name on Google Business Profile and directories. Changing the name later breaks name/address/phone consistency.
