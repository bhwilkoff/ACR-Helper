# Scratchpad

## 2026-12-31: design pass on the public pages (v0.15.11)

Done: the four add-on pages opened outside a call look and read the same, with a link to the steps; header lines
match the text column; `docs/SCREENS.md` is new. Nothing inside Meet changes: only the stamps on its files.
Open, inside Meet at 307x443 (left alone until the January calls are done): "Next undecided" touches the ends of its
button; "Generate report" touches the votes above it after a split, and is cut off once it was discussed.


## 2026-12-31: ready for Regular Decision calls

Checked: tests 104/104; the live files match main; the real sheet's "Regular
Decision" tab has all 34 columns the add-on reads, and "Metabase Data" has the
three Context needs; Samantha and Cintia can edit the sheet; the sign-in
helper's secret is accepted; a message crossed the live channel. Ben, 2026-12-31: "I
don't need a daily test of this tool." (the daily check was removed).
Note and Change chair passed in the local harness only.
Not done: a real call on v0.15.10 (its sign-in window needs a press that the
agent's tools cannot make). The committee must pick "Regular Decision" under
"Tab to review"; the list opens on "Early Action".
The Supabase project is not in the connected Supabase account; no pause
warning in the three inboxes.

## 2026-12-25 evening: design pass and wording (v0.15.6)

Found: at Meet's sizes (panel 310x443, stage 816x455) a revealed vote hid the
chair's vote and "Did not vote". Ben asked for a design pass, then "context"
everywhere instead of "comparison", and no ranking in the score card.
Done: all shipped; `docs/ADDON-DESIGN.md` is new and binding. Seen in a real
call (v0.15.2): sign-in through the helper on the TEST sheet, review, context
counts, one-voter reveal with the chair named, record, and the report in Drive.
Then, in a second call (v0.15.7, renewal forced after a minute): silent
renewal ran three times with no window, and reading, recording, and the report
worked on the renewed sign-in; the new layout and Context fit in Meet.
Third call (9:13 PM, two voters, v0.15.9 with every account briefly on the
TEST sheet, then restored in v0.15.10): split vote on both panels and stages,
Vote again, "Did not vote", a second split, Discussed, decide, record, and a
report showing all three rounds. Second voter: the Minerva account.
The
live Marketplace listing was not checked against `LISTING.md`. Test files
"ACR meeting record" and "ACR record data" are in the gmail Drive.

## 2026-12-25: Regular Decision prep (v0.15.0)

Found: Ben asked for a vote record and report, the chair's vote and
non-voters shown, comparisons, no mid-meeting sign-in warning, and re-votes
on splits, before reviews start the first week of January.
Done: decisions 021-023 built and shipped. Sign-in helper (024) built; Worker
`acr-auth` deployed with `SESSION_SECRET`; redirect URI added to the web
OAuth client.
Then (v0.15.1): the client secret is set and `authUrl` is on; Google accepts
the Worker's secret. To replace it: add a secret on the OAuth client, run
`wrangler secret put GOOGLE_CLIENT_SECRET` in `worker/` in Terminal, paste.
Left: check all of it in a real Meet call.

## Current state

- **Status (2026-12-09)**: ACR Helper is public on the Google Workspace
  Marketplace (approved Dec 1; listing read back 200 on Dec 9,
  workspace.google.com/marketplace/app/acr_helper/29360684398); Ben reports
  the Meet approval is through. v0.10.0: every member can add a note (sent
  to the chair's panel, which writes it with the member's name), and the
  chair can make anyone present the chair (decision 017). Verified in the
  local harness and `node --test` only; **not yet verified in a real call**.
- **v0.13.1 (2026-12-23)**: audit fixes (decision 018) and fixes from their
  review. Verified with `node --test` and the local
  harness; **not verified in a real call**, including that Meet always gives
  a meeting code. Open for Ben: the Rotate key control (P5).
- **v0.14.1 (2026-12-24)**: one-line notes and capped access requests
  (decision 020). Verified with `node --test`; **not verified in a real call**.
- **v0.14.0 (2026-12-24, merged)**: design audit fixes (decision
  019). Verified with `node --test` and the harness; **not verified in a real
  call**. The listing screenshots are retaken; uploading them to the public
  listing needs Ben's word.
- **Sheets**: Minerva accounts open the real sheet, all others the TEST
  copy (decision 016). Never test with real rows (P9).
- **Pushed** v0.10.0 (78ca9d6), Ben: "Yes, please push".
- **Test deployment** (Ben: "get rid of test deployments"): never delete the
  deployment `acr-helper`; the Marketplace listing's App Configuration uses
  it. Uninstalled for benwilkoff@gmail.com (read back: button now Install).
  Not done: ben.wilkoff@minerva.edu (Cloud console wants Ben's passkey),
  reviewerarc@gmail.com (not signed in to the minerva Chrome profile),
  testers (each uninstalls their own; testers page says so).
- **Drafts**: none left to delete; no reviewer draft in any of the three
  connected accounts, and the Dec 2 reply to gwm-review is in Sent.
- **Open for Ben**: whether to remove the reviewer accounts (gsmtestuser,
  reviewerarc@gmail.com, acr-reviewer@learningischange.com) from the TEST copy.
- **Run locally**: `python3 -m http.server 8080`, open
  `http://localhost:8080/tools/dev/` (add `?diag=1`, `?viewonly=N`,
  `?noaccess=N`). Tests: `node --test tests/*.test.js`.

---

## Out of scope

- Native apps of any kind (iOS, macOS, tvOS, Android, Windows, TV).
  Ben, 2026-11-19: "we are not planning to build out any native apps in
  this new repository".

---

## Session log

### 2026-12-09: After full approval; notes from everyone; hand over the chair (v0.10.0)

- **Found**: Ben: fully approved in the Marketplace, Meet included. Listing
  live (curl 200). Testers page still sent people to the Cloud test
  deployment; REQUIREMENTS and decision 007 still spoke of the
  `spreadsheets` scope and test users.
- **Asked** (Ben's words): "any one of the review committee to be able to
  leave a comment on an applicant and have it record their name and time
  within the Admissions notes"; "the first person to launch the activity to
  make anyone else the chair with the full rights and controls".
- **Done**: session `sendNote`/`note`/`noteDone` (chair's panel writes,
  serialized) and `handOver` (offer, accept/decline, votes re-sealed to the
  new chair's key, handoff); note-taker picker removed; panel "Chair" picker
  with Make chair; `API.canEdit` (Drive capabilities) so a view/comment-only
  account declines; decision 017; REQUIREMENTS roles, R2, R24a-b, section 6;
  decision 007; privacy, support, testers pages; harness `?viewonly=N`.
- **Verified locally**: `node --test` 35/35 (4 new session tests); harness:
  Member 1's note written in the chair's copy as "Dec 9 2026, Test Member 1
  (ACR): TEST note from member"; Make chair to view-only Member 2 declined
  with the reason; Make chair to Member 1 carried both sealed votes, Member 1
  revealed (Admit 1, Reject 1). Tab closed, server stopped.
- **Not verified**: anything in a real Meet call (two profiles needed); a
  commenter's note on the real sheet; Drive `capabilities.canEdit` on a
  drive.file token (if it fails, the panel declines with Google's message).
- **Note format**: the note line keeps the existing date-only stamp
  ("Dec 9 2026, Name (ACR): ..."); no clock time was added.

**Later the same day (v0.10.1, pushed: Ben, "Yes. We have a review later today and this tool has to be ready for it!").** Ben, alone in a real call
after pressing Start review: "it doesn't show that I am the chair anywhere.
Am I the chair? How would I know?" Found: the panel named the chair only to
members, and the handover menu was hidden when alone and sat below the fold.
Done: a chair line under the applicant's name on every panel ("Chair: you",
with the Make chair menu or "No one else has ACR Helper open"), also on the
all-decided screen. Verified in the local harness (alone, joined, handover,
reveal by the new chair); a handover in a real call is still unverified.

**Side panel redesign (v0.11.0, pushed for the review on 2026-12-09).** Ben: "clean up the sidebar
a little and introduce a little better design there (icons, better button
design, etc.)"; "Make sure you are designing the 'Notes from Admissions' and
the 'write a note' area". Done: the three links are on the main stage only
(in the chair's panel if the stage would not open); chair and notes cards;
icons on votes; one filled button; Previous, number, and Skip in one row; the
decision picker sits beside Record. Sized for the real panel, about 307 by 443
(Ben's screenshot). A note that fails after the call moves on is shown, never
put back in the box, so it cannot reach the wrong applicant. Verified in the
local harness, light and dark; not in a real call.

**Main stage redesign (v0.12.0, pushed for the 1:30 PM review on 2026-12-09).** Ben: "make the main stage as
well designed as the sidebar"; "enough room to read items that have a lot of
comments". Found: the stage zoomed to as little as 45% to fit. Done: no zoom;
scores in two columns; notes in their own scrolling column with writer and date,
and a notes-only view; votes in a fixed strip grouped by choice; a vote no
longer redraws what someone is reading. Icons shared in `assets/icons.js`.
Verified with fake data at 560 to 1600 wide, light and dark; not in a real call.

### 2026-11-27: Third rejection; root cause found (v0.9.2)

- **Found**: Nov 27 rejection (gwm-review, 10:21 MST): Functionality,
  "Spreadsheet is not accessible to create a votation"; the recording shows
  GSM Test User's panel picker with "No spreadsheets" (gsmtestuser is an
  Editor). The earlier session (fff10d04) had been filming a new video; its
  stray "Transfer ownership" press changed nothing (owner read back).
- **Root cause**: `acr-hint` in localStorage is shared by all Meet tabs in a
  Chrome profile; with both test accounts in one browser, the second panel
  got the first account's token silently. Same bug as Nov 26 (minerva panel
  landed on gmail), which was only patched with Use another account.
- **Done**: v0.9.2 (2c9e147): hint in sessionStorage; pick screen says
  "Signed in as ..." with Use another account; picker setTitle (Google's
  drive.file picker ignores it). TEST copy owned by benwilkoff@gmail.com
  (Ben: "Copy to gmail"), shared with gsmtestuser and minerva (writer, read
  back); config points at it. Support and tester steps updated.
- **Verified in Meet (call yyp-xkso-oah, 13:04-13:09)**: one Chrome profile
  (minerva), tab A as gmail, tab B as minerva. Each got Google's account
  chooser; A reached the lobby on the copy; B's panel said "isn't shared with
  ben.wilkoff@minerva.edu" after Cancel, i.e. its own account.
- **Verified in Meet (call hqo-ioqw-eos, 13:36-13:40)**: minerva taken off
  the copy; gmail chair started the review; minerva's picker "No
  spreadsheets", Cancel, Ask the chair; chair saw the request, Share, "Shared
  with Ben Wilkoff (view only)" (Drive read back `reader`); minerva's picker
  opened by itself listing the copy; Select; "0 of 2 have voted", Chair: Ben
  Wilkoff. minerva restored to writer (read back). Meet's start-activity
  confirm was cancelled once by a tab switch; "Open the main stage" fixed it.
- **Not verified**: an Editor (not owner) pressing Share on the copy:
  learningischange cannot install the unpublished add-on (not a draft
  tester), so there was no second asker.
- **Filming**: stopped; the Mac froze (load 58 with three other sessions).
  Clips so far are on the old sheet. samantha and cintia are not on the copy.
- **Video (v0.9.2)**: filmed in call cfw-vrff-usu (gmail chair, minerva
  off the copy and disconnected from ACR Helper first, restored to Editor
  after); built with build2.sh, 3:43, ~/Movies/acr-helper-marketplace-review-v0.9.2.mp4.
  Uploaded Unlisted: youtu.be/ZT2Bog2CBc8 (read back signed out); not sent
  to Google; ready if the reviewers ask. TEST-0012 on the copy now `Maybe`
  with a TEST note.
- **Reply** sent by Ben. **Resubmitted** ~13:45 MST (Ben: "Test, then resubmit"); read back "in review".
