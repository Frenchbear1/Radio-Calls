# Radio Calls

A free app for practicing aviation radio calls out loud, from a first radio check to airline and oceanic flying. You see where you are on the FAA chart, hear the controller, make the call, and find out what you got right, got wrong or left out, with a link to the FAA source.

For training only. Not for navigation. Always check current FAA publications and your instructor.

Status: being built.

## Run it

    npm install
    npm run dev

## Where things are

- `content/scenarios` the flights, as plain JSON
- `content/reference` phrases, tables and source links
- `src/core` hears and grades a call (no browser code, so it can be ported)
- `src/audio`, `src/map`, `src/plan`, `src/ui` the rest of the app
- `docs` how scenarios are written and how the app should look
