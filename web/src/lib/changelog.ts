export type ChangelogEntry = {
  version: string
  date: string
  changes: string[]
}

// Newest first. Add an entry here whenever package.json's version is bumped.
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.69.0',
    date: '2026-12-29',
    changes: [
      "Tip popups: feature hints appear shortly after load and every 10 minutes. Toggle them off in Settings → Tips or via the toast's own button.",
      "Root install and deploy scripts added (package.json at repo root).",
    ],
  },
  {
    version: '1.68.0',
    date: '2026-12-28',
    changes: [
      "Swap / Do Later: when a machine is broken or in use, replace the exercise for today (same muscles listed first) or move it after the next one. Your program isn't changed.",
      "Reloading the app mid-workout no longer loses your equipment settings, so weights keep progressing in the right steps.",
      "A paused workout is still there after you close and reopen the app.",
    ],
  },
  {
    version: '1.67.1',
    date: '2026-12-24',
    changes: [
      "Upgrade AI model to gpt-6-luna for coach and equipment-photo routes.",
    ],
  },
  {
    version: '1.67.0',
    date: '2026-12-24',
    changes: [
      "Dependency sprint: firebase 13, next 16, typescript 7, vitest 5, and all minor/patch updates.",
      "Removed unused recharts dependency.",
    ],
  },
  {
    version: '1.66.1',
    date: '2026-12-21',
    changes: [
      "Warm-up sets now start rated Easy, and an Easy warm-up set no longer raises the next set's weight.",
      "A weight you change during a workout now carries into the next one: progression starts from your final set's weight.",
      "iPhone app (1.1.1): the rest-complete notification plays a sound, even while the phone is locked or with the app open.",
      "A rest that ended while the app was in the background no longer beeps late when you come back.",
    ],
  },
  {
    version: '1.66.0',
    date: '2026-12-16',
    changes: [
      "History: a set's note is now behind an icon button (filled when there's a note, a plus when there isn't) and opens in a dialog.",
      "The sets table no longer scrolls sideways; where it's too narrow, sets stack into cards.",
    ],
  },
  {
    version: '1.65.2',
    date: '2026-12-16',
    changes: [
      "History shows bodyweight sets as BW instead of 0 lb.",
      "Working sets now counts bodyweight and timed sets, so a bodyweight workout no longer reads 0.",
    ],
  },
  {
    version: '1.65.1',
    date: '2026-12-14',
    changes: [
      "Changelog text is readable again on a light-mode device.",
    ],
  },
  {
    version: '1.65.0',
    date: '2026-12-14',
    changes: [
      "A set logged with fewer reps than prescribed is marked failed automatically (you can still flip the toggle).",
      "A failed set doubles the rest that follows it.",
    ],
  },
  {
    version: '1.64.0',
    date: '2026-12-14',
    changes: [
      "The rest screen and the Up Next line say \"Warm-up:\" when the next set is a warm-up set.",
    ],
  },
  {
    version: '1.63.0',
    date: '2026-12-14',
    changes: [
      "Don't miss twice: missing one scheduled day no longer resets your streak (it just doesn't add to it). Two scheduled days missed in a row end it, and a day marked skipped counts as a miss. Rest days never count against you.",
      "After a missed day, Home tells you which day not to miss next.",
      'The streak now counts back through your whole history instead of stopping at a week.',
      'Claude connector: add this app to Claude (including scheduled assistants) as a custom connector at /api/mcp and sign in with Google. Claude can read your programs, history, PRs and measurements, log and edit workouts, edit plans, exercises and gym machines, and delete logged workouts.',
    ],
  },
  {
    version: '1.62.0',
    date: '2026-12-13',
    changes: [
      'Apple Watch: buttons to log the set as planned, skip the rest, or add 30 seconds to it. Logging from the watch refuses AMRAP and timed sets and weighted sets with no weight, and shows why on the watch and the phone.',
      'Apple Watch: the watch schedules its own rest-complete alert, so it buzzes when rest ends even while the phone is open.',
    ],
  },
  {
    version: '1.61.4',
    date: '2026-12-12',
    changes: [
      "The version number is no longer in the phone's bottom bar (it's in Settings, under About, with a link to what's new), so the three tabs sit evenly across it.",
    ],
  },
  {
    version: '1.61.3',
    date: '2026-12-11',
    changes: [
      'Fixed: on a phone the footer tabs are centred across the full width, and the version number sits in the corner instead of pushing them off to one side.',
    ],
  },
  {
    version: '1.61.2',
    date: '2026-12-10',
    changes: [
      'Fixed: the phone footer is spaced for its three tabs, which now share the width equally.',
    ],
  },
  {
    version: '1.61.1',
    date: '2026-12-10',
    changes: [
      "Fixed: a program's own warm-up for a kettlebell or other fixed-weight exercise could call for a weight you don't own. It now rounds down to the heaviest one you own, or is dropped if there isn't one.",
    ],
  },
  {
    version: '1.61.0',
    date: '2026-12-10',
    changes: [
      'A warm-up is never at the same weight as the work set any more: with nothing lighter to use there is no warm-up. The old "Fewer reps" warm-up rule is now "None".',
      'Warm-ups have a floor: no warm-up for a very light lift, and no tiny steps. Both limits are in Settings → Warm-ups (smallest work weight, smallest jump).',
      'Pull-up assist warms up on more bands than the work set (up to the bands you own).',
      'Fixed: clearing a weight, reps or sets field no longer leaves a 0 in front of what you type next.',
      'On a phone the bottom bar is Home, History and Settings; Programs, Exercises, Body and Equipment are linked from Settings.',
      'Home hides the overview on a phone.',
    ],
  },
  {
    version: '1.60.0',
    date: '2026-12-07',
    changes: [
      'History is one page at every screen size: search, filters and editing a logged workout (including difficulty) now work on your phone.',
      'The session page has the same editor.',
      'Every screen is now the same at any size: your phone has the Programs, Exercises, Body and Equipment tabs, and Home shows both your workouts and the overview.',
    ],
  },
  {
    version: '1.59.0',
    date: '2026-12-07',
    changes: [
      'When you add an exercise to a logged workout, you can rate each set Easy, Normal or Hard.',
    ],
  },
  {
    version: '1.58.0',
    date: '2026-12-07',
    changes: [
      'Delete one exercise from a logged workout without deleting the workout, from the session page or desktop History. It asks first, and undoes any weight change that exercise made.',
    ],
  },
  {
    version: '1.57.0',
    date: '2026-12-03',
    changes: [
      'Plate sizes are yours to edit: add any size up to two decimals, or remove one (it asks first), under Equipment → Weight Plates. The default set now includes two 0.25 lb plates; if you had saved your equipment already, add them there.',
      'Plate loading now finds a combination whenever your plates can make the weight, even when starting with the heaviest plate would miss it.',
    ],
  },
  {
    version: '1.56.1',
    date: '2026-12-03',
    changes: [
      'Fix: weighted equipment can no longer be at 0 lb. A lift with no weight yet starts at the empty bar or your lightest weight (the Spud pulley at your lightest plate), progression never drops below it, and the workout won\'t save a weight or a set at 0.',
    ],
  },
  {
    version: '1.56.0',
    date: '2026-12-03',
    changes: [
      'No warm-up for an exercise whose main (first-listed) muscle you\'ve already worked, such as hammer curls after EZ bar curls. Turn off "Warm up each lift and muscle once per workout" in Settings → Warm-ups to get them back.',
      'Fix: bodyweight exercises no longer get a warm-up that is just the same exercise again, including a program\'s own warm-up row for it. A lighter warm-up before a weighted bodyweight lift is kept.',
    ],
  },
  {
    version: '1.55.0',
    date: '2026-12-01',
    changes: [
      'A program day can have several workouts, such as Gym and Home Gym. When a day has two or more, Start asks which one to do; a day with one starts straight away, as before. Progression is shared, so a lift done at home updates the same weight the gym uses.',
      'Add, name, rename and delete a day\'s workouts in the program editor (+ Variant). They apply to every week; deleting asks first.',
      'Spreadsheet import: name a sheet "Monday - Home Gym", or add a Variant column, to make a variant of that day.',
      'The workout name shows in the session header, history and the week export.',
    ],
  },
  {
    version: '1.54.0',
    date: '2026-11-28',
    changes: [
      'The exercise screen is tighter on a phone: set, reps and rest share one row, the phase shows only in the header, Up Next is one line, and Add Set sits beside End Workout, so a whole exercise (plates, notes and Complete Set) fits on a small screen without scrolling.',
      'Rest notifications are switched on and off in Settings (next to Timer sound) instead of on the rest screen, and the rest screen no longer shows the note about how alerts are delivered.',
      'No rest between exercises unless the next one works a muscle you just worked (or is the same lift, like a warm-up into its working sets). An exercise\'s own "rest after" setting still wins.',
      'The PowerBlock has no 22.5 lb setting, so it\'s no longer suggested or offered (unless you typed it into your own dumbbell weights).',
      'Fix: "Final Set AMRAP" in the exercise editor made every set AMRAP. It now flags only the last set and keeps the rep range. An exercise saved the old way opens with Final Set AMRAP on; set its Rep Max and save to fix it.',
    ],
  },
  {
    version: '1.53.0',
    date: '2026-11-28',
    changes: [
      'Reorder exercises in a program day: each exercise in the program editor has up and down arrows that move it one place. The new order saves straight away (with a spinner while it saves and a "Saved order" note when done), and a failed save shows the error and keeps the old order.',
    ],
  },
  {
    version: '1.52.0',
    date: '2026-11-27',
    changes: [
      'Banded exercises can now progress: a Serious Steel band or loop band exercise offers a "Next band" progression rule. When the last set reaches the top of the rep range rated Easy (or an AMRAP last set hits twice the target), the next workout moves to the next band you own. The new band is kept per program, overrides the band in the spreadsheet row (warm-up rows keep theirs), holds after more than two weeks away, and is undone if you delete the session.',
    ],
  },
  {
    version: '1.51.0',
    date: '2026-11-27',
    changes: [
      'Add a forgotten exercise to a workout you already finished: Add exercise on a session (in History on desktop, or on the session page) lets you pick an exercise from your library or type a new name, enter its sets (weight and reps, or seconds for a timed exercise) and save. The sets count in History, the exercise reports and "last time", and a new best is recorded as a PR. Program weights and progression are not changed.',
    ],
  },
  {
    version: '1.50.2',
    date: '2026-11-25',
    changes: [
      'Fixed: a timed exercise held to failure (like Scap Hangs) said AMRAP on its work sets. It now says Max hold, and the set log says Max holds count as Hard.',
      'Fixed: plates on a one-sided item with no bar read "0lb bar + [1x2.5] one end (2.5 lbs)". It now reads just "[1x2.5] (2.5 lbs)", on warm-up and work sets alike.',
    ],
  },
  {
    version: '1.50.1',
    date: '2026-11-25',
    changes: [
      'Fixed: What you can load called the first of many equal jumps the "biggest gap" (a FitArc showed 0 → 0.5 even though every jump is 0.5 lb or less). A gap is now shown only when a jump stands out from the rest, with how many more there are; otherwise it says No big gaps and the largest jump.',
    ],
  },
  {
    version: '1.50.0',
    date: '2026-11-25',
    changes: [
      'Adjustable dumbbells: enter the exact weights they can be set to (for example 5, 10, 15, 22.5), like a machine\'s stack, instead of a min and max in 2.5 lb steps. Uneven steps are fine; a bad entry is pointed out and not used.',
      'Everything follows those weights: the workout\'s weight buttons step to the next or previous setting, weights snap to the nearest one you have, and progression, warm-ups and What you can load use them.',
      'The PowerBlock selector guide now only shows for weights it knows, instead of a dash.',
    ],
  },
  {
    version: '1.49.0',
    date: '2026-11-25',
    changes: [
      'Exercises: sort the table by any column. Click a heading to sort by it (names and text A to Z first, sessions and last done highest or latest first) and click again to reverse. Sorting keeps your search and equipment filter.',
    ],
  },
  {
    version: '1.48.0',
    date: '2026-11-25',
    changes: [
      'Settings → Warm-ups: edit how warm-up sets are built for each kind of equipment (barbells and plate-loaded, PowerBlock, fixed weights, and no load). Each can ramp through your own steps (share of the work weight × reps, optionally starting with the empty bar), do one lighter set, do fewer reps, or have no warm-up.',
      'Set the heaviest a warm-up can be, the rest after each warm-up set, and whether a lift is warmed up only once per workout.',
      'A live preview shows the exact warm-up sets your own lifts would get on your equipment as you edit. Changes save with one Save; Discard asks first.',
      'An exercise can be set to never warm up (its Warm-up choice in the exercise editor).',
      'Plate-loaded items like a FitArc now get a ramp that starts from their empty weight.',
    ],
  },
  {
    version: '1.47.0',
    date: '2026-11-25',
    changes: [
      'Progression rules now come from the exercise\'s equipment instead of a fixed Add 5 / 2.5 / 10 lbs list. A one-sided item like the FitArc offers one plate at a time (Add 0.5 lb, Add 0.75 lb, Add 1 lb…), a barbell offers pairs (Add 1 lb, Add 1.5 lb…), and bodyweight or band exercises offer no weight rules at all.',
      'Next weight step now works for every loaded equipment: plates, plate-loaded items and dumbbells move to the next weight you can actually make (two steps when a set was easy, one back after three hard sessions). Before, it only worked for machines and kettlebells.',
      'A rule that isn\'t possible with an exercise\'s equipment stays selected and is marked as such, rather than being changed silently.',
      'Fixed: warm-ups for kettlebells, dumbbells and other fixed weights could use a weight you don\'t own (a 5 lb warm-up for a 15 lb kettlebell). A warm-up now uses a weight you have: about half, or your next lighter one, or the work weight for fewer reps when nothing lighter exists.',
    ],
  },
  {
    version: '1.46.1',
    date: '2026-11-25',
    changes: [
      'Fixed: adding an item under Your own equipment didn\'t save it. It only joined the page\'s unsaved changes, whose Save button was out of view, so the item vanished when you left. Adding, editing and removing an item now saves it straight away, with "Adding…" while it saves and "✓ Added" when done.',
      'Saving an item leaves your other unsaved equipment edits as they are, still waiting for Save.',
      'An item with no weight no longer reads "No weight · No weight".',
    ],
  },
  {
    version: '1.46.0',
    date: '2026-11-25',
    changes: [
      'Exercise editor: one Equipment dropdown, filled from your own equipment: the bars, weights, bands and grippers you own, your own items (like a FitArc), your gym machines, and bodyweight. It replaces the fixed list of every kind of equipment, the separate equipment item dropdown and the gym machine dropdown.',
      'An exercise whose equipment you no longer own keeps it, shown as not in your equipment, until you pick something else.',
      'Band colour is chosen from the bands you own.',
      'Exercises: the Equipment column shows the item or gym machine an exercise is done on.',
    ],
  },
  {
    version: '1.45.0',
    date: '2026-11-25',
    changes: [
      'Desktop: edit an exercise right on the Exercises page. Edit opens it in a panel that slides in from the right, with the fields in two columns and Save always in view. The table updates when you save. Before, it opened the phone layout in Settings.',
      'Edit exercise links from the Equipment page open that panel too, and the old Settings exercise library sends you there on desktop. Phones keep the library in Settings.',
    ],
  },
  {
    version: '1.44.0',
    date: '2026-11-24',
    changes: [
      'Your own equipment: add things the equipment sections don\'t cover under Equipment → Your own equipment. An item is plate-loaded (its empty weight, loaded with your plates on one side like a FitArc, or both), a set of fixed weights (like medicine balls), or no weight (like a stability ball).',
      'Link an exercise to an item in the exercise library. Its workout shows the plate math on that item (one side for a FitArc), a next-weight-step progression moves through the item\'s weights, and the Equipment page checks its working weight against the item instead of a barbell.',
      'Each weighted item gets its own row in What you can load.',
    ],
  },
  {
    version: '1.43.2',
    date: '2026-11-24',
    changes: [
      'Equipment: each working weight you can\'t make now has buttons to switch to the nearest weight you can (for example "Use 18 lb"), and an Edit exercise link for when the exercise\'s equipment is wrong. Before, the list only reported the problem.',
      'Exercises: every exercise has an Edit link.',
      'The exercise library opens straight on the exercise you followed a link for, instead of making you find it in the list.',
    ],
  },
  {
    version: '1.43.1',
    date: '2026-11-24',
    changes: [
      'Settings on the phone now shows the error when archiving, reactivating or deleting a program, changing its week, or saving the rest time or timer sound fails, instead of failing silently.',
      'Those controls show that they are saving while they work, and the timer sound toggle is announced as a switch to screen readers.',
    ],
  },
  {
    version: '1.43.0',
    date: '2026-11-24',
    changes: [
      'Programs on desktop now manages your programs: import a spreadsheet (asking about exercises not in your library), rename in place, change the current week, re-import, archive, unarchive and delete. Re-import, archive and delete ask first, and every action shows progress and any error.',
      'Settings on desktop keeps only what has no page of its own: default rest between sets, timer sound, your account and the app version, with links to Programs, Exercises, Equipment and Body. Phones keep the full Settings page.',
      'A default rest or timer sound change that fails to save now goes back to the saved value instead of showing the unsaved one.',
    ],
  },
  {
    version: '1.42.0',
    date: '2026-11-24',
    changes: [
      'The desktop top bar now has every section: Overview, Programs, Exercises, History, Body, Equipment and Settings. Phones keep Home, History and Settings.',
      'New Programs page on desktop: each program with its current week, training days, exercises, sessions and last trained, linking to its editor (archived programs on request).',
      'New Exercises page on desktop: your exercise library with equipment, muscles, progression, the programs using each, sessions and last done, searchable and filterable by equipment, each linking to its report.',
    ],
  },
  {
    version: '1.41.0',
    date: '2026-11-24',
    changes: [
      'New Equipment page on desktop (Equipment in the top bar): every weight your bars and plates, PowerBlock, dumbbells, kettlebells and assisted pull-up bands can make, with the smallest step, the biggest gap and how many exercises use each.',
      'Lists the working weights in your active programs that your equipment or a machine\'s settings can\'t make, with the nearest weights you can. Both update live as you edit.',
      'All equipment and gym machines are edited on the same page; equipment changes save together, and discarding asks first. Phones keep editing equipment in Settings.',
    ],
  },
  {
    version: '1.40.0',
    date: '2026-11-24',
    changes: [
      'New Body page on desktop (Body in the top bar): body weight, body fat, waist, muscle mass and resting heart rate for 4 weeks to all time, a trend chart of any measurement with a 4-entry average, tape changes over the range, and left vs right differences.',
      'Log a check-in from the page, or edit one from the measurements table. A check-in no longer needs a body weight, just at least one measurement. Deleting asks first.',
      'Import check-ins from a spreadsheet and export them as CSV.',
      'Desktop History no longer shows body metrics (they moved to Body). Phones keep body metrics in History.',
    ],
  },
  {
    version: '1.39.0',
    date: '2026-11-24',
    changes: [
      'History on desktop: your sessions in a list on the left (search by exercise, day or program; filter Completed, Partial or Skipped), and the selected session on the right.',
      'Edit a logged session in place: weight or bands, reps or time, rating, done/failed/skipped, notes and duration, or remove a set. Changes show as unsaved until you save; discarding, removing a set and deleting the session all ask first.',
      'Saving rebuilds the "last time" weights used when you next train. PR records and program weights are not recalculated by an edit.',
      'Body metrics, exercise progress and Copy a Logged Week sit below. Phones keep the existing History page.',
    ],
  },
  {
    version: '1.38.0',
    date: '2026-11-24',
    changes: [
      'Exercise pages on desktop are now a full report: equipment, muscles and progression; working load and hard streak for the chosen program; heaviest set, best estimated 1RM, change, volume and sessions for 4 weeks to a year.',
      'A trend chart of estimated 1RM, top set weight or volume, with PRs marked; rep records (heaviest weight at each rep count) and how final sets felt.',
      'A set log of every set (warm-ups optional) with each session linked, paged 20 at a time and exportable as CSV.',
      'Assisted pull-ups are reported in bands, timed exercises in time and unweighted ones in reps. Phones keep the existing exercise page.',
    ],
  },
  {
    version: '1.37.0',
    date: '2026-11-24',
    changes: [
      'Program editor on desktop: adding or editing an exercise opens a panel that slides in from the right, full height below the top bar, with Save and Cancel pinned to its bottom. The exercise being edited stays highlighted in the list.',
      'The exercise editor has a close button. Phones keep the bottom sheet.',
    ],
  },
  {
    version: '1.36.3',
    date: '2026-11-24',
    changes: [
      'The Overview\'s consistency grid now follows the range picker (4 weeks, 12 weeks, 6 months or a year) instead of always showing 12 weeks.',
      'Overview headline numbers show the change on one line and what it\'s compared with ("vs prior 12 wk") on a smaller, fainter line below.',
    ],
  },
  {
    version: '1.36.2',
    date: '2026-11-24',
    changes: [
      'Overview lift table is sorted by how much each lift improved, most first.',
      'Each lift shows its own unit: assisted pull-ups in bands (fewer is progress), timed exercises as time, unweighted exercises in reps, including the change column and progression changes.',
      'Assisted pull-up band counts no longer count as pounds in volume.',
      'The Overview\'s consistency card shows your current streak and this week\'s planned sessions.',
    ],
  },
  {
    version: '1.36.1',
    date: '2026-11-24',
    changes: [
      'Desktop Home is now the Overview only: program cards, today\'s workout and Custom workout no longer show below it. They stay on phones.',
    ],
  },
  {
    version: '1.36.0',
    date: '2026-11-24',
    changes: [
      'Desktop Home now opens on an Overview report: sessions, volume, average duration, working sets and bodyweight for the last 4 weeks, 12 weeks, 6 months or a year, each compared with the period before.',
      'Overview charts weekly volume, shows a 12-week consistency grid, and lists recent sessions and automatic weight changes.',
      'The Overview lift table shows each lift\'s change, top-set trend, best estimated 1RM, last top set and hard streak, and lets you edit a program\'s working weight in place.',
      'Phones keep the workout-first Home.',
    ],
  },
  {
    version: '1.35.0',
    date: '2026-11-24',
    changes: [
      'Desktop layout: on wide screens the bottom nav becomes a top bar (app name, tabs, your email and the version), and pages use the extra width with flat sections and divider lines.',
      'Home on desktop: program cards side by side, with workout consistency, today\'s exercises ("Up today", linking to the program editor) and your three latest workouts in a side column.',
      'History, Settings, the program editor and exercise progress spread into columns on desktop. Phones keep the existing layout.',
    ],
  },
  {
    version: '1.34.0',
    date: '2026-11-23',
    changes: [
      'Gym machines: add your machines (name plus the weights each can be set to) in Settings → Manage Gym Machines.',
      'Machine exercises can pick a gym machine and use its weights for the weight picker and progression; edit a machine once and every exercise using it follows.',
      'Deleting a machine asks first, and the exercises that used it keep its weights.',
    ],
  },
  {
    version: '1.33.1',
    date: '2026-11-23',
    changes: [
      'AMRAP sets are no longer rated: they always count as Hard, so the Easy/Normal/Hard buttons are hidden for them and an AMRAP set never bumps the next set\'s weight.',
    ],
  },
  {
    version: '1.33.0',
    date: '2026-11-23',
    changes: [
      'After finishing an exercise, "+ Another set of …" (on the rest screen, or on the next exercise until you start it) adds one more set with its own reps and weight, prefilled from the set you just did. Handy for working up to a work weight. As the last set, it counts toward progression.',
      'The rest screen now shows the reps (or time) of the set coming up, along with its weight.',
      'Rest-complete notifications (iPhone and browser) include the next set\'s weight and reps. The Live Activity shows the reps too.',
    ],
  },
  {
    version: '1.32.0',
    date: '2026-11-23',
    changes: [
      'New "+ Add Set" button during an exercise: add a set with its own reps and weight right where you are. You do it now, and the planned set moves to the next set number at its own weight. "Remove" takes it back out. A custom set never changes your working weight.',
    ],
  },
  {
    version: '1.31.0',
    date: '2026-11-23',
    changes: [
      'Every exercise outside the warm-up phase now gets at least one warm-up set, even with no warm-up row in the program: a ramp for barbell and PowerBlock lifts, one set at about half weight for other loaded lifts, and a half-reps set for bodyweight, band and timed exercises.',
      'New "Skip Warm-Up Sets" checkbox on an exercise in the program editor.',
      'iPhone app: rest-complete alerts now show as a banner while the app is open, not only when the phone is locked (silent, since the web app plays its own sound).',
    ],
  },
  {
    version: '1.30.0',
    date: '2026-11-23',
    changes: [
      'Import now understands general programs: a workbook with one sheet per weekday and Exercise / Sets / Reps / Weight / Notes columns (like Reacher_Build.xlsx). "2+1" sets, AMRAP rows, timed reps and weights like "42.5 lb" or "3 bands" are mapped to equipment and progression automatically.',
      'Import and Re-import ask about each exercise that is not in your library, one at a time: use an existing exercise or create a new one. Cancelling changes nothing.',
      'Importing under the name of an existing program is refused instead of overwriting it.',
      'Fixed the white border around the favicon.',
    ],
  },
  {
    version: '1.29.1',
    date: '2026-11-22',
    changes: [
      'Added a favicon that works in Safari and on the iPhone Home Screen (ICO, PNG and Apple touch icon).',
      'The one-time build of the per-user last-weights summary has been removed now that it exists. If an account ever has sessions but no summary, starting a workout shows an error instead of guessing.',
    ],
  },
  {
    version: '1.29.0',
    date: '2026-11-22',
    changes: [
      'The footer is now on every screen, including an active workout, a session, an exercise, and the changelog, and it is slimmer: the version sits on the same row as the tabs.',
      'iPhone app: a Home Screen widget (small, medium, and Lock Screen sizes) shows today\'s workout for each program and how your week is going.',
      'iPhone app: removed the extra empty strip under the footer.',
    ],
  },
  {
    version: '1.28.0',
    date: '2026-11-22',
    changes: [
      'Faster home screen: it now loads only the last 7 days of history. Starting a workout and the custom-workout weight suggestion read a small per-user summary of each exercise\'s last sets instead of the full history; it is built automatically the first time it is needed.',
      'The coach loads its history only when you ask it, and the session page no longer loads history it does not use.',
      'iPhone app: a Live Activity on the Lock Screen and Dynamic Island shows the rest countdown and current set (and appears on a paired Apple Watch).',
      'The streak counter on the home screen only counts about the last week for now.',
    ],
  },
  {
    version: '1.27.1',
    date: '2026-11-22',
    changes: [
      'Faster first load: every program\'s workouts, completed days and skipped days now load at the same time instead of one after another.',
      'iPhone app: errors from inside the page (crashes, failed requests) now appear in a copyable banner instead of leaving a blank screen.',
    ],
  },
  {
    version: '1.27.0',
    date: '2026-11-22',
    changes: [
      'New iPhone app (with an Apple Watch app) that wraps the web app: native Google sign-in, a rest-complete notification that arrives while your phone is locked, and a live set/rest-timer view on your watch.',
      'Added an app icon (favicon) for the web app.',
    ],
  },
  {
    version: '1.26.0',
    date: '2026-11-16',
    changes: [
      'Custom workouts: log timed sets, mark sets as bodyweight, rate each set Easy/Normal/Hard, and see an estimated 1RM per set.',
      'Custom workouts suggest a weight from the exercise history, adjusted by rating and time since it was last done.',
      'Weight progression now holds after 2+ weeks away from an exercise and drops one increment after 4+ weeks.',
      'Body metrics: removed the redundant arm and thigh inputs, accept three decimals and whole numbers, and aligned the form fields.',
    ],
  },
  {
    version: '1.25.2',
    date: '2026-10-21',
    changes: [
      'Show bottom nav on the signed-out History page.',
      'Added a changelog page, linked from the version number in the footer.',
    ],
  },
  {
    version: '1.25.1',
    date: '2026-10-19',
    changes: [
      'Keep machines progressing and drop brand text from equipment detail.',
      'Add exercise brand, AI identify-from-name, fixed-weight machines, workout Markdown copy, set timer.',
      'Add Capacitor iOS shell with native Google sign-in.',
    ],
  },
  {
    version: '1.25.0',
    date: '2026-10-18',
    changes: [
      'Scan equipment photos to fill in an exercise and suggest a working weight.',
    ],
  },
  {
    version: '1.24.0',
    date: '2026-10-13',
    changes: [
      'Take an imported exercise\'s progression rule from its working row.',
      'Add custom build-your-own workout; it counts for the day.',
    ],
  },
  {
    version: '1.23.0',
    date: '2026-10-10',
    changes: [
      'Check off the scheduled day on Home; stop warm-ups seeding working weights.',
      'Ramp warm-ups from the work weight; sheet weight only seeds the start.',
      'Let kettlebell add_weight exercises move up a bell on an AMRAP last set.',
    ],
  },
  {
    version: '1.22.0',
    date: '2026-10-09',
    changes: [
      'Progress add_weight kettlebell exercises by moving up a bell.',
      'Restore rating-based progression; cap AMRAP reps at 2× target.',
      'Undo a session\'s progression bump when the session is deleted.',
      'Base progression on reps achieved (Epley) instead of ratings.',
      'Label failed sets "Failed" in the summary and History.',
      'Fix Save & End duplicating sessions and several summary/History issues.',
      'Add History import for measurement columns from a program spreadsheet.',
      'Import baseline body measurements from the program spreadsheet.',
    ],
  },
  {
    version: '1.21.0',
    date: '2026-10-08',
    changes: [
      'Show the app version inside the bottom nav.',
      'Note on the program page when the final set is AMRAP.',
      'Keep each spreadsheet row\'s own weight and band.',
      'Show set notes in session history.',
      'Add rest-timer notifications and PWA manifest.',
      'Switch the AI coach from Claude to OpenAI with shared token tracking.',
    ],
  },
  {
    version: '1.20.0',
    date: '2026-10-07',
    changes: [
      'Track exercise weights per program; fix assisted-exercise band handling.',
    ],
  },
  {
    version: '1.13.0',
    date: '2026-10-06',
    changes: [
      'Add AI coach: review finished workouts and suggest adjustments.',
    ],
  },
  {
    version: '1.12.0',
    date: '2026-09-07',
    changes: [
      'Add deload/missed-session handling (mark a day skipped).',
    ],
  },
  {
    version: '1.11.0',
    date: '2026-08-31',
    changes: [
      'Show previous performance on set cards.',
      'Expand smart scale metrics.',
      'Add body metrics tracking.',
      'Add live plate loading guide.',
      'Add workout consistency summary.',
    ],
  },
  {
    version: '1.10.0',
    date: '2026-08-10',
    changes: [
      'Add loop_band equipment type.',
      'Add pulley equipment type for plate-loaded cable attachments.',
      'Fix rest timer skipping between sets; allow editing it; fix dumbbell import.',
    ],
  },
]
