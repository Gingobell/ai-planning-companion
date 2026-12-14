# Sprint 2 and release week standups

Async standups posted in the team Slack channel, copied here in their original order. Sprint plan: [p3-sprints.md](../../plans/p3-sprints.md). Dates come from the Slack screenshots; a date marked *(inferred)* was estimated from message order and timestamps. Standups 01 to 09 are from Sprint 2 (December 1 to 10); 10 and 11 are from release week (December 10 to 13).

| Partner | Sprint 2 | Release week | Total |
| --- | --- | --- | --- |
| Jingyi Fu | 3 (04, 06, 08) | 1 (10) | 4 |
| Sihui Lyu | 6 (01, 02, 03, 05, 07, 09) | 1 (11) | 7 |

## Sprint 2

### Standup 01, December 1, 3:45 PM, Sihui Lyu

**Done:**
- Opened #73: preference and temporary context rules (#36), TDD with 6 cycles, built with the tdd-cycle skill (first real use)
- Opened #74: fixes the new critical cross-spawn npm audit advisory that turns every PR's security job red
- Reviewed #71 (approved) and #72 (one change: re-check conflicts on Accept)

**Next:**
- Record tdd-cycle's real use and ship v2 (#44)
- Start the /preferences page (#38)

**Blockers:**
- #74 needs your review first; after it merges, please merge main into #71 and #72
- #73 needs your review

### Standup 02, December 2, 2:00 PM, Sihui Lyu

**Done:**
- Merged #73 preference rules (#36), #75 tdd-cycle v2 (#44), #74 npm audit fix
- Opened #76: /preferences page (#38)
- #42 Playwright MCP + simulated-user tester set up locally

**Next:**
- Run the tester on #76's preview, then open the #42 PR
- #37 goals page after #76 merges

**Blockers:**
- Waiting on your review of #76 (requested on GitHub)

### Standup 03, December 4, 12:36 AM, Sihui Lyu

**Done:**
- Opened #81 (goals page, #37): step accept/reject rules done test-first with /tdd-cycle v2, server actions, /goals page.
- Opened #83 (today and week views, #15): today list with a now line, week grid with side-by-side overlaps, day lists on narrow screens. Edit buttons follow once #80 merges.
- Opened #82: fixed the reminder bug you found on #80 (a canceled reminder now comes back), plus the 3 /preferences issues from the simulated-user run (#79).
- #78: first simulated-user run recorded (/preferences passed, E13 partly blocked since tasks have no URL yet).
- Reviewed and approved #72 and #80. Merged #76 and #77.

**Next:**
- #43 Playwright E2E tests in CI.
- #15 edit controls (T7) after #80 merges.
- Acceptance round 1 (#35) on Dec 7 to 8.

**Blockers:**
- Four PRs waiting for review: #78, #81, #82, #83.
- Preview deploys are behind Vercel login, so I can't check pages there. Could you add a Protection Bypass for Automation secret, or should we check on production after merge?
- #39 and #40 (Mac companion) are at risk for Dec 10. Can we talk about cutting scope?

### Standup 04, December 4 (inferred), 12:42 PM, Jingyi Fu

**Done:**
- Merged #80 (direct editing with undo, #16): move or remove a block, edit a task, undo the last edit. Every edit checks the version the page showed, so a stale page never overwrites a newer change. Thanks for the review!
- Merged #72 (#13): a proposed time block you can accept in one step, plus the effort and working-hours questions.
- Reviewed #81, #82, #83 and #84 (comments on each PR) and #78 earlier. All four pass on current main. #81 has the most to fix (versions on the step actions, the reject race, repeated progress reports).
- Turned off Vercel Authentication for preview deploys, so previews open without a Vercel login now. #84 phase 2 no longer needs the bypass secret.
- Posted the reminder bug on #23 (you've fixed it in #82) and a scope note on #18.

**Next:**
- #14 explain conflicts when work does not fit before a deadline.
- #39 Mac companion shell (shortcut + small window loading the web chat), if you're OK with me taking it.
- #18 task breakdown and #17 editing the plan through chat (reuses the undo record from #80).
- #26 / #27 CI stages for AI PR review and deploys, in parallel worktrees.
- After #82 merges: a move-then-undo test so the reminder fix is covered from the editing side too.

**Blockers:**
- None on my side.
- Scope proposal: I take #39, and we defer #40 (Mac notifications) because it needs running reminders (#23) first, and update the PRD. Is that Okay?
- With #80 merged, you can add the edit controls to #83; the actions are in src/server/editing/actions.ts.

### Standup 05, December 5, 8:58 PM, Sihui Lyu

**Done:**
- Merged #91 (Mac companion shell, #39): a global shortcut opens a small window with the web chat, and a menu bar icon. I had already started it, so you don't need to take #39.
- Merged #83 (Today and Week, #15/#79): Move and Remove on accepted blocks with Undo, using your actions from #80. Thanks for the review!
- Merged #82 (preferences fixes, including the reminder bug you posted on #23) and #84 (e2e now runs on the public previews, no bypass secret).
- Merged #78 (Playwright MCP) after merging main and resolving the conflicts.
- Reviewed #85 to #90 and #92.

**Next:**
- #81 Goals page: your review points (versions on the step actions, the reject race, repeated progress reports, accessible names).
- Docs PR: note in the PRD that #40 is deferred.
- #35 first acceptance round with the simulated-user agent on the preview.
- #23 running reminders and check-ins after that.

**Blockers:**
- None on my side.
- Agreed on deferring #40 until #23 is done.
- Two questions on public previews: are preview Neon branches made from production data, and do previews share the production Gemini key?
- #92 may need main merged in (p3-requirements.md overlap with #78).

### Standup 06, December 5 (inferred), 9:10 PM, Jingyi Fu

**Done:**
- Merged #85 (conflict explanations, #14), #87 (preferences in chat, #20/#21), #90 (integration tests for the chat, editing and auth actions, part of #25), #86 (pre-push hook fix), #89 (Mermaid diagram, #29) and #92 (checklist update).
- Merged #88 (AI PR review and deploy stages, #26/#27): production now deploys through GitHub Actions after CI passes, and all eight pipeline stages pass on main.
- Reviewed and approved #78, #82, #83, #84 and #91.
- Checked the public preview questions: preview databases are copies of production, and previews have their own Gemini key entry. Kept previews public, since only the two of us and the instructor use the app.

**Next:**
- #17 editing the plan through chat.
- #18 breaking down goals and estimating effort.
- #25 integration tests for the preferences actions, now that #82 is merged.

**Blockers:**
- None.
- Thanks for taking #39; agreed on deferring #40 until #23 is done.

### Standup 07, December 8, 12:33 PM, Sihui Lyu

**Done:**
- #81 Goals page merged (#37 closed).
- #94 reminders and check-ins in the open app merged (R1 to R6 of #23).
- #97 opened for #95: skip a reminder check within 30 s for the same user.
- Reviewed #93 (tested on the preview, one issue to fix) and approved #96.

**Next:**
- #35 acceptance round once #93 and #96 are merged.
- Sprint 2 retro notes and the release work (blog, video, reflections).

**Blockers:**
- #23 R7 and R8 need the chat side (check-in message in chat, answeredAt on reply).
- #40 Mac notifications: I'd like to defer it past the release, waiting on your OK.

### Standup 08, December 8 (inferred), 2:25 PM, Jingyi Fu

**Done:**
- Merged #96 (#18): chat proposes steps for a goal. Thanks for the review!
- Opened #93 (#17): edit the plan through chat, with your two review points fixed.
- Opened #98 (#19): help when you feel stuck.
- Opened #99 (#23 R7/R8): check-ins show in the chat and your reply marks them answered.
- Opened #100 (closes #25): integration tests for the preferences and goals actions.
- Opened #101 (#22, #24): open questions stay in view, and failures offer Try again.
- Reviewed and approved #81, #94 and #97.

**Next:**
- Merge my open PRs once reviewed, then retarget #101 to main after #93.
- Small follow-ups: caps on model deadline years, the "Just today" end date and steps per goal, and updating a restated preference's window.
- Sprint 2 retro on Dec 10, then release work (blog, video, reflections).

**Blockers:**
- Waiting on your reviews of #93, #98, #99, #100 and #101. #96 is merged, so your #35 acceptance round only waits on #93 now.
- R7 and R8 of #23 are in #99. It changes a few lines in your src/server/reminders/actions.ts, so please check that part.
- OK to defer #40 past the release.
- Merge order: #93 before #101 (stacked). Some pairs touch the same file, so whichever merges second needs a small merge: #93 and #98, #97 and #99, #98 and #101.

### Standup 09, December 8 (inferred), 4:54 PM, Sihui Lyu

**Done:**
- Merged #81 (#37): Goals page with steps and progress.
- Merged #94 (#23 R1 to R6): reminders and check-ins in the open app.
- Merged #97 (#95): skip a reminder check within 30 s for the same user.
- Ran acceptance round 1 on production (#35): 6 pass, 5 fail, 4 blocked. Record in #109.
- Opened #103: Goals page shows deadlines and lets you edit categories (my two failures from round 1). Checked on the preview at desktop and 400 px.
- Opened #104 to #108 for the other failures, assigned to you.
- Opened #110: defer #40 Mac notifications past the release, as you agreed.
- Reviewed: approved #96, #98, #99, #100, #101, #102. Retested #93 on the preview; one issue left (overlapping times when moving both blocks to the evening).

**Next:**
- Add an integration test for the goal category action once #100 merges.
- Acceptance round 2 in release week, after #93, #99 and #101 merge.
- Sprint 2 retro on Dec 10, then release work (blog, video, reflections).

**Blockers:**
- Waiting on your reviews of #103, #109 and #110.
- #104 (fixed commitments can't be entered) blocks E2 and E3. I can add a form for them on Today/Week if you take the chat side.
- Merge order: #93 before #101. #99 conflicts with main in reminders/actions.ts after #97; keep both parts (throttle before delivery, check-in post after).

## Release week

### Standup 10, December 12, 6:14 PM, Jingyi Fu

**Done:**
- Merged #93, #98, #99, #100 and #101. Fixed the overlapping evening sessions in #93.
- Merged #102 covering deadline limits and preference updates.
- Merged #111 to #114 addressing the acceptance issues, including the chat side of fixed commitments (#104).
- Merged #115 and #117, updated the requirements checklist and reorganized the README around the Project 3 rubric.
- Reviewed and approved #103, #109, #110 and #116.
- Opened #118 for the remaining small chat issues (#108).
- Completed my individual reflection and my part of the technical blog.
- Recorded and edited Part 1 of the demo video (4:12), including the live application walkthrough and our Claude Code development workflow.
- Updated the deliverables document with all the relevant links, including the showcase submission form.

**Next:**
- Everything is organized in a shared Project 3 Deliverables document, including the blog, video script, recordings, individual reflections and submission links. Since most of the blog, video and documentation is finished, could you take care of the remaining publication and submission steps?
- Blog: finished apart from the highlighted sections for you. Publish on DEV.to instead of Medium because it supports co-author attribution; I've registered as @gingobell. Could you create an organization and send me the invitation code? Once you've added your sections, feel free to publish directly without waiting for another review from me.
- Demo video: Part 1 is complete and available to download from the document, and my script matches the recording. Please record Part 2 using a fresh test account, combine both recordings and upload the final video somewhere accessible. The combined video should be 5 to 10 minutes.
- Individual reflection: mine is complete. You can write yours under your name in the document (500 words each).
- Sprint records: could you organize and commit the Sprint 1 and Sprint 2 retrospectives and standup records under docs/sprints/? We need at least three standups per person per sprint.
- Showcase submission: the professor's Google Form is in Section 7. Once the blog and video are published, please update the links, prepare the thumbnail and submit the form for both of us.

**Blockers / remaining PRs:**
- #118: could you review this one? I'll resolve the README conflict and merge it afterward.
- #116: already approved on my side. Please resolve the conflicts and merge it.
- #35: #93, #99 and #101 are all merged, so acceptance round 2 can proceed.

### Standup 11, December 13, 10:07 PM, Sihui Lyu

**Done:**
- Reviewed PR #118.
- Resolved conflicts and merged #116 (fixed commitment forms on Today and Week).
- Completed my two sections of the technical blog and my 500-word individual reflection.
- Created the AI Planning Companion organization on DEV.to and added Jingyi as a co-author.
- Published the technical blog under both names and updated the link in the deliverables document.

**Next:**
- Complete acceptance round 2 (#35) and document the results.
- Record Part 2 of the demo video, combine both recordings and upload the final video.
- Organize Sprint 1 and Sprint 2 standup records and retrospectives under docs/sprints/.
- Prepare the showcase thumbnail, finalize the deliverables document and submit the showcase form for both of us.

**Blockers:**
- None at the moment.
