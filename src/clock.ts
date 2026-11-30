/** Whether this browser's locale reads the time on a 12-hour clock (AM/PM) rather than 24 hours. */
export function usesTwelveHourClock(locale?: string): boolean {
  try {
    const options = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions()
    if (options.hourCycle) return options.hourCycle === 'h11' || options.hourCycle === 'h12'
    return options.hour12 === true
  } catch {
    return false
  }
}
