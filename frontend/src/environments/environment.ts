export const environment = {
  production: false,
  apiUrl: '/api',
  // The host the app was opened from (localhost, or the laptop's address on a hotspot), so a colleague on another laptop is sent to the same machine.
  nasaTlxStartUrl: `http://${typeof window !== 'undefined' ? window.location.hostname : 'localhost'}:4201/start`,
  // Front door of the whole study family as of Phase D — participants without a recorded
  // consent get sent here instead of past the mode-choice screen.
  consentAppUrl: `http://${typeof window !== 'undefined' ? window.location.hostname : 'localhost'}:4303`
};
