/** Landing greeting: Dec 24 / Dec 25 / Dec 31 specials, otherwise "Gather 'round the tree." (local date). */
export function greeting(date: Date): string {
  if (date.getMonth() === 11) {
    const day = date.getDate();
    if (day === 24) return 'Merry Christmas Eve.';
    if (day === 25) return 'Merry Christmas.';
    if (day === 31) return 'One last swap this year.';
  }
  return "Gather 'round the tree.";
}
