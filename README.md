# mbbs-lms

A lightweight LMS for a three-week Physiology (PHS) lecture project for
200-level MBBS and BDS students. Plain HTML, CSS and JavaScript (ES Modules).
No frontend framework. Node dependencies are used for Netlify Functions.

**Status:** Students can open published lectures, read the slides page by page
while the recording plays, and mark attendance once they have listened enough.

**First-time setup and deployment: see [SETUP.md](SETUP.md).**

## Run locally

    npm.cmd install       # first time / after dependency changes
    npm.cmd run dev       # builds, then serves http://localhost:8000

Needs `.env` (copy `.env.example`). The static preview does not run Netlify
Functions; use `netlify dev` with the server environment variables configured
to exercise the protected lecturer API locally.

To work on the UI against the deployed API instead, point the dev server at it:

    $env:API_PROXY = "https://your-site.netlify.app"; npm.cmd run dev     # PowerShell
    API_PROXY=https://your-site.netlify.app npm.cmd run dev               # bash

Only `/.netlify/functions/*` is forwarded; pages and styles stay local. Never
put server secrets in `.env` on a shared machine — the proxy needs none.

## Student lecture player

`pages/student/lecture.html?lectureId=…` (opened from the dashboard list) shows
the PDF slides in a custom reader and the recording in a docked player:

- fit page / fit width, zoom, previous and next, full screen, arrow keys;
- the audio keeps playing while pages change, and the seek bar fills as it plays;
- listened intervals are reported every 20 seconds, and attendance unlocks at
  the lecturer's engagement threshold.

## Structure

| Path | Purpose |
|---|---|
| index.html | Landing page |
| pages/ | Login, signup, student dashboard and lecture player, lecturer dashboard |
| components/ | Reusable UI (HTML, CSS, JS each) |
| scripts/ | Component loaders, page paths, role guard |
| services/ | Firebase authentication and database logic |
| styles/ | Design tokens, reset, global styles |
| tools/ | Build and local preview scripts |
| firestore.rules | Server-side permissions (paste into Firebase) |
| netlify/functions/ | Firebase-verified APIs and Cloudinary signing/access |

## Security model

- Dashboard redirects only control what is shown; lecturer APIs verify Firebase ID tokens and roles.
- Self-registration can only create `role: "student"`. Profiles cannot be edited by users.
- Matric numbers are unique because each one is a document ID that can be created once,
  in the same atomic write as the profile.
- Course, lecture, progress and attendance documents deny direct browser access. Netlify
  Functions use Firebase Admin after checking the caller's role.
- Cloudinary uploads are signed server-side and assets are private. Availability and
  attendance thresholds are checked by the server.
- Students only see published lectures inside their availability window. Media links
  are signed per lecture and expire after a minute; the player refreshes them.
- Listening progress is sent as played intervals, so skipping ahead does not count.

## Conventions

- A component exports a `create...` or `mount...` function and loads its own HTML and CSS.
- Pages handle UI; `services/` contains browser API clients; Netlify Functions
  contain privileged Firebase and Cloudinary operations.
- Insert user-supplied text with `textContent`, never `innerHTML`.

## Roles

Students register themselves. There is one lecturer account and no lecturer
sign-up page. There is no admin page.
