// Requests from the admin portal. When the server says the admin's sign-in has
// ended, the portal hears about it and shows the sign-in page.
export const ADMIN_EXPIRED = 'sipsync-admin-expired';

export async function adminFetch(url, options = {}) {
  const response = await fetch(url, options);
  let ended = response.status === 401;
  if (response.status === 403) {
    const body = await response.clone().json().catch(() => ({}));
    ended = body.error === 'Invalid admin token';
  }
  // Names the sign-in it was sent with, so a late answer can't end a newer one.
  if (ended) window.dispatchEvent(new CustomEvent(ADMIN_EXPIRED, { detail: options.headers?.Authorization }));
  return response;
}
