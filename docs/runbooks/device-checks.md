# Checks on simulated phones

`Simulated phones` (`.github/workflows/device-checks.yml`) runs the app in Safari on an iOS simulator and in Chrome on an Android emulator. Taps, swipes and typing go through the phone, with its own keyboard, so faults that a desktop browser in a phone's shape never shows are caught: a page that iOS enlarges on focus, a field behind the keyboard, a menu that jumps while scrolling.

It runs weekly, on pull requests that change the public pages, sign-in, the menus or a stylesheet, and by hand from the Actions page. It uses invented people and a throwaway database inside the runner. It has no secret and never reaches the live or demo site.

- `tests/devices/run.mjs` is the list of steps, `checks.mjs` what is looked for on each page, `phones.mjs` the two phones, `stack.sh` the app with its data, `tls.*` the https address that Safari needs to keep a sign-in.
- The run's page lists every step. Its artifact holds a screenshot of each step, and a video of the iPhone, for seven days.
- For every field that is tapped, the log says when the finger, the focus and the keyboard reached the page, how long the page stood still, how long the test tool took to answer, and how busy the computer was. A late keyboard can so be told from a page that did not answer.
- The iPhone starts after the app is built and the test tool installed, and the check waits (a few minutes at most) until most of its time is free. Started together, the first start of the phone and the build took the whole time of each other.
- `node tests/devices/run.mjs trial` tries the steps in a desktop Chrome against an app on port 3100, to work on the checks themselves.

It does not gate a merge or a release. A failure still needs an answer: a fault in the app is fixed, never excused by the simulator without proof.

**Not covered:** a physical phone, its speed and battery saving, other makers' browsers, VoiceOver and TalkBack.
