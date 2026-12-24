import { visitSource } from './hooks/useEventTracker';

test.each([
  ['?utm_source=Instagram&utm_campaign=Restaurant-Week', 'https://google.com/', 'instagram', 'restaurant-week'],
  ['?utm_source=ig', '', 'instagram', null],
  ['', 'https://l.instagram.com/?u=x', 'instagram', null],
  ['', 'https://www.google.co.uk/', 'google', null],
  ['', 'https://t.co/abc', 'x', null],
  ['', 'https://www.chicagotribune.com/a/b?c=d', 'chicagotribune.com', null],
  ['', 'https://sipsync.tech/map', null, null],
  ['', '', null, null],
  ['', 'not an address', null, null],
])('source of %s from %s', (search, referrer, source, campaign) => {
  expect(visitSource(search, referrer)).toMatchObject({ source, campaign });
});
