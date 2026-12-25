export const APP_ACCESS_COOKIE = 'app_access';
export const APP_CSRF_COOKIE = 'app_csrf';
export const PARENT_SESSION_COOKIE = 'parent_session';
export const PARENT_CSRF_COOKIE = 'parent_csrf';
export const FAMILY_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14;
export const PARENT_SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;
// "Jäta mind meelde" on either sign-in form: this browser stays signed in for
// half a year instead of 14 days (family) or 12 hours (parent).
export const REMEMBERED_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;
