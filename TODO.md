## Bugs

- "Last time" for some exercises (e.g. Pushdowns) shows reps with no weight; likely older sessions never saved a weight (actualWeight 0). Needs a look at the stored session data before changing anything; falling back to targetWeight would be a guess
- Streak counter on Home only counts about the last week, because Home now loads only the last 7 days of sessions. Fix by storing the streak (or a lightweight query for just the completed dates) instead of deriving it from loaded sessions
- Changelog page: the "Changelog" heading and version headings render in a very dim colour on the dark background; check contrast

## Features

- Warm-ups:
  - Skip the warm-up when the exercise works the same muscle group as the previous exercise
  - Let an exercise be marked as not needing a warm-up (e.g. Assisted Pull-ups)
  - Fewer warm-up sets for light working weights
  - The "Up next" dialog should say when the next set is a warm-up
- Failed sets:
  - Auto-fail a set when the logged reps are below the prescribed reps
  - Double the rest time after a failed set
- iPhone + Apple Watch app (`mobile/`): built and installed (native Google sign-in, rest-complete notifications, Live Activity, Home Screen widget, watchOS mirror). Still to confirm on a real device after the latest deploy: sign-in and the Home screen load, a rest notification while locked, the Live Activity countdown, the widget showing today's workout, and the watch display. Also to confirm on the watch (not yet run on a device): the Complete set / Skip / +30s buttons (watch → phone over WatchConnectivity, needs the phone app running), and the watch's own rest-complete alert, which may buzz twice while the phone is locked (the phone's mirrored notification plus the watch's own); if so, drop one. Then: check offline behaviour at the gym (Firestore has no offline cache), and ship via TestFlight with a local `eas build --local`.
  - Then retire the Swift app (`WorkoutTracker/`, `project.yml`, `Resources/CSV`): archive it in git history and update README/CLAUDE.md, which still describe it as an active platform.
