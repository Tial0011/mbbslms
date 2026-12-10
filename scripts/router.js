/** Central list of page paths. Role protection lives in scripts/guard.js. */
export const ROUTES = Object.freeze({
  home: '/',
  login: '/pages/login/login.html',
  signup: '/pages/signup/signup.html',
  studentDashboard: '/pages/student/dashboard.html',
  studentLecture: '/pages/student/lecture.html',
  lecturerDashboard: '/pages/lecturer/dashboard.html',
});

export const dashboardFor = (role) =>
  role === 'lecturer' ? ROUTES.lecturerDashboard : ROUTES.studentDashboard;

/** Replace the history entry so Back doesn't bounce between redirects. */
export const redirect = (path) => window.location.replace(path);
