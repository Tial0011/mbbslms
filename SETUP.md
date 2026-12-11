# Activation guide

Follow A to F for the initial site setup. Section G activates the lecturer
dashboard and server functions. You need a Google account, Netlify, and
[Node.js](https://nodejs.org) 20 or newer.
Console menus change now and then; if a label differs, look for the nearest match.

> **Read first: the lecturer email.** Password reset links for
> `phslecturer@mbbslms.com` go to whoever controls the domain `mbbslms.com`.
> If you do not own that domain, the lecturer can never reset the password, and
> a domain owner could take over the account. Use an inbox you control instead.
> If you change it, replace the address in `firestore.rules` (one line) before A4,
> and use the new one in section D.

## A. Create things in the Firebase console

These need your Google login, so code cannot do them.

**A1. Project**
1. Open https://console.firebase.google.com and click **Create a project** (or **Add project**).
2. Name: `mbbs-lms`. Google Analytics: switch **off**. Click **Create project**.

**A2. Email sign-in**
1. Left menu: **Security > Authentication**, then **Get started**.
2. **Sign-in method** tab > **Email/Password** > turn on **Enable** (leave "Email link" off) > **Save**.
3. **Settings** tab > **Password policy**: set minimum length **8**, enforcement **Require**, **Save**.
   This makes the server enforce the same minimum as the form.

**A3. Database**
1. Left menu: **Databases & Storage > Firestore** > **Create database**.
2. If asked for an edition, choose **Standard**. Keep database ID `(default)`.
3. Location: a European region such as `europe-west1` is a sensible choice for Nigeria. It cannot be changed later.
4. Choose **Production mode** > **Create**.

**A4. Security rules**
1. In Firestore, open the **Rules** tab.
2. In your code editor, open `firestore.rules`, select all, copy.
3. Back in the console, replace everything in the box, then click **Publish**.
   If it reports an error, do not continue; send me the message.

No indexes or collections need creating. The app creates them.

## B. Copy configuration into the project

1. In the console, click the gear icon > **Project settings** > **General**.
2. Under **Your apps**, click the web icon `</>`. Nickname `mbbs-lms-web`. Do **not** tick Firebase Hosting. **Register app**.
3. You will see a `firebaseConfig` block. Keep this page open.
4. **Return to your code editor.** In the `mbbs-lms` folder, copy `.env.example` and name the copy `.env`.
5. Paste each value after the `=`:

| In `.env` | From `firebaseConfig` |
|---|---|
| `FIREBASE_API_KEY` | `apiKey` |
| `FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `FIREBASE_PROJECT_ID` | `projectId` |
| `FIREBASE_APP_ID` | `appId` |

6. In a terminal inside `mbbs-lms`, run `npm.cmd install` once, then
   `npm.cmd run dev` and open http://localhost:8000. Re-run the dev command
   after editing files.

> **Do not use VS Code Live Server for this project.** It serves the source
> folder on port 5500, but `services/firebase-config.js` is generated only in
> `dist/` during the build. Use `npm.cmd run dev`, which builds the site and
> serves `dist/` on port 8000.

For local login, lecture, attendance and progress API testing, use `netlify dev`
instead. It runs Netlify Functions as well as the site; keep your `.env` private
and ensure the server-only Firebase Admin and Cloudinary values are set.

These four values are public identifiers, not passwords. The browser never
needs a service-account key. Step G configures a server-only key for Netlify
Functions; never put it in browser JavaScript or commit it.

## C. Netlify environment variables

The same four Firebase web config values as in `.env` are needed for the
static site. Step G adds the separate Firebase Admin and Cloudinary settings
for server functions.

## D. Create the lecturer account (do this before sharing the site)

Done by hand on purpose: no code in the website is able to create a lecturer.

**D1. Login account**
1. Console: **Security > Authentication > Users** tab > **Add user**.
2. Email: `phslecturer@mbbslms.com` (or your replacement). Password: a long one you choose. Do not put it in any file.
3. **Add user**, then copy the **User UID** from the new row.

**D2. Lecturer role**
1. **Databases & Storage > Firestore > Data** tab.
2. Click **Start collection**, Collection ID `users`, **Next**.
   (If `users` already exists, open it and click **Add document**.)
3. **Document ID**: paste the User UID. Do not use Auto-ID.
4. Add these fields, spelled exactly:

| Field | Type | Value |
|---|---|---|
| `uid` | string | the User UID |
| `fullName` | string | the lecturer's name |
| `email` | string | the lecturer's email |
| `role` | string | `lecturer` (lowercase) |
| `createdAt` | timestamp | today's date and time |

5. **Save**.

## E. Deploy to Netlify

**E1. Put the code on GitHub** (easiest with [GitHub Desktop](https://desktop.github.com))
1. **File > Add local repository**, choose `mbbs-lms`, then accept the offer to **create a repository** there.
2. Click **Publish repository**. Keep it private. `.env` is skipped automatically.

**E2. Import**
1. https://app.netlify.com > **Projects** > **Add new project** > **Import an existing project**.
2. Choose **GitHub**, authorise, pick `mbbs-lms`.
3. Build settings come from `netlify.toml` (command `node tools/build.js`, publish `dist`). Leave them.

**E3. Variables**
1. If the import screen offers environment variables, add the four there.
2. Otherwise: **Project configuration > Environment variables** > **Add a variable** > **Import from a .env file** and import the four Firebase web config values.

**E4. Deploy**
Click **Deploy**. If you added variables after a first failed build, go to
**Deploys > Trigger deploy > Deploy project**. Your address looks like
`https://your-name.netlify.app`. The home, `/login` and `/signup` paths use the
same landing page, with the login or registration form selected as appropriate.

*Without GitHub:* the Netlify Drop upload deploys only static files. Use the
Netlify CLI steps in section G to deploy Functions as well.

## F. Test on the live site

Use a private window for the second account.

- [ ] Sign up a student. You land on the student dashboard with the right name, department and matric number.
- [ ] In Firestore you see a document in both `users` and `matricNumbers`.
- [ ] Sign up another email with the same matric number written differently (lowercase, `-` instead of `/`). It is rejected.
- [ ] Refresh the dashboard. You stay logged in.
- [ ] As the student, open `/pages/lecturer/dashboard.html`. You are sent back to your own.
- [ ] Log out, then open the student dashboard address. You get the login page.
- [ ] Wrong password shows "Incorrect email or password."
- [ ] "Forgot password?" sends an email (check spam).
- [ ] Log in as the lecturer. You land on the lecturer dashboard.
- [ ] As the lecturer, open `/pages/student/dashboard.html`. You are sent back.
- [ ] Add a user in Authentication with no Firestore document, log in as it: "setup is incomplete". Delete it afterwards.
- [ ] Check sign up, login and dashboard on a phone.

**Rules check:** Firestore > **Rules** > **Rules Playground**. Simulate a
**create** at `/users/test123`, authenticated with UID `test123`, with document
data `role` = `lecturer`. It must say **denied**.

## G. Activate the lecturer dashboard and server functions

The new dashboard uses Netlify Functions for privileged Firestore access and
Cloudinary signing. Do these steps before deploying this milestone.

### G1. Publish the Firestore rules

1. Firebase console > **Firestore Database > Rules**.
2. Replace the rules with the complete contents of `firestore.rules`, then
   click **Publish**.
3. Keep the existing lecturer email exclusion in the `users` create rule. It
   prevents public self-registration as the lecturer account.
4. The rules intentionally deny browser reads and writes to `courses`,
   `lectures`, `progress` and `attendance`. The Functions use the Admin SDK
   after verifying the caller.

### G2. Finish the least-privilege Firebase service account setup

1. In Google Cloud Console for project `mbbslms-ca4a1`, open
   **IAM & Admin > Service Accounts** and select
   `mbbslms-netlify-functions@mbbslms-ca4a1.iam.gserviceaccount.com`.
   This account has already been created.
2. Confirm it has **Cloud Datastore User** and
   **Firebase Authentication Viewer**, and no Owner or Editor role.
3. Open **Keys > Add key > Create new key > JSON**.
   Save the downloaded file somewhere private. Do not put it in the project
   folder, upload it to GitHub, or send it in chat.
4. `FIREBASE_CLIENT_EMAIL` is already set in Netlify. Keep the downloaded JSON
   private; its `private_key` value is needed for `FIREBASE_PRIVATE_KEY` in G4.
   Paste the complete value including `-----BEGIN PRIVATE KEY-----` and
   `-----END PRIVATE KEY-----`. If the JSON displays escaped newlines, keep
   them as `\n`.

### G3. Configure Cloudinary

1. The `mbbslms_signed` preset has already been created in Cloudinary. In
   **Settings > Upload > Upload presets**, confirm that it is **Signed** (not
   unsigned), uses **Private** delivery, and allows only these formats:
   `aac,m4a,mp3,ogg,opus,wav,pdf,ppt,pptx,m4v,mov,mp4,webm`.
2. The upload-preset screen did not expose a maximum-size setting. The app
   enforces 95 MB for audio/video and 50 MB for slides on the server, and
   removes an upload that exceeds those limits. If Cloudinary exposes an
   account-level maximum upload size, set it to 100 MB.
3. From **Settings > API Keys**, note the Cloud name and API key, and use the
   API key and API secret in G4. The API secret is server-only.

PDF slides can be previewed inline. PPT/PPTX are offered as downloads because
browsers do not reliably display PowerPoint files natively.

### G4. Add Netlify Function environment variables

In Netlify, open the `mbbslms` site > **Project configuration > Environment
variables**. These production values are already set: `FIREBASE_PROJECT_ID`
(`mbbslms-ca4a1`), `FIREBASE_CLIENT_EMAIL`, `CLOUDINARY_CLOUD_NAME`, and
`CLOUDINARY_UPLOAD_PRESET` (`mbbslms_signed`). Add the remaining values:

| Variable | Value |
|---|---|
| `FIREBASE_PRIVATE_KEY` | Full service account `private_key` from G2 |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |

For each value, check **Contains secret values**, use the **Production**
value field, and leave the other deploy-context fields blank. On the current
Netlify Free plan, the secret scopes are locked to **Builds**, **Functions**,
and **Runtime** (not post-processing); they cannot be restricted to
Functions-only without a plan upgrade. The project build script publishes
only its explicit public Firebase configuration allowlist and does not copy
these server credentials into the site. `CLOUDINARY_API_KEY` is returned by
the signing function for signed browser uploads; `CLOUDINARY_API_SECRET` and
`FIREBASE_PRIVATE_KEY` must never be returned to the browser. Do not paste
either private key or API secret into frontend configuration, a public GitHub
repository, or this chat.

### G5. Install, build and deploy

From the project directory:

1. Run `npm.cmd install`.
2. Run `npm.cmd test` and `npm.cmd run build`.
3. Deploy from the project root using Netlify CLI so both `dist/` **and**
   `netlify/functions/` are included:

   ```powershell
   & "$env:APPDATA\npm\netlify.cmd" deploy --prod --site dfec3785-5f5a-4b43-be1a-f1e56eb830e4
   ```

   If your Netlify site ID differs, use the ID shown in **Project
   configuration > General**. The CLI must be logged in and linked to this
   site. Do not deploy by dragging `dist/`; that omits server functions.

### G6. Firestore data created by the functions

- `courses/phs-physiology`: the shared PHS course record (`courseId`, `title`,
  `code`, `createdAt`). The first lecture creation creates it if it is absent.
- `lectures/{lectureId}`: `courseId`, `title`, `topic`, `description`,
  `status`, `publishedAt`, `availableFrom`, `availableUntil`,
  `minEngagementPercent`, `audio`, `slides`, `video`, `createdBy`,
  `createdAt`, and `updatedAt`. Every lecture uses the same course ID.
- Each media map stores Cloudinary `assetId`, `publicId`, private `secureUrl`,
  `resourceType`, `format`, `bytes`, `originalFilename`, and (for audio/video)
  `durationSeconds`. The binary files are not stored in Firestore.
- `lectures/{lectureId}/progress/{studentUid}` stores the merged
  `listenedIntervals` (`start`/`end` seconds), unique seconds, calculated
  percentage, and server timestamps for start, updates, and threshold met.
- `lectures/{lectureId}/attendance/{studentUid}` stores the server-confirmed
  student name, matric number, department, submission time, and engagement
  snapshot. A student cannot write this document directly or submit for
  another UID.
- Existing `users/{uid}` and `matricNumbers/{normalizedNumber}` documents are
  unchanged. Lecturer directory/profile access is read-only through the API.

Function responses treat a lecture as published when `publishedAt` is set;
unpublished drafts stay hidden. Published lecture materials remain available
before and after the attendance window. The `availableFrom` and
`availableUntil` timestamps control only when a student can submit attendance.
Short-lived private media links are issued only for published lectures.

### G7. Firestore free-tier capacity for 300 students

Firestore's free quota for one database is 50,000 document reads and 20,000
writes per day, plus 1 GiB stored data and 10 GiB monthly outbound transfer.
Daily quotas reset around midnight Pacific time. See
[Firestore pricing](https://firebase.google.com/docs/firestore/pricing).

The student player persists progress locally every 12 seconds but now sends
progress to Firestore no more often than every two minutes while online. At
300 students listening for up to 30 minutes each per day, that is about 4,500
progress writes and 13,500 reads daily (each progress request reads the
student profile, lecture, and existing progress record). A first dashboard
load for three lectures is about 3,300 more reads across all students,
including the browser's role check.
The lecturer overview now uses aggregate counts instead of loading every
progress and attendance document, and refreshes automatically no more than
every 15 minutes. This leaves headroom under the daily free limits for normal
attendance submissions, sign-ins, and occasional reports.

These are estimates, not quota guarantees. Extra dashboard opens, longer
listening sessions, reports, media bandwidth, and other Firebase products add
usage. Check **Firebase console > Usage and billing** during the course, and
keep listening below 30 minutes per student per day on average if the project
must remain within the free Firestore quota.

### G8. Test the lecturer milestone

- [ ] Open the lecturer dashboard while signed out; it redirects to login.
- [ ] Sign in as a student and open the lecturer URL; it redirects to the student dashboard.
- [ ] Sign in as the lecturer; overview counts come from Firestore and show a useful empty state.
- [ ] Create two lectures, upload audio and PDF slides, and save both as drafts.
- [ ] Upload PPT/PPTX slides and confirm the preview offers a download instead of assuming browser rendering.
- [ ] Add optional video, edit lecture details, and confirm the replacement upload works.
- [ ] Preview a draft and publish it; confirm a future lecture is Scheduled and an active lecture is Published.
- [ ] Confirm the student lecture API allows published materials outside the attendance window and denies drafts/unpublished lectures; attendance submission is still denied outside its window.
- [ ] Confirm the lecturer can filter attendance by lecture, name/matric number, and MBBS/BDS, then export the filtered CSV.
- [ ] Confirm the directory search/filter works and has no edit controls.
- [ ] Test all views at phone width and confirm the sidebar opens/closes.
- [ ] Confirm direct browser Firestore reads/writes for lectures, progress and attendance are denied.

### G9. Test the student milestone

- [ ] Sign in as a student and confirm the dashboard shows only published PHS lectures, the student's own progress and attendance, and the correct profile.
- [ ] Open a lecture and confirm audio, PDF slides, optional video, and the PPT/PPTX download fallback work.
- [ ] Play, pause, seek and replay audio; confirm only unique listened intervals count toward progress.
- [ ] Go offline during playback, then reconnect; confirm queued progress syncs and the lecture resumes from its saved position.
- [ ] Meet the configured listening threshold and submit attendance while its window is open; confirm repeated submissions remain idempotent.
- [ ] Confirm published materials remain accessible after the attendance window closes but attendance can no longer be submitted.
- [ ] Confirm a lecturer cannot use student APIs and a student cannot access another student's records or unpublished lectures.
- [ ] Check the student dashboard and lecture page at phone width and with keyboard navigation.

The server stores merged unique audio intervals and validates the threshold
before recording attendance. However, interval data reported by a browser
cannot prove that a student listened attentively; this is not proctoring.

Cloudinary private download URLs are short-lived and the server issues them
only for published lectures. Cloudinary documents that private
download URLs are not CDN-cached and may use more bandwidth than public CDN
delivery. Test student playback against your Cloudinary plan before class use.

## Before class registration day

- **Sign-up limit:** Firebase allows 100 new accounts per hour from one IP address.
  A class on the same Wi-Fi can hit this. Schedule a temporary increase under
  **Authentication > Settings > Sign-up quota**, or stagger registration.
- **Reset emails:** 150 per day on the free plan.
- **Who can register:** anyone with the link, and matric numbers are not checked
  against a class list. Share the link privately and review `users` afterwards.
- **Removing a wrong registration:** delete all three: the Authentication user,
  `users/{uid}`, and its `matricNumbers` document (the matric number without `/`).

## If something fails

| What you see | Fix |
|---|---|
| Build says "Missing Firebase settings" | Add the four variables (B or E3) |
| "Email sign-in is not enabled" | Step A2 |
| "The server refused this request" or profile not saved | Publish the rules (A4) |
| Lecturer sees "setup is incomplete" | The document ID must equal the User UID (D2) |
| "There is a problem with your account" | Check the `role` and `fullName` spelling |
