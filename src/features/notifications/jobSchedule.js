const TIME_SLOT_PATTERN = /^\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*$/i;

function toMinutes(hourText, minuteText, meridiem) {
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  return ((hour % 12) + (meridiem.toUpperCase() === 'PM' ? 12 : 0)) * 60 + minute;
}

function getColomboDateTime(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute)
  };
}

export function getDueJobScheduleNotifications(tasks, userId, now = new Date()) {
  if (!Array.isArray(tasks) || !userId || Number.isNaN(now.getTime())) return [];

  const { date, minutes } = getColomboDateTime(now);
  const notifications = [];
  for (const task of tasks) {
    if (task.userId !== userId || typeof task.timeSlot !== 'string') continue;
    const match = task.timeSlot.match(TIME_SLOT_PATTERN);
    if (!match) continue;

    const [startTime, endTime] = [
      toMinutes(match[1], match[2], match[3]),
      toMinutes(match[4], match[5], match[6])
    ];
    for (const [boundary, scheduledTime] of [['start', startTime], ['end', endTime]]) {
      if (scheduledTime !== minutes) continue;
      const isStart = boundary === 'start';
      notifications.push({
        type: isStart ? 'job_started' : 'job_ended',
        title: isStart ? 'Scheduled job starting now' : 'Scheduled job time ending now',
        message: `${task.title} ${isStart ? 'starts' : 'ends'} now (${task.timeSlot}).`,
        entityId: `${task.id}:${date}:${boundary}`
      });
    }
  }
  return notifications;
}
