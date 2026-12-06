const holidaysByYear = {
  2026: [
    ['01-03', 'Duruthu Full Moon Poya Day', 'Poya'],
    ['01-15', 'Tamil Thai Pongal Day', 'Mercantile'],
    ['02-01', 'Navam Full Moon Poya Day', 'Poya'],
    ['02-04', 'National Day', 'Public'],
    ['02-15', 'Mahasivarathri Day', 'Public'],
    ['03-02', 'Madin Full Moon Poya Day', 'Poya'],
    ['03-21', 'Id Ul-Fitr', 'Public'],
    ['04-01', 'Bak Full Moon Poya Day', 'Poya'],
    ['04-03', 'Good Friday', 'Public'],
    ['04-13', 'Day prior to Sinhala & Tamil New Year', 'Mercantile'],
    ['04-14', 'Sinhala & Tamil New Year', 'Mercantile'],
    ['05-01', 'May Day / Vesak Full Moon Poya Day', 'Public / Poya'],
    ['05-02', 'Day following Vesak Full Moon Poya Day', 'Public'],
    ['05-28', 'Id Ul-Alha', 'Public'],
    ['05-30', 'Adhi Poson Full Moon Poya Day', 'Poya'],
    ['06-29', 'Poson Full Moon Poya Day', 'Poya'],
    ['07-29', 'Esala Full Moon Poya Day', 'Poya'],
    ['08-26', 'Milad un-Nabi', 'Public'],
    ['08-27', 'Nikini Full Moon Poya Day', 'Poya'],
    ['09-26', 'Binara Full Moon Poya Day', 'Poya'],
    ['10-25', 'Vap Full Moon Poya Day', 'Poya'],
    ['11-08', 'Deepavali', 'Public'],
    ['11-24', 'Ill Full Moon Poya Day', 'Poya'],
    ['12-23', 'Unduvap Full Moon Poya Day', 'Poya'],
    ['12-25', 'Christmas Day', 'Public']
  ],
  2027: [
    ['01-15', 'Tamil Thai Pongal Day', 'Mercantile'],
    ['01-22', 'Duruthu Full Moon Poya Day', 'Poya'],
    ['02-04', 'National Day', 'Public'],
    ['02-20', 'Navam Full Moon Poya Day', 'Poya'],
    ['03-06', 'Mahasivarathri Day', 'Public'],
    ['03-10', 'Id Ul-Fitr', 'Public'],
    ['03-21', 'Madin Full Moon Poya Day', 'Poya'],
    ['03-26', 'Good Friday', 'Public'],
    ['04-13', 'Day prior to Sinhala & Tamil New Year', 'Mercantile'],
    ['04-14', 'Sinhala & Tamil New Year', 'Mercantile'],
    ['04-20', 'Bak Full Moon Poya Day', 'Poya'],
    ['05-01', 'May Day', 'Public'],
    ['05-17', 'Id Ul-Alha', 'Public'],
    ['05-20', 'Vesak Full Moon Poya Day', 'Poya'],
    ['05-21', 'Day following Vesak Full Moon Poya Day', 'Public'],
    ['06-18', 'Poson Full Moon Poya Day', 'Poya'],
    ['07-18', 'Esala Full Moon Poya Day', 'Poya'],
    ['08-15', 'Milad un-Nabi', 'Public'],
    ['08-16', 'Nikini Full Moon Poya Day', 'Poya'],
    ['09-15', 'Binara Full Moon Poya Day', 'Poya'],
    ['10-15', 'Vap Full Moon Poya Day', 'Poya'],
    ['10-28', 'Deepavali', 'Public'],
    ['11-13', 'Ill Full Moon Poya Day', 'Poya'],
    ['12-13', 'Unduvap Full Moon Poya Day', 'Poya'],
    ['12-25', 'Christmas Day', 'Public']
  ]
};

export function getSriLankaHolidays(year) {
  const holidays = holidaysByYear[year];
  if (!holidays) return [];

  return holidays.map(([monthDay, title, category]) => ({
    date: `${year}-${monthDay}`,
    title,
    category: `${category} holiday`
  }));
}
