# What each screen is for

One section for each page, in the format of the template's `docs/templates/SCREENS-template.md`. The review itself, inside
Meet, is in `docs/ADDON-DESIGN.md`, which is binding there; `tools/dev/drive.mjs` takes its pictures with made-up
applicants. The last four pages here are what a browser shows when the add-on is opened outside a call.

## Home

Files: index.html, assets/site.css
Views: page index.html
From: open
For: find out what the add-on does, and get it onto a committee member's account

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| Install from Google Workspace Marketplace | someone joining an admissions committee | have this ready before the next call | most visits | |
| The picture of a review | someone deciding whether to use it | get a feel for it before asking anyone else to try | many visits | |
| What it does | someone deciding whether to use it | decide if it is worth the trouble | many visits | |
| Support | someone who got stuck | find out what to do next | some visits | |
| Privacy | someone who answers for applicant records | be sure students' records are safe | rarely | |
| Terms | someone who has to approve it | check nothing in it is a problem for the school | rarely | |

## Support

Files: support/index.html, assets/site.css
Views: page support
From: Support
For: get from nothing to a working review, or get unstuck

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| Getting started | a committee member before a first call | know what to press, and in what order | most visits | |
| Google Workspace Marketplace | someone who has not installed it yet | get it onto their account | some visits | |
| The email address | someone whose call is going wrong | ask a person | some visits | |
| ACR Helper | someone who arrived here first | see what this add-on is | rarely | |

## Privacy policy

Files: privacy/index.html, assets/site.css
Views: page privacy
From: Privacy
For: find out what is read, written, and kept

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| What ACR Helper asks Google for | someone about to give permission | know what they are agreeing to | most visits | |
| Google's permissions page | someone who is leaving the committee | take back what they allowed | rarely | |
| The email address | someone with a question the page does not answer | ask a person | rarely | |

## Terms of service

Files: terms/index.html, assets/site.css
Views: page terms
From: Terms
For: read the terms

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| The terms | someone who has to approve it | know what they would be agreeing to | most visits | |
| Privacy policy | someone who answers for applicant records | be sure students' records are safe | some visits | |
| The email address | someone with a question the page does not answer | ask a person | rarely | |

## Testing ACR Helper

Files: testers/index.html, assets/site.css
Views: page testers
From: open
For: get a tester ready for a practice call

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| Once, before the call | an invited tester | be ready when the call begins | most visits | |
| In the Meet call | an invited tester | know what to press during the call | most visits | |

## Page not found

Files: 404.html, assets/site.css
Views: page 404.html
From: open
For: get back to a page that exists

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| Home | someone who followed an old link | find what this site is about | most visits | |
| Support | someone who followed an old link looking for help | find out what to do next | some visits | |

## The side panel outside a call

Files: addon/index.html, assets/panel.js, assets/outside.js, assets/acr.css
Views: page addon
From: open
For: learn that it works in a call, and how to get there

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| How to open it | someone who opened the add-on's address in a browser | get this working in a call | most visits | |

## The main stage outside a call

Files: addon/stage/index.html, assets/stage.js, assets/outside.js, assets/acr.css
Views: page addon/stage
From: open
For: learn that it works in a call, and how to get there

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| How to open it | someone who opened the add-on's address in a browser | get this working in a call | most visits | |

## The sign-in window outside a call

Files: addon/signin/index.html, assets/signin-boot.js, assets/outside.js, assets/acr.css
Views: page addon/signin
From: open
For: learn that it works in a call, and how to get there

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| How to open it | someone who opened the add-on's address in a browser | get this working in a call | most visits | |

## Google's way back outside a call

Files: addon/signin/callback/index.html, assets/signin-callback.js, assets/outside.js, assets/acr.css
Views: page addon/signin/callback
From: open
For: learn that it works in a call, and how to get there

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| How to open it | someone who opened the add-on's address in a browser | get this working in a call | most visits | |
