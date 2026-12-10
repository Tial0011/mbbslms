# services/

Firebase logic, kept separate from the UI.

| File | Purpose |
|---|---|
| firebase.js | Initialises Firebase |
| auth-service.js | Register, log in, log out, reset password |
| profile-service.js | Firestore profiles and matric number claims |
| validation.js | Input rules and matric normalisation |
| errors.js | Friendly error messages |
| api-client.js | Authenticated calls to the Netlify Functions |
| lecturer-api.js | Lecturer-only endpoints |
| student-api.js | Student endpoints: lectures, media links, progress, attendance |

`firebase-config.js` is generated into `dist/services/` by `tools/build.js`.
Never put secrets here. Everything in this folder is public.
