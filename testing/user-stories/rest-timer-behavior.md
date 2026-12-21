# Rest Timer Behavior

`restSeconds` always governs rest between an exercise's own sets. Moving on to
the NEXT exercise usually needs no rest: it rests only when the next exercise
shares a muscle group with the one just finished (or is the same lift, e.g. a
warm-up into its working sets). `restAfter` overrides that for the move to the
next exercise only (`false` = never rest, a number = always rest that long), and
never affects rest between sets of the current exercise.

---

## Rest Between Sets

**As a user completing a mid-workout set:**

Given an exercise configured with `sets: 3` and `rest_seconds: 45`:

- I click Complete Set on Set 1 (or Set 2) of 3
- A rest timer starts and counts down from 45s
- When the countdown finishes, the next set is shown

---

## Rest After The Exercise Suppressed (`restAfter: false`)

**As a user finishing the last set of an exercise configured to skip the
transition rest:**

Given an exercise configured with `sets: 3`, `rest_seconds: 45`, and
`rest_after: false`:

- I click Complete Set on Set 3 (the last set)
- The next exercise is shown immediately — no rest timer appears

---

## Next Exercise Works Different Muscles (default)

**As a user finishing the last set of an exercise with no `restAfter`
override, when the next exercise works different muscles:**

Given an exercise with `sets: 3`, `rest_seconds: 45`, muscle groups Chest, and
a next exercise with muscle groups Back (`rest_after` unset):

- I click Complete Set on Set 3 (the last set)
- The next exercise is shown immediately — no rest timer appears

---

## Next Exercise Shares A Muscle Group (default)

**As a user finishing the last set of an exercise with no `restAfter`
override, when the next exercise works a muscle I just worked:**

Given an exercise with `sets: 3`, `rest_seconds: 45`, muscle groups Chest and
Triceps, and a next exercise with muscle groups Triceps (`rest_after` unset):

- I click Complete Set on Set 3 (the last set)
- A rest timer starts and counts down from 45s
- When the countdown finishes, the next exercise is shown

## Rest-Complete Sound

**As a user whose rest just ended:**

- The rest-complete beep plays when rest ends while the workout is on screen
- A rest that ended while the app was hidden or the phone was locked never beeps late on return; the countdown just finishes
- In the iPhone app with rest notifications on, the iOS notification plays the sound (locked, in another app, or with the app open), and the page itself stays quiet so it doesn't double up
