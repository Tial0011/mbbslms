# mbbs-lms

A lightweight LMS for a three-week Physiology (PHS) lecture project for
200-level MBBS and BDS students. Plain HTML, CSS and JavaScript (ES Modules).
No frontend framework. Node dependencies are used for Netlify Functions.

**Status:** Step 3 (lecturer dashboard, lecture management and server functions).

**First-time setup and deployment: see [SETUP.md](SETUP.md).**

## Run locally

    npm.cmd install       # first time / after dependency changes
    npm.cmd run dev       # builds, then serves http://localhost:8000

Needs `.env` (copy `.env.example`). The static preview does not run Netlify
Functions; use `netlify dev` with the server environment variables configured
to exercise the protected lecturer API locally.

## Structure

| Path | Purpose |
|---|---|
| index.html | Landing page |
| pages/ | Login, signup, student and lecturer dashboards |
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
- Student playback UI is intentionally not part of this milestone.

## Conventions

- A component exports a `create...` or `mount...` function and loads its own HTML and CSS.
- Pages handle UI; `services/` contains browser API clients; Netlify Functions
  contain privileged Firebase and Cloudinary operations.
- Insert user-supplied text with `textContent`, never `innerHTML`.

## Roles

Students register themselves. There is one lecturer account and no lecturer
sign-up page. There is no admin page.
