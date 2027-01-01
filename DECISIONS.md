# Decisions

Each decision leads with the rule, then **Why:**, then **How to apply:**.
Newest at the bottom. Keep this file context-sized.

---

## 001: A Meet add-on on the web, and nothing native (2026-11-19)

ACR Helper is a Google Meet add-on: static web pages Meet frames as a
side panel and a main stage. This repository builds no native apps.

**Why:** Ben, November 19, 2026: "we are not planning to build out any
native apps in this new repository." Meet add-ons run only in a
computer's browser, so a native app would not reach the people in the
call anyway.

**How to apply:** Platform skills and docs for iOS, macOS, tvOS,
Android, Windows, and TV were left out on purpose. Do not add them back,
and do not add a PARITY.md. If a second surface is ever wanted (a
standalone page outside Meet, say), it is a new decision here first.

---

## 002: The spreadsheet's sharing is the access list (2026-11-19, proposed)

Only people whose own Google account can open the spreadsheet can use
ACR Helper. The add-on checks with the person's own token every time it
opens and keeps no list of its own.

**Why:** Ben, November 19, 2026: the add-on "works only for those with
the proper access to a particular spreadsheet." A second list would
drift from the sheet's sharing, and someone removed from the sheet would
keep seeing its rows.

**How to apply:** `docs/MEET-ADDON.md`, "Who gets in". Proposed, not
yet confirmed by Ben in those words; confirm before building the gate.

---

## 003: Votes are hidden until the chair reveals them (2026-11-19)

Members see who has voted, never what, until the chair presses Reveal.

**Why:** Ben chose "Hidden until revealed" over live or auto-reveal.
Seeing early votes pulls later voters toward them; each member's own
judgment should reach the room first.

**How to apply:** REQUIREMENTS.md R17-R18 and P6 (sealed votes). No
partial tally, no "leaning" hint, no highlighted winner after reveal.

---

## 004: Votes are never stored; only the decision is written (2026-11-19)

Votes live only in the memory of the panels in the call. The chair
writes the committee's decision into the applicant's row.

**Why:** Ben chose "Decision only, no vote record" for a confidential
process: a record of individual votes is a record that can leak or be
requested.

**How to apply:** R20. No votes in the sheet, a database, browser
storage, or logs. Whether the chair's name sits beside the decision is
open (REQUIREMENTS O4).

---

## 005: The chair alone moves the call (2026-11-19)

Whoever starts the review is chair; only the chair navigates, reveals,
and records. Everyone's panel and stage follow. The chair can pass the
chair on (decision 017).

**Why:** Ben chose "The chair only" over any-member or automatic.

**How to apply:** R11-R14.

---

## 006: Votes travel by an encrypted realtime channel (2026-11-19)

Supabase Realtime broadcast carries the current row number and votes
between panels, encrypted in the browser with a key kept in a hidden
`_acr` tab of the sheet. Supabase sees only ciphertext.

**Why:** Ben chose "Realtime channel, nothing saved" over a scratch tab
in the sheet. Encryption with a key only sheet readers can open keeps
AGENTS.md's rule that spreadsheet contents never leave Google readable,
and keeps the sheet's sharing as the gate for the channel too.

**How to apply:** REQUIREMENTS.md P4-P7. Never send plaintext on the
channel, not even the row number.

---

## 007: Any Google account with sheet access; External consent (2026-11-19)

**Why:** Ben chose "Any Google account with sheet access" over
minerva.edu only.

**How to apply:** External consent screen. Since decision 014 the scopes
need no verification, and since the Marketplace approval (Dec 1, 2026)
anyone installs ACR Helper from the listing; no one needs to be a test user.

---

## 008: GitHub Pages from this public repository (2026-11-19)

**Why:** Ben chose the free public route. The code holds no data and no
secrets.

**How to apply:** Never commit sheet data, fixtures from real rows, or
keys. Mock data is made up and labeled TEST.

---

## 009: Admit / Waitlist / Reject / Discuss (2026-11-19)

**Why:** Ben's choice. "Discuss" lets a member say they need the
conversation before they can vote, without a forced choice.

**How to apply:** Votes take four values; a recorded decision takes
only the three outcomes.

---

## 010: Build and test with a fake copy of the sheet (2026-11-19)

**Why:** Ben chose "Make a fake test copy": same columns, made-up
applicants, so no real applicant is ever on screen in a test.

**How to apply:** Mock mode (`?mock=1`) and the test copy use invented
rows labeled TEST. Blocked on the column names (REQUIREMENTS O1).

---

## 011: Sign in with one press from the sidebar; keep no Google refresh tokens (2026-11-19)

The sidebar's Sign in button starts Google's token client directly. Google's
window appears the first time a person allows ACR Helper, and after that
opens and closes on its own. The access token lives only in the panel's
memory. No server keeps any Google token.

**Why:** Ben, testing in Meet: "I'd much prefer for everything to be done
inside of the sidebar rather than opening new tabs/windows." Google issues
permission to read and write a person's sheet only through its own window
(its pages cannot be framed) or through a server holding a refresh token.
Ben chose the window over a stored credential that could open members'
spreadsheets, the same rule Human Shaped keeps ("keep no Google refresh
tokens"). Human Shaped's in-sidebar button only proves identity, which is
not enough here.

**How to apply:** never add an intermediate tab or page before Google's
window; the sign-in tab (`addon/signin/`) is only a fallback when Google's
window is refused. A refusal from Sheets says why (scope, API, or not
shared) and only a plain permission refusal shows "not shared".

---

## 012: A public Marketplace listing, by Ben Wilkoff (2026-11-19)

ACR Helper will be listed publicly on the Google Workspace Marketplace,
with Ben Wilkoff as the individual developer, benwilkoff@gmail.com for
support, and its pages on bhwilkoff.github.io.

**Why:** Ben chose "Public listing" over a minerva.edu-only private one,
keeping decision 007 (any Google account the sheet is shared with). An
HTTP deployment's Install reaches only the developer's own account;
everyone else saw "The activity is not available to you."

**How to apply:** `tools/meet-addon/LISTING.md` is the checklist. The
listing never uses Minerva's name or logo. The Sheets scope is sensitive,
so verification needs a demo video recorded on the TEST sheet only.
Visibility cannot be changed once App Configuration is saved; Ben presses
that Save and every Publish.

---

## 013: The add-on lives at acr.humanshaped.org (2026-11-20)

The add-on, its home, privacy, terms, and support pages are served from
https://acr.humanshaped.org/ (GitHub Pages custom domain), not from
bhwilkoff.github.io.

**Why:** Google's branding check rejected the github.io home page twice
("not registered to you") although Search Console showed
ben.wilkoff@minerva.edu as verified owner; a shared host suffix does not
pass. Ben owns humanshaped.org and chose it; it keeps Minerva's name out of
the product (decision 012).

**How to apply:** the domain's Search Console Domain property is verified
by a TXT record at WordPress.com DNS for ben.wilkoff@minerva.edu (the
project owner); never delete it. Any new URL goes on acr.humanshaped.org,
in `tools/meet-addon/deployment.json`, the OAuth client origins, Branding,
and the store listing together.

## 014: drive.file and a one-time Google Picker, not the spreadsheets scope (2026-11-23)

ACR Helper asks only for `drive.file`, `openid`, `email`, `profile`. Each
person chooses the committee's sheet once in Google's Picker, pre-pointed at
it with `setFileIds`; after that the token opens that sheet and nothing else.

**Why:** Google's verification review (Nov 23) refused `spreadsheets` under
the minimum-scope rule and named drive.file + Picker as the fix; UI
preference is not an accepted exception. drive.file is non-sensitive, so no
video, CASA, or yearly review. Measured Nov 23: a drive.file-only token got
404 on the TEST sheet before the pick and 200 after (hidden `_acr` tab too),
the grant survived a new token, and the Picker ran without an API key.

**How to apply:** an unpicked sheet and an unshared sheet both read as 404,
so the first 404 shows "Choose the spreadsheet"; only a 404 after a pick
means "not shared". The Picker lists the sheet only if it is shared with the
person, so the sheet's sharing is still the access list. Request tokens with
`include_granted_scopes: false` so an old `spreadsheets` grant never hides a
missing drive.file grant. Never add a broader Drive or Sheets scope back.
The Picker opens by itself inside the sidebar right after sign-in (v0.8.0,
measured in Meet Nov 23). It had shown blank there only because the panel's
CSP blocked its inline styles. A new person sees one button and one Google
window (account and permission together). One Tap is off for everyone
(v0.8.1): for a new person it adds Google's own "Confirm you want to sign in"
window (measured, with and without FedCM), and a returning person's button
press already finishes with no visible window. Google's Meet guide only
"strongly recommends" One Tap. The Marketplace listing was approved without
it, so the unused One Tap code was removed (2026-12-23); it is in git
history if a later review insists. Ben: "fewest clicks and fewest pop-ups".

## 015: Access can be asked for and given during a review (2026-11-26)

Someone in the call who cannot open the sheet presses **Ask the chair for
access**. The chair's panel (or, before a review starts, the panel of anyone
who can open the sheet) shows the request with **Share** and **Not now**.
Share adds that one person to the sheet as a viewer through the Drive API;
the asker's panel then opens Google's picker by itself and joins the review.

**Why:** Google's Marketplace review rejected v0.8.1 on Nov 26: "add-on MUST
allow for all participants to collaborate on content even if permissions are
not set in advance. Permission adjustment MUST be available during the
collaborative add-on session." The reviewer joined with an account the TEST
sheet was not shared with; it stuck on "Choose the spreadsheet" and its stage
said "Sign in from the side panel." The sheet's sharing is still the access
list (fact 1 in AGENTS.md): the add-on only changes it when a person who may
share presses Share.

**How to apply:** requests travel on a separate "door" channel
(`assets/acr-door.js`) because the asker has no group key. Its key and name
come from the sheet ID and the meeting code (`ACRCrypto.doorChannel`), so the
relay sees only ciphertext; it carries a name, an email, and the chair's name,
never sheet data. Share is view only and first lists the sheet's permissions,
so someone already on it (an editor who skipped the picker) is never
downgraded. Not verified: whether a drive.file token may create the permission
in every case (domain sharing limits answer 403, shown in the panel).

---

## 016: The signed-in account's domain picks the sheet (2026-12-02)

Accounts in `realSheetDomains` (minerva.edu, minerva.kgi.edu) open the
real committee sheet; every other account opens the TEST copy.

**Why:** Google's Meet review (Dec 2) must "create a new voting with
another user", but the add-on had pointed only at the real sheet since
Dec 1, and real applicant rows can never be shared with a reviewer. One
sheet per account keeps a reviewer's chair and guest on the same sheet,
so "Ask the chair for access" (whose channel is keyed by sheet ID) still
reaches the chair.

**How to apply:** never share the real sheet to make a test pass; share
the TEST copy. A non-Minerva committee member would land on the TEST
copy: add their domain to `realSheetDomains` first. `ACR.sheetFor` is
the one place this is decided (tested in `tests/acr-lib.test.js`).

---

## 017: Anyone can add a note; the chair can hand the chair on (2026-12-09)

Every member of the review can add a note to **Notes from Admissions**.
A member's note travels, encrypted, to the chair's panel, which writes it
with the member's name and the date, one note at a time. The chair can
make anyone present the chair, with every control; that person's panel
first checks that its account can edit the sheet and declines if not.

**Why:** Ben, Dec 9: "I'd like for any one of the review committee to be
able to leave a comment on an applicant and have it record their name and
time within the Admissions notes in the same way that the chair or their
designee can now", and "for the first person to launch the activity to
make anyone else the chair with the full rights and controls over it
rather than just commenting power." Committee members such as
gwoodspuckett and msheskin can only comment on the real sheet, so they
cannot write a cell themselves; the chair, who must edit to record
decisions, can. Writing every note through one panel also stops two notes
from overwriting each other (each note reads the cell, then writes it).
The note-taker picker is gone: everyone can now note.

**How to apply:** the note text crosses the relay sealed with the group
key, like every other message (decision 006). The sheet's edit history
shows the chair's account for a member's note; the note's own text names
its author. On a handover the old chair opens the sealed votes and seals
them again to the new chair's one-time key, so no vote is lost and no one
else can read them; the new chair broadcasts. If the new chair's panel
closes mid-handover, anyone can start a new review, as when any chair
leaves. Tests: `tests/acr-session.test.js`.

---

## 018: Writes find the applicant by Unique ID; a quiet chair is noticed (2026-12-23)

An audit found that rows moving during a review could put a decision or a
note on another applicant. Every write now re-reads the tab and finds the
applicant by Unique ID, and writes nothing if the ID is gone or listed
twice. The shared state carries the ID, so every panel shows the same
person. A cell note already on the decision cell is kept.

**Why:** a row number is only true until someone sorts or inserts.

**How to apply:** all sheet writes go through `assets/acr-record.js`. The
chair sends its state on every heartbeat; after 75 seconds of silence
members are told and may start a new review (75, because Chrome can slow a
hidden tab's timers to once a minute). A handover is taken back if the new
chair is not heard from in 10 seconds; each handover starts a new `term`,
so an old chair who was only offline gives way to the new one on its return.
A vote counts as in only when the chair holds that vote's own id, not an
earlier vote by the same person. If two rows share a Unique ID, the one the
chair chose is shown, and nothing is written to either. The panel does not share the real
sheet with an address outside `realSheetDomains` (decision 016), and joins
no channel without a meeting code. A small window remains between reading
the tab and writing the cell; the Sheets API cannot lock a row.

**Open for Ben:** the **Rotate key** control in requirement P5 is not
built yet.

## 019. Design audit fixes (2026-12-24)

From a design audit of the panel, stage, and pages opened outside Meet.

- The chair can change a recorded decision (**Change**). Any different value
  already in the cell is shown and confirmed before it is replaced (R22, R23).
- The chair can move a running review to another tab, from the applicant or
  from the all-decided screen. It is a `goTo`, so the chair and the review
  stay. Only tabs with a "Unique ID" header are offered (R12a).
- The reveal button says how many votes it will reveal. With none it reads
  **Decide without a vote**. The number present who did not vote is counted at
  the reveal and shown on the panel and stage.
- A request for access can be taken back (`withdraw` on the door channel).
- Redraws keep keyboard focus, and one live region on the panel and one on the
  stage announce votes, the reveal, the record, and errors.

## 020. Notes are one line, and requests for access are capped (2026-12-24)

A note from the panel is written to the cell as one line with one writer. The
panel shows at most six open requests for access at a time, each with a
well-formed address and a short, plain name.

---

## 021: A meeting record, in the chair's own Drive (2026-12-25)

Every revealed round of votes (names, choices, who did not vote, how the
chair voted), the decision, and the notes are kept in the chair's own Google
Drive as a data file and a Google Doc, saved after each reveal, decision,
and note. **Generate report** refreshes and opens the Doc. Nothing is
emailed. This replaces decision 004's "votes are never stored" and
requirement R20.

**Why:** Ben asked to "Record votes for an audit/record" with "a full report
at the end of the session". Offered a tab in the sheet (readable by everyone
with sheet access) or memory only, he chose the chair's Drive. Offered
automatic email (a new sensitive Gmail scope and a Google review) he chose
"Drive only, no email".

**How to apply:** votes go nowhere else: not the sheet, the relay's storage,
browser storage, or logs. Every panel keeps the record in memory from what
the chair broadcasts, so it survives a change of chair; only the chair's
saves it. A reloaded chair panel finds the files again by `appProperties`
(one meeting = sheet, call, and day) and merges before it saves. The product
name, not Minerva's, heads the report (decision 012).

## 022: A split vote is talked through (2026-12-25)

A vote is split when no choice has more than half of the votes cast;
"Discuss" is a choice of its own. The chair then presses **Vote again** or
**Decide after discussion** before anything can be recorded.

**Why:** Ben: "If there is really a 'split decision' on votes, it should
require further discussion and potentially a re-vote." He chose "No
majority" over "Admit and Reject both" and "Anything not unanimous".

**How to apply:** `ACR.isSplit`. Every round stays in the record, and a
decision made without a re-vote says the committee discussed it.

## 023: Context one press away, as counts and averages (2026-12-25)

**Context** on each person's own stage shows applications (from `Metabase
Data`, same cycle), committee-tab applicants and their Yes, Maybe, and No,
aid averages (EFC, Scholarship/Grant, Loan, WS) for the same country and UN
region, and, under "Score context", the median of others for a score or EFC above or below nine in
ten of at least five others. The applicant's own record always shows first.

**Why:** Ben asked for "summary/comparison information". Country counts seen
early can steer votes like a quota, so he chose "One press away" over always
visible and after the reveal.

**How to apply:** each figure says how many it covers; no percentages, no
score, no suggestion, no ranking. An applicant counts once however many tabs
they are on, and a Yes on any tab counts as Yes. Each panel works it out from
its own reading of the sheet; nothing is saved.

**Amended the same day:** it is called context everywhere, never comparison.
Ben: the committee does not compare applicants and will admit everyone who is
a good fit, and that word could give the wrong idea. Check:
`tests/words.test.js`.

## 024: A sign-in helper keeps a meeting signed in (2026-12-25)

A Cloudflare Worker (`worker/`) holds the OAuth client secret, swaps Google's
one-time code (with PKCE) for tokens, and renews them. The refresh token goes
back to the panel sealed with a key only the Worker has, stays in memory, and
is refused after 12 hours. The Worker stores and logs nothing. This revises
decision 011's "no server"; no server keeps a Google token.

**Why:** Ben asked to be rid of the mid-meeting sign-in warning and chose the
free helper over a Google window that flashes near the hour.

**How to apply:** `ACR_CONFIG.authUrl` empty means the old one-hour sign-in.
Google hands out a renewal key only on a consent screen, so sign-in asks with
`prompt=consent`. Google's one-window button (`initCodeClient`) cannot ask
that, which is why the window returns to `addon/signin/callback/`, a redirect
URI registered on the OAuth client. The warning stays as the last resort.

## 025: The sign-in worker keeps the Supabase project awake (2026-12-31)

Supabase warned it would pause the free project. The app only uses Realtime, so the database sat idle. The worker calls
`public.ping()` (`supabase/ping.sql`) every four hours, from a Durable Object alarm (`KeepAwake`). The only thing it
stores is the alarm time.

**Why:** Ben asked that it never pause. The account's five free cron triggers were all in use by other apps, and a
scheduled GitHub workflow is switched off after 60 quiet days.

**How to apply:** Supabase says a few database requests a day are typically enough, not guaranteed. After deploying to a
new account, request `/awake` once to start the alarm, and run `ping.sql` in the Supabase project.
