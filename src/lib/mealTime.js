/**
 * Determines the default meal slot from local hour & minute:
 * - Breakfast: 7:00 AM – 9:00 AM
 * - Lunch:     11:00 AM – 2:00 PM
 * - Dinner:    6:00 PM – 9:00 PM
 * - Anything else: snack
 */
export function getMealTypeForHourMinute(hour, minute = 0) {
  const totalMinutes = hour * 60 + minute;

  if (totalMinutes >= 7 * 60 && totalMinutes <= 9 * 60) return "breakfast";
  if (totalMinutes >= 11 * 60 && totalMinutes <= 14 * 60) return "lunch";
  if (totalMinutes >= 18 * 60 && totalMinutes <= 21 * 60) return "dinner";
  return "snack";
}

export function getMealTypeForLocalDate(date = new Date()) {
  return getMealTypeForHourMinute(date.getHours(), date.getMinutes());
}
