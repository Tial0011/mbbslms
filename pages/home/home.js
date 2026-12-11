import { mountLogin } from '../login/login.js';
import { mountSignup } from '../signup/signup.js';
import { mountNavbar } from '../../components/navbar/navbar.js';
import { ROUTES } from '../../scripts/router.js';

const authMode = new URLSearchParams(location.search).get('auth');
await mountNavbar('#navbar', {
  links: [
    { label: 'Sign in', href: ROUTES.login },
    { label: 'Sign up', href: ROUTES.signup },
  ],
});
const authContent = document.querySelector('#landing-login');
if (authMode === 'signup') await mountSignup(authContent, { titleLevel: 2 });
else await mountLogin(authContent, { titleLevel: 2 });
