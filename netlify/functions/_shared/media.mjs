export function mediaUrlExpiryMs(isLecturer, now) {
  const lifetime = isLecturer ? 5 * 60 * 1000 : 60 * 60 * 1000;
  return now + lifetime;
}
