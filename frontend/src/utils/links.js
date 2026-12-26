// A real link the app opens itself: a plain tap stays in the app, while a new
// tab, a new window or a search engine follows the address.
export const opensElsewhere = (e) => e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;

// The address of a restaurant's own page (scripts/restaurantPages.js).
export const restaurantPath = (restaurantId) => `/restaurant/${restaurantId}.html`;

export const restaurantLinkProps = (restaurantId, onOpen) => ({
  href: restaurantPath(restaurantId),
  onClick: (e) => {
    if (opensElsewhere(e)) return;
    e.preventDefault();
    onOpen(restaurantId);
  },
});
