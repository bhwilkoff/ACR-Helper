# ACR Helper: Agent Project Context

Read `docs/AGENT-RULES.md` before you change anything: it is the method every app shares, and it is edited only in the template. Claude Code and Gemini CLI load it with this file; other agents must open it. This file holds only what is true of ACR Helper.

ACR Helper is a **Google Meet add-on**, a web app that Meet frames as a
side panel and a main stage. There are no native apps in this
repository and none are planned: no iOS, macOS, tvOS, Android, Windows,
or TV work. It was started on November 19, 2026, from what Ben learned
building the Human Shaped add-on for Meet
(`docs/MEET-ADDON.md`, and the `google-meet-addon` skill).

## What this app does

Ben, November 19, 2026, in his words:

> "The plan is to build out an add-on that works only for those with
> the proper access to a particular spreadsheet and it will help us to
> make decisions about each row of the spreadsheet based upon the data
> from within that spreadsheet (and other sources)."

So, three facts hold everything else up:

1. **The spreadsheet's own sharing is the access list.** A person who
   cannot open the sheet with their own Google account sees nothing but
   a plain refusal. The add-on never keeps a second copy of who is
   allowed in.
2. **One row is one decision.** The panel and stage work through rows:
   what the row says, what other sources say about it, and what the
   group decides.
3. **People decide; the add-on gathers.** It brings the row's data and
   the other sources together, says where each fact came from, and
   records the decision the people made. It never decides for them
   (see "Why we build").

Ben, November 19, 2026, answered: ACR is the **Admissions Review
Committee**. In a Meet call the committee works "a single applicant at a
time and make[s a] decision about whether or not to recommend them for
admit, waitlist, or reject". The main stage shows one applicant's row
and links to the applicant overview, fast review, and integrity check
pages; every member votes, hidden until the chair reveals; the chair
records the decision. "This is a process that should be dealt with
using the utmost privacy and confidentiality."

The full requirements, privacy rules, and open questions are in
`docs/REQUIREMENTS.md`. Its open questions are Ben's; never fill them in.

## Why we build

Every feature in this app is built in service of human judgment and
learning, not to replace thinking, but to deepen it. At each decision
point, ask: does this design invite the people in the call to engage
more fully, think more critically, or connect more meaningfully? If a
feature makes a person more passive, reconsider it. If it opens a door
to curiosity or collaboration, prioritize it. The goal is never a slick
product. It is a tool that makes someone more human.

**Before implementing any feature**, invoke the
`learning-orientation-design` skill. For a decision tool that means: a
summary or a suggestion never stands in for the evidence; each fact
names its source and links to it; a recommendation, if Ben ever asks for
one, is labeled as one and is shown after the evidence, never before; and
the person who records a decision is named with it.

This is **human-shaped software**: it takes the mechanical work off
people's hands (finding the row, pulling the other sources, writing the
decision back) and leaves them the judging. Every round makes three
moves: **write** (values, features, and feedback live here), **play**
(the owner uses what you built in a real Meet call; you are never the
tester), **publish** (it goes out to the people who will use it, and
their feedback drives the next round).

## Hard rules

- **All network calls through one shared client** (`assets/api.js`
  once it exists); views never call `fetch` directly.
- **Every request to Google uses the signed-in person's own token**,
  refreshed before it expires. The add-on never holds a service account
  key or anyone else's token in the browser.
- **Access is checked against the sheet on every load**, never cached
  as "allowed": someone removed from the sheet loses the add-on the
  next time it opens.
- **Spreadsheet contents never leave Google except to the person
  reading them**: no copy in a database, a log, an analytics call, a
  URL, or a third-party service, unless Ben decides otherwise and it is
  in DECISIONS.md.
- **Version every script and stylesheet** (`?v=`) and bump it on every
  change: Meet caches the pages for 10 minutes.
- **Secrets never in git**, and never in cleartext on disk. *Check: `tools/test_no_secrets.py`.* A Cloud
  project number and an OAuth client ID are not secrets; a client
  secret or a key is.

## Rules true only here

- **The platform is Meet.** Read `docs/platforms/web.md` before any web
  work, and `docs/MEET-ADDON.md` before any add-on work. Where a shared doc
  says simulator, device, or store, read "a real Meet call".
- **Two tabs are not Meet.** Anything crossing panel and stage, or seen by a
  second person, is verified only in a real call with a second Chrome
  profile.
- **Never test with real rows in a real meeting.** Use a test copy of the
  sheet, label test data, and clean it up. *No check yet.*
- **Words on screen come from the sheet, a source, or a human editor.**
- **There is never one way to solve a problem.** When Meet seems to forbid
  something, list several routes, measure which the SDK allows, and build
  the one that serves what people are trying to do (Ben, November 18, 2026,
  on the Human Shaped stage).
- **The look** is Minerva University's brand, and the logo is never
  redrawn. Read the design section of `docs/AGENT-NOTES.md` before UI work.

## Before you work

`docs/AGENT-NOTES.md` has which skill fits which job, the debugging steps
inside Meet, the binding design doc and brand rules, and the process docs.

## Current state

`SCRATCHPAD.md`: active milestone and open questions. `DECISIONS.md`:
architecture decisions. This file stays under 8,000 bytes and repeats
nothing from `docs/AGENT-RULES.md` (`tools/test_agent_rules.py`).
