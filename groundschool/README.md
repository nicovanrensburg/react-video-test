# Ground school

A phone web app for the FAA private pilot airplane knowledge test, built with Laravel.

- **Learn:** swipe left for "I understand", right for "I need to learn more". A right swipe opens the FAA text, and the card comes back a few cards later.
- **Acronyms:** cards for memory aids such as ARROW, A TOMATO FLAMES and IMSAFE. The letters show and their meanings are covered: say each one, then tap to check. They sit in their own subjects, so they turn up in Learn, Random 10 and the test, and the Acronyms button lists them all.
- **Random 10:** nine cards you have not seen, plus one you are struggling with (missed questions and "learn more" swipes count towards that; right answers and "I understand" count against). Once every card has been seen the count starts again and progress stays.
- **Test:** 60 questions in 2 hours, 70% to pass. Each question has four choices, and you swipe up, left, right or down to pick one. The right answer and its FAA quotes appear after each one, with the clock stopped while you read. "Hide answers until the end" runs it like the real exam.
- **Citations:** every card, question and answer carries word-for-word quotes from its FAA source, with a link.

Progress is kept on the phone, so it works offline, and syncs to the server. There are no accounts: each browser gets a random id in an encrypted cookie.

## Run it

Needs PHP 8.3 or later with SQLite, and Composer.

```sh
composer setup   # installs, creates .env and the database, loads the question bank
composer dev     # serves on port 8000 on all interfaces
```

On the same Wi-Fi, open `http://<computer's address>:8000` on the phone. Installing to the home screen and offline use need HTTPS.
When hosting it, set `APP_ENV=production`, `APP_DEBUG=false` and `SESSION_SECURE_COOKIE=true`, and keep the SQLite file on storage that survives a deploy.

## Host it without a server

`python3 tools/static.py web` builds `build/web`: plain files with no PHP or database, progress kept only in the browser. The first visit stores every file, after which it opens without a connection. `vercel.json` makes Vercel run this build when the project's root directory is `groundschool`.

## Test it

```sh
composer test
php artisan serve --port=8123 & node tests/Browser/phone.cjs http://localhost:8123   # needs Playwright
python3 tools/static.py web && node tests/Browser/offline.cjs     # the serverless build, offline
```

The browser test uses real touch events and checks that every question fits small phones without scrolling.

## Design

The app uses Nico DS with the ClearProp skin. The tokens at the top of `public/css/app.css` are copied from `src/constants` and `site/styles.css` in the ClearProp repository, so change them there first.

- One dark theme, 3px corners, 1px hairlines, and 2px corner brackets on the one thing that matters on a screen.
- Bebas Neue for titles and big numbers, Inter for everything else.
- Green means understood or correct, amber means needs attention, red means wrong.
- Motion is 120ms or 200ms on one easing curve. Swiped cards are the exception: they tilt, fly off at the speed of the flick and spring back. All of it is off when the phone asks for reduced motion.

## Content

`content/areas/*.txt` is the source and `content/bank.json` is the compiled result. Never edit `bank.json` by hand.

```sh
tools/fetch.sh             # download the FAA publications (once; needs poppler-utils)
python3 tools/index.py     # index them by page, paragraph and section
printf 'AIM carbon monoxide\n' | python3 tools/find.py 5 400   # search them
python3 tools/compile.py   # check every quote and write bank.json
php artisan bank:import    # load it; progress is kept
```

`compile.py` refuses to write the bank if a quote is not in the source it names. The stored quote, page and link come from the source, not from the author.
An acronym card adds one `@` line and a `+` line for each letter:

```
* PA.I.B.K1a | ARROW
@ pilots | Papers to have in the airplane | <page that uses the acronym> | <its https link>
+ A | Airworthiness certificate | AFH | Current Airworthiness Certificate
```

Use `@ faa | <what it is for>` when the FAA books use the word themselves. `compile.py` checks that they do, that the letters spell the title, and that each letter has its FAA quote.
A quote written under a question is the one that backs its answer, and the app shows it first.

`compile.py` also warns when a number in a card or answer is missing from the quotes. It cannot judge whether a quote supports the wording around it, so read those by hand.

| Source | Edition |
| --- | --- |
| Pilot's Handbook of Aeronautical Knowledge | FAA-H-8083-25C |
| Airplane Flying Handbook | FAA-H-8083-3C |
| Aeronautical Information Manual | Basic with changes 1 to 3, 7/9/26 |
| Airman Certification Standards | FAA-S-ACS-6C, and the October 2024 knowledge test table |
| 14 CFR parts 1, 21, 39, 43, 61, 68, 71, 91; 49 CFR part 830 | eCFR as of 2026-12-18 |

The questions were written for this app. They are not real FAA test questions, and the app is not from or endorsed by the FAA. The typefaces are Bebas Neue and Inter (SIL Open Font License, see `public/fonts`).
