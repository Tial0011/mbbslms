export function mediaUrlExpiryMs(isLecturer, now, availableUntil) {
  const lifetime = isLecturer ? 5 * 60 * 1000 : 60 * 1000;
  const expiry = now + lifetime;
  return isLecturer ? expiry : Math.min(expiry, availableUntil);
}
